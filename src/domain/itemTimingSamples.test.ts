import { describe, expect, it } from 'vitest'
import { itemTimingSamples, type ItemTimingSample } from './__fixtures__/itemTiming.ts'
import { DEFAULT_EVALUATION_SETTINGS } from './evaluationSettings.ts'
import { createEmptyDraft, createIndividual } from './individual.ts'
import { DEFAULT_ITEM_FILTERS, itemRecommendations, selectItemCandidates } from './itemRecommendations.ts'
import { compareRanked, rankIndividual, type RankedIndividual } from './rankEvaluation.ts'
import { compareRanks } from './rankTable.ts'
import { simulateSubskillSeed } from './subskillSeed.ts'
import { SUBSKILL_UNLOCK_LEVELS } from './types.ts'

function score({ practical, complete }: RankedIndividual['results']) {
  return [practical.score, practical.rank, complete.score, complete.rank]
}

function sampleIndividual(sample: ItemTimingSample) {
  const { specialty, nature, names, pattern } = sample
  return createIndividual({
    ...createEmptyDraft(),
    species: 'テスト用',
    level: sample.start,
    specialty,
    nature,
    ingredients: [
      { name: pattern.charAt(0), count: null },
      { name: pattern.charAt(1), count: null },
      { name: pattern.charAt(2), count: null },
    ],
    subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] })),
  }, sample.id)
}

function simulate(sample: ItemTimingSample) {
  return simulateSubskillSeed(rankIndividual(sampleIndividual(sample), DEFAULT_EVALUATION_SETTINGS)).periods
}

describe('育成アイテムの使用区間と抽選結果', () => {
  for (const sample of itemTimingSamples) {
    it(sample.id, () => {
      const periods = simulate(sample)
      const starts = [sample.start, ...SUBSKILL_UNLOCK_LEVELS.filter(l => l > sample.start && l <= 70)]
      expect(sample.windows.map(w => w.from)).toEqual(starts)
      sample.windows.forEach(({ from, through, ...expected }, index) => {
        expect(through).toBe((starts[index + 1] ?? 71) - 1)
        for (const level of new Set([from, through])) {
          const period = periods.find(({ start, end }) => start <= level && level <= end)!
          const options = period.outcomes.map(({ unlockLevel, to, after, both }) => ({
            slot: unlockLevel, to, seed: score(after), both: score(both!),
          })).sort((a, b) => a.slot - b.slot)
          expect({ base: score(period.before), mint: score(period.mint!), options }, `Lv.${level}`).toEqual(expected)
        }
      })
    })
  }

  it('#80 の合成例で開始時のミント単独のランク変化と、全期間での併用優位の件数を確認する', () => {
    const simulations = itemTimingSamples.map(simulate)
    const changes = simulations.map(([now]) => compareRanks(now.mint!.practical.rank, now.before.practical.rank))
    expect(changes.filter((change) => change < 0)).toHaveLength(3)
    expect(changes.filter((change) => change === 0)).toHaveLength(25)
    expect(changes.filter((change) => change > 0)).toHaveLength(14)
    const betterTogether = simulations.filter((periods) => periods.some(({ before, mint, best, combined }) => {
      const both = combined?.best?.both?.practical
      return both && [before, mint!, best!.after].every((result) => compareRanked(both, result.practical) < 0)
    }))
    expect(betterTogether).toHaveLength(0)
  })

  it('#84 の実用評価で同じ個体を複数の期間・強化先に重複計上しない', () => {
    expect(itemTimingSamples).toHaveLength(42)
    expect(new Set(itemTimingSamples.map(s => s.id)).size).toBe(42)
    function counts(includeFuture: boolean) {
      const totals = { available: 0, possible: 0, guaranteed: 0, mint: 0, any: 0 }
      for (const sample of itemTimingSamples) {
        const windows = includeFuture ? sample.windows : sample.windows.slice(0, 1)
        const flags = windows.map(({ base, mint, options }) => {
          const rises = options.map(o => compareRanks(o.seed[1], base[1]) < 0)
          const possible = rises.some(Boolean)
          const mintUp = compareRanks(mint[1], base[1]) < 0
          const bothUp = options.some(o => compareRanks(o.both[1], base[1]) < 0)
          return {
            available: options.length > 0, possible, guaranteed: possible && rises.every(Boolean),
            mint: mintUp, any: possible || mintUp || bothUp,
          }
        })
        for (const key of ['available', 'possible', 'guaranteed', 'mint', 'any'] as const) {
          if (flags.some(f => f[key])) totals[key]++
        }
      }
      return totals
    }
    expect(counts(false)).toEqual({ available: 9, possible: 5, guaranteed: 4, mint: 3, any: 8 })
    expect(counts(true)).toEqual({ available: 37, possible: 13, guaranteed: 10, mint: 3, any: 16 })
  })

  it.each([
    ['now', 5, 4, 8],
    ['future', 13, 10, 16],
  ] as const)('#84 の一覧を合成42件の実用評価から抽出する（%s）', (timing, seed, guaranteed, total) => {
    const { candidates, pending } = itemRecommendations(itemTimingSamples.map(sampleIndividual), {
      ...DEFAULT_EVALUATION_SETTINGS, rankMode: 'practical',
    })
    expect(pending).toEqual([])
    const filters = { ...DEFAULT_ITEM_FILTERS, timing }
    const rows = selectItemCandidates(candidates, filters)
    expect(rows).toHaveLength(total)
    expect(new Set(rows.map(({ individual }) => individual.id)).size).toBe(total)
    const seeds = selectItemCandidates(candidates, { ...filters, item: 'seed' })
    expect(seeds).toHaveLength(seed)
    expect(seeds.filter(({ plans }) => plans.some(plan => plan.guaranteedRankUp))).toHaveLength(guaranteed)
    const mints = selectItemCandidates(candidates, { ...filters, item: 'mint' })
    expect(mints.map(row => row.individual.id)).toEqual(['item-04', 'item-30', 'item-41'])
    expect(selectItemCandidates(candidates, { ...filters, item: 'both', includePoints: true })).toEqual([])
  })
})
