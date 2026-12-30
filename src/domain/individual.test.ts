import { describe, expect, it } from 'vitest'
import {
  createEmptyDraft,
  createIndividual,
  migrateIndividual,
  migrateSubskillSlots,
  normalizeIndividual,
  SubskillMigrationError,
} from './individual.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual } from './types.ts'

function legacyIndividual(overrides: Partial<Individual> = {}): Individual {
  return {
    id: 'legacy-1',
    species: 'ピカチュウ',
    form: null,
    nickname: 'きゅう',
    level: 80,
    sp: 100,
    type: 'でんき',
    specialty: 'きのみ',
    nature: 'ようき',
    ingredients: [
      { name: 'とくせんリンゴ', count: 1 },
      { name: null, count: null },
      { name: null, count: null },
    ],
    mainSkill: 'でんきショック',
    mainSkillLevel: 1,
    subskills: [
      { unlockLevel: 10, name: 'おてつだいボーナス' },
      { unlockLevel: 25, name: null },
      { unlockLevel: 50, name: 'きのみの数S' },
      { unlockLevel: 75, name: '睡眠EXPボーナス' },
      { unlockLevel: 100, name: 'スキルレベルアップM' },
    ],
    ...overrides,
  }
}

describe('subskill unlock levels', () => {
  it('uses 10, 25, 50, 70, and 80 as the shared unlock levels', () => {
    expect([...SUBSKILL_UNLOCK_LEVELS]).toEqual([10, 25, 50, 70, 80])
    expect(createEmptyDraft().subskills.map((slot) => slot.unlockLevel)).toEqual([
      10, 25, 50, 70, 80,
    ])
  })

  it('maps legacy 75 and 100 slots to 70 and 80 before normalization and keeps names', () => {
    const migrated = migrateIndividual(legacyIndividual())
    expect(migrated.subskills).toEqual([
      { unlockLevel: 10, name: 'おてつだいボーナス' },
      { unlockLevel: 25, name: null },
      { unlockLevel: 50, name: 'きのみの数S' },
      { unlockLevel: 70, name: '睡眠EXPボーナス' },
      { unlockLevel: 80, name: 'スキルレベルアップM' },
    ])

    const normalized = normalizeIndividual(legacyIndividual())
    expect(normalized.id).toBe('legacy-1')
    expect(normalized.nickname).toBe('きゅう')
    expect(normalized.subskills.map((slot) => slot.unlockLevel)).toEqual([10, 25, 50, 70, 80])
    expect(normalized.subskills.map((slot) => slot.name)).toEqual([
      'おてつだいボーナス',
      null,
      'きのみの数S',
      '睡眠EXPボーナス',
      'スキルレベルアップM',
    ])
  })

  it('is idempotent when applied to already migrated slots', () => {
    const once = migrateSubskillSlots(legacyIndividual().subskills)
    const twice = migrateSubskillSlots(once)
    expect(twice).toEqual(once)
    expect(normalizeIndividual(normalizeIndividual(legacyIndividual()))).toEqual(
      normalizeIndividual(legacyIndividual()),
    )
  })

  it('does not drop a name when old and new slots disagree', () => {
    expect(() =>
      migrateSubskillSlots([
        { unlockLevel: 10, name: null },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 75, name: '睡眠EXPボーナス' },
        { unlockLevel: 70, name: 'おてつだいボーナス' },
      ]),
    ).toThrow(SubskillMigrationError)
    expect(() =>
      migrateSubskillSlots([
        { unlockLevel: 10, name: null },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 75, name: '睡眠EXPボーナス' },
        { unlockLevel: 70, name: 'おてつだいボーナス' },
      ]),
    ).toThrow('サブスキルLv70の旧データと新データの名前が一致しません。')
  })

  it('keeps a filled name when the matching old or new slot is empty', () => {
    expect(
      migrateSubskillSlots([
        { unlockLevel: 75, name: '睡眠EXPボーナス' },
        { unlockLevel: 70, name: null },
      ]),
    ).toEqual([{ unlockLevel: 70, name: '睡眠EXPボーナス' }])
    expect(
      migrateSubskillSlots([
        { unlockLevel: 100, name: null },
        { unlockLevel: 80, name: 'スキルレベルアップM' },
      ]),
    ).toEqual([{ unlockLevel: 80, name: 'スキルレベルアップM' }])
  })

  it('keeps current 70 and 80 data unchanged through normalize', () => {
    const current = createIndividual(
      {
        ...createEmptyDraft(),
        nickname: 'げんこう',
        subskills: [
          { unlockLevel: 10, name: 'おてつだいボーナス' },
          { unlockLevel: 25, name: null },
          { unlockLevel: 50, name: null },
          { unlockLevel: 70, name: '睡眠EXPボーナス' },
          { unlockLevel: 80, name: null },
        ],
      },
      'current-1',
    )

    expect(normalizeIndividual(current)).toEqual(current)
    expect(current.subskills.map((slot) => slot.unlockLevel)).toEqual([10, 25, 50, 70, 80])
  })
})
