import { describe, expect, it } from 'vitest'
import { DEFAULT_EVALUATION_SETTINGS as settings } from './evaluationSettings.ts'
import { createEmptyDraft, createIndividual } from './individual.ts'
import { rankIndividual } from './rankEvaluation.ts'
import { compareItemChoices, seedCandidates, seedLevelRanges, simulateSubskillSeed } from './subskillSeed.ts'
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

describe('まっしろミントとたねの併用', () => {
  it('解放済みの枠を上限まで強化し、重複が解消するたびに対象を取り直す', () => {
    const individual = sample('クワッス', 10, [inventory, inventoryM, food, speed, 'おてつだいスピードM'], 'ようき')
    const { periods } = simulate(individual)
    expect(periods[0].full).toBeNull()
    expect(periods[1].full?.steps).toEqual([
      { unlockLevel: 25, from: inventoryM, to: inventoryL },
      { unlockLevel: 10, from: inventory, to: inventoryM },
    ])
    const full = periods.at(-1)!.full!
    expect(full.steps).toHaveLength(3)
    expect(full.after.complete.slots.map((slot) => slot.name))
      .toEqual([inventoryM, inventoryL, '食材確率アップM', speed, 'おてつだいスピードM'])
    expect(full.after.complete.chance).toBe(10)
    expect(full.both?.complete.chance).toBe(40)
    expect(individual.subskills[0].name).toBe(inventory)
  })

  it('エルフーンの4条件を同じLvで比較し、Lv.70からは速度Sも抽選に含める', () => {
    const individual = sample('エルフーン', 51, [food, bonus, energy, speed, exp], 'ひかえめ', nuts)
    const [now, later] = simulate(individual).periods
    expect(now).toMatchObject({
      start: 51, end: 69,
      before: { practical: { rank: 'SS', score: 113, chance: 45 } },
      mint: { practical: { rank: 'S', score: 98, chance: 20 } },
      outcomes: [{
        from: food,
        after: { practical: { rank: 'SSS', score: 133, chance: 65 } },
        both: { practical: { rank: 'SS', score: 118, chance: 40 } },
      }],
    })
    expect(compareItemChoices(now, now.best, 'practical').preferred).toEqual(['seed'])
    expect(later).toMatchObject({
      start: 70, combined: { best: { from: food }, worst: { from: speed }, guaranteedRankUp: false },
    })
  })

  const charizard = sample('リザードン', 66, ['食材確率アップM', sleep, speed, trigger, 'おてつだいスピードM'], 'ずぶとい', 'マメミート')
  charizard.ingredients[2].name = 'げきからハーブ'
  const duck = quaxlyAbb(13, [bonus, levelUp, food, '食材確率アップM', trigger], 'さみしがり')
  it.each([
    [sample('ワニノコ', 14, [berry, bonus, inventory, exp, sleep], 'ひかえめ'), 'A', 70, 'SS', 90],
    [sample('ヨーギラス', 16, [sleep, berry, trigger, exp, speed], 'ずぶとい', 'あったかジンジャー'), 'C', 33, 'B', 43],
    [charizard, 'B', 56, 'A', 66],
    [chimchar, 'SS', 100, 'S', 70],
    [duck, 'SS', 127, 'SS', 117],
    [{ ...duck, level: 70 }, 'SSS', 135, 'SS', 125],
  ] as const)('$species Lv.$level でのランクと点数を区別する', (individual, rank, score, nextRank, nextScore) => {
    const [period] = simulate(individual).periods
    expect(period.before.practical).toMatchObject({ rank, score })
    expect(period.mint?.practical).toMatchObject({ rank: nextRank, score: nextScore })
    if (individual === charizard) expect(period.mint?.practical.composition?.pattern).toBe('AAC')
  })

  it('食材確率下降と食材確率Sの上限はどちらか1個で外れ、ミント単独はたね単独を1点上回る', () => {
    const [period] = simulate(sample('クワッス', 25, [food, 'おてつだいスピードM', bonus, energy, exp], 'ようき')).periods
    for (const mode of ['practical', 'complete'] as const) {
      expect(period.before[mode]).toMatchObject({ chance: -10, caps: [{ limit: 'A' }], score: 80 })
      expect(period.mint?.[mode]).toMatchObject({ chance: 20, caps: [], rank: 'SS', score: 110 })
      expect(period.best?.after[mode]).toMatchObject({ chance: 10, caps: [], rank: 'SS', score: 100 })
      expect(period.best?.both?.[mode]).toMatchObject({ chance: 40, caps: [], rank: 'SSS', score: 130 })
      expect(compareItemChoices(period, period.best, mode).preferred).toEqual(['both'])
    }
  })

  it('スキル確率の上限を抽選ごとに計算し、併用での最良結果を保証しない', () => {
    const [period] = simulate(sample('ヒコザル', 25, [trigger, levelUp, berry, bonus, exp], 'むじゃき')).periods
    expect(period.before.practical).toMatchObject({ chance: -10, caps: [{ limit: 'B' }] })
    expect(period.mint?.practical).toMatchObject({ chance: 20, caps: [{ limit: 'A' }] })
    expect(period.combined).toMatchObject({
      best: { from: trigger, both: { practical: { chance: 50, caps: [], rank: 'S' } } },
      worst: { from: levelUp, both: { practical: { chance: 20, caps: [{ limit: 'A' }], rank: 'A' } } },
      sameResult: false,
    })
    expect(compareItemChoices(period, period.best, 'practical').preferred).toEqual(['both'])
    expect(compareItemChoices(period, period.worst, 'practical')).toMatchObject({
      preferred: ['mint'], savesSeed: true, savesMint: false,
    })
  })

  it('無補正ならたねだけを残し、対象がなくてもミントを試算する', () => {
    const [neutral] = simulate({ ...tinkatink, level: 25 }).periods
    expect(neutral.mint).toEqual(neutral.before)
    expect(compareItemChoices(neutral, neutral.best, 'practical')).toEqual({
      preferred: ['seed'], savesMint: true, savesSeed: false, seedCount: 1,
    })
    const noSeed = sample('ワニノコ', 25, [berry, bonus, sleep, energy, exp], 'ずぶとい')
    const { plans, periods } = simulate(noSeed)
    expect(plans).toEqual([])
    expect(compareItemChoices(periods[0], null, 'practical').preferred).toEqual(['mint'])
  })

  it('使用済みの性格名を保持し、補正を戻したり再使用したりしない', () => {
    const ranked = rankIndividual({ ...chimchar, mintUsed: true }, settings)
    expect(ranked).toMatchObject({
      mode: 'complete', score: 80, evaluated: { nature: 'なまいき', mintUsed: true },
      results: { practical: { score: 70 }, complete: { score: 80 } },
    })
    expect(ranked.reasons.join('')).toContain('メインスキル発生確率↑（3点 → 0点）')
    const { periods } = simulateSubskillSeed(ranked)
    const unknown = rankIndividual({ ...chimchar, mintUsed: true, nature: null }, settings)
    expect(unknown.results).toEqual(ranked.results)
    expect(unknown.reasons).toContain('元の性格は未確認')
    for (const period of periods) {
      expect(period.mint).toBeNull()
      expect(period.combined).toBeNull()
      expect(period.before.complete.score).toBe(80)
      for (const outcome of period.outcomes) {
        expect(outcome.both).toBeNull()
        expect(outcome.after.complete.score).toBe(90)
      }
    }
  })

  it.each([null, '未登録'])('未使用の性格が不明なら基準点も差分も保留する（%s）', (nature) => {
    const ranked = rankIndividual({ ...chimchar, nature }, settings)
    expect(ranked.score).toBeNull()
    expect(simulateSubskillSeed(ranked)).toEqual({ missing: [nature ? '性格の対応' : '性格'], periods: [], plans: [] })
  })
})

describe('サブスキルのたねの使用時期', () => {
  // #78 にない枠・性格・食材は同じ合計と抽選条件になる合成入力。SPは例の識別用。
  it.each([
    ['エルフーン SP2986', sample('エルフーン', 51, [food, bonus, energy, speed, exp], 'ひかえめ', nuts),
      food, 51, 69, 'SS', 113, 'SSS', 133, speed],
    ['クワッス SP484', quaxly, food, 14, 49, 'S', 80, 'SS', 100, levelUp],
    ['タツベイ SP534', bagon, speed, 50, 70, 'A', 75, 'S', 85, null],
    ['カヌチャン SP539', tinkatink, speed, 25, 49, 'A', 75, 'S', 85, levelUp],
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

  it('クワッス SP484 はLv.49でSS確定、Lv.50からスキルレベルSが競合する', () => {
    const [before] = simulate({ ...quaxly, level: 49 }).periods
    expect(before).toMatchObject({
      start: 49, end: 49, before: { practical: { composition: { pattern: 'ABB' }, score: 80 } },
      targets: [{ from: food, minimum: 1, guaranteed: 1 }],
      outcomes: [{ from: food, after: { practical: { rank: 'SS', score: 100 } } }],
    })
    const { plans, periods } = simulate({ ...quaxly, level: 50 })
    expect(plans[0]).toMatchObject({ certain: null, target: { from: food, minimum: 1, guaranteed: 2 } })
    expect(periods[0].outcomes).toMatchObject([
      { from: food, after: { practical: { rank: 'SS', score: 100 } } },
      { from: levelUp, after: { practical: { rank: 'S', score: 80 } } },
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

  it('タツベイは食材確率Mに強化すると0.5点下がり、速度MならSになる', () => {
    const { periods, plans } = simulate({ ...bagon, level: 25 })
    expect(periods[0].outcomes).toMatchObject([{ from: food, delta: { practical: -5, complete: -5 } }])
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
      { start: 25, end: 69, before: { practical: { rank: 'SS', score: 127 } } },
      { start: 70, end: 70, before: { practical: { rank: 'SSS', score: 135 } } },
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
  it.each([
    ['リーフィア', 'S', 95, 100],
    ['デデンネ', 'SS', 100, 105],
  ] as const)('%sの所持数SからMへの強化はきのみの数Sの配点を保ち、完成に0.5点を加える', (species, rank, before, after) => {
    const individual = sample(species, 25, [inventory, berry, 'スキル確率アップM', trigger, 'おてつだいスピードM'])
    const [period] = simulate(individual, 'complete').periods
    expect(period.before.complete).toMatchObject({ rank, score: before, chance: 70 })
    expect(period.best).toMatchObject({
      from: inventory, after: { complete: { rank: 'SS', score: after, chance: 70 } },
    })
  })

  it('両方式でスキル確率の上限を再計算し、元の評価・個体・設定を変えない', () => {
    const individual = sample('イーブイ', 25, [trigger, berry, 'おてつだいスピードM', bonus, exp], 'ゆうかん')
    const config = { ...settings, evolutionByIndividualId: { sample: '0134' }, targetIngredient: soy }
    const ranked = rankIndividual(individual, config)
    const original = structuredClone({ individual, config, ranked })
    const { periods } = simulateSubskillSeed(ranked)
    for (const mode of ['practical', 'complete'] as const) {
      expect(periods[0].before[mode]).toMatchObject({ rank: 'A', chance: 20, caps: [{ limit: 'A' }] })
      // 進化先のシャワーズは食材ゲットSなので、きのみの数Sは0点。
      expect(periods[0].best?.after[mode]).toMatchObject({
        rank: 'SS', score: mode === 'practical' ? 104 : 110, chance: 50, caps: [],
      })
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
