import master from '../data/pokemon-master.json' with { type: 'json' }
import { hasResolvableInGameSkillEvidence } from '../data/mainSkillReconciliation.ts'
import { matchInventory, prioritizeInventoryMatches, type InventoryObservation, type InventoryVerdict } from './inventory.ts'
import { isIdentifiedMainSkill } from './mainSkill.ts'
import { isChangeableMainSkill, skillsMatch } from './matchMainSkill.ts'
import { normalizeOcrText } from './normalize.ts'

// マスターは候補の比較と手動入力に使い、個体の種族やすがたを自動確定しない。
const catalog = master.pokemon.map((entry) => ({
  id: entry.id,
  species: entry.species,
  form: entry.form,
  type: entry.type,
  specialty: entry.specialty,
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
  const type = input.type.trim()
  const specialty = input.specialty.trim()
  const ingredients = input.ingredients.map(({ name, count }) => {
    const food = normalizeOcrText(name ?? '')
    return { food: foods.has(food) ? food : '', count }
  })
  const results = []
  for (const entry of catalog) {
    const matches: string[] = []
    const conflicts: string[] = []
    let score = 0
    function compare(label: string, same: boolean, weight: number) {
      if (same) {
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
    if (types.has(type) && entry.type) compare('タイプ', type === entry.type, 3)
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
    if (matches.length) results.push({ entry, sameName, matches, conflicts, score, inventoryRank: null as InventoryVerdict | null })
  }
  const ranked = results.sort((a, b) => b.score - a.score || a.conflicts.length - b.conflicts.length)
  const inventory = input.inventory
  if (!inventory) return ranked
  return prioritizeInventoryMatches(ranked, ({ entry }) => matchInventory(bases.get(entry.id), inventory),
    (candidate, inventoryRank) => ({ ...candidate, inventoryRank }))
}
