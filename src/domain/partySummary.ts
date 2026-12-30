import { displayName, displaySpecies } from './individual.ts'
import type { Individual, Party, SubskillSlot } from './types.ts'

export const HELPING_BONUS_NAME = 'おてつだいボーナス'

export type CountEntry = {
  name: string
  count: number
}

export type PartySummary = {
  filledCount: number
  emptyCount: number
  types: CountEntry[]
  ingredients: CountEntry[]
  helpingBonusCount: number
}

export function isSubskillUnlocked(individual: Individual, slot: SubskillSlot): boolean {
  if (!slot.name) {
    return false
  }
  if (individual.level == null) {
    return true
  }
  return individual.level >= slot.unlockLevel
}

export function unlockedSubskills(individual: Individual): SubskillSlot[] {
  return individual.subskills.filter((slot) => isSubskillUnlocked(individual, slot))
}

export function formatIngredients(individual: Individual): string {
  const parts = individual.ingredients.flatMap((slot) => {
    if (!slot.name && slot.count == null) {
      return []
    }
    if (slot.name && slot.count != null) {
      return [`${slot.name}×${slot.count}`]
    }
    if (slot.name) {
      return [slot.name]
    }
    return [`個数${slot.count}`]
  })
  return parts.length > 0 ? parts.join('、') : '食材未入力'
}

export function formatUnlockedSubskills(individual: Individual): string {
  const unlocked = unlockedSubskills(individual)
  if (unlocked.length === 0) {
    return '解放済みサブスキルなし'
  }
  const names = unlocked.map((slot) => slot.name).filter((name): name is string => Boolean(name))
  if (individual.level == null) {
    return `入力済みサブスキル（Lv未入力）: ${names.join('、')}`
  }
  return `解放済み: ${names.join('、')}`
}

export function candidateSummary(individual: Individual): string {
  const level = individual.level == null ? 'Lv未入力' : `Lv${individual.level}`
  return `${level} / ${formatIngredients(individual)} / ${formatUnlockedSubskills(individual)}`
}

function increment(map: Map<string, number>, name: string, amount = 1): void {
  map.set(name, (map.get(name) ?? 0) + amount)
}

function toEntries(map: Map<string, number>): CountEntry[] {
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => left.name.localeCompare(right.name, 'ja'))
}

export function summarizeParty(
  party: Party,
  individualsById: Map<string, Individual>,
): PartySummary {
  const types = new Map<string, number>()
  const ingredients = new Map<string, number>()
  let filledCount = 0
  let helpingBonusCount = 0

  for (const slot of party.slots) {
    if (!slot) {
      continue
    }
    const individual = individualsById.get(slot)
    if (!individual) {
      increment(types, '参照切れ')
      filledCount += 1
      continue
    }

    filledCount += 1
    increment(types, individual.type ?? 'タイプ未入力')

    for (const ingredient of individual.ingredients) {
      if (!ingredient.name) {
        continue
      }
      increment(ingredients, ingredient.name, ingredient.count ?? 1)
    }

    helpingBonusCount += unlockedSubskills(individual).filter(
      (subskill) => subskill.name === HELPING_BONUS_NAME,
    ).length
  }

  return {
    filledCount,
    emptyCount: party.slots.length - filledCount,
    types: toEntries(types),
    ingredients: toEntries(ingredients),
    helpingBonusCount,
  }
}

export function formatCountEntries(entries: CountEntry[], emptyLabel: string): string {
  if (entries.length === 0) {
    return emptyLabel
  }
  return entries.map((entry) => `${entry.name} ${entry.count}`).join('、')
}

export function formatMemberLine(individual: Individual | undefined, slot: string | null): string {
  if (individual) {
    return `${displayName(individual)} / ${displaySpecies(individual)}`
  }
  if (slot) {
    return '参照切れ'
  }
  return '空き'
}
