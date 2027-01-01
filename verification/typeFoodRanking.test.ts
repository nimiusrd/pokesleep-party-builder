import { describe, expect, it } from 'vitest'
import master from '../src/data/pokemon-master.json'
import { evaluateTypeFoodRanking } from './typeFoodRanking.ts'

const wooper = master.pokemon.filter((entry) => entry.species === 'ウパー')

describe('type and initial food policies (#106)', () => {
  it('compares the same two possible truths with and without the conflict guard', () => {
    const { scenarios } = evaluateTypeFoodRanking(wooper)
    for (const row of Object.values(scenarios)) {
      for (const result of [row.current, row.alternative]) {
        expect(result.cases).toBe(2)
        for (const counts of [result.rank, result.guarded, result.unguarded]) {
          expect(Object.values(counts).reduce((sum, n) => sum + n, 0)).toBe(result.cases)
        }
      }
    }
    for (const row of [scenarios.clean, scenarios.noType, scenarios.noFoodName, scenarios.noFoodSlot]) {
      expect(row).toMatchObject({ lostCorrectLeader: 0, lostCorrectPrefill: 0 })
      for (const result of [row.current, row.alternative]) {
        expect(result).toMatchObject({ rank: { correct: 2 }, guarded: { correct: 2 }, unguarded: { correct: 2 } })
      }
    }
    const { wrongType, wrongFoodName } = scenarios
    expect(wrongType.current).toMatchObject({ rank: { correct: 2 }, guarded: { held: 2 }, unguarded: { correct: 2 } })
    expect(wrongFoodName.current).toMatchObject({ rank: { wrong: 2 }, guarded: { held: 2 }, unguarded: { wrong: 2 } })
    expect(wrongType.alternative).toMatchObject({ rank: { wrong: 1, tied: 1 }, guarded: { held: 2 } })
    expect(wrongFoodName.alternative).toMatchObject({ rank: { correct: 1, tied: 1 }, guarded: { held: 2 } })
    expect(wrongType).toMatchObject({ lostCorrectLeader: 2, lostCorrectPrefill: 0 })
    for (const row of [scenarios.wrongFoodNameNoType, scenarios.wrongTypeNoFoodName]) {
      expect(row.current.guarded.wrong).toBe(2)
      expect(row.alternative.guarded.wrong).toBe(2)
    }
  })

  it('counts distinct substitutions at the same quantity and records exclusions by id', () => {
    // ヌオーもみず・キノコ×2。ピカチュウはでんき・リンゴ×1。
    const entries = master.pokemon.filter(({ id }) =>
      ['0194', '0194-paldea', '0195', '0025', '0035', '0491'].includes(id))
    const { included, skipped, scenarios } = evaluateTypeFoodRanking(entries)
    expect(included.sort()).toEqual(['0025', '0194', '0194-paldea', '0195'])
    expect(skipped).toEqual([
      { id: '0035', reason: 'no-fixed-skill' },
      { id: '0491', reason: 'no-single-initial-food' },
    ])
    expect(scenarios.clean.current.cases).toBe(4)
    expect(scenarios.wrongType.current.cases).toBe(8)
    expect(scenarios.wrongFoodName.current.cases).toBe(3)
  })

  it('keeps absence from the full list separate from an incorrect unique leader', () => {
    const { clean } = evaluateTypeFoodRanking([{ ...wooper[0], id: 'absent' }]).scenarios
    expect(clean.current.rank).toEqual({ absent: 1, correct: 0, wrong: 0, tied: 0 })
    expect(clean.current.guarded).toEqual({ correct: 0, wrong: 1, held: 0 })
  })
})
