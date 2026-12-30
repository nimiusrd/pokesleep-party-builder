import { describe, expect, it } from 'vitest'
import { createEmptyDraft, createIndividual } from './individual.ts'
import {
  alternativePartyName,
  clearSlot,
  createParty,
  duplicatePartyName,
  hasDuplicateSlots,
  moveSlot,
  placeIndividual,
} from './party.ts'
import {
  candidateSubskills,
  formatUnlockedSubskills,
  summarizeParty,
  unlockedSubskills,
} from './partySummary.ts'
import { filterRoster } from './rosterFilter.ts'

function sample(overrides: Partial<ReturnType<typeof createEmptyDraft>> & { id?: string } = {}) {
  const { id, ...draft } = overrides
  return createIndividual({ ...createEmptyDraft(), ...draft }, id)
}

describe('party slot operations', () => {
  it('places, replaces, reorders, and clears slots without duplicating an individual', () => {
    let slots = placeIndividual([null, null, null, null, null], 0, 'a')
    slots = placeIndividual(slots, 1, 'b')
    slots = placeIndividual(slots, 0, 'c')
    expect(slots).toEqual(['c', 'b', null, null, null])

    slots = moveSlot(slots, 0, 1)
    expect(slots).toEqual(['b', 'c', null, null, null])

    slots = clearSlot(slots, 1)
    expect(slots).toEqual(['b', null, null, null, null])

    expect(() => placeIndividual(slots, 2, 'b')).toThrow('同じ個体は複数の枠に置けません。')
    expect(hasDuplicateSlots(['a', 'b', 'a', null, null])).toBe(true)
  })

  it('builds alternative and duplicate names', () => {
    expect(alternativePartyName('朝')).toBe('朝 別案')
    expect(duplicatePartyName('朝')).toBe('朝 の複製')
  })
})

describe('roster filter and party summary', () => {
  it('filters by name, type, and specialty and distinguishes same-species individuals', () => {
    const first = sample({
      species: 'ピカチュウ',
      nickname: 'いち',
      type: 'でんき',
      specialty: 'きのみ',
      level: 12,
    })
    const second = sample({
      species: 'ピカチュウ',
      nickname: 'に',
      type: 'でんき',
      specialty: '食材',
      level: 30,
    })
    const other = sample({
      species: 'フシギダネ',
      nickname: 'たね',
      type: 'くさ',
      specialty: 'きのみ',
    })

    expect(filterRoster([first, second, other], { name: 'ピカ', type: '', specialty: '' })).toHaveLength(2)
    expect(filterRoster([first, second, other], { name: '', type: 'でんき', specialty: 'きのみ' })).toEqual([
      first,
    ])
    expect(filterRoster([first, second, other], { name: 'に', type: '', specialty: '' })).toEqual([second])
  })

  it('counts types, ingredients, and unlocked helping bonus', () => {
    const first = sample({
      species: 'ピカチュウ',
      type: 'でんき',
      level: 25,
      ingredients: [
        { name: 'とくせんリンゴ', count: 2 },
        { name: 'あったかジンジャー', count: 3 },
        { name: null, count: null },
      ],
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: 'きのみの数S' },
        { unlockLevel: 50, name: 'おてつだいボーナス' },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })
    const second = sample({
      species: 'フシギダネ',
      type: 'くさ',
      level: 10,
      ingredients: [
        { name: 'とくせんリンゴ', count: 1 },
        { name: null, count: null },
        { name: null, count: null },
      ],
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })

    expect(unlockedSubskills(first).map((slot) => slot.name)).toEqual(['おてつだいボーナス', 'きのみの数S'])

    const party = createParty('比較', [first.id, second.id, null, null, null])
    const summary = summarizeParty(
      party,
      new Map([
        [first.id, first],
        [second.id, second],
      ]),
    )

    expect(summary.types).toEqual([
      { name: 'くさ', count: 1 },
      { name: 'でんき', count: 1 },
    ])
    expect(summary.ingredients).toEqual([
      { name: 'あったかジンジャー', count: 3 },
      { name: 'とくせんリンゴ', count: 3 },
    ])
    expect(summary.helpingBonusCount).toBe(2)
    expect(summary.helpingBonusUnknownCount).toBe(0)
    expect(summary.ingredientsUnknown).toEqual([])
    expect(summary.emptyCount).toBe(3)
  })

  it('keeps unknown ingredient quantities out of confirmed totals', () => {
    const known = sample({
      species: 'ピカチュウ',
      ingredients: [
        { name: 'とくせんリンゴ', count: 1 },
        { name: null, count: null },
        { name: null, count: null },
      ],
    })
    const unknown = sample({
      species: 'フシギダネ',
      ingredients: [
        { name: 'とくせんリンゴ', count: null },
        { name: 'あじわいキノコ', count: null },
        { name: null, count: null },
      ],
    })

    const summary = summarizeParty(
      createParty('数量不明', [known.id, unknown.id, null, null, null]),
      new Map([
        [known.id, known],
        [unknown.id, unknown],
      ]),
    )

    expect(summary.ingredients).toEqual([{ name: 'とくせんリンゴ', count: 1 }])
    expect(summary.ingredientsUnknown).toEqual([
      { name: 'あじわいキノコ', count: 1 },
      { name: 'とくせんリンゴ', count: 1 },
    ])
  })

  it('excludes unknown-level helping bonus from the confirmed unlocked count', () => {
    const unknown = sample({
      species: 'カビゴン',
      nickname: 'かび',
      type: 'ノーマル',
      level: null,
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 80, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
      ],
    })
    const confirmed = sample({
      species: 'ピカチュウ',
      level: 10,
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })

    expect(unlockedSubskills(unknown)).toEqual([])
    expect(candidateSubskills(unknown).map((slot) => slot.unlockLevel)).toEqual([10, 80])
    expect(formatUnlockedSubskills(unknown)).toContain('解放不明')

    const summary = summarizeParty(
      createParty('不明Lv', [unknown.id, confirmed.id, null, null, null]),
      new Map([
        [unknown.id, unknown],
        [confirmed.id, confirmed],
      ]),
    )
    expect(summary.helpingBonusCount).toBe(1)
    expect(summary.helpingBonusUnknownCount).toBe(2)
  })

  it('unlocks the fourth and fifth slots at Lv.70 and Lv.80 and treats unknown level separately', () => {
    const slots = [
      { unlockLevel: 10, name: 'おてつだいボーナス' },
      { unlockLevel: 25, name: null },
      { unlockLevel: 50, name: null },
      { unlockLevel: 70, name: 'おてつだいボーナス' },
      { unlockLevel: 80, name: 'おてつだいボーナス' },
    ]
    const at = (level: number | null, id: string) =>
      sample({
        id,
        species: 'ピカチュウ',
        nickname: id,
        level,
        subskills: slots,
      })

    expect(unlockedSubskills(at(69, 'lv69')).map((slot) => slot.unlockLevel)).toEqual([10])
    expect(unlockedSubskills(at(70, 'lv70')).map((slot) => slot.unlockLevel)).toEqual([10, 70])
    expect(unlockedSubskills(at(79, 'lv79')).map((slot) => slot.unlockLevel)).toEqual([10, 70])
    expect(unlockedSubskills(at(80, 'lv80')).map((slot) => slot.unlockLevel)).toEqual([10, 70, 80])
    expect(unlockedSubskills(at(null, 'lv-unknown'))).toEqual([])
    expect(candidateSubskills(at(null, 'lv-unknown-2')).map((slot) => slot.unlockLevel)).toEqual([
      10, 70, 80,
    ])

    const members = [at(69, 'lv69'), at(70, 'lv70'), at(79, 'lv79'), at(80, 'lv80'), at(null, 'unk')]
    const summary = summarizeParty(
      createParty('境界', [members[0]!.id, members[1]!.id, members[2]!.id, members[3]!.id, members[4]!.id]),
      new Map(members.map((individual) => [individual.id, individual])),
    )
    expect(summary.helpingBonusCount).toBe(1 + 2 + 2 + 3)
    expect(summary.helpingBonusUnknownCount).toBe(3)
  })
})
