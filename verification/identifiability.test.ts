import { describe, expect, it } from 'vitest'
import master from '../src/data/pokemon-master.json'
import { identifyMainSkill } from '../src/ocr/mainSkill.ts'
import { analyzeMaster, type Entry } from './identifiability.ts'
import { evaluateRanking, recordRanking } from './ranking.ts'
import { evaluateBerryRanking } from './berryRanking.ts'
import { suggestSpeciesForms } from '../src/ocr/suggestSpecies.ts'

function entry(id: string, overrides: Partial<Entry> = {}): Entry {
  return {
    id, species: '合成種族', form: id, type: 'でんき', specialty: 'スキル', mainSkill: '食材ゲットS',
    ingredientSlots: [
      { unlockLevel: 1, candidates: [{ name: 'A', count: 1 }] },
      { unlockLevel: 30, candidates: [{ name: 'B', count: 2 }, { name: 'C', count: 5 }] },
      { unlockLevel: 60, candidates: [{ name: 'D', count: 7 }] },
    ],
    ...overrides,
  }
}

function scenario(entries: Entry[], specialty = 'off', inventory = false, type = false) {
  return analyzeMaster(entries).scenarios.find(({ condition: c }) =>
    c.specialty === specialty && c.inventory === inventory && c.type === type)!
}

describe('species/form identifiability', () => {
  it('separates dictionary self-matches, missing counts, uncertain bonus and the retained answer', () => {
    const target = master.pokemon.find((row) => row.species === 'チルタリス')!
    const result = evaluateBerryRanking([target, entry('missing', { mainSkill: null })])
    expect(result.skipped).toEqual(['missing'])
    expect(result.dictionary).toEqual({ samples: 162, correct: 162, incorrect: 0, held: 0 })
    expect(result.typeComparison.map((row) => row.cases)).toEqual([1, 1])
    expect(result.comparisons).toHaveLength(12)
    for (const row of result.comparisons) {
      expect(row).toMatchObject({ cases: 2, dropped: 0, absent: 0 })
      if (row.mode === 'off') continue
      if (!row.berry && !row.food) expect(row.held).toBe(2)
      if (row.berry && !row.food && row.mode === 'unknown') expect(row.held).toBe(1)
      if (row.berry && row.food && row.mode === 'known') expect(row.ambiguous + row.held).toBe(0)
    }
  })

  it('counts first, top three, ties and withheld ranks separately on real candidates', () => {
    const target = master.pokemon.find((row) => row.species === 'チルタリス')!
    const single = { ...target, ingredientSlots: target.ingredientSlots.map((slot) =>
      ({ ...slot, candidates: slot.candidates.slice(0, 1) })) }
    const ranking = evaluateRanking([single, entry('missing')])
    expect(ranking.skipped).toEqual(['missing'])
    const [baseline, inventory] = ranking.scenarios
    expect(ranking.scenarios.at(-1)).toMatchObject({ type: true, inventory: true, specialty: true, absent: 0, cases: 5 })
    expect(baseline).toMatchObject({ cases: 5, exact: { first: 0, topThree: 5, uniqueFirst: 0 } })
    expect(inventory).toMatchObject({ cases: 5, deferred: 0, exact: { first: 4, topThree: 5, uniqueFirst: 4 } })
    const unknown = suggestSpeciesForms({
      mainSkill: target.mainSkill, ingredients: single.ingredientSlots.map((slot) => slot.candidates[0]),
      displayName: '', type: '', specialty: '',
      inventory: { observedInventory: 19, level: 9, subskills: [], ribbonBonus: null },
    }, new Map([[target.id, 19]]))
    recordRanking(inventory, target, unknown)
    expect(inventory).toMatchObject({ cases: 6, deferred: 1, species: { first: 4, topThree: 6, uniqueFirst: 4 } })
  })

  it('requires one common name/quantity pair in every corresponding slot and reports a witness', () => {
    const a = entry('a')
    const b = entry('b', { mainSkill: 'プレゼント(食材ゲットS)', type: 'みず' })
    b.ingredientSlots[1].candidates = [{ name: 'B', count: 5 }, { name: 'C', count: 5 }]
    const common = scenario([a, b])
    expect(common.overlaps).toEqual([expect.objectContaining({
      ids: ['a', 'b'], witness: expect.objectContaining({
        mainSkill: '食材ゲットS',
        ingredients: [
          { unlockLevel: 1, name: 'A', count: 1 }, { unlockLevel: 30, name: 'C', count: 5 },
          { unlockLevel: 60, name: 'D', count: 7 },
        ],
      }),
    })])
    expect(common.alwaysUnique).toEqual([])
    expect(scenario([a, b], 'off', false, true).alwaysUnique).toEqual(['a', 'b'])
    b.ingredientSlots[1].candidates.pop()
    expect(scenario([a, b]).counts.disjoint).toBe(1)
  })

  it('does not count unresolved pairs as unique or hide contradictions on independent axes', () => {
    const a = entry('a')
    const b = entry('b', { mainSkill: 'へんしん(スキルコピー)' })
    const c = entry('c', { mainSkill: null, type: 'くさ' })
    c.ingredientSlots[1].candidates = []
    const result = scenario([a, b, c], 'off', false, true)
    expect(result.alwaysUnique).toEqual(['c'])
    expect(result.counts).toMatchObject({ disjoint: 2, unresolved: 1, possibleOverlap: 0 })
    expect(scenario([a, c]).unresolved[0].missing).toEqual(['mainSkill', 'ingredient-30'])
    b.mainSkill = a.mainSkill
    b.ingredientSlots[0].customizable = true
    expect(scenario([a, b]).counts.unresolved).toBe(1)
  })

  it('compares corrected berries including All and distinguishes known from unknown berry skill state', () => {
    for (const [one, two, food] of [['スキル', 'きのみ', 1], ['食材', 'オール', 2]] as const) {
      const a = entry('a', { specialty: one })
      const b = entry('b', { specialty: two })
      a.ingredientSlots[0].candidates[0].count = b.ingredientSlots[0].candidates[0].count = food
      expect(scenario([a, b]).counts.possibleOverlap).toBe(1)
      expect(scenario([a, b], 'known').counts.disjoint).toBe(1)
      expect(scenario([a, b], 'unknown').overlaps[0]).toMatchObject({
        witness: { berries: { displayedBerries: 2, berryFindingS: null, activeByCandidate: [true, false] } },
      })
    }
  })

  it('allows different ribbons for one shared observed inventory and leaves missing bases unresolved', () => {
    const a = entry('a', { baseInventory: 12 })
    const b = entry('b', { baseInventory: 19 })
    const c = entry('c', { baseInventory: null })
    expect(scenario([a, b, c], 'known', true, true).overlaps[0]).toMatchObject({
      ids: ['a', 'b'], witness: { inventory: { observedInventory: 20, ribbonBonuses: [8, 1] } },
    })
    expect(scenario([a, b, c], 'off', true).counts.unresolved).toBe(2)
    expect(scenario([a, entry('d', { baseInventory: 21 })], 'off', true).counts.disjoint).toBe(1)
  })

  it('reports impossible definitions separately from empty/unsupported observations', () => {
    const impossible = entry('a', { specialty: '食材' })
    const missing = entry('b', { mainSkill: null })
    missing.ingredientSlots[0].candidates = []
    const report = analyzeMaster([impossible, missing, entry('c', { baseInventory: 0 })])
    expect(report.unsatisfiable).toEqual([
      { id: 'a', errors: ['no-feasible-food-1'] }, { id: 'c', errors: ['invalid-base-inventory'] },
    ])
    expect(report.scenarios.every((row) => row.alwaysUnique.length === 0)).toBe(true)
    expect(() => analyzeMaster([])).toThrow()
    expect(() => analyzeMaster([missing, missing])).toThrow()
  })

  it('partitions all unordered pairs and excludes both endpoints of every unresolved or overlapping pair', () => {
    const report = analyzeMaster(master.pokemon)
    const n = master.pokemon.length
    expect(report.unsatisfiable).toEqual([])
    expect(report.scenarios).toHaveLength(12)
    for (const row of report.scenarios) {
      const pairs = [...row.overlaps, ...row.unresolved]
      expect(row.counts.pairs).toBe(n * (n - 1) / 2)
      expect(pairs.length + row.counts.disjoint).toBe(row.counts.pairs)
      expect(new Set(pairs.map(({ ids }) => [...ids].sort().join('/'))).size).toBe(pairs.length)
      const touched = new Set(pairs.flatMap(({ ids }) => ids))
      expect(row.alwaysUnique).toEqual(report.catalog.map((r) => r.id).filter((id) => !touched.has(id)))
    }
  })

  it('reports observations that both members of every published overlap can produce', () => {
    const entries = new Map(master.pokemon.map((entry) => [entry.id, entry]))
    for (const { condition, overlaps } of analyzeMaster(master.pokemon).scenarios) {
      for (const { ids, witness } of overlaps) {
        if (!witness) throw new Error(`共通の観測例がありません ${ids.join('/')}`)
        for (const [index, id] of ids.entries()) {
          const entry = entries.get(id)!
          expect(identifyMainSkill(entry.mainSkill)).toBe(witness.mainSkill)
          expect(witness.ingredients).toHaveLength(3)
          for (const { unlockLevel, name, count } of witness.ingredients) {
            const slot = entry.ingredientSlots.find((s) => s.unlockLevel === unlockLevel)
            expect(slot?.candidates).toContainEqual(expect.objectContaining({ name, count }))
          }
          if (condition.type) expect(entry.type).toBe(witness.type)
          if (condition.inventory) {
            const { observedInventory, ribbonBonuses } = witness.inventory!
            expect([0, 1, 3, 6, 8]).toContain(ribbonBonuses[index])
            expect(entry.baseInventory! + ribbonBonuses[index]).toBe(observedInventory)
          }
          if (condition.specialty !== 'off') {
            const berries = witness.berries!
            const active = berries.activeByCandidate[index]
            if (condition.specialty === 'known') expect(berries.berryFindingS).toBe(active)
            const corrected = berries.displayedBerries - Number(active)
            expect(corrected).toBe(['きのみ', 'オール'].includes(entry.specialty) ? 2 : 1)
          }
        }
      }
    }
  })
})
