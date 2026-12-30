import type { RankEmphasis, RankRoleMode } from './rankTable.ts'

export const EVALUATION_SETTINGS_KEY = 'pokesleep-party-builder.evaluation'
export const DEFAULT_TARGET_LEVEL = 60
export const MIN_TARGET_LEVEL = 1
export const MAX_TARGET_LEVEL = 100

export type EvaluationMode = 'trained' | 'current'

export type EvaluationSettings = {
  mode: EvaluationMode
  targetLevel: number
  evolutionByIndividualId: Record<string, string>
  rankRole: RankRoleMode
  rankEmphasis: RankEmphasis
  targetIngredient: string | null
}

export const DEFAULT_EVALUATION_SETTINGS: EvaluationSettings = {
  mode: 'trained',
  targetLevel: DEFAULT_TARGET_LEVEL,
  evolutionByIndividualId: {},
  rankRole: 'auto',
  rankEmphasis: 'role',
  targetIngredient: null,
}

export function clampTargetLevel(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_TARGET_LEVEL
  }
  return Math.min(MAX_TARGET_LEVEL, Math.max(MIN_TARGET_LEVEL, Math.trunc(value)))
}

function isMode(value: unknown): value is EvaluationMode {
  return value === 'trained' || value === 'current'
}

function isRankRole(value: unknown): value is RankRoleMode {
  return value === 'auto' || value === 'ingredient' || value === 'berry' || value === 'skill'
}

function isRankEmphasis(value: unknown): value is RankEmphasis {
  return value === 'role' || value === 'helpingBonus'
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

  return {
    mode: isMode(record.mode) ? record.mode : DEFAULT_EVALUATION_SETTINGS.mode,
    targetLevel:
      typeof record.targetLevel === 'number'
        ? clampTargetLevel(record.targetLevel)
        : DEFAULT_EVALUATION_SETTINGS.targetLevel,
    evolutionByIndividualId,
    rankRole: isRankRole(record.rankRole) ? record.rankRole : DEFAULT_EVALUATION_SETTINGS.rankRole,
    rankEmphasis: isRankEmphasis(record.rankEmphasis)
      ? record.rankEmphasis
      : DEFAULT_EVALUATION_SETTINGS.rankEmphasis,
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
