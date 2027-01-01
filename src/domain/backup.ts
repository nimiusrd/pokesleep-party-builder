import {
  migrateSubskillSlots,
  normalizeIndividual,
  SubskillMigrationError,
} from './individual.ts'
import { hasDuplicateSlots, normalizeParty } from './party.ts'
import {
  INGREDIENT_SLOT_COUNT,
  PARTY_SLOT_COUNT,
  SCHEMA_VERSION,
  SUBSKILL_UNLOCK_LEVELS,
  type Individual,
  type IngredientSlot,
  type Party,
  type PartySlots,
  type SubskillSlot,
} from './types.ts'

export const BACKUP_FORMAT = 'pokesleep-party-builder'
export const BACKUP_VERSION = SCHEMA_VERSION

const FORBIDDEN_EXPORT_KEYS = new Set([
  'image',
  'images',
  'imageData',
  'screenshot',
  'ocr',
  'ocrText',
  'ocrRawText',
  'rawText',
  'raw',
])

export class BackupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BackupError'
  }
}

export type BackupDocument = {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  individuals: Individual[]
  parties: Party[]
}

export type BackupPreview = {
  exportedAt: string
  individualCount: number
  partyCount: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value))
}

function requireNonEmptyId(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BackupError(`${label}のIDが不正です。`)
  }
  return value
}

function parseIngredientSlot(value: unknown, index: number): IngredientSlot {
  if (!isRecord(value)) {
    throw new BackupError(`食材${index + 1}枠の形式が不正です。`)
  }
  if (!isNullableString(value.name) || !isNullableFiniteNumber(value.count)) {
    throw new BackupError(`食材${index + 1}枠の形式が不正です。`)
  }
  return { name: value.name, count: value.count }
}

function parseSubskillSlot(value: unknown, index: number): SubskillSlot {
  if (!isRecord(value)) {
    throw new BackupError(`サブスキル${index + 1}枠の形式が不正です。`)
  }
  if (typeof value.unlockLevel !== 'number' || !Number.isFinite(value.unlockLevel)) {
    throw new BackupError(`サブスキル${index + 1}枠の形式が不正です。`)
  }
  if (!isNullableString(value.name)) {
    throw new BackupError(`サブスキル${index + 1}枠の形式が不正です。`)
  }
  return { unlockLevel: value.unlockLevel, name: value.name }
}

function parseIndividual(value: unknown, index: number): Individual {
  if (!isRecord(value)) {
    throw new BackupError(`個体${index + 1}件目の形式が不正です。`)
  }

  const id = requireNonEmptyId(value.id, `個体${index + 1}件目`)
  const stringFields = ['species', 'form', 'nickname', 'type', 'specialty', 'nature', 'mainSkill'] as const
  for (const field of stringFields) {
    if (!isNullableString(value[field])) {
      throw new BackupError(`個体${index + 1}件目の形式が不正です。`)
    }
  }
  if (
    (value.mintUsed !== undefined && typeof value.mintUsed !== 'boolean') ||
    !isNullableFiniteNumber(value.level) ||
    !isNullableFiniteNumber(value.sp) ||
    !isNullableFiniteNumber(value.mainSkillLevel)
  ) {
    throw new BackupError(`個体${index + 1}件目の形式が不正です。`)
  }
  if (!Array.isArray(value.ingredients) || value.ingredients.length !== INGREDIENT_SLOT_COUNT) {
    throw new BackupError(`個体${index + 1}件目の食材枠が不正です。`)
  }
  if (!Array.isArray(value.subskills) || value.subskills.length !== SUBSKILL_UNLOCK_LEVELS.length) {
    throw new BackupError(`個体${index + 1}件目のサブスキル枠が不正です。`)
  }

  const ingredients = value.ingredients.map((slot, slotIndex) =>
    parseIngredientSlot(slot, slotIndex),
  ) as Individual['ingredients']
  const parsedSubskills = value.subskills.map((slot, slotIndex) => parseSubskillSlot(slot, slotIndex))
  let subskills
  try {
    subskills = migrateSubskillSlots(parsedSubskills)
  } catch (error) {
    if (error instanceof SubskillMigrationError) {
      throw new BackupError(`個体${index + 1}件目の${error.message}`)
    }
    throw error
  }
  const unlockLevels = subskills.map((slot) => slot.unlockLevel)
  if (
    subskills.length !== SUBSKILL_UNLOCK_LEVELS.length ||
    SUBSKILL_UNLOCK_LEVELS.some((level, slotIndex) => unlockLevels[slotIndex] !== level)
  ) {
    throw new BackupError(`個体${index + 1}件目のサブスキル解放Lvが不正です。`)
  }

  return normalizeIndividual({
    id,
    species: value.species as string | null,
    form: value.form as string | null,
    nickname: value.nickname as string | null,
    level: value.level as number | null,
    sp: value.sp as number | null,
    type: value.type as string | null,
    specialty: value.specialty as string | null,
    nature: value.nature as string | null,
    mintUsed: value.mintUsed,
    ingredients,
    mainSkill: value.mainSkill as string | null,
    mainSkillLevel: value.mainSkillLevel as number | null,
    subskills,
  })
}

function parsePartySlots(value: unknown, partyIndex: number): PartySlots {
  if (!Array.isArray(value) || value.length !== PARTY_SLOT_COUNT) {
    throw new BackupError(`編成${partyIndex + 1}件目の枠数が不正です。`)
  }

  const slots = value.map((slot, slotIndex) => {
    if (slot === null) {
      return null
    }
    if (typeof slot !== 'string' || slot.trim() === '') {
      throw new BackupError(`編成${partyIndex + 1}件目の${slotIndex + 1}枠が不正です。`)
    }
    return slot
  }) as PartySlots

  if (hasDuplicateSlots(slots)) {
    throw new BackupError(`編成${partyIndex + 1}件目に同じ個体が複数入っています。`)
  }

  return slots
}

function parseParty(value: unknown, index: number): Party {
  if (!isRecord(value)) {
    throw new BackupError(`編成${index + 1}件目の形式が不正です。`)
  }
  if (typeof value.name !== 'string') {
    throw new BackupError(`編成${index + 1}件目の形式が不正です。`)
  }

  return normalizeParty({
    id: requireNonEmptyId(value.id, `編成${index + 1}件目`),
    name: value.name,
    slots: parsePartySlots(value.slots, index),
    purpose: value.purpose as Party['purpose'] | undefined,
    fieldConditions: value.fieldConditions as Party['fieldConditions'] | undefined,
  })
}

function assertUniqueIds(ids: string[], duplicateMessage: string): void {
  const seen = new Set<string>()
  for (const id of ids) {
    if (seen.has(id)) {
      throw new BackupError(duplicateMessage)
    }
    seen.add(id)
  }
}

function assertPartyReferences(individuals: Individual[], parties: Party[]): void {
  const knownIds = new Set(individuals.map((individual) => individual.id))
  for (const party of parties) {
    for (const slot of party.slots) {
      if (slot && !knownIds.has(slot)) {
        throw new BackupError('編成が存在しない個体を参照しています。')
      }
    }
  }
}

export function collectForbiddenExportKeys(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectForbiddenExportKeys(item, found)
    }
    return found
  }
  if (!isRecord(value)) {
    return found
  }
  for (const [key, nested] of Object.entries(value)) {
    if (FORBIDDEN_EXPORT_KEYS.has(key)) {
      found.add(key)
    }
    collectForbiddenExportKeys(nested, found)
  }
  return found
}

export function createBackupDocument(
  individuals: Individual[],
  parties: Party[],
  exportedAt = new Date().toISOString(),
): BackupDocument {
  return parseBackupValue({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    individuals: individuals.map((individual) => normalizeIndividual(individual)),
    parties: parties.map((party) => normalizeParty(party)),
  })
}

export function serializeBackup(document: BackupDocument): string {
  const normalized = parseBackupValue(document)
  return `${JSON.stringify(normalized, null, 2)}\n`
}

export function parseBackupText(text: string): BackupDocument {
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  if (trimmed === '') {
    throw new BackupError('バックアップファイルが空です。')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed) as unknown
  } catch {
    throw new BackupError('JSONとして読めません。')
  }

  return parseBackupValue(parsed)
}

export function parseBackupValue(value: unknown): BackupDocument {
  if (!isRecord(value)) {
    throw new BackupError('バックアップの形式が不正です。')
  }
  if (value.format !== BACKUP_FORMAT) {
    throw new BackupError('このファイルはバックアップ形式ではありません。')
  }
  if (typeof value.version !== 'number' || !Number.isInteger(value.version)) {
    throw new BackupError('バックアップのバージョンが不正です。')
  }
  if (value.version > BACKUP_VERSION) {
    throw new BackupError(
      `このアプリより新しいバックアップです（ファイル: ${value.version} / 対応: ${BACKUP_VERSION}）。`,
    )
  }
  if (value.version !== BACKUP_VERSION) {
    throw new BackupError(`未対応のバックアップバージョンです（ファイル: ${value.version}）。`)
  }
  if (typeof value.exportedAt !== 'string' || value.exportedAt.trim() === '') {
    throw new BackupError('出力日時がありません。')
  }
  if (!Array.isArray(value.individuals) || !Array.isArray(value.parties)) {
    throw new BackupError('バックアップの形式が不正です。')
  }

  const individuals = value.individuals.map((individual, index) => parseIndividual(individual, index))
  const parties = value.parties.map((party, index) => parseParty(party, index))

  assertUniqueIds(
    individuals.map((individual) => individual.id),
    '個体IDが重複しています。',
  )
  assertUniqueIds(
    parties.map((party) => party.id),
    '編成IDが重複しています。',
  )
  assertPartyReferences(individuals, parties)

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: value.exportedAt,
    individuals,
    parties,
  }
}

export function backupPreview(document: BackupDocument): BackupPreview {
  return {
    exportedAt: document.exportedAt,
    individualCount: document.individuals.length,
    partyCount: document.parties.length,
  }
}

export function backupFileName(exportedAt: string): string {
  const stamp = exportedAt.replace(/[:.]/g, '-').replace(/Z$/, '')
  return `pokesleep-party-builder-backup-${stamp}.json`
}
