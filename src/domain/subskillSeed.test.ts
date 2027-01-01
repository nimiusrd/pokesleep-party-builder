import { describe, expect, it } from 'vitest'
import { DEFAULT_EVALUATION_SETTINGS as settings } from './evaluationSettings.ts'
import { createEmptyDraft, createIndividual } from './individual.ts'
import { rankIndividual } from './rankEvaluation.ts'
import { seedCandidates, seedLevelRanges, simulateSubskillSeed } from './subskillSeed.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual, type IndividualDraft } from './types.ts'

const berry = 'きのみの数S'
const speed = 'おてつだいスピードS'
const food = '食材確率アップS'
const trigger = 'スキル確率アップS'
const levelUp = 'スキルレベルアップS'
const inventory = '最大所持数アップS'
const inventoryM = '最大所持数アップM'
const inventoryL = '最大所持数アップL'
const bonus = 'おてつだいボーナス'
const sleep = '睡眠EXPボーナス'
const exp = 'リサーチEXPボーナス'
const energy = 'げんき回復ボーナス'
const soy = 'ワカクサ大豆'
const nuts = 'ひとくちナッツ'
const leek = 'ふといながねぎ'

function sample(species: string, level: number, names: readonly string[], nature = 'まじめ', ingredient = soy) {
  return createIndividual({
    ...createEmptyDraft(), species, level, nature,
    ingredients: [ingredient, ingredient, ingredient].map((name) => ({ name, count: null })) as IndividualDraft['ingredients'],
    subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] })),
  }, 'sample')
}

function simulate(individual: Individual, mode: 'practical' | 'complete' = 'practical') {
  return simulateSubskillSeed(rankIndividual(individual, { ...settings, rankMode: mode }))
}

function quaxlyAbb(level: number, skills: string[], nature: string) {
  const individual = sample('クワッス', level, skills, nature)
  individual.ingredients[1].name = individual.ingredients[2].name = leek
  return individual
}

const quaxly = quaxlyAbb(14, [food, sleep, levelUp, exp, energy], 'れいせい')
const tinkatink = sample('カヌチャン', 14, [berry, speed, levelUp, exp, energy])
const bagon = sample('タツベイ', 14, [berry, food, speed, exp, energy])
const chimchar = sample('ヒコザル', 15, [berry, sleep, speed, 'スキル確率アップM', inventoryM], 'なまいき')

describe('サブスキルのたねの使用時期', () => {
  // #78 にない枠・性格・食材は同じ合計と抽選条件になる合成入力。SPは例の識別用。
  it.each([
    ['エルフーン SP2986', sample('エルフーン', 51, [food, bonus, energy, speed, exp], 'ひかえめ', nuts),
      food, 51, 69, 'S', 88, 'SS', 108, speed],
    ['クワッス SP484', quaxly, food, 14, 49, 'A', 75, 'S', 95, levelUp],
    ['タツベイ SP534', bagon, speed, 50, 70, 'A', 60, 'S', 80, null],
    ['カヌチャン SP539', tinkatink, speed, 25, 49, 'A', 60, 'S', 80, levelUp],
    ['ヒコザル SP587', sample('ヒコザル', 15, ['おてつだいスピードM', sleep, trigger, exp, energy], 'なまいき'),
      trigger, 50, 70, 'S', 70, 'SS', 100, null],
    ['ヒコザル SP544', sample('ヒコザル', 15, [sleep, trigger, energy, speed, exp], 'おとなしい'),
      trigger, 25, 69, 'B', 58, 'S', 88, speed],
  ] as const)('%s の狙いと競合', (_, individual, from, start, end, rank, score, afterRank, afterScore, next) => {
    const [plan] = simulate(individual).plans
    expect(plan.period).toMatchObject({ start, end, before: { practical: { rank, score } } })
    expect(plan.outcome).toMatchObject({
      from, to: from.slice(0, -1) + 'M',
      after: { practical: { rank: afterRank, score: afterScore } },
      delta: { practical: afterScore - score },
    })
    expect(plan.certain).toEqual(individual === bagon ? null : { start, end })
    expect(plan.nextCompetition).toEqual(next ? { level: end + 1, names: [next] } : null)
  })

  it('クワッス SP484 はLv.49でS確定、Lv.50からスキルレベルSが競合する', () => {
    const [before] = simulate({ ...quaxly, level: 49 }).periods
    expect(before).toMatchObject({
      start: 49, end: 49, before: { practical: { composition: { pattern: 'ABB' }, score: 75 } },
      targets: [{ from: food, minimum: 1, guaranteed: 1 }],
      outcomes: [{ from: food, after: { practical: { rank: 'S', score: 95 } } }],
    })
    const { plans, periods } = simulate({ ...quaxly, level: 50 })
    expect(plans[0]).toMatchObject({ certain: null, target: { from: food, minimum: 1, guaranteed: 2 } })
    expect(periods[0].outcomes).toMatchObject([
      { from: food, after: { practical: { rank: 'S', score: 95 } } },
      { from: levelUp, after: { practical: { rank: 'A', score: 75 } } },
    ])
  })

  it('カヌチャンは今は使えず、Lv.25で確定、Lv.50で抽選に変わる', () => {
    const { periods } = simulate(tinkatink)
    expect(periods).toMatchObject([
      { start: 14, end: 24, outcomes: [], best: null, worst: null, guaranteedRankUp: false },
      { start: 25, end: 49, guaranteedRankUp: true, targets: [{ from: speed, minimum: 1, guaranteed: 1 }] },
      {
        start: 50, end: 70, guaranteedRankUp: false, sameResult: false,
        best: { from: speed, after: { practical: { rank: 'S' } } },
        worst: { from: levelUp, after: { practical: { rank: 'A' } }, delta: { practical: 0 } },
      },
    ])
    const later = simulate({ ...tinkatink, level: 50 })
    expect(later.periods).toEqual(periods.slice(2))
    expect(later.plans[0]).toMatchObject({ certain: null, target: { from: speed, minimum: 1, guaranteed: 2 } })
  })

  it('タツベイはLv.25で点数不変、Lv.50で速度ならS、食材ならA', () => {
    const { periods, plans } = simulate({ ...bagon, level: 25 })
    expect(periods[0].outcomes).toMatchObject([{ from: food, delta: { practical: 0, complete: 0 } }])
    expect(periods[1].outcomes.map((result) => result.after.practical.rank)).toEqual(['S', 'A'])
    expect(plans[0]).toMatchObject({ certain: null, target: { from: speed, minimum: 1, guaranteed: 2 } })
  })

  it('ヒコザル SP649 は同じLv同士で比べ、Lv.70解放の加点をたねに含めない', () => {
    const practical = simulate(chimchar)
    expect(practical.periods.slice(1)).toMatchObject([
      { start: 50, end: 69, before: { practical: { rank: 'SS', score: 100 } },
        best: { after: { practical: { rank: 'SS', score: 110 } }, delta: { practical: 10, complete: 10 } } },
      { start: 70, end: 70, before: { practical: { rank: 'SS', score: 110 } },
        best: { after: { practical: { rank: 'SS', score: 120 } }, delta: { practical: 10, complete: 10 } } },
    ])
    expect(practical.plans[0]).toMatchObject({ certain: { start: 50, end: 70 }, period: { start: 70 } })
    const complete = simulate(chimchar, 'complete')
    expect(complete.plans[0].period.start).toBe(50)
    expect(complete.periods[0].outcomes).toEqual([])
    expect(complete.periods[1].outcomes).toMatchObject([{ from: speed }])
  })

  it('各解放Lvの直前と当日から探索し、Lv.80や過去を含めない', () => {
    const { subskills } = sample('カヌチャン', 9, [food, speed, levelUp, trigger, inventory])
    for (const level of [10, 25, 50, 70]) {
      expect(seedLevelRanges(level - 1)[0]).toEqual({ start: level - 1, end: level - 1 })
      expect(seedLevelRanges(level)[0].start).toBe(level)
      expect(seedLevelRanges(level).at(-1)?.end).toBe(70)
      const before = seedCandidates(subskills, level - 1).candidates
      const after = seedCandidates(subskills, level).candidates
      expect(after).toEqual([...before, expect.objectContaining({ unlockLevel: level })])
    }
    expect(simulate({ ...tinkatink, level: 80 }).periods).toEqual([])
  })
})

describe('重複判定と必要個数', () => {
  it('クワッス SP534 は未解放の食材Mが食材Sの強化を妨げる（#89 のABB）', () => {
    const individual = quaxlyAbb(25, [bonus, levelUp, food, '食材確率アップM', trigger], 'さみしがり')
    const { periods, plans } = simulate(individual)
    expect(periods).toMatchObject([
      { start: 25, end: 69, before: { practical: { rank: 'SS', score: 107 } } },
      { start: 70, end: 70, before: { practical: { rank: 'SS', score: 115 } } },
    ])
    expect(plans).toMatchObject([{ target: { from: levelUp }, outcome: { delta: { practical: 0 } } }])
    for (const period of periods) {
      expect(period.outcomes).toMatchObject([{ from: levelUp, delta: { practical: 0, complete: 0 } }])
    }
  })

  it('Lv.80のMも重複判定に含め、きのみの数Sと強化済みの枠は対象外', () => {
    const individual = sample('カヌチャン', 10, [berry, speed, inventoryL, bonus, 'おてつだいスピードM'])
    const result = simulate(individual, 'complete')
    expect(result.plans).toEqual([])
    expect(result.periods).toMatchObject([
      { start: 10, end: 69, outcomes: [] }, { start: 70, end: 70, outcomes: [] },
    ])
  })

  it('最大所持数M→Lの後でS→Mが可能になり、ほかの狙いの保証個数にも反映する', () => {
    const individual = sample('タツベイ', 25, [speed, inventory, inventoryM, berry, exp])
    const { periods } = simulate(individual)
    expect(periods[0].targets).toMatchObject([{ from: speed, minimum: 1, guaranteed: 1 }])
    expect(periods[1].outcomes).toMatchObject([{ from: speed }, { from: inventoryM, to: inventoryL }])
    expect(periods[1].targets).toMatchObject([
      { from: speed, minimum: 1, guaranteed: 3 },
      { from: inventory, to: inventoryM, minimum: 2, guaranteed: 3 },
      { from: inventoryM, to: inventoryL, minimum: 1, guaranteed: 2 },
    ])
  })

  it('2段階の強化を区別し、評価が同じでも強化先は確定しない', () => {
    const { periods } = simulate(sample('タツベイ', 25, [inventory, levelUp, berry, energy, sleep]))
    expect(periods[0]).toMatchObject({
      sameResult: true, guaranteedRankUp: false,
      targets: [
        { from: inventory, to: inventoryM, minimum: 1, guaranteed: 2 },
        { from: inventory, to: inventoryL, minimum: 2, guaranteed: 3 },
        { from: levelUp, minimum: 1, guaranteed: 3 },
      ],
    })
  })

  it('どちらでもランク上昇なら、強化先の確定とは区別して得点の高い順に並べる', () => {
    const individual = sample('クワッス', 25, [speed, food, exp, energy, sleep])
    const [period] = simulate(individual).periods
    expect(period).toMatchObject({
      before: { practical: { rank: 'A', score: 70 } }, guaranteedRankUp: true, sameResult: false,
      best: { from: food, after: { practical: { rank: 'S', score: 90 } } },
      worst: { from: speed, after: { practical: { rank: 'S', score: 80 } } },
    })
  })

  it('同じSが二つあると片方のMで他方に到達できない枝がある', () => {
    const { periods } = simulate(sample('タツベイ', 25, [speed, speed, berry, energy, sleep]))
    expect(periods[0].targets).toMatchObject([
      { unlockLevel: 10, minimum: 1, guaranteed: null }, { unlockLevel: 25, minimum: 1, guaranteed: null },
    ])
  })
})

describe('評価の前提と保留', () => {
  it('両方式でスキル確率の上限を再計算し、元の評価・個体・設定を変えない', () => {
    const individual = sample('イーブイ', 25, [trigger, berry, 'おてつだいスピードM', bonus, exp], 'ゆうかん')
    const config = { ...settings, evolutionByIndividualId: { sample: '0134' }, targetIngredient: soy }
    const ranked = rankIndividual(individual, config)
    const original = structuredClone({ individual, config, ranked })
    const { periods } = simulateSubskillSeed(ranked)
    for (const mode of ['practical', 'complete'] as const) {
      expect(periods[0].before[mode]).toMatchObject({ rank: 'A', chance: 20, caps: [{ limit: 'A' }] })
      expect(periods[0].best?.after[mode]).toMatchObject({ rank: 'SS', chance: 50, caps: [] })
    }
    expect({ individual, config, ranked }).toEqual(original)
    expect(rankIndividual(individual, config)).toEqual(original.ranked)
  })

  it('OCRの未読・未知の枠、進化先未選択、現在Lv不明は完成でも確定させない', () => {
    const unread = structuredClone(tinkatink)
    unread.subskills[3].name = '不明'
    unread.subskills.pop()
    expect(seedCandidates(unread.subskills, 50)).toEqual({
      candidates: [], missing: ['サブスキルLv70の名前', 'サブスキルLv80の名前'],
    })
    expect(simulate(unread)).toEqual({ periods: [], plans: [], missing: ['サブスキルLv70の名前', 'サブスキルLv80の名前'] })
    expect(simulate({ ...tinkatink, species: 'イーブイ' }).missing).toContain('進化先')
    expect(simulate({ ...tinkatink, level: null }, 'complete')).toEqual({ periods: [], plans: [], missing: ['現在Lv'] })
  })
})
