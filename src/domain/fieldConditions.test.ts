import { describe, expect, it } from 'vitest'
import { evaluatePartyMember, evaluatedAsIndividual } from './evaluation.ts'
import { DEFAULT_EVALUATION_SETTINGS } from './evaluationSettings.ts'
import {
  applyFieldMode,
  applyFieldName,
  emptyFieldConditions,
  favoriteSlotsForMode,
  matchPartyFieldConditions,
  normalizeFieldConditions,
} from './fieldConditions.ts'
import { createEmptyDraft, createIndividual } from './individual.ts'
import { cloneParty, createParty, normalizeParty } from './party.ts'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  createBackupDocument,
  parseBackupText,
  serializeBackup,
} from './backup.ts'

function member(
  overrides: Partial<ReturnType<typeof createEmptyDraft>> & { id?: string } = {},
) {
  const { id, ...draft } = overrides
  return createIndividual({ ...createEmptyDraft(), ...draft }, id)
}

describe('field conditions', () => {
  it.each([
    ['シアンの砂浜', ['オレンのみ', 'みず'], ['モモンのみ', 'フェアリー'], ['シーヤのみ', 'ひこう']],
    ['トープ洞窟', ['ヒメリのみ', 'ほのお'], ['フィラのみ', 'じめん'], ['オボンのみ', 'いわ']],
    ['ウノハナ雪原', ['チーゴのみ', 'こおり'], ['キーのみ', 'ノーマル'], ['ウイのみ', 'あく']],
    ['ラピスラズリ湖畔', ['ドリのみ', 'くさ'], ['マゴのみ', 'エスパー'], ['クラボのみ', 'かくとう']],
    ['ゴールド旧発電所', ['ウブのみ', 'でんき'], ['ブリーのみ', 'ゴースト'], ['ベリブのみ', 'はがね']],
    ['アンバー渓谷', ['カゴのみ', 'どく'], ['ラムのみ', 'むし'], ['ヤチェのみ', 'ドラゴン']],
  ] as const)('fills normal favorites and their types on selecting %s', (fieldName, ...pairs) => {
    const conditions = applyFieldName(emptyFieldConditions(), fieldName)
    expect(conditions.mode).toBe('normal')
    expect(conditions.fieldName).toBe(fieldName)
    expect(conditions.favoriteBerries).toEqual(
      pairs.map(([berryName, mappedType]) => ({ role: 'favorite', berryName, mappedType })),
    )
  })

  it('replaces fixed pairs and removes them when switching to random favorites or clearing the field', () => {
    const empty = emptyFieldConditions()
    expect(applyFieldName(empty, 'ワカクサ本島')).toEqual({ ...empty, fieldName: 'ワカクサ本島' })
    const normal = applyFieldMode(empty, 'normal')
    const beach = applyFieldName(normal, 'シアンの砂浜')
    const cave = applyFieldName(beach, 'トープ洞窟')
    expect(cave).toEqual(applyFieldName(empty, 'トープ洞窟'))
    expect(applyFieldName(cave, 'ワカクサ本島')).toEqual({ ...normal, fieldName: 'ワカクサ本島' })
    expect(applyFieldName(cave, null)).toEqual(normal)
    expect(applyFieldMode(beach, null).favoriteBerries).toEqual([])

    const ex = applyFieldMode(beach, 'ex')
    expect(ex.favoriteBerries).toEqual(favoriteSlotsForMode('ex'))
    expect(applyFieldName(applyFieldMode(empty, 'ex'), 'シアンの砂浜')).toEqual(ex)
    expect(applyFieldMode(ex, 'normal')).toEqual(beach)
  })

  it('keeps manual favorites without a mode when selecting a random field', () => {
    const conditions = normalizeFieldConditions({
      favoriteBerries: [{ role: 'favorite', berryName: 'ドリのみ', mappedType: 'くさ' }],
    })
    expect(applyFieldName(conditions, 'ワカクサ本島')).toEqual({ ...conditions, fieldName: 'ワカクサ本島' })
  })

  it('preserves saved overrides and manual mappings when leaving a fixed field', () => {
    const beach = applyFieldName(emptyFieldConditions(), 'シアンの砂浜')
    beach.favoriteBerries[1] = { role: 'favorite', berryName: 'ウブのみ', mappedType: 'でんき' }
    beach.typeBerryMappings.push({ type: 'くさ', berryName: 'ドリのみ' })
    const restored = normalizeFieldConditions(beach)
    expect(restored).toEqual(beach)
    const ex = applyFieldMode(restored, 'ex')
    expect(ex.favoriteBerries).toEqual([
      { role: 'main', berryName: null, mappedType: null },
      { role: 'sub', berryName: 'ウブのみ', mappedType: 'でんき' },
      { role: 'sub', berryName: null, mappedType: null },
    ])
    expect(ex.typeBerryMappings).toEqual(beach.typeBerryMappings)
    expect(restored).toEqual(beach)
  })

  it('loads old parties without field conditions', () => {
    const party = normalizeParty({
      id: 'legacy-party',
      name: '旧編成',
      slots: [null, null, null, null, null],
    })
    expect(party.purpose).toBeNull()
    expect(party.fieldConditions).toEqual({
      fieldName: null,
      mode: null,
      favoriteBerries: [],
      typeBerryMappings: [],
    })
    const match = matchPartyFieldConditions(party, new Map())
    expect(match.configured).toBe(false)
    expect(match.summaryLines).toContain('フィールド条件は未設定です。')
  })

  it('matches, mismatches, and unknown slots for EX main and sub conditions', () => {
    const mew = member({ id: 'mew', species: 'ミュウ', nickname: 'みゅう', type: 'エスパー' })
    const dark = member({ id: 'dark', species: 'ブラッキー', nickname: 'あく', type: 'あく' })
    const water = member({ id: 'water', species: 'シャワーズ', nickname: 'みず', type: 'みず' })
    const unknown = member({ id: 'unknown', species: 'メタモン', nickname: 'へんしん', type: null })
    const fire = member({ id: 'fire', species: 'ブースター', nickname: 'ほのお', type: 'ほのお' })
    const party = normalizeParty({
      ...createParty('EX案', [mew.id, dark.id, water.id, unknown.id, fire.id], 'party-ex'),
      purpose: 'mission',
      fieldConditions: {
        fieldName: 'シアンの砂浜',
        mode: 'ex',
        favoriteBerries: [
          { role: 'main', berryName: 'メインのみ', mappedType: 'エスパー' },
          { role: 'sub', berryName: 'サブのみ1', mappedType: 'あく' },
          { role: 'sub', berryName: 'サブのみ2', mappedType: 'みず' },
        ],
        typeBerryMappings: [],
      },
    })

    const match = matchPartyFieldConditions(
      party,
      new Map([mew, dark, water, unknown, fire].map((individual) => [individual.id, individual])),
    )

    expect(match.slots[0]?.text).toContain('一致（メイン')
    expect(match.slots[1]?.text).toContain('一致（サブ')
    expect(match.slots[2]?.text).toContain('一致（サブ')
    expect(match.slots[3]?.status).toBe('unknown')
    expect(match.slots[4]?.status).toBe('mismatch')
    expect(match.mainMatchCount).toBe(1)
    expect(match.subMatchCount).toBe(2)
    expect(match.uncovered.every((item) => item.status === 'covered')).toBe(true)
  })

  it('uses manual type-berry mapping and leaves unmapped berries unknown', () => {
    const water = member({ id: 'water', species: 'シャワーズ', nickname: 'みず', type: 'みず' })
    const fire = member({ id: 'fire', species: 'ブースター', nickname: 'ほのお', type: 'ほのお' })
    const mapped = normalizeParty({
      ...createParty('補足あり', [water.id, fire.id, null, null, null], 'party-mapped'),
      fieldConditions: {
        fieldName: 'ワカクサ本島',
        mode: 'normal',
        favoriteBerries: [
          { role: 'favorite', berryName: 'オレンのみ', mappedType: null },
          { role: 'favorite', berryName: null, mappedType: null },
          { role: 'favorite', berryName: null, mappedType: null },
        ],
        typeBerryMappings: [{ type: 'みず', berryName: 'オレンのみ' }],
      },
    })
    const unmapped = normalizeParty({
      ...mapped,
      fieldConditions: {
        ...mapped.fieldConditions,
        typeBerryMappings: [],
      },
    })
    const individuals = new Map([water, fire].map((individual) => [individual.id, individual]))

    const mappedMatch = matchPartyFieldConditions(mapped, individuals)
    expect(mappedMatch.slots[0]?.status).toBe('match')
    expect(mappedMatch.slots[1]?.status).toBe('unknown')

    const unmappedMatch = matchPartyFieldConditions(unmapped, individuals)
    expect(unmappedMatch.slots[0]?.status).toBe('unknown')
    expect(unmappedMatch.slots[1]?.status).toBe('unknown')
  })

  it('follows type changes after evolution and keeps alternative parties independent', () => {
    const eevee = member({
      id: 'eevee',
      species: 'イーブイ',
      nickname: 'ぶい',
      type: 'ノーマル',
      level: 20,
    })
    const current = evaluatePartyMember(eevee, { ...DEFAULT_EVALUATION_SETTINGS, partyMode: 'current' })
    const trained = evaluatePartyMember(eevee, {
      ...DEFAULT_EVALUATION_SETTINGS,
      partyMode: 'trained',
      evolutionByIndividualId: { eevee: '0197' },
    })
    expect(current.type).toBe('ノーマル')
    expect(trained.type).toBe('あく')

    const mission = normalizeParty({
      ...createParty('ミッション用', [eevee.id, null, null, null, null], 'party-mission'),
      purpose: 'mission',
      fieldConditions: applyFieldMode(
        {
          fieldName: 'ワカクサ本島',
          mode: null,
          favoriteBerries: [],
          typeBerryMappings: [],
        },
        'ex',
      ),
    })
    mission.fieldConditions.favoriteBerries = [
      { role: 'main', berryName: null, mappedType: 'あく' },
      { role: 'sub', berryName: null, mappedType: 'みず' },
      { role: 'sub', berryName: null, mappedType: 'エスパー' },
    ]

    const currentMatch = matchPartyFieldConditions(
      mission,
      new Map([[eevee.id, evaluatedAsIndividual(eevee, current)]]),
    )
    const trainedMatch = matchPartyFieldConditions(
      mission,
      new Map([[eevee.id, evaluatedAsIndividual(eevee, trained)]]),
    )
    expect(currentMatch.slots[0]?.status).toBe('mismatch')
    expect(trainedMatch.slots[0]?.status).toBe('match')

    const after = cloneParty(mission, {
      id: 'party-after',
      name: '達成後',
      purpose: 'after-mission',
    })
    after.fieldConditions.favoriteBerries[0] = { role: 'main', berryName: null, mappedType: 'エスパー' }
    expect(mission.purpose).toBe('mission')
    expect(mission.fieldConditions.favoriteBerries[0]?.mappedType).toBe('あく')
    expect(after.purpose).toBe('after-mission')
    expect(after.fieldConditions.favoriteBerries[0]?.mappedType).toBe('エスパー')
  })

  it('round-trips field conditions and still reads backups without them', () => {
    const individual = member({ id: 'ind-1', species: 'ミュウ', nickname: 'みゅう', type: 'エスパー' })
    const party = normalizeParty({
      ...createParty('条件付き', [individual.id, null, null, null, null], 'party-1'),
      purpose: 'after-mission',
      fieldConditions: {
        fieldName: 'ワカクサ本島',
        mode: 'normal',
        favoriteBerries: [
          { role: 'favorite', berryName: null, mappedType: 'みず' },
          { role: 'favorite', berryName: null, mappedType: 'あく' },
          { role: 'favorite', berryName: null, mappedType: 'エスパー' },
        ],
        typeBerryMappings: [{ type: 'みず', berryName: 'オレンのみ' }],
      },
    })
    const restored = parseBackupText(
      serializeBackup(createBackupDocument([individual], [party], '2026-12-30T06:00:00.000Z')),
    )
    expect(restored.parties[0]?.purpose).toBe('after-mission')
    expect(restored.parties[0]?.fieldConditions.fieldName).toBe('ワカクサ本島')
    expect(restored.parties[0]?.fieldConditions.favoriteBerries[2]?.mappedType).toBe('エスパー')

    const legacy = parseBackupText(
      JSON.stringify({
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exportedAt: '2026-12-30T06:00:00.000Z',
        individuals: [individual],
        parties: [{ id: 'legacy', name: '旧編成', slots: [individual.id, null, null, null, null] }],
      }),
    )
    expect(legacy.parties[0]?.fieldConditions.mode).toBeNull()
    expect(legacy.parties[0]?.purpose).toBeNull()
  })

  it('normalizes incomplete EX favorites without blocking unknown values', () => {
    const conditions = normalizeFieldConditions({
      fieldName: '未知の島',
      mode: 'ex',
      favoriteBerries: [{ role: 'main', berryName: 'なにかのきのみ', mappedType: null }],
      typeBerryMappings: [{ type: '', berryName: '無視' }],
    })
    expect(conditions.fieldName).toBe('未知の島')
    expect(conditions.favoriteBerries).toHaveLength(3)
    expect(conditions.favoriteBerries[0]).toEqual({
      role: 'main',
      berryName: 'なにかのきのみ',
      mappedType: null,
    })
    expect(conditions.favoriteBerries[1]).toEqual({ role: 'sub', berryName: null, mappedType: null })
    expect(conditions.favoriteBerries[2]).toEqual({ role: 'sub', berryName: null, mappedType: null })
    expect(conditions.typeBerryMappings).toEqual([])
  })

  it('keeps unspecified EX sub favorites unknown instead of mismatching or claiming full coverage', () => {
    const water = member({ id: 'water', species: 'シャワーズ', nickname: 'みず', type: 'みず' })
    const fire = member({ id: 'fire', species: 'ブースター', nickname: 'ほのお', type: 'ほのお' })
    const party = normalizeParty({
      ...createParty('メインのみ', [water.id, fire.id, null, null, null], 'party-partial-ex'),
      fieldConditions: {
        fieldName: 'ワカクサ本島',
        mode: 'ex',
        favoriteBerries: [
          { role: 'main', berryName: null, mappedType: 'みず' },
          { role: 'sub', berryName: null, mappedType: null },
          { role: 'sub', berryName: null, mappedType: null },
        ],
        typeBerryMappings: [],
      },
    })
    const match = matchPartyFieldConditions(
      party,
      new Map([water, fire].map((individual) => [individual.id, individual])),
    )

    expect(match.slots[0]?.status).toBe('match')
    expect(match.slots[1]?.status).toBe('unknown')
    expect(match.slots[1]?.text).toContain('不明')
    expect(match.slots[1]?.status).not.toBe('mismatch')
    expect(match.summaryLines).not.toContain('カバーできていない条件: なし')
    expect(match.uncovered.filter((item) => item.role === 'sub').every((item) => item.status === 'unknown')).toBe(
      true,
    )
    expect(match.summaryLines.some((line) => line.includes('サブ: 未入力') && line.includes('不明'))).toBe(true)
  })

  it('keeps unspecified normal favorites unknown when only some favorites are entered', () => {
    const water = member({ id: 'water', species: 'シャワーズ', nickname: 'みず', type: 'みず' })
    const fire = member({ id: 'fire', species: 'ブースター', nickname: 'ほのお', type: 'ほのお' })
    const party = normalizeParty({
      ...createParty('一部だけ', [water.id, fire.id, null, null, null], 'party-partial-normal'),
      fieldConditions: {
        fieldName: 'ワカクサ本島',
        mode: 'normal',
        favoriteBerries: [
          { role: 'favorite', berryName: null, mappedType: 'みず' },
          { role: 'favorite', berryName: null, mappedType: null },
          { role: 'favorite', berryName: null, mappedType: null },
        ],
        typeBerryMappings: [],
      },
    })
    const match = matchPartyFieldConditions(
      party,
      new Map([water, fire].map((individual) => [individual.id, individual])),
    )

    expect(match.slots[0]?.status).toBe('match')
    expect(match.slots[1]?.status).toBe('unknown')
    expect(match.summaryLines).not.toContain('カバーできていない条件: なし')
    expect(
      match.uncovered.filter((item) => !item.mappedType && !item.berryName).every((item) => item.status === 'unknown'),
    ).toBe(true)
  })
})
