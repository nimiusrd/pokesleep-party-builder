import { describe, expect, it } from 'vitest'
import { DEFAULT_EVALUATION_SETTINGS } from './evaluationSettings.ts'
import { createEmptyDraft, createIndividual } from './individual.ts'
import {
  bestItemGains, DEFAULT_ITEM_FILTERS, itemRecommendations, selectItemCandidates, type ItemFilters,
} from './itemRecommendations.ts'
import { rankIndividual } from './rankEvaluation.ts'
import { simulateSubskillSeed } from './subskillSeed.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual } from './types.ts'

const settings = { ...DEFAULT_EVALUATION_SETTINGS, rankMode: 'practical' } as const
const speed = 'おてつだいスピードS'
const food = '食材確率アップS'
const berry = 'きのみの数S'
const levelUp = 'スキルレベルアップS'
const inventory = '最大所持数アップS'
const bonus = 'おてつだいボーナス'
const sleep = '睡眠EXPボーナス'
const exp = 'リサーチEXPボーナス'
const energy = 'げんき回復ボーナス'

// #84 の使用時期・競合と得点だけを再現する合成例。
function sample(species: string, level: number, names: string[], nature = 'まじめ', first = 'ワカクサ大豆', second = first, third = second) {
  return createIndividual({
    ...createEmptyDraft(), species, nature, level,
    ingredients: [{ name: first, count: null }, { name: second, count: null }, { name: third, count: null }],
    subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] })),
  }, species)
}

const duck = sample('クワッス', 14, [food, sleep, levelUp, exp, energy], 'れいせい', 'ワカクサ大豆', 'ふといながねぎ')
const tink = sample('カヌチャン', 14, [berry, speed, levelUp, exp, energy])
const cotton = sample('エルフーン', 51, [food, bonus, energy, speed, exp], 'ひかえめ', 'ひとくちナッツ')
const monkey = sample('ヒコザル', 15, [berry, sleep, speed, 'スキル確率アップM', '最大所持数アップM'], 'なまいき')
const dragon = sample('フライゴン', 55, [inventory, food, sleep, speed, exp], 'おっとり', 'つやつやアボカド')
const mint = sample('ワニノコ', 14, [berry, bonus, inventory, exp, sleep], 'ひかえめ')

function rows(individuals: Individual[], filters: Partial<ItemFilters> = {}) {
  return selectItemCandidates(itemRecommendations(individuals, settings).candidates, { ...DEFAULT_ITEM_FILTERS, ...filters })
}

describe('育成アイテム候補と個体詳細', () => {
  it('たね・ミント・併用の時期を独立に選び、同じLvの未使用時と比べる', () => {
    const individual = sample('クワッス', 14, [food, speed, inventory, bonus, exp], 'ずぶとい')
    const ranked = rankIndividual(individual, settings)
    const gains = bestItemGains(ranked)
    expect(gains).toMatchObject([
      { item: 'seed', start: 25, end: 49, count: 2, delta: 30, before: { score: 84 }, after: { score: 114 } },
      { item: 'mint', start: 70, end: 70, count: 1, delta: 10, before: { score: 90 }, after: { score: 100 } },
      { item: 'both', start: 70, end: 70, count: 5, delta: 40, before: { score: 90 }, after: { rank: 'SSS', score: 130 } },
    ])
    const { periods } = simulateSubskillSeed(ranked)
    for (const gain of gains) {
      const period = periods.find(({ start }) => start === gain.start)!
      expect(gain.before).toEqual(period.before.practical)
      const results = { seed: period.full?.after, mint: period.mint, both: period.full?.both }
      expect(gain.after).toEqual(results[gain.item]?.practical)
    }
  })

  it('同じ上昇幅でも、S止まりの期間を除外してSSになる期間を選ぶ', () => {
    const individual = sample('クワッス', 14, [food, sleep, energy, bonus, exp], 'ずぶとい')
    const ranked = rankIndividual(individual, settings)
    const [now] = simulateSubskillSeed(ranked).periods
    expect(now.full?.after.practical).toMatchObject({ rank: 'S', score: 94 })
    expect(bestItemGains(ranked)).toMatchObject([
      { item: 'seed', start: 70, end: 70, delta: 20, after: { rank: 'SS' } },
      { item: 'both', start: 14, end: 69, delta: 30, after: { rank: 'SS' } },
    ])
  })

  it('食材確率小計が0点でも速度の強化でSからSSに上がる食材役にバッジを出す', () => {
    const individual = sample('クワッス', 25, [speed, bonus, sleep, exp, energy], 'ゆうかん')
    expect(bestItemGains(rankIndividual(individual, settings))).toMatchObject([
      { item: 'seed', count: 1, before: { rank: 'S', score: 90 }, after: { rank: 'SS', score: 100, chance: 0 } },
    ])
  })

  it('スキル役で得点がSS相当でもランク上限でAになる場合はバッジを出さない', () => {
    const individual = sample('ヒコザル', 25, [speed, bonus, berry, sleep, 'スキル確率アップS'], 'ゆうかん')
    const ranked = rankIndividual(individual, { ...settings, rankMode: 'complete' })
    const [now] = simulateSubskillSeed(ranked).periods
    expect(now.full?.after.complete).toMatchObject({ provisionalRank: 'SS', rank: 'A' })
    expect(bestItemGains(ranked)).toEqual([])
  })

  it('きのみ役の全強化では速度の加点と食材確率の減点をどちらも反映する', () => {
    const individual = sample('ワニノコ', 50, [berry, speed, food, bonus, exp], 'ひかえめ')
    const ranked = rankIndividual(individual, { ...settings, rankMode: 'complete' })
    expect(bestItemGains(ranked)).toMatchObject([
      { item: 'seed', count: 2, delta: 5, after: { rank: 'SS', score: 90 } },
      { item: 'mint', count: 1, delta: 20, after: { rank: 'SS', score: 105 } },
      { item: 'both', count: 3, delta: 25, after: { rank: 'SSS', score: 110 } },
    ])
  })

  it.each([
    { individual: sample('ワニノコ', 25, [berry, speed, bonus, exp, sleep]), item: 'seed', reason: 'たね単独と同点' },
    { individual: sample('ワニノコ', 50, [berry, bonus, inventory, 'おてつだいスピードM', sleep], 'ひかえめ'), item: 'mint', reason: 'ミント単独と同点' },
    { individual: cotton, item: 'seed', reason: '未使用より高くてもたね単独より低い' },
    { individual: { ...cotton, mintUsed: true }, item: 'seed', reason: 'ミント使用済み' },
  ])('併用バッジを表示しない場合（$reason）', ({ individual, item }) => {
    const gains = bestItemGains(rankIndividual(individual, settings))
    expect(gains.map((gain) => gain.item)).toEqual([item])
  })

  it.each([
    [duck, 'seed', 14, 49, 'S', 80, 'SS', 100, 1],
    [tink, 'seed', 25, 49, 'A', 75, 'S', 85, 1],
    [cotton, 'seed', 51, 69, 'SS', 113, 'SSS', 133, 1],
    [mint, 'mint', 14, 70, 'A', 70, 'SS', 90, 2],
    [sample('ヨーギラス', 16, [sleep, berry, levelUp, exp, speed], 'ずぶとい', 'あったかジンジャー'),
      'mint', 16, 70, 'C', 33, 'B', 43, 1],
    [sample('リザードン', 66, ['食材確率アップM', sleep, speed, levelUp, 'おてつだいスピードM'],
      'ずぶとい', 'マメミート', 'マメミート', 'げきからハーブ'), 'mint', 66, 70, 'B', 56, 'A', 66, 1],
  ] as const)('$species の代表案は個体詳細と同じLv・評価条件で比較する', (individual, item, start, end, rank, score, next, after, rankGain) => {
    const [plan] = rows([individual])[0].plans
    expect(plan).toMatchObject({
      item, start, end, certain: { start, end }, before: { rank, score },
      best: { after: { rank: next, score: after }, delta: after - score, rankGain },
    })
    const detail = simulateSubskillSeed(rankIndividual(individual, settings))
    for (const level of [start, end]) {
      const period = detail.periods.find(p => p.start <= level && level <= p.end)!
      expect(period.before.practical).toMatchObject({ rank, score })
      expect((item === 'mint' ? period.mint : period.best?.after)?.practical).toMatchObject({ rank: next, score: after })
      expect(plan.periods).toContainEqual(period)
    }
  })

  it('Lv.24→25、49→50 でたねの確定・抽選を切り替え、期限切れの案は戻さない', () => {
    const now = (level: number) => rows([{ ...tink, level }], { timing: 'now' })
    expect(now(24)).toEqual([])
    expect(now(25)[0].plans).toMatchObject([{ start: 25, end: 49, certain: { start: 25, end: 49 } }])
    expect(now(49)[0].plans).toMatchObject([{ start: 49, end: 49, certain: { start: 49, end: 49 } }])
    const [later] = rows([{ ...tink, level: 50 }])
    expect(later.plans).toMatchObject([{
      start: 50, end: 70, certain: null, guaranteedRankUp: false,
      best: { target: { from: speed }, delta: 10 }, worst: { target: { from: levelUp }, delta: 0 },
    }])
    expect(rows([{ ...tink, level: 50 }], { certainOnly: true })).toEqual([])
    expect(rows([{ ...tink, level: 71 }])).toEqual([])
    const blocked = sample('カヌチャン', 49, [berry, speed, sleep, exp, 'おてつだいスピードM'])
    expect(rows([blocked], { includePoints: true })).toEqual([])
  })

  it('Lv.69→70 の加点は差分に含めず、点差のみの区間と確定期間を分ける', () => {
    const quag = sample('ヌオー', 60, [bonus, '食材確率アップM', sleep, speed, exp], 'やんちゃ', 'あじわいキノコ')
    expect(rows([monkey, quag])).toEqual([])
    const withPoints = { includePoints: true }
    const [first, second] = rows([monkey], withPoints)[0].plans
    expect(first).toMatchObject({
      start: 50, end: 69, certain: { start: 50, end: 70 }, before: { rank: 'SS', score: 100 },
      best: { rankGain: 0, delta: 10, after: { rank: 'SS', score: 110 } },
    })
    expect(second).toMatchObject({
      start: 70, end: 70, before: { rank: 'SS', score: 110 },
      best: { rankGain: 0, delta: 10, after: { rank: 'SS', score: 120 } },
    })
    expect(rows([quag], withPoints)[0].plans[0]).toMatchObject({
      start: 70, end: 70, before: { rank: 'SSS', score: 130 },
      best: { rankGain: 0, delta: 10, after: { rank: 'SSS', score: 140 } },
    })
    const [complete] = itemRecommendations([monkey], DEFAULT_EVALUATION_SETTINGS).candidates
    expect(complete.plans).toMatchObject([{ start: 50, end: 70, before: { score: 110 } }])
    expect(rows([{ ...monkey, level: 70 }], withPoints)[0].plans).toMatchObject([{ start: 70, end: 70 }])
  })

  it('フライゴンはLv.70で3通り中2通りが上昇。0点の競合も最悪結果に含める', () => {
    const [now, later] = rows([{ ...dragon, level: 69 }])[0].plans
    expect(now).toMatchObject({ start: 69, end: 69, outcomes: [{}, {}] })
    expect(later).toMatchObject({
      start: 70, end: 70, certain: null, guaranteedRankUp: false, before: { rank: 'S', score: 95 },
      outcomes: [
        { target: { from: food }, after: { rank: 'SS', score: 115 } },
        { target: { from: speed }, after: { rank: 'SS', score: 105 } },
        { target: { from: inventory }, after: { rank: 'S', score: 95 } },
      ],
    })
    expect(later.best).toBe(later.outcomes[0])
    expect(later.worst).toBe(later.outcomes[2])
    expect(rows([{ ...dragon, level: 70 }])[0].plans).toMatchObject([{ start: 70, end: 70 }])
  })

  it('全結果で上昇する抽選と、強化先が確定する案を区別する', () => {
    const bothUp = sample('クワッス', 25, [speed, food, exp, energy, sleep])
    expect(rows([bothUp])[0].plans).toMatchObject([{
      certain: null, guaranteedRankUp: true, best: { delta: 20 }, worst: { delta: 10 },
    }])
    expect(rows([bothUp], { certainOnly: true })).toEqual([])
  })

  it('エルフーンはLv.69までたねでSSSが確定し、Lv.70では速度との抽選になる', () => {
    const [now, later] = rows([cotton])[0].plans
    expect(rows([cotton], { timing: 'now' })[0].plans).toEqual([now])
    expect(now).toMatchObject({
      start: 51, end: 69, certain: { start: 51, end: 69 }, best: { rankGain: 1, delta: 20 },
    })
    expect(later).toMatchObject({
      start: 70, certain: null, guaranteedRankUp: false,
      best: { target: { from: food }, after: { rank: 'SSS' } },
      worst: { target: { from: speed }, after: { rank: 'SS' } },
    })
  })

  it('併用は単独の最良結果を超える場合だけ提案し、使用済みならたねだけにする', () => {
    const mix = sample('クワッス', 25, [food, 'おてつだいスピードM', bonus, energy, exp], 'ようき')
    const plans = rows([mix])[0].plans
    expect(plans).toMatchObject([
      { item: 'both', cost: { seed: 1, mint: 1 }, before: { rank: 'S' }, best: { rankGain: 2, delta: 50, after: { rank: 'SSS' } } },
      { item: 'mint', best: { rankGain: 1, delta: 30 } },
      { item: 'seed', best: { rankGain: 1, delta: 20 } },
    ])
    expect(rows([{ ...mix, mintUsed: true }])[0].plans).toMatchObject([{ item: 'seed' }])
    expect(rows([tink, mint], { item: 'both' })).toEqual([])
    expect(rows([{ ...mint, mintUsed: true }], { includePoints: true })).toEqual([])
  })

  it('併用で速度を引いたときだけランクが上がり、所持数なら点差のみになる', () => {
    const mixedDraw = sample('クワッス', 25, [speed, inventory, sleep, exp, energy], 'ずぶとい')
    expect(rows([mixedDraw])[0].plans).toMatchObject([{
      item: 'both', certain: null, guaranteedRankUp: false, before: { rank: 'B', score: 40 },
      best: { target: { from: speed }, after: { rank: 'A', score: 60 }, rankGain: 1, delta: 20 },
      worst: { target: { from: inventory }, after: { rank: 'B', score: 50 }, rankGain: 0, delta: 10 },
    }])
    expect(rows([mixedDraw], { certainOnly: true })).toEqual([])
  })

  it('ランク上昇の時期が確定期間より短い場合は、Lv.70で再判定する', () => {
    const early = sample('カヌチャン', 49, [berry, speed, exp, bonus, sleep], 'ずぶとい')
    const seedOnly = { item: 'seed' } as const
    expect(rows([early], seedOnly)[0].plans).toMatchObject([{
      start: 49, end: 69, certain: { start: 49, end: 70 }, best: { rankGain: 1 },
    }])
    const unlocked = { ...early, level: 70 }
    expect(rows([unlocked], seedOnly)).toEqual([])
    expect(rows([unlocked], { ...seedOnly, includePoints: true })[0].plans).toMatchObject([{
      start: 70, end: 70, best: { rankGain: 0, delta: 10 },
    }])
  })

  it('空の手持ちと進化先・Lv・サブスキルが不明な個体を順位に入れない', () => {
    expect(itemRecommendations([], settings)).toEqual({ candidates: [], pending: [] })
    const { candidates, pending } = itemRecommendations([
      { ...duck, species: 'イーブイ' }, { ...tink, level: null }, { ...mint, subskills: mint.subskills.slice(0, 4) },
    ], settings)
    expect(candidates).toEqual([])
    expect(pending.map(p => p.missing)).toEqual([['進化先'], ['現在Lv'], ['サブスキルLv80の名前']])
    for (const level of [0, -1, 24.5]) {
      expect(itemRecommendations([{ ...mint, level }], settings)).toMatchObject({
        candidates: [], pending: [{ missing: ['現在Lv'] }],
      })
    }
  })
})

describe('候補の並べ替え', () => {
  const big = { ...sample('ヒコザル', 15, [sleep, 'スキル確率アップS', energy, speed, exp], 'おとなしい'), id: 'big' }
  const tied = { ...tink, id: '同種・同SP' }
  const roster = [dragon, tied, monkey, tink, duck, big, cotton, mint, duck]
  const order = (filters: Partial<ItemFilters>) => rows(roster, filters).map(row => row.individual.id)
  it('上昇幅は段階数・点差・保証・残りLv順、同順位は手持ち順。重複はIDで除く', () => {
    expect(order({ includePoints: true })).toEqual([
      big.id, mint.id, duck.id, cotton.id, dragon.id, tied.id, tink.id, monkey.id,
    ])
  })
  it('確定時期は開始と終了までの残りLvを比べ、点差のみの確定も抽選より先に置く', () => {
    expect(order({ sort: 'timing', includePoints: true })).toEqual([
      cotton.id, duck.id, mint.id, big.id, tied.id, tink.id, monkey.id, dragon.id,
    ])
  })
  it('絞り込みとソートごとに同一個体の代表案を選び直す', () => {
    const two = sample('クワッス', 14, [speed, food, inventory, '最大所持数アップM', exp],
      'まじめ', 'ワカクサ大豆', 'ふといながねぎ')
    const candidates = itemRecommendations([two], settings).candidates
    const choose = (filters: Partial<ItemFilters>) =>
      selectItemCandidates(candidates, { ...DEFAULT_ITEM_FILTERS, includePoints: true, ...filters })[0].plans[0]
    expect(choose({})).toMatchObject({ start: 25, certain: null, best: { rankGain: 1 } })
    expect(choose({ sort: 'timing' })).toMatchObject({ start: 14, end: 24, best: { rankGain: 0 } })
    expect(choose({ timing: 'now' })).toMatchObject({ start: 14, end: 24 })
    expect(choose({ includePoints: false })).toMatchObject({ start: 25 })
  })
})
