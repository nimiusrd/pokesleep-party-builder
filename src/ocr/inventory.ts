import { SUBSKILL_UNLOCK_LEVELS } from '../domain/types.ts'
import { SUBSKILLS } from './dictionaries.ts'
import { normalizeOcrText } from './normalize.ts'

export type InventoryVerdict = 'match' | 'mismatch' | 'unknown'
export type InventoryObservation = {
  observedInventory: number | null
  level: number | null
  // 撮影時の解放Lv順。未読・低信頼の枠は null。
  subskills: readonly (string | null)[]
  locks?: readonly (boolean | null)[]
  ribbonBonus: number | null
}

export const RIBBON_BONUSES = [0, 1, 3, 6, 8] as const
const skills = new Set<string>(SUBSKILLS)
const bonuses = new Map([['最大所持数アップS', 6], ['最大所持数アップM', 12], ['最大所持数アップL', 18]])

export function inventoryAfterSkills({ level, observedInventory, subskills, locks }: InventoryObservation): number | null {
  if (observedInventory == null || !Number.isSafeInteger(observedInventory) || observedInventory <= 0) return null
  if (level != null && (!Number.isInteger(level) || level < 1 || level > 100)) return null
  // 撮影時のLvが不明なときだけ、解放済みの枠を下限、鍵付きの枠を上限に使う。
  let minLevel = level ?? 1
  let maxLevel = level ?? 100
  if (level == null) {
    for (const [index, unlock] of SUBSKILL_UNLOCK_LEVELS.entries()) {
      if (locks?.[index] === true) maxLevel = Math.min(maxLevel, unlock - 1)
      if (locks?.[index] === false) minLevel = Math.max(minLevel, unlock)
    }
    if (minLevel > maxLevel || (minLevel === 1 && maxLevel === 100)) return null
  }
  let adjusted = observedInventory
  for (const [index, unlock] of SUBSKILL_UNLOCK_LEVELS.entries()) {
    if (unlock > maxLevel) break
    const name = normalizeOcrText(subskills[index] ?? '')
    if (!skills.has(name)) return null
    const bonus = bonuses.get(name) ?? 0
    // 解放状態で加算が変わる場合は、特定のLvを仮定して候補を絞らない。
    if (bonus && unlock > minLevel) return null
    adjusted -= bonus
  }
  return adjusted
}

export function matchInventory(base: number | null | undefined, input: InventoryObservation): InventoryVerdict {
  const adjusted = inventoryAfterSkills(input)
  if (adjusted == null || base == null || !Number.isSafeInteger(base) || base <= 0) return 'unknown'
  const difference = adjusted - base
  const { ribbonBonus } = input
  const allowed = RIBBON_BONUSES.filter((value) => ribbonBonus === null || value === ribbonBonus)
  if (!allowed.length) return 'unknown'
  return allowed.some((value) => difference === value) ? 'match' : 'mismatch'
}

// 既存のスコア降順・矛盾数昇順で整列済みの列を、同順位群ごとに安定分割する。
export function prioritizeInventoryMatches<T extends { score: number; conflicts: readonly string[] }>(
  ranked: readonly T[],
  judge: (candidate: T) => InventoryVerdict,
  annotate: (candidate: T, verdict: InventoryVerdict) => T = (candidate) => candidate,
): T[] {
  const result: T[] = []
  for (let start = 0; start < ranked.length;) {
    const first = ranked[start]
    let end = start + 1
    while (end < ranked.length && ranked[end].score === first.score &&
      ranked[end].conflicts.length === first.conflicts.length) end++
    const group = ranked.slice(start, end)
    const verdicts = group.map(judge)
    const blocked = verdicts.includes('unknown')
    const ordered = group.map((item, i) => annotate(item, blocked ? 'unknown' : verdicts[i]))
    if (blocked) result.push(...ordered)
    else result.push(...ordered.filter((_, i) => verdicts[i] === 'match'),
      ...ordered.filter((_, i) => verdicts[i] === 'mismatch'))
    start = end
  }
  return result
}
