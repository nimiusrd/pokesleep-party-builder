import { evolutionPosition, publishedMasterCatalog } from '../data/masterCatalog.ts'
import { matchInventory, prioritizeInventoryMatches, type InventoryObservation, type InventoryVerdict } from './inventory.ts'
import { isIdentifiedMainSkill } from './mainSkill.ts'
import { isChangeableMainSkill, skillsMatch } from './matchMainSkill.ts'
import type { IngredientRanking } from './types.ts'
import { normalizeOcrText } from './normalize.ts'
import { narrowsSpecialty, specialtyAgreement, type SpecialtyInference } from './specialty.ts'

// マスターは候補の比較と手動入力に使い、個体の種族やすがたを自動確定しない。
const catalog = [...publishedMasterCatalog.pokemonById.values()].map((entry) => ({
  id: entry.id,
  species: entry.species,
  form: entry.form,
  type: entry.type,
  specialty: entry.specialty,
  baseInventory: entry.baseInventory ?? null,
  mainSkill: entry.mainSkill,
  slots: entry.ingredientSlots.map((slot) => ({
    unlockLevel: slot.unlockLevel,
    known: slot.candidates,
    customizable: slot.customizable === true,
  })),
}))

const types = new Set(catalog.map((entry) => entry.type))
const specialties = new Set(catalog.map((entry) => entry.specialty))
const foods = new Set(catalog.flatMap((entry) => entry.slots.flatMap((slot) => slot.known.map((item) => item.name))))
const inventoryBases = new Map<string, number | null>(catalog.map((entry) => [entry.id, entry.baseInventory]))

export type SpeciesEvidence = {
  displayName: string
  mainSkill: string
  type: string
  specialty: string
  berryType?: string | null
  inferredSpecialty?: SpecialtyInference
  ingredients: Array<{ name: string | null; count: number | null; image?: IngredientRanking }>
  inventory?: InventoryObservation
}

export function selectedSpecies(species: string, form: string) {
  return catalog.find((entry) => entry.species === species.trim() && (entry.form ?? '') === form.trim())
}

function observedFood({ name, image }: SpeciesEvidence['ingredients'][number]) {
  const first = image?.accepted ? image.candidates[0]?.name : undefined
  return normalizeOcrText(name ?? first ?? '')
}

// 最大所持数は同順位の比較専用。全区分が残る得意の推定も手掛かりにならない。
export function hasSpeciesEvidence(input: SpeciesEvidence) {
  const inferred = input.inferredSpecialty
  return Boolean(input.displayName.trim() || input.mainSkill.trim() || input.type.trim() || input.berryType?.trim() ||
    input.specialty.trim() || (inferred && narrowsSpecialty(inferred)) ||
    input.ingredients.some((item) => item.count != null || observedFood(item)))
}

export function suggestSpeciesForms(input: SpeciesEvidence, bases: ReadonlyMap<string, number | null> = inventoryBases) {
  const name = input.displayName.trim()
  const skill = input.mainSkill.trim()
  const knownSkill = skill && isIdentifiedMainSkill(skill)
  const manualType = input.type.trim()
  const type = manualType || input.berryType || ''
  const knownType = types.has(type)
  const specialty = input.specialty.trim()
  const ingredients = input.ingredients.map((item) => {
    const { name, count, image } = item
    const food = observedFood(item)
    return { food: foods.has(food) ? food : '', count, image: name == null ? image : undefined }
  })
  const initialFood = ingredients[0]?.food
  const results = []
  const inferred = !specialty && input.inferredSpecialty
  for (const entry of catalog) {
    const matches: string[] = []
    const conflicts: string[] = []
    let score = 0
    let directMatch = false
    function compare(label: string, same: boolean, weight: number, inferred = false) {
      if (same) {
        if (!inferred) directMatch = true
        matches.push(`${label}が一致`)
        score += weight
      } else {
        conflicts.push(`${label}が不一致`)
        score -= weight
      }
    }

    const sameName = entry.species === name
    if (sameName) compare('表示名', true, 2)
    if (skill && entry.mainSkill) {
      const same = skillsMatch(skill, entry.mainSkill)
      if (same || (knownSkill && !isChangeableMainSkill(skill) && !isChangeableMainSkill(entry.mainSkill))) {
        compare('メインスキル', same, 3)
      }
    }
    if (knownType && entry.type) compare('タイプ', type === entry.type, 3, !manualType)
    if (specialties.has(specialty) && entry.specialty) compare('得意', specialty === entry.specialty, 2)
    entry.slots.forEach(({ known, unlockLevel, customizable }, i) => {
      // 変更可能な枠は選択後の入力補助にだけ使う。
      if (customizable) return
      const item = ingredients[i]
      if (!item || !known.length) return
      const { food, count, image } = item
      if (!food && count == null) return
      const slot = unlockLevel === 1 ? '初期' : `Lv.${unlockLevel}`
      const options = known.filter((option) => count == null || option.count === count)
      const same = options.some((option) => !food || option.name === food)
      // 同じ枠は一度だけ採点する。要確認の画像は読めた個数に合うときだけ弱い手掛かりにする。
      if (image && count != null && (!food || !same)) {
        const match = image.candidates.find(({ name }) => options.some((option) => option.name === name))
        if (match) {
          const rank = image.candidates.findIndex(({ score }) => Math.abs(score - match.score) <= 1e-12) + 1
          compare(`${slot}の画像候補と個数`, true, 1 + 2 * match.score / rank)
          return
        }
      }
      const field = !food ? '個数' : count == null ? '食材' : '食材と個数'
      compare(`${slot}の${field}`, same, !food ? 1 : count == null ? 3 : 4)
    })
    // 画像の次点で加点できても、採用した首位の名前とタイプの矛盾は解消しない。
    const initial = entry.slots[0]
    const fixedInitial = !initial.customizable && initial.known.length > 0
    const typeFoodConflict = knownType && entry.type && initialFood && fixedInitial &&
      (type !== entry.type || !initial.known.some((option) => option.name === initialFood))
      ? { type, food: initialFood } : null
    if (inferred) {
      const counted = ingredients[0]?.count != null && fixedInitial
      const agreement = specialtyAgreement(inferred, entry.specialty, counted)
      if (agreement != null) compare(counted ? '得意ときのみ個数' : '個数から推定した得意', agreement, 2, true)
    }
    if (matches.length) {
      results.push({
        entry, sameName, directMatch, matches, conflicts, score, typeFoodConflict, inventoryRank: null as InventoryVerdict | null,
      })
    }
  }
  const ranked = results.sort((a, b) => b.score - a.score || a.conflicts.length - b.conflicts.length)
  const inventory = input.inventory
  if (!inventory) return ranked
  return prioritizeInventoryMatches(ranked, ({ entry }) => matchInventory(bases.get(entry.id), inventory),
    (candidate, inventoryRank) => ({ ...candidate, inventoryRank }))
}

export type SpeciesSuggestion = ReturnType<typeof suggestSpeciesForms>[number]

export function sameSpeciesRank(a: SpeciesSuggestion, b: SpeciesSuggestion) {
  return a.score === b.score && a.conflicts.length === b.conflicts.length && a.inventoryRank === b.inventoryRank
}

// 用途による並べ替え・表示件数の制限をかける前の全候補を受け取る。
export function leadingSpecies(ranked: readonly SpeciesSuggestion[]) {
  return ranked.filter((item) => sameSpeciesRank(item, ranked[0]))
}

export function speciesToPrefill(ranked: readonly SpeciesSuggestion[], uncertainImage: boolean) {
  const [best, tied] = leadingSpecies(ranked)
  if (!best?.directMatch || tied || (best.sameName && best.matches.length === 1)) return
  if (best.typeFoodConflict || (uncertainImage && best.conflicts.length)) return
  return best.entry
}

export function trainingCandidateIds(leaders: readonly SpeciesSuggestion[]) {
  // 表示名だけ、推定だけ、矛盾のある候補は育成先の仮定に使わない。
  if (leaders.some((item) => !item.directMatch || item.matches.length < 2 ||
    item.conflicts.length || item.typeFoodConflict || item.inventoryRank === 'mismatch')) return []
  return leaders.map(({ entry }) => entry.id)
}

const priorities = {
  training: { first: 0, single: 0, middle: 1, final: 2 },
  trained: { final: 0, single: 0, first: 1, middle: 1 },
}
export type SuggestionPurpose = 'none' | keyof typeof priorities

function orderTiedGroup(group: SpeciesSuggestion[], purpose: keyof typeof priorities) {
  if (group.length < 2) return group
  const items = []
  for (const item of group) {
    const position = evolutionPosition(publishedMasterCatalog, item.entry.id)
    if (!position) return group
    items.push({ item, priority: priorities[purpose][position] })
  }
  return items.sort((a, b) => a.priority - b.priority).map(({ item }) => item)
}

// 自動入力や育成先の判定には、表示用に並べ替える前の候補を使う。
export function orderSpeciesSuggestions(ranked: readonly SpeciesSuggestion[], purpose: SuggestionPurpose) {
  if (purpose === 'none') return ranked
  const ordered: SpeciesSuggestion[] = []
  for (let start = 0; start < ranked.length;) {
    let end = start + 1
    while (end < ranked.length && sameSpeciesRank(ranked[start], ranked[end])) end++
    ordered.push(...orderTiedGroup(ranked.slice(start, end), purpose))
    start = end
  }
  return ordered
}
