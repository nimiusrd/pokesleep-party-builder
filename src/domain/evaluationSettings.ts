import type { RankMode, RankRoleMode } from './rankTable.ts'

export const EVALUATION_SETTINGS_KEY = 'pokesleep-party-builder.evaluation'
export const DEFAULT_TARGET_LEVEL = 60
export const MIN_TARGET_LEVEL = 1
export const MAX_TARGET_LEVEL = 100

export type PartyMode = 'trained' | 'current'

export type EvaluationSettings = {
  partyMode: PartyMode
  partyTargetLevel: number
  evolutionByIndividualId: Record<string, string>
  rankRole: RankRoleMode
  rankMode: RankMode
  targetIngredient: string | null
}

export const DEFAULT_EVALUATION_SETTINGS: EvaluationSettings = {
  partyMode: 'trained',
  partyTargetLevel: DEFAULT_TARGET_LEVEL,
  evolutionByIndividualId: {},
  rankRole: 'auto',
  rankMode: 'complete',
  targetIngredient: null,
}

export function clampTargetLevel(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_TARGET_LEVEL
  }
  return Math.min(MAX_TARGET_LEVEL, Math.max(MIN_TARGET_LEVEL, Math.trunc(value)))
}

function isPartyMode(value: unknown): value is PartyMode {
  return value === 'trained' || value === 'current'
}

function isRankRole(value: unknown): value is RankRoleMode {
  return value === 'auto' || value === 'ingredient' || value === 'berry' || value === 'skill'
}

function blankToNull(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export function normalizeEvaluationSettings(value: unknown): EvaluationSettings {
  if (typeof value !== 'object' || value === null) {
    return { ...DEFAULT_EVALUATION_SETTINGS, evolutionByIndividualId: {} }
  }

  const record = value as Record<string, unknown>
  const evolutionByIndividualId: Record<string, string> = {}
  if (typeof record.evolutionByIndividualId === 'object' && record.evolutionByIndividualId !== null) {
    for (const [id, masterId] of Object.entries(record.evolutionByIndividualId as Record<string, unknown>)) {
      if (typeof masterId === 'string' && masterId) {
        evolutionByIndividualId[id] = masterId
      }
    }
  }

  // v2 の時点・指定Lvは編成だけに引き継ぎ、評価方式は初期値を使う。
  const partyMode = record.partyMode ?? record.mode
  const partyTargetLevel = record.partyTargetLevel ?? record.targetLevel
  return {
    partyMode: isPartyMode(partyMode) ? partyMode : DEFAULT_EVALUATION_SETTINGS.partyMode,
    partyTargetLevel: typeof partyTargetLevel === 'number'
      ? clampTargetLevel(partyTargetLevel)
      : DEFAULT_TARGET_LEVEL,
    evolutionByIndividualId,
    rankRole: isRankRole(record.rankRole) ? record.rankRole : DEFAULT_EVALUATION_SETTINGS.rankRole,
    rankMode: record.rankMode === 'practical' || record.rankMode === 'complete'
      ? record.rankMode : DEFAULT_EVALUATION_SETTINGS.rankMode,
    targetIngredient: blankToNull(record.targetIngredient),
  }
}

export function loadEvaluationSettings(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage,
): EvaluationSettings {
  if (!storage) {
    return { ...DEFAULT_EVALUATION_SETTINGS, evolutionByIndividualId: {} }
  }

  try {
    const raw = storage.getItem(EVALUATION_SETTINGS_KEY)
    if (!raw) {
      return { ...DEFAULT_EVALUATION_SETTINGS, evolutionByIndividualId: {} }
    }
    return normalizeEvaluationSettings(JSON.parse(raw) as unknown)
  } catch {
    return { ...DEFAULT_EVALUATION_SETTINGS, evolutionByIndividualId: {} }
  }
}

export function saveEvaluationSettings(
  settings: EvaluationSettings,
  storage: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage,
): void {
  if (!storage) {
    return
  }
  storage.setItem(EVALUATION_SETTINGS_KEY, JSON.stringify(normalizeEvaluationSettings(settings)))
}
