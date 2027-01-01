import { describe, expect, it } from 'vitest'
import { createEmptyDraft, createIndividual } from './individual.ts'
import { createParty } from './party.ts'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  BackupError,
  collectForbiddenExportKeys,
  createBackupDocument,
  parseBackupText,
  serializeBackup,
} from './backup.ts'

function sampleIndividual(overrides: Partial<ReturnType<typeof createIndividual>> = {}) {
  return createIndividual(
    {
      ...createEmptyDraft(),
      species: 'ピカチュウ',
      nickname: 'いち',
      ...overrides,
    },
    overrides.id,
  )
}

describe('backup format', () => {
  it('keeps the original nature and mint use, defaults missing flags to false and rejects invalid flags', () => {
    const used = sampleIndividual({ nature: 'ひかえめ', mintUsed: true })
    const backup = createBackupDocument([used], [])
    expect(parseBackupText(serializeBackup(backup)).individuals).toEqual([used])
    const restore = (mintUsed: unknown) => parseBackupText(JSON.stringify({
      ...backup, individuals: [{ ...used, mintUsed }],
    }))
    expect(restore(undefined).individuals).toEqual([{ ...used, mintUsed: false }])
    expect(() => restore('false')).toThrow(BackupError)
    expect(() => restore(null)).toThrow(BackupError)
  })

  it('serializes individuals, parties, slot order, version, and exportedAt as UTF-8 JSON', () => {
    const first = sampleIndividual({ id: 'ind-1', nickname: 'いち' })
    const second = sampleIndividual({ id: 'ind-2', nickname: 'に', level: 20 })
    const party = createParty('朝の編成', [first.id, null, second.id, null, null], 'party-1')
    const document = createBackupDocument([first, second], [party], '2026-12-30T06:00:00.000Z')
    const json = serializeBackup(document)
    const parsed = JSON.parse(json) as Record<string, unknown>

    expect(parsed.format).toBe(BACKUP_FORMAT)
    expect(parsed.version).toBe(BACKUP_VERSION)
    expect(parsed.exportedAt).toBe('2026-12-30T06:00:00.000Z')
    expect(json).toContain('ピカチュウ')
    expect(json).toContain('朝の編成')
    expect(parsed.individuals).toHaveLength(2)
    expect((parsed.parties as Array<{ slots: unknown[] }>)[0]?.slots).toEqual([
      'ind-1',
      null,
      'ind-2',
      null,
      null,
    ])
    expect(collectForbiddenExportKeys(parsed).size).toBe(0)
    expect(json).not.toMatch(/ocr|rawText|imageData|screenshot/i)
  })

  it('round-trips Japanese names, same-species individuals, empty slots, and shared references', () => {
    const first = sampleIndividual({ id: 'pika-a', nickname: 'あさ' })
    const second = sampleIndividual({ id: 'pika-b', nickname: 'よる', level: 18 })
    const main = createParty('本編成', [first.id, second.id, null, null, null], 'party-main')
    const alt = createParty('別案', [first.id, null, second.id, null, null], 'party-alt')
    const restored = parseBackupText(
      serializeBackup(createBackupDocument([first, second], [main, alt], '2026-12-30T06:00:00.000Z')),
    )

    expect(restored.individuals.map((individual) => individual.nickname)).toEqual(['あさ', 'よる'])
    expect(restored.individuals.every((individual) => individual.species === 'ピカチュウ')).toBe(true)
    expect(restored.parties[0]?.slots).toEqual(['pika-a', 'pika-b', null, null, null])
    expect(restored.parties[1]?.slots[0]).toBe('pika-a')
    expect(restored.parties[1]?.slots[2]).toBe('pika-b')
  })

  it('rejects broken JSON, unknown format, unsupported version, duplicate IDs, and dangling references', () => {
    expect(() => parseBackupText('{')).toThrow(BackupError)
    expect(() => parseBackupText('{')).toThrow('JSONとして読めません。')
    expect(() => parseBackupText('[]')).toThrow('バックアップの形式が不正です。')
    expect(() =>
      parseBackupText(
        JSON.stringify({
          format: 'other',
          version: 1,
          exportedAt: '2026-12-30T06:00:00.000Z',
          individuals: [],
          parties: [],
        }),
      ),
    ).toThrow('このファイルはバックアップ形式ではありません。')
    expect(() =>
      parseBackupText(
        JSON.stringify({
          format: BACKUP_FORMAT,
          version: 99,
          exportedAt: '2026-12-30T06:00:00.000Z',
          individuals: [],
          parties: [],
        }),
      ),
    ).toThrow('このアプリより新しいバックアップです')

    const first = sampleIndividual({ id: 'dup' })
    const copy = sampleIndividual({ id: 'dup', nickname: 'に' })
    expect(() => createBackupDocument([first, copy], [])).toThrow('個体IDが重複しています。')

    const party = createParty('欠け', ['missing', null, null, null, null], 'party-missing')
    expect(() => createBackupDocument([first], [party])).toThrow(
      '編成が存在しない個体を参照しています。',
    )
  })

  it('strips unknown fields such as images and OCR text on parse', () => {
    const individual = sampleIndividual({ id: 'keep-1' })
    const restored = parseBackupText(
      JSON.stringify({
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exportedAt: '2026-12-30T06:00:00.000Z',
        individuals: [{ ...individual, image: 'nope', ocrRawText: 'よみとり' }],
        parties: [],
        screenshot: 'nope',
      }),
    )

    expect(restored.individuals[0]).toEqual(individual)
    expect(collectForbiddenExportKeys(restored).size).toBe(0)
    expect(JSON.stringify(restored)).not.toContain('よみとり')
  })

  it('migrates legacy 75 and 100 backup slots to 70 and 80 without dropping names or references', () => {
    const legacy = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: '2026-12-30T06:00:00.000Z',
      individuals: [
        {
          id: 'legacy-1',
          species: 'ピカチュウ',
          form: null,
          nickname: 'きゅう',
          level: 80,
          sp: null,
          type: 'でんき',
          specialty: 'きのみ',
          nature: null,
          ingredients: [
            { name: 'とくせんリンゴ', count: 1 },
            { name: null, count: null },
            { name: null, count: null },
          ],
          mainSkill: null,
          mainSkillLevel: null,
          subskills: [
            { unlockLevel: 10, name: 'おてつだいボーナス' },
            { unlockLevel: 25, name: null },
            { unlockLevel: 50, name: null },
            { unlockLevel: 75, name: '睡眠EXPボーナス' },
            { unlockLevel: 100, name: 'スキルレベルアップM' },
          ],
        },
      ],
      parties: [
        {
          id: 'party-legacy',
          name: '旧編成',
          slots: ['legacy-1', null, null, null, null],
        },
      ],
    }

    const restored = parseBackupText(JSON.stringify(legacy))
    expect(restored.individuals[0]?.id).toBe('legacy-1')
    expect(restored.individuals[0]?.nickname).toBe('きゅう')
    expect(restored.individuals[0]?.subskills).toEqual([
      { unlockLevel: 10, name: 'おてつだいボーナス' },
      { unlockLevel: 25, name: null },
      { unlockLevel: 50, name: null },
      { unlockLevel: 70, name: '睡眠EXPボーナス' },
      { unlockLevel: 80, name: 'スキルレベルアップM' },
    ])
    expect(restored.parties[0]?.slots).toEqual(['legacy-1', null, null, null, null])

    const again = parseBackupText(serializeBackup(restored))
    expect(again.individuals[0]?.subskills).toEqual(restored.individuals[0]?.subskills)
    expect(again.parties[0]?.slots).toEqual(['legacy-1', null, null, null, null])
  })

  it('rejects a backup when legacy and current subskill names conflict', () => {
    expect(() =>
      parseBackupText(
        JSON.stringify({
          format: BACKUP_FORMAT,
          version: BACKUP_VERSION,
          exportedAt: '2026-12-30T06:00:00.000Z',
          individuals: [
            {
              id: 'conflict-1',
              species: 'ピカチュウ',
              form: null,
              nickname: 'こん',
              level: 70,
              sp: null,
              type: null,
              specialty: null,
              nature: null,
              ingredients: [
                { name: null, count: null },
                { name: null, count: null },
                { name: null, count: null },
              ],
              mainSkill: null,
              mainSkillLevel: null,
              subskills: [
                { unlockLevel: 10, name: null },
                { unlockLevel: 25, name: null },
                { unlockLevel: 50, name: null },
                { unlockLevel: 75, name: '睡眠EXPボーナス' },
                { unlockLevel: 70, name: 'おてつだいボーナス' },
              ],
            },
          ],
          parties: [],
        }),
      ),
    ).toThrow('旧データと新データの名前が一致しません。')
  })
})
