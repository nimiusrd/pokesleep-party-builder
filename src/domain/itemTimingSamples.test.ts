import { describe, expect, it } from 'vitest'
import { itemTimingSamples, type ItemTimingSample } from './__fixtures__/itemTiming.ts'
import { DEFAULT_EVALUATION_SETTINGS } from './evaluationSettings.ts'
import { createEmptyDraft, createIndividual } from './individual.ts'
import { rankIndividual } from './rankEvaluation.ts'
import { compareRanks } from './rankTable.ts'
import { SUBSKILL_UNLOCK_LEVELS } from './types.ts'

// #78 の実装前にも期待値を検査できるよう、テスト内だけで1段階の強化を列挙する。
const upgrades = new Map([
  ['おてつだいスピードS', 'おてつだいスピードM'],
  ['食材確率アップS', '食材確率アップM'],
  ['スキル確率アップS', 'スキル確率アップM'],
  ['スキルレベルアップS', 'スキルレベルアップM'],
  ['最大所持数アップS', '最大所持数アップM'],
  ['最大所持数アップM', '最大所持数アップL'],
])

function simulate(sample: ItemTimingSample, level: number) {
  const { specialty, nature, names, pattern } = sample
  const subskills = SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] }))
  function score(skills: typeof subskills, mint: boolean) {
    const individual = createIndividual({
      ...createEmptyDraft(),
      species: 'テスト用',
      level,
      specialty,
      nature: mint ? 'まじめ' : nature,
      ingredients: [
        { name: pattern.charAt(0), count: null },
        { name: pattern.charAt(1), count: null },
        { name: pattern.charAt(2), count: null },
      ],
      subskills: skills,
    }, sample.id)
    const { practical, complete } = rankIndividual(individual, DEFAULT_EVALUATION_SETTINGS).results
    return [practical.score, practical.rank, complete.score, complete.rank]
  }
  const options = subskills.flatMap(({ name, unlockLevel: slot }) => {
    const to = upgrades.get(name)
    if (slot > level || !to || names.includes(to)) return []
    const upgraded = subskills.map(s => s.unlockLevel === slot ? { ...s, name: to } : s)
    return [{ slot, to, seed: score(upgraded, false), both: score(upgraded, true) }]
  })
  return { base: score(subskills, false), mint: score(subskills, true), options }
}

describe('育成アイテムの使用区間と抽選結果', () => {
  for (const sample of itemTimingSamples) {
    it(sample.id, () => {
      const starts = [sample.start, ...SUBSKILL_UNLOCK_LEVELS.filter(l => l > sample.start && l <= 70)]
      expect(sample.windows.map(w => w.from)).toEqual(starts)
      sample.windows.forEach(({ from, through, ...expected }, index) => {
        expect(through).toBe((starts[index + 1] ?? 71) - 1)
        for (const level of new Set([from, through])) {
          expect(simulate(sample, level), `Lv.${level}`).toEqual(expected)
        }
      })
    })
  }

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
    expect(counts(false)).toEqual({ available: 9, possible: 4, guaranteed: 3, mint: 3, any: 7 })
    expect(counts(true)).toEqual({ available: 37, possible: 14, guaranteed: 10, mint: 3, any: 17 })
  })
})
