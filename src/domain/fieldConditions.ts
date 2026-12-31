import { publishedMasterCatalog } from '../data/masterCatalog.ts'
import { BERRY_TYPES, type BerryName } from './berries.ts'
import { blankToNull } from './text.ts'
import type {
  FavoriteBerrySlot,
  FavoriteRole,
  FieldMode,
  Individual,
  Party,
  PartyFieldConditions,
  PartyPurpose,
  TypeBerryMapping,
} from './types.ts'

export const NORMAL_FAVORITE_COUNT = 3
export const EX_SUB_FAVORITE_COUNT = 2

// 通常の好物が固定されている場合だけ初期値を持つ。EX には適用しない。
type FixedBerries = readonly [BerryName, BerryName, BerryName]
const normalFavorites = new Map<string, FixedBerries | null>([
  ['ワカクサ本島', null],
  ['シアンの砂浜', ['オレンのみ', 'モモンのみ', 'シーヤのみ']],
  ['トープ洞窟', ['ヒメリのみ', 'フィラのみ', 'オボンのみ']],
  ['ウノハナ雪原', ['チーゴのみ', 'キーのみ', 'ウイのみ']],
  ['ラピスラズリ湖畔', ['ドリのみ', 'マゴのみ', 'クラボのみ']],
  ['ゴールド旧発電所', ['ウブのみ', 'ブリーのみ', 'ベリブのみ']],
  ['アンバー渓谷', ['カゴのみ', 'ラムのみ', 'ヤチェのみ']],
])

export const FIELD_NAMES = [...normalFavorites.keys()]

export const FIELD_MODE_LABELS: Record<FieldMode, string> = {
  normal: '通常',
  ex: 'EX',
}

export const PARTY_PURPOSE_LABELS: Record<PartyPurpose, string> = {
  mission: 'ミッション用',
  'after-mission': '達成後',
}

export const FAVORITE_ROLE_LABELS: Record<FavoriteRole, string> = {
  favorite: '好物',
  main: 'メイン',
  sub: 'サブ',
}

export type SlotMatchStatus = 'empty' | 'match' | 'mismatch' | 'unknown'

export type FavoriteCoverageStatus = 'covered' | 'uncovered' | 'unknown'

export type SlotFieldMatch = {
  slotIndex: number
  individualId: string | null
  status: SlotMatchStatus
  type: string | null
  berryName: string | null
  matchedRoles: FavoriteRole[]
  text: string
}

export type FavoriteCoverage = {
  role: FavoriteRole
  berryName: string | null
  mappedType: string | null
  status: FavoriteCoverageStatus
  text: string
}

export type FieldConditionWarning = {
  text: string
}

export type PartyFieldMatch = {
  configured: boolean
  slots: SlotFieldMatch[]
  mainMatchCount: number
  subMatchCount: number
  favoriteMatchCount: number
  unknownSlotCount: number
  uncovered: FavoriteCoverage[]
  warnings: FieldConditionWarning[]
  summaryLines: string[]
}

export function emptyFavoriteSlot(role: FavoriteRole): FavoriteBerrySlot {
  return { role, berryName: null, mappedType: null }
}

export function emptyFieldConditions(): PartyFieldConditions {
  return {
    fieldName: null,
    mode: null,
    favoriteBerries: [],
    typeBerryMappings: [],
  }
}

export function favoriteSlotsForMode(mode: FieldMode | null): FavoriteBerrySlot[] {
  if (mode === 'ex') {
    return [emptyFavoriteSlot('main'), emptyFavoriteSlot('sub'), emptyFavoriteSlot('sub')]
  }
  if (mode === 'normal') {
    return [emptyFavoriteSlot('favorite'), emptyFavoriteSlot('favorite'), emptyFavoriteSlot('favorite')]
  }
  return []
}

export function copyFieldConditions(conditions: PartyFieldConditions): PartyFieldConditions {
  return {
    fieldName: conditions.fieldName,
    mode: conditions.mode,
    favoriteBerries: conditions.favoriteBerries.map((slot) => ({ ...slot })),
    typeBerryMappings: conditions.typeBerryMappings.map((mapping) => ({ ...mapping })),
  }
}

export function fieldConditionsEqual(
  left: PartyFieldConditions,
  right: PartyFieldConditions,
): boolean {
  return JSON.stringify(normalizeFieldConditions(left)) === JSON.stringify(normalizeFieldConditions(right))
}

function isFieldMode(value: unknown): value is FieldMode {
  return value === 'normal' || value === 'ex'
}

function isPartyPurpose(value: unknown): value is PartyPurpose {
  return value === 'mission' || value === 'after-mission'
}

function isFavoriteRole(value: unknown): value is FavoriteRole {
  return value === 'favorite' || value === 'main' || value === 'sub'
}

function normalizeFavoriteSlot(value: unknown, fallbackRole: FavoriteRole): FavoriteBerrySlot {
  if (typeof value !== 'object' || value === null) {
    return emptyFavoriteSlot(fallbackRole)
  }
  const record = value as Record<string, unknown>
  return {
    role: isFavoriteRole(record.role) ? record.role : fallbackRole,
    berryName: typeof record.berryName === 'string' ? blankToNull(record.berryName) : null,
    mappedType: typeof record.mappedType === 'string' ? blankToNull(record.mappedType) : null,
  }
}

function normalizeTypeBerryMapping(value: unknown): TypeBerryMapping | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const record = value as Record<string, unknown>
  const type = typeof record.type === 'string' ? blankToNull(record.type) : null
  const berryName = typeof record.berryName === 'string' ? blankToNull(record.berryName) : null
  if (!type || !berryName) {
    return null
  }
  return { type, berryName }
}

export function normalizePartyPurpose(value: unknown): PartyPurpose | null {
  return isPartyPurpose(value) ? value : null
}

export function normalizeFieldConditions(value: unknown): PartyFieldConditions {
  if (typeof value !== 'object' || value === null) {
    return emptyFieldConditions()
  }

  const record = value as Record<string, unknown>
  const mode = isFieldMode(record.mode) ? record.mode : null
  const rawFavorites = Array.isArray(record.favoriteBerries) ? record.favoriteBerries : []
  const templates = favoriteSlotsForMode(mode)
  const fallbackRoles = templates.map((slot) => slot.role)
  const parsedFavorites =
    rawFavorites.length > 0
      ? rawFavorites.map((slot, index) =>
          normalizeFavoriteSlot(slot, fallbackRoles[index] ?? (mode === 'ex' ? 'sub' : 'favorite')),
        )
      : templates
  const favoriteBerries =
    templates.length === 0
      ? parsedFavorites
      : templates.map((template, index) => {
          const current = parsedFavorites[index]
          return current ? { ...current, role: template.role } : template
        })

  const mappings: TypeBerryMapping[] = []
  const seenTypes = new Set<string>()
  if (Array.isArray(record.typeBerryMappings)) {
    for (const item of record.typeBerryMappings) {
      const mapping = normalizeTypeBerryMapping(item)
      if (!mapping || seenTypes.has(mapping.type)) {
        continue
      }
      seenTypes.add(mapping.type)
      mappings.push(mapping)
    }
  }

  return {
    fieldName: typeof record.fieldName === 'string' ? blankToNull(record.fieldName) : null,
    mode,
    favoriteBerries,
    typeBerryMappings: mappings,
  }
}

function fixedBerriesFor(fieldName: string | null, mode: FieldMode | null) {
  return mode === 'normal' && fieldName ? normalFavorites.get(fieldName) ?? null : null
}

function changeField(
  conditions: PartyFieldConditions,
  fieldName: string | null,
  mode: FieldMode | null,
): PartyFieldConditions {
  const next = copyFieldConditions(conditions)
  next.fieldName = fieldName
  next.mode = mode
  const fixed = fixedBerriesFor(fieldName, mode)
  const previousFixed = fixedBerriesFor(conditions.fieldName, conditions.mode)
  next.favoriteBerries = favoriteSlotsForMode(mode).map((template, index) => {
    const berryName = fixed?.[index]
    if (berryName) {
      return { ...template, berryName, mappedType: BERRY_TYPES[berryName] }
    }

    // 抽選のフィールドや EX に切り替えたら、以前の固定値と一致する組だけを外す。
    const previous = conditions.favoriteBerries[index]
    const oldBerry = previousFixed?.[index]
    if (!previous) return template
    const wasFixed = oldBerry && previous.berryName === oldBerry && previous.mappedType === BERRY_TYPES[oldBerry]
    if (wasFixed) return template
    return { ...previous, role: template.role }
  })
  return next
}

export function applyFieldName(
  conditions: PartyFieldConditions,
  fieldName: string | null,
): PartyFieldConditions {
  const mode = conditions.mode ?? (fixedBerriesFor(fieldName, 'normal') ? 'normal' : null)
  // モード未設定でも、旧データには手入力の好物が残っている場合がある。
  if (!mode) return { ...copyFieldConditions(conditions), fieldName }
  return changeField(conditions, fieldName, mode)
}

export function applyFieldMode(
  conditions: PartyFieldConditions,
  mode: FieldMode | null,
): PartyFieldConditions {
  return changeField(conditions, conditions.fieldName, mode)
}

export function publishedMasterTypes(): string[] {
  return [...new Set([...publishedMasterCatalog.pokemonById.values()].map((pokemon) => pokemon.type))].sort(
    (left, right) => left.localeCompare(right, 'ja'),
  )
}

export function conditionsAreConfigured(conditions: PartyFieldConditions): boolean {
  if (conditions.fieldName || conditions.mode) {
    return true
  }
  if (conditions.typeBerryMappings.length > 0) {
    return true
  }
  return conditions.favoriteBerries.some((slot) => slot.berryName || slot.mappedType)
}

function favoriteIsSpecified(slot: FavoriteBerrySlot): boolean {
  return Boolean(slot.berryName || slot.mappedType)
}

function specifiedFavorites(conditions: PartyFieldConditions): FavoriteBerrySlot[] {
  return conditions.favoriteBerries.filter(favoriteIsSpecified)
}

function favoritesForEvaluation(conditions: PartyFieldConditions): FavoriteBerrySlot[] {
  const templates = favoriteSlotsForMode(conditions.mode)
  if (templates.length === 0) {
    return conditions.favoriteBerries
  }
  return templates.map((template, index) => {
    const current = conditions.favoriteBerries[index]
    return current ? { ...current, role: template.role } : template
  })
}

function mappingBerryForType(type: string, mappings: TypeBerryMapping[]): string | null {
  return mappings.find((mapping) => mapping.type === type)?.berryName ?? null
}

function favoriteLabel(slot: FavoriteBerrySlot): string {
  const role = FAVORITE_ROLE_LABELS[slot.role]
  if (slot.berryName && slot.mappedType) {
    return `${role}: ${slot.berryName} / ${slot.mappedType}`
  }
  if (slot.berryName) {
    return `${role}: ${slot.berryName}`
  }
  if (slot.mappedType) {
    return `${role}: ${slot.mappedType}`
  }
  return `${role}: 未入力`
}

type FavoriteMatchKind = 'match' | 'mismatch' | 'unknown'

function matchMemberToFavorite(
  memberType: string | null,
  memberBerry: string | null,
  favorite: FavoriteBerrySlot,
): FavoriteMatchKind {
  if (favorite.mappedType) {
    if (!memberType) {
      return 'unknown'
    }
    return memberType === favorite.mappedType ? 'match' : 'mismatch'
  }

  if (favorite.berryName) {
    if (!memberBerry) {
      return 'unknown'
    }
    return memberBerry === favorite.berryName ? 'match' : 'mismatch'
  }

  return 'unknown'
}

function slotText(match: Omit<SlotFieldMatch, 'text'>): string {
  if (match.status === 'empty') {
    return `${match.slotIndex + 1}枠: 空き`
  }
  if (!match.individualId) {
    return `${match.slotIndex + 1}枠: 不明`
  }

  const typeLabel = match.type ?? 'タイプ不明'
  const berryLabel = match.berryName ?? 'きのみ不明'
  if (match.status === 'unknown') {
    return `${match.slotIndex + 1}枠: 不明（${typeLabel} / ${berryLabel}）`
  }
  if (match.status === 'mismatch') {
    return `${match.slotIndex + 1}枠: 不一致（${typeLabel} / ${berryLabel}）`
  }

  const roles = match.matchedRoles.map((role) => FAVORITE_ROLE_LABELS[role]).join('・')
  return `${match.slotIndex + 1}枠: 一致（${roles} / ${typeLabel} / ${berryLabel}）`
}

function coverageText(coverage: Omit<FavoriteCoverage, 'text'>): string {
  const label = favoriteLabel({
    role: coverage.role,
    berryName: coverage.berryName,
    mappedType: coverage.mappedType,
  })
  if (coverage.status === 'covered') {
    return `${label} は編成でカバーしています`
  }
  if (coverage.status === 'unknown') {
    if (!coverage.berryName && !coverage.mappedType) {
      return `${label} は未入力のため、カバー可否が不明です`
    }
    return `${label} は判定できない枠があるため、カバー可否が不明です`
  }
  return `${label} をカバーできていません`
}

export function collectFieldConditionWarnings(party: Party): FieldConditionWarning[] {
  const warnings: FieldConditionWarning[] = []
  const conditions = party.fieldConditions

  if (conditions.mode === 'ex') {
    const mainCount = conditions.favoriteBerries.filter((slot) => slot.role === 'main').length
    const subCount = conditions.favoriteBerries.filter((slot) => slot.role === 'sub').length
    if (mainCount !== 1 || subCount !== EX_SUB_FAVORITE_COUNT) {
      warnings.push({
        text: 'EXではメイン1種とサブ2種を区別して指定します。足りない項目があっても保存はできます。',
      })
    }
  }

  const specified = specifiedFavorites(conditions)
  const types = specified.map((slot) => slot.mappedType).filter((type): type is string => Boolean(type))
  const berries = specified
    .map((slot) => slot.berryName)
    .filter((berry): berry is string => Boolean(berry))
  if (new Set(types).size !== types.length) {
    warnings.push({ text: '同じタイプが複数の好物条件に入っています。保存はできます。' })
  }
  if (new Set(berries).size !== berries.length) {
    warnings.push({ text: '同じきのみが複数の好物条件に入っています。保存はできます。' })
  }

  return warnings
}

export function matchPartyFieldConditions(
  party: Party,
  individualsById: Map<string, Individual>,
): PartyFieldMatch {
  const conditions = party.fieldConditions
  const configured = conditionsAreConfigured(conditions)
  const favorites = favoritesForEvaluation(conditions)
  const specified = specifiedFavorites({ ...conditions, favoriteBerries: favorites })
  const hasUnknownFavorites = favorites.some((slot) => !favoriteIsSpecified(slot))
  const slots: SlotFieldMatch[] = party.slots.map((slot, slotIndex) => {
    if (!slot) {
      const emptyMatch = {
        slotIndex,
        individualId: null,
        status: 'empty' as const,
        type: null,
        berryName: null,
        matchedRoles: [] as FavoriteRole[],
      }
      return { ...emptyMatch, text: slotText(emptyMatch) }
    }

    const individual = individualsById.get(slot)
    if (!individual) {
      const missing = {
        slotIndex,
        individualId: slot,
        status: 'unknown' as const,
        type: null,
        berryName: null,
        matchedRoles: [] as FavoriteRole[],
      }
      return { ...missing, text: `${slotIndex + 1}枠: 不明（参照切れ）` }
    }

    const type = individual.type
    const berryName = type ? mappingBerryForType(type, conditions.typeBerryMappings) : null

    if (!configured || specified.length === 0) {
      const unset = {
        slotIndex,
        individualId: slot,
        status: 'unknown' as const,
        type,
        berryName,
        matchedRoles: [] as FavoriteRole[],
      }
      return {
        ...unset,
        text: configured
          ? `${slotIndex + 1}枠: 不明（好物のきのみが未設定）`
          : `${slotIndex + 1}枠: 条件未設定`,
      }
    }

    const kinds = favorites.map((favorite) => ({
      favorite,
      kind: matchMemberToFavorite(type, berryName, favorite),
    }))
    const matches = kinds.filter((item) => item.kind === 'match').map((item) => item.favorite)
    const matchedRoles = matches.map((favorite) => favorite.role)
    let status: SlotMatchStatus = 'mismatch'
    if (matchedRoles.length > 0) {
      status = 'match'
    } else if (kinds.some((item) => item.kind === 'unknown') || hasUnknownFavorites) {
      status = 'unknown'
    }

    const match = {
      slotIndex,
      individualId: slot,
      status,
      type,
      berryName: berryName ?? matches.find((favorite) => favorite.berryName)?.berryName ?? null,
      matchedRoles,
    }
    return { ...match, text: slotText(match) }
  })

  const filledMatches = slots.filter((slot) => slot.status !== 'empty')
  const uncovered: FavoriteCoverage[] = favorites.map((favorite) => {
    if (!favoriteIsSpecified(favorite)) {
      const coverage = {
        role: favorite.role,
        berryName: favorite.berryName,
        mappedType: favorite.mappedType,
        status: 'unknown' as const,
      }
      return { ...coverage, text: coverageText(coverage) }
    }

    const kinds = filledMatches.map((slot) => {
      if (slot.status === 'unknown' && !slot.individualId) {
        return 'unknown' as const
      }
      const individual = slot.individualId ? individualsById.get(slot.individualId) : undefined
      if (!individual) {
        return 'unknown' as const
      }
      const berryName = individual.type
        ? mappingBerryForType(individual.type, conditions.typeBerryMappings)
        : null
      return matchMemberToFavorite(individual.type, berryName, favorite)
    })

    let status: FavoriteCoverageStatus = 'uncovered'
    if (kinds.some((kind) => kind === 'match')) {
      status = 'covered'
    } else if (kinds.some((kind) => kind === 'unknown') || filledMatches.length === 0) {
      status = filledMatches.length === 0 ? 'uncovered' : 'unknown'
    }

    const coverage = {
      role: favorite.role,
      berryName: favorite.berryName,
      mappedType: favorite.mappedType,
      status,
    }
    return { ...coverage, text: coverageText(coverage) }
  })

  const mainMatchCount = filledMatches.filter((slot) => slot.matchedRoles.includes('main')).length
  const subMatchCount = filledMatches.filter((slot) => slot.matchedRoles.includes('sub')).length
  const favoriteMatchCount = filledMatches.filter((slot) => slot.matchedRoles.includes('favorite')).length
  const unknownSlotCount = filledMatches.filter((slot) => slot.status === 'unknown').length
  const warnings = collectFieldConditionWarnings(party)

  const summaryLines: string[] = []
  if (!configured) {
    summaryLines.push('フィールド条件は未設定です。')
  } else {
    summaryLines.push(`フィールド: ${conditions.fieldName ?? '未設定'}`)
    summaryLines.push(`モード: ${conditions.mode ? FIELD_MODE_LABELS[conditions.mode] : '未設定'}`)
    if (conditions.mode === 'ex') {
      summaryLines.push(`メイン該当: ${mainMatchCount}`)
      summaryLines.push(`サブ該当: ${subMatchCount}`)
    } else if (specified.length > 0) {
      summaryLines.push(`好物該当: ${favoriteMatchCount}`)
    }
    if (unknownSlotCount > 0) {
      summaryLines.push(`不明の枠: ${unknownSlotCount}`)
    }
    const uncoveredItems = uncovered.filter((item) => item.status !== 'covered')
    if (uncoveredItems.length === 0 && specified.length > 0 && !hasUnknownFavorites) {
      summaryLines.push('カバーできていない条件: なし')
    } else {
      for (const item of uncoveredItems) {
        summaryLines.push(item.text)
      }
    }
  }

  return {
    configured,
    slots,
    mainMatchCount,
    subMatchCount,
    favoriteMatchCount,
    unknownSlotCount,
    uncovered,
    warnings,
    summaryLines,
  }
}

export function formatPartyPurpose(purpose: PartyPurpose | null): string {
  return purpose ? PARTY_PURPOSE_LABELS[purpose] : '用途未設定'
}

export function formatFieldConditionsSummary(party: Party): string {
  const conditions = party.fieldConditions
  if (!conditionsAreConfigured(conditions) && !party.purpose) {
    return 'フィールド条件未設定'
  }
  const parts = [
    formatPartyPurpose(party.purpose),
    conditions.fieldName ?? 'フィールド未設定',
    conditions.mode ? FIELD_MODE_LABELS[conditions.mode] : 'モード未設定',
  ]
  return parts.join(' / ')
}
