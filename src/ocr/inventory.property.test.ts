import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { inventoryAfterSkills, matchInventory, prioritizeInventoryMatches, type InventoryObservation, type InventoryVerdict } from './inventory.ts'
import { suggestSpeciesForms, type SpeciesEvidence } from './suggestSpecies.ts'

// 生成側は観測値を足し算で作る。製品側の補正表・解放判定には依存しない。
const levels = [10, 25, 50, 70, 80]
const ribbons = [0, 1, 3, 6, 8]
const names = ['きのみの数S', '最大所持数アップS', '最大所持数アップM', '最大所持数アップL']
const displayed = (base: number, level: number, grades: number[], ribbon: number) =>
  base + ribbon + grades.reduce((sum, grade, i) => sum + (levels[i] <= level ? 6 * grade : 0), 0)

const observation: InventoryObservation = { observedInventory: 19, level: 9, subskills: [], ribbonBonus: null }
const grade = fc.integer({ min: 0, max: 3 })

describe('maximum inventory correction', () => {
  it.each(levels)('only requires the skill starting at level %i', (unlock) => {
    const index = levels.indexOf(unlock)
    const subskills = levels.map(() => names[0])
    subskills[index] = names[1]
    for (const level of [unlock - 1, unlock, unlock + 1]) {
      const input = { ...observation, subskills, level, ribbonBonus: 0 }
      expect(matchInventory(19, input)).toBe(level < unlock ? 'match' : 'mismatch')
      expect(matchInventory(13, input)).toBe(level < unlock ? 'mismatch' : 'match')
      expect(matchInventory(19, { ...input, subskills: subskills.slice(0, index) }))
        .toBe(level < unlock ? 'match' : 'unknown')
    }
  })

  it('accepts every ribbon with combined skills and rejects an impossible difference', () => {
    for (const ribbon of ribbons) {
      const input = { level: 50, subskills: names.slice(1), observedInventory: 12 + 36 + ribbon }
      expect(matchInventory(12, { ...input, ribbonBonus: null })).toBe('match')
      expect(matchInventory(12, { ...input, ribbonBonus: ribbon })).toBe('match')
      expect(matchInventory(12, { ...input, ribbonBonus: ribbon === 0 ? 1 : 0 })).toBe('mismatch')
    }
    expect(matchInventory(12, observation)).toBe('mismatch')
    expect(matchInventory(19, observation)).toBe('match')
  })

  it('reserves unknown for missing or invalid inputs', () => {
    for (const base of [null, undefined, -1, 0, 1.5]) expect(matchInventory(base, observation)).toBe('unknown')
    for (const partial of [
      { level: null }, { level: 0 }, { observedInventory: null }, { observedInventory: -1 },
      { level: 25, subskills: [names[0], null] }, { level: 10, subskills: ['未確認'] }, { ribbonBonus: 7 },
    ]) expect(matchInventory(19, { ...observation, ...partial })).toBe('unknown')
  })

  it('uses lock bounds only when the level is missing and the bonus is unambiguous', () => {
    const input = {
      observedInventory: 36, level: null, ribbonBonus: null,
      subskills: [names[0], names[0], names[0], null, names[3]],
      locks: [null, null, null, true, null],
    }
    // Lv.70 が未解放なら、未読の4枠目も5枠目の所持数アップも加算されない。
    expect([10, 19, 28].map((base) => matchInventory(base, input))).toEqual(['mismatch', 'mismatch', 'match'])
    expect(matchInventory(28, { ...input, ribbonBonus: 6 })).toBe('mismatch')
    expect(inventoryAfterSkills({ ...input, locks: [null, null, null, true, false] })).toBeNull()
    expect(inventoryAfterSkills({ ...input, locks: [null, null, null, null, true] })).toBeNull()
    expect(inventoryAfterSkills({ ...input, locks: [], subskills: levels.map(() => names[0]) })).toBeNull()
    const active = { ...input, subskills: [names[1], names[0], names[2]] }
    expect(inventoryAfterSkills(active)).toBeNull()
    expect(inventoryAfterSkills({ ...active, locks: [null, null, false, true] })).toBe(18)
    expect(inventoryAfterSkills({ ...active, level: 25 })).toBe(30)
    expect(inventoryAfterSkills({ ...active, level: 0 })).toBeNull()
  })

  it('agrees with every possible unlock boundary when only some locks are known', () => {
    fc.assert(fc.property(fc.tuple(grade, grade, grade, grade, grade),
      fc.array(fc.constantFrom(true, false, null), { minLength: 5, maxLength: 5 }),
      fc.integer({ min: 0, max: 31 }), (grades, locks, unread) => {
        const subskills = grades.map((g, i) => unread & (1 << i) ? null : names[g])
        const possible = [1, ...levels].filter((lv) => locks.every((locked, i) =>
          locked == null || locked === (lv < levels[i])))
        const missing = possible.some((lv) => levels.some((unlock, i) => unlock <= lv && subskills[i] === null))
        const bonuses = new Set(possible.map((lv) => displayed(0, lv, grades, 0)))
        const expected = locks.some((v) => v != null) && !missing && bonuses.size === 1 ? 50 - [...bonuses][0] : null
        expect(inventoryAfterSkills({ ...observation, observedInventory: 50, level: null, locks, subskills })).toBe(expected)
      }), { numRuns: 500 })
  })

  it('agrees with forward generation for unknown and known ribbons, including wrong bases', () => {
    fc.assert(fc.property(
      fc.integer({ min: 1, max: 200 }), fc.integer({ min: 1, max: 100 }),
      fc.tuple(grade, grade, grade, grade, grade), fc.constantFrom(...ribbons),
      fc.integer({ min: -10, max: 10 }), fc.option(fc.constantFrom(...ribbons)),
      (base, level, grades, ribbon, offset, known) => {
        const observedInventory = displayed(base, level, grades, ribbon)
        const subskills = grades.map((g, i) => level >= levels[i] ? names[g] : null)
        const input = { observedInventory, level, subskills, ribbonBonus: known }
        const candidate = Math.max(1, base + offset)
        const possible = (known === null ? ribbons : [known])
          .map((r) => displayed(candidate, level, grades, r))
        expect(matchInventory(candidate, input)).toBe(possible.includes(observedInventory) ? 'match' : 'mismatch')
        expect(matchInventory(base, { ...input, ribbonBonus: null })).toBe('match')
        expect(matchInventory(base, { ...input, ribbonBonus: ribbon })).toBe('match')
      },
    ))
  })
})

type Candidate = { id: number; score: number; conflicts: string[]; verdict: InventoryVerdict }

function reference(order: Candidate[]) {
  const key = (c: Candidate) => [c.score, c.conflicts.length].join('/')
  const blocked = new Set(order.filter((c) => c.verdict === 'unknown').map(key))
  const priority = (c: Candidate) => Number(!blocked.has(key(c)) && c.verdict === 'match')
  return [...order].sort((a, b) => b.score - a.score || a.conflicts.length - b.conflicts.length ||
    priority(b) - priority(a) || a.id - b.id)
}

describe('inventory tie breaking', () => {
  it('preserves every identity and all other priorities, and freezes entire unknown groups', () => {
    const row = fc.record({
      score: fc.integer({ min: -2, max: 2 }),
      conflicts: fc.array(fc.constant('矛盾'), { maxLength: 2 }),
      verdict: fc.constantFrom('match', 'mismatch', 'unknown'),
    })
    fc.assert(fc.property(fc.array(row, { maxLength: 60 }), (rows) => {
      const sorted = [...rows].sort((a, b) => b.score - a.score || a.conflicts.length - b.conflicts.length)
        .map((item, id) => ({ ...item, id }))
      const expected = reference(sorted)
      expect(prioritizeInventoryMatches(sorted, (item) => item.verdict)).toEqual(expected)
    }))
  })

  it('handles empty lists, all mismatches and partial coverage', () => {
    for (const verdicts of [[], ['mismatch', 'mismatch'], ['mismatch', 'match', 'unknown']] as const) {
      const group = verdicts.map((verdict, id) => ({ id, score: 1, conflicts: [], verdict }))
      expect(prioritizeInventoryMatches(group, (c) => c.verdict)).toEqual(group)
    }
  })

  it('applies correction to real suggestion groups without changing scores, conflicts or membership', () => {
    const evidence: SpeciesEvidence = { displayName: '', mainSkill: '', type: 'みず', specialty: '', ingredients: [] }
    const original = suggestSpeciesForms(evidence)
    const input = { ...evidence, inventory: observation }
    expect(original.length).toBeGreaterThan(2)
    const ranked = (supplied: Map<string, number | null>) =>
      suggestSpeciesForms(input, supplied).map((item) => ({ ...item, inventoryRank: null }))
    expect(ranked(new Map())).toEqual(original)
    const ids = original.map((c) => c.entry.id)
    const last = ids.at(-1)!
    const bases = new Map(ids.map((id) => [id, id === last ? 19 : 12]))
    expect(ranked(bases)).toEqual([original.at(-1), ...original.slice(0, -1)])
    bases.delete(ids[1])
    expect(ranked(bases)).toEqual(original)
    fc.assert(fc.property(fc.array(fc.constantFrom(12, 19, null), { minLength: ids.length, maxLength: ids.length }),
      (values) => {
        const supplied = new Map(ids.map((id, i) => [id, values[i]]))
        const actual = suggestSpeciesForms(input, supplied)
        const expected = values.includes(null) ? original : [...original].sort((a, b) =>
          Number(supplied.get(b.entry.id) === 19) - Number(supplied.get(a.entry.id) === 19))
        expect(actual.map((c) => c.entry.id)).toEqual(expected.map((c) => c.entry.id))
      }))
  })
})
