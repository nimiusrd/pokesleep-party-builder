import master from '../data/pokemon-master.json'
import { hasResolvableInGameSkillEvidence } from '../data/mainSkillReconciliation.ts'
import { isIdentifiedMainSkill } from './mainSkill.ts'
import { isChangeableMainSkill, skillsMatch } from './matchMainSkill.ts'
import { normalizeOcrText } from './normalize.ts'

const sources: Record<string, { kind: string }> = master.verification.sources

function verified(refs?: string[]) {
  return Boolean(refs?.length && refs.every((id) => sources[id]?.kind === 'in_game'))
}

// 証拠は種族・すがた・解放枠ごとに独立。空の枠や一部未確認の枠では不一致を断定しない。
const catalog = master.pokemon.map((entry) => ({
  id: entry.id,
  species: entry.species,
  form: entry.form,
  type: verified(entry.verifiedBy.type) ? entry.type : null,
  specialty: verified(entry.verifiedBy.specialty) ? entry.specialty : null,
  mainSkill: hasResolvableInGameSkillEvidence(entry, sources) ? entry.mainSkill : null,
  slots: entry.ingredientSlots.map((slot) => {
    const { unlockLevel, candidates } = slot
    const customizable = 'customizable' in slot && slot.customizable === true
    const known = candidates.filter((item) => verified(item.verifiedBy))
    return { unlockLevel, known, customizable, complete: known.length > 0 && known.length === candidates.length }
  }),
}))

const types = new Set(catalog.map((entry) => entry.type))
const specialties = new Set(catalog.map((entry) => entry.specialty))
const foods = new Set(catalog.flatMap((entry) => entry.slots.flatMap((slot) => slot.known.map((item) => item.name))))

export type SpeciesEvidence = {
  displayName: string
  mainSkill: string
  type: string
  specialty: string
  ingredients: Array<{ name: string | null; count: number | null }>
}

export function selectedSpecies(species: string, form: string) {
  return catalog.find((entry) => entry.species === species.trim() && (entry.form ?? '') === form.trim())
}

export function suggestSpeciesForms(input: SpeciesEvidence) {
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
    entry.slots.forEach(({ known, complete, unlockLevel, customizable }, i) => {
      // 変更可能な枠は選択後の入力補助にだけ使う。
      if (customizable) return
      const item = ingredients[i]
      if (!item || !known.length) return
      const { food, count } = item
      if (!food && count == null) return
      const same = known.some((option) =>
        (!food || option.name === food) && (count == null || option.count === count))
      if (!same && !complete) return
      const slot = unlockLevel === 1 ? '初期' : `Lv.${unlockLevel}`
      const field = !food ? '個数' : count == null ? '食材' : '食材と個数'
      compare(`${slot}の${field}`, same, !food ? 1 : count == null ? 3 : 4)
    })
    if (matches.length) results.push({ entry, sameName, matches, conflicts, score })
  }
  return results.sort((a, b) => b.score - a.score || a.conflicts.length - b.conflicts.length)
}
