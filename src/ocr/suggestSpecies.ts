import master from '../data/pokemon-master.json' with { type: 'json' }
import { hasResolvableInGameSkillEvidence } from '../data/mainSkillReconciliation.ts'
import { matchInventory, prioritizeInventoryMatches, type InventoryObservation, type InventoryVerdict } from './inventory.ts'
import { isIdentifiedMainSkill } from './mainSkill.ts'
import { isChangeableMainSkill, skillsMatch } from './matchMainSkill.ts'
import { normalizeOcrText } from './normalize.ts'
import { specialtyAgreement, type SpecialtyInference } from './specialty.ts'

// 旧形式で確認元が空の項目は推定による加減点を保留する。
function canCompareSpecialty(entry: { specialty: string; verifiedBy?: { specialty?: string[] } }) {
  return !!entry.specialty && (!entry.verifiedBy || !!entry.verifiedBy.specialty?.length)
}

// マスターは候補の比較と手動入力に使い、個体の種族やすがたを自動確定しない。
const catalog = master.pokemon.map((entry) => ({
  id: entry.id,
  species: entry.species,
  form: entry.form,
  type: entry.type,
  specialty: entry.specialty,
  compareSpecialty: canCompareSpecialty(entry),
  baseInventory: entry.baseInventory ?? null,
  mainSkill: hasResolvableInGameSkillEvidence(entry, master.verification.sources) ? entry.mainSkill : null,
  slots: entry.ingredientSlots.map((slot) => ({
    unlockLevel: slot.unlockLevel,
    known: slot.candidates,
    customizable: 'customizable' in slot && slot.customizable === true,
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
  ingredients: Array<{ name: string | null; count: number | null }>
  inventory?: InventoryObservation
}

export function selectedSpecies(species: string, form: string) {
  return catalog.find((entry) => entry.species === species.trim() && (entry.form ?? '') === form.trim())
}

export function suggestSpeciesForms(input: SpeciesEvidence, bases: ReadonlyMap<string, number | null> = inventoryBases) {
  const name = input.displayName.trim()
  const skill = input.mainSkill.trim()
  const knownSkill = skill && isIdentifiedMainSkill(skill)
  const manualType = input.type.trim()
  const type = manualType || input.berryType || ''
  const specialty = input.specialty.trim()
  const ingredients = input.ingredients.map(({ name, count }) => {
    const food = normalizeOcrText(name ?? '')
    return { food: foods.has(food) ? food : '', count }
  })
  const results = []
  const inferred = !specialty && input.inferredSpecialty
  const incompleteGroups = new Set<string>()
  const priority = (item: { score: number; conflicts: string[] }) => item.score + '/' + item.conflicts.length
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
    if (types.has(type) && entry.type) compare('タイプ', type === entry.type, 3, !manualType)
    if (specialties.has(specialty) && entry.specialty) compare('得意', specialty === entry.specialty, 2)
    entry.slots.forEach(({ known, unlockLevel, customizable }, i) => {
      // 変更可能な枠は選択後の入力補助にだけ使う。
      if (customizable) return
      const item = ingredients[i]
      if (!item || !known.length) return
      const { food, count } = item
      if (!food && count == null) return
      const same = known.some((option) =>
        (!food || option.name === food) && (count == null || option.count === count))
      const slot = unlockLevel === 1 ? '初期' : `Lv.${unlockLevel}`
      const field = !food ? '個数' : count == null ? '食材' : '食材と個数'
      compare(`${slot}の${field}`, same, !food ? 1 : count == null ? 3 : 4)
    })
    const item = { entry, sameName, directMatch, matches, conflicts, score, inventoryRank: null as InventoryVerdict | null }
    if (inferred && matches.length && !entry.compareSpecialty) incompleteGroups.add(priority(item))
    if (matches.length || (inferred && entry.compareSpecialty)) results.push(item)
  }
  // 未確認のすがたが同順位にあれば、確認記録の有無だけで所持数の比較対象を分断しない。
  if (inferred) for (const item of results) {
    const { entry, matches, conflicts } = item
    if (!entry.compareSpecialty || (incompleteGroups.size && incompleteGroups.has(priority(item)))) continue
    const initial = entry.slots[0]
    const counted = ingredients[0]?.count != null && !initial.customizable && initial.known.length > 0
    const agreement = specialtyAgreement(inferred, entry.specialty, counted)
    if (agreement == null) continue
    const label = counted ? '得意ときのみ個数' : '個数から推定した得意'
    if (agreement) matches.push(label + 'が一致')
    else conflicts.push(label + 'が不一致')
    item.score += agreement ? 2 : -2
  }
  const ranked = results.filter((item) => item.matches.length)
    .sort((a, b) => b.score - a.score || a.conflicts.length - b.conflicts.length)
  const inventory = input.inventory
  if (!inventory) return ranked
  return prioritizeInventoryMatches(ranked, ({ entry }) => matchInventory(bases.get(entry.id), inventory),
    (candidate, inventoryRank) => ({ ...candidate, inventoryRank }))
}
