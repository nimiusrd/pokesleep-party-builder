import { describe, expect, it } from 'vitest'
import { publishedMasterCatalog } from '../data/masterCatalog.ts'
import { evaluateIndividual, evaluatePartyMember, evaluatedAsIndividual, evaluateTrainingPreview } from './evaluation.ts'
import { DEFAULT_EVALUATION_SETTINGS, type EvaluationSettings } from './evaluationSettings.ts'
import { createEmptyDraft, createIndividual } from './individual.ts'
import { rankEvaluated, rankIndividual, resolveRankedMainSkill } from './rankEvaluation.ts'
import { chanceLimit, rankFromScore, RANK_TABLE_VERSION } from './rankTable.ts'
import { createParty } from './party.ts'
import { summarizeParty } from './partySummary.ts'
import { SUBSKILL_UNLOCK_LEVELS, type IndividualDraft } from './types.ts'

const berry = 'きのみの数S'
const speedM = 'おてつだいスピードM'
const speedS = 'おてつだいスピードS'
const ingredientM = '食材確率アップM'
const ingredientS = '食材確率アップS'
const skillM = 'スキル確率アップM'
const skillS = 'スキル確率アップS'
const bonus = 'おてつだいボーナス'
const soy = 'ワカクサ大豆'
const leek = 'ふといながねぎ'
const oil = 'ピュアなオイル'
const neutral = ['最大所持数アップS', '睡眠EXPボーナス', 'げんき回復ボーナス', 'リサーチEXPボーナス', '最大所持数アップM']

function individual(
  names: readonly (string | null)[] = [],
  overrides: Partial<IndividualDraft> = {},
) {
  return createIndividual({
    ...createEmptyDraft(),
    species: 'クワッス',
    specialty: '食材',
    nature: 'まじめ',
    level: 8,
    ingredients: [
      { name: soy, count: 1 },
      { name: soy, count: 2 },
      { name: soy, count: 3 },
    ],
    subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, index) => ({
      unlockLevel,
      name: index < names.length ? names[index] : neutral[index],
    })),
    ...overrides,
  }, 'candidate')
}

function settings(overrides: Partial<EvaluationSettings> = {}): EvaluationSettings {
  return { ...DEFAULT_EVALUATION_SETTINGS, rankMode: 'practical', ...overrides }
}

const abb: IndividualDraft['ingredients'] = [
  { name: soy, count: 1 },
  { name: leek, count: 2 },
  { name: leek, count: 3 },
]

describe('スキル役のきのみの数Sと最大所持数アップ', () => {
  const inventoryS = '最大所持数アップS'
  const inventoryM = '最大所持数アップM'
  const inventoryL = '最大所持数アップL'
  const sleep = '睡眠EXPボーナス'

  it.each([
    ['りゅうせいぐん(きのみバースト)', 2],
    ['つきのひかり(げんきチャージS)', 2],
    ['サイコブレイク(きのみゾーン)', 1.5],
    ['たくわえる(エナジーチャージS)', 1.5],
    ['エナジーチャージS(ゆめのかけら)', 1.5],
    ['エナジーチャージM', 1.5],
    ['おてつだいサポートS', 1],
    ['おてつだいサポートM', 1],
    ['おてつだいブースト(でんき)', 1],
    ['おてつだいカバーS', 1],
    ['ゆびをふる', 1],
    ['マイナス(料理パワーアップS)', 0.5],
    ['料理チャンスS', 0.5],
    ['ビルドアップ(料理アシストS)', 0.5],
    ['マジカルフレイム(料理アドバンスS)', 0.5],
    ['きのみジュース(げんきオールS)', 0],
    ['げんきエールS', 0],
    ['ほっぺすりすり(げんきエールS)', 0],
    ['いやしのはどう(げんきエールS)', 0],
    ['プラス(食材ゲットS)', 0],
    ['食材セレクトS', 0],
    ['きょううん(食材セレクトS)', 0],
    ['はどうだん(ゆめのかけらゲットS)', 0],
    ['スキルコピー', 2],
    [null, 2],
  ] as const)('メインスキル %s の配点を確率小計から除外する', (mainSkill, base) => {
    const candidate = individual([berry, skillM, skillS, bonus, sleep], {
      species: 'テスト用', specialty: 'スキル', mainSkill,
    })
    const { complete } = rankIndividual(candidate, settings()).results
    expect(complete.slots[0].base).toBe(base)
    expect(complete).toMatchObject({ score: 100 + base * 10, chance: 70 })
  })

  it('個体の記録が空なら評価する姿のメインスキルを使い、記録があれば優先する', () => {
    const candidate = individual([skillM, skillS, bonus, berry, inventoryM], { species: 'ミミッキュ' })
    const ranked = rankIndividual(candidate, settings())
    expect(ranked.mainSkill).toMatchObject({ classified: 'きのみバースト', source: 'master' })
    expect(ranked.results.complete).toMatchObject({ score: 130, rank: 'SSS', chance: 70 })
    const mew = individual([skillM, skillS, bonus, berry, sleep], {
      species: 'ミュウ', mainSkill: 'オールマイティー(料理チャンスS)',
    })
    const recorded = rankIndividual(mew, settings({ rankRole: 'skill' }))
    expect(recorded.mainSkill).toMatchObject({ classified: '料理チャンスS', source: 'individual' })
    expect(recorded.results.complete.score).toBe(105)
  })

  it('ヘラクロスはきのみの数Sと所持数Sが各0.5点でAに届く', () => {
    const candidate = individual([skillM, berry, inventoryS, sleep, 'スキルレベルアップM'], { species: 'ヘラクロス' })
    const ranked = rankIndividual(candidate, settings())
    for (const result of Object.values(ranked.results)) {
      expect(result.slots.map(slot => slot.score)).toEqual([50, 5, 5, 0, 0])
      expect(result).toMatchObject({ rank: 'A', score: 60, chance: 50 })
    }
  })

  it('ムウマージの実用はLv.80のきのみの数Sと所持数Mに30%を掛け、13.05点でSSSになる', () => {
    const candidate = individual([skillM, bonus, inventoryM, skillS, berry], {
      species: 'ムウマージ', level: 50, nature: 'なまいき',
    })
    const { practical, complete } = rankIndividual(candidate, settings()).results
    expect(practical.slots[2]).toMatchObject({ base: 1, weight: 3, score: 3 })
    expect(practical.slots[4]).toMatchObject({ base: 0.5, weight: 3, score: 1.5 })
    expect(practical).toMatchObject({ rank: 'SSS', score: 130.5, chance: 96 })
    expect(complete).toMatchObject({ rank: 'SSS', score: 145, chance: 100 })
  })

  it('進化先のメインスキルと基準所持数を取込プレビューでも使う', () => {
    const candidate = individual([skillM, skillS, speedM, berry, inventoryM], {
      species: 'イーブイ', mainSkill: '食材ゲットS',
    })
    const config = settings({ evolutionByIndividualId: { candidate: '0196' } })
    const ranked = rankIndividual(candidate, config)
    expect(ranked.evaluated).toMatchObject({ mainSkill: 'エナジーチャージM', baseInventory: 21 })
    expect(ranked.results.complete).toMatchObject({ score: 115, rank: 'SS' })
    const { input } = evaluateTrainingPreview(candidate, config, [], '0196')
    expect(rankEvaluated(input, config).results).toEqual(ranked.results)
  })

  it.each([
    [15, [0.5, 1, 1], 0.5],
    [16, [0.5, 1, 1], 0],
    [22, [0.5, 1, 1], 0],
    [23, [0.5, 0.5, 0.5], 0],
    [27, [0.5, 0.5, 0.5], 0],
    [28, [0, 0, 0], 0],
    [null, [0, 0, 0], 0],
  ] as const)('基準所持数 %s でS・M・Lをきのみの数Sの有無で採点する', (capacity, withBerry, withoutBerry) => {
    const catalog = structuredClone(publishedMasterCatalog)
    catalog.pokemonById.get('0702')!.baseInventory = capacity
    for (const [index, name] of [inventoryS, inventoryM, inventoryL].entries()) {
      for (const other of [berry, sleep]) {
        const candidate = individual([skillM, skillS, speedM, other, name], { species: 'デデンネ' })
        const input = evaluateIndividual(candidate, settings(), catalog)
        const { complete } = rankEvaluated(input, settings()).results
        const base = other === berry ? withBerry[index] : withoutBerry
        expect(complete.slots[4].base).toBe(base)
        const score = 90 + (other === berry ? 5 : 0) + 10 * base
        expect(complete).toMatchObject({ score, rank: score >= 100 ? 'SS' : 'S', chance: 70 })
      }
    }
  })

  it.each([[50, 87.5, 8], [70, 91.5, 10], [80, 95, 10]])(
    'Lv.%iで両方が揃う枠の係数を使い、所持数は合計1点までとする',
    (level, score, weight) => {
      const candidate = individual([inventoryS, skillM, skillS, berry, inventoryM], { species: 'エーフィ', level })
      const { practical, complete } = rankIndividual(candidate, settings()).results
      expect(practical).toMatchObject({ score, chance: 70 })
      expect(practical.slots[0]).toMatchObject({ base: 0.5, weight })
      expect(complete.score).toBe(95)
      expect(complete.slots[4]).toMatchObject({ base: 0.5, score: 5 })
    },
  )

  it('重複枠は上限を消費せず、所持数が加点されても確率上限を維持する', () => {
    const candidate = individual([inventoryS, inventoryS, bonus, inventoryM, berry], { species: 'ミミッキュ' })
    const { practical, complete } = rankIndividual(candidate, settings()).results
    expect(practical.slots.map(slot => slot.score)).toEqual([1.5, 0, 30, 1.5, 6])
    expect(complete).toMatchObject({ score: 60, chance: 0, provisionalRank: 'A', rank: 'B' })
  })
})

describe('rank table v3', () => {
  it.each([
    ['berry', [40, 60, 80, 90, 110], 'A'],
    ['ingredient', [40, 60, 80, 100, 130], 'A'],
    ['skill', [40, 60, 70, 100, 130], 'S'],
  ] as const)('includes every %s boundary and distinguishes the tenth below', (role, thresholds, at78) => {
    const ranks = ['C', 'B', 'A', 'S', 'SS', 'SSS']
    thresholds.forEach((score, index) => {
      expect(rankFromScore(role, score - 1)).toBe(ranks[index])
      expect(rankFromScore(role, score)).toBe(ranks[index + 1])
    })
    expect(rankFromScore(role, 78)).toBe(at78)
  })

  it.each([
    [-1, 'B'], [0, 'B'], [1, 'A'], [39, 'A'], [40, null], [41, null],
  ] as const)('only caps the skill role at %i tenths of weighted chance', (chance, skill) => {
    expect(chanceLimit('skill', chance)).toBe(skill)
    expect(chanceLimit('ingredient', chance)).toBeNull()
    expect(chanceLimit('berry', chance)).toBeNull()
  })

  // #82 の採点用入力を現行の配点で評価する。SPは例の識別用。
  it.each([
    ['クワッス', 534, 13, '食材', 'さみしがり', ['ワカクサ大豆', 'ふといながねぎ', 'ふといながねぎ'],
      [bonus, 'スキルレベルアップS', ingredientS, ingredientM, skillS], 'SS', 127, 'SSS', 135],
    ['ウパー', 449, 15, '食材', 'なまいき', ['リラックスカカオ', 'リラックスカカオ', 'リラックスカカオ'],
      ['スキルレベルアップM', ingredientS, ingredientM, bonus, '最大所持数アップM'], 'SS', 124, 'SSS', 130],
    ['ミズゴロウ', 668, 15, 'きのみ', 'わんぱく', ['ワカクサコーン', 'ワカクサコーン', 'モーモーミルク'],
      [berry, '最大所持数アップS', ingredientM, speedM, skillS], 'S', 80, 'S', 85],
    ['ヒコザル', 649, 15, 'スキル', 'なまいき', ['げきからハーブ', 'あったかジンジャー', 'めざましコーヒー'],
      [berry, '睡眠EXPボーナス', speedS, skillM, '最大所持数アップM'], 'SS', 100, 'SS', 110],
    ['ヒコザル', 544, 15, 'スキル', 'おとなしい', ['げきからハーブ', 'げきからハーブ', 'めざましコーヒー'],
      [bonus, '最大所持数アップL', 'げんき回復ボーナス', skillS, '最大所持数アップS'], 'S', 76, 'S', 80],
    ['ラウドボーン', 4213, 62, '食材', 'れいせい', ['とくせんリンゴ', 'とくせんリンゴ', 'とくせんリンゴ'],
      ['スキルレベルアップM', speedS, speedM, ingredientM, '最大所持数アップM'], 'SS', 127, 'SSS', 135],
    ['カヌチャン', 516, 14, 'きのみ', 'なまいき', ['あんみんトマト', 'あんみんトマト', 'リラックスカカオ'],
      [bonus, '最大所持数アップS', 'げんき回復ボーナス', 'スキルレベルアップS', berry], 'B', 48, 'SS', 90],
    ['カヌチャン', 515, 16, 'きのみ', 'せっかち', ['あんみんトマト', 'あんみんトマト', 'ほっこりポテト'],
      [berry, bonus, '最大所持数アップS', speedS, 'スキルレベルアップS'], 'SS', 102, 'SS', 105],
    ['パンプジン', 3101, 54, '食材', 'ゆうかん', ['ずっしりカボチャ', 'ずっしりカボチャ', 'ずっしりカボチャ'],
      ['スキルレベルアップM', 'リサーチEXPボーナス', speedM, speedS, bonus], 'S', 87, 'SS', 110],
  ] as const)('scores #82 %s SP%i', (species, _sp, level, specialty, nature, food, skills, rank, score, finalRank, finalScore) => {
    const candidate = individual(skills, {
      species, form: species === 'ウパー' ? 'パルデア' : null, level, specialty, nature,
      ingredients: food.map((name) => ({ name, count: null })) as IndividualDraft['ingredients'],
    })
    const result = rankIndividual(candidate, settings())
    expect(result.tableVersion).toBe('3')
    expect(result).toMatchObject({ rank, score, mode: 'practical' })
    expect(result.results.practical).toMatchObject({ rank, score })
    expect(result.results.complete).toMatchObject({ rank: finalRank, score: finalScore })
    expect(rankIndividual({ ...candidate, sp: 1 }, settings({ rankMode: 'complete' }))).toMatchObject({
      rank: finalRank, score: finalScore, results: result.results,
    })
  })

  it.each([
    [70, [berry, '最大所持数アップL'], 138, 'SSS', 8],
    [80, ['最大所持数アップL', berry], 108, 'SS', 3],
  ] as const)('weights a late berry finder before Lv%i without a rank cap', (level, last, score, rank, weight) => {
    const candidate = individual([bonus, speedM, speedS, ...last], {
      species: 'ミズゴロウ', nature: 'ゆうかん', level: level - 1,
    })
    const before = rankIndividual(candidate, settings({ partyTargetLevel: 100 }))
    expect(before).toMatchObject({
      role: 'berry', score, provisionalRank: rank, rank, caps: [],
    })
    expect(before.slots.find((slot) => slot.name === berry)).toMatchObject({ base: 6, weight, score: 6 * weight })
    expect(before.results.complete).toMatchObject({ score: 150, rank: 'SSS', caps: [] })
    const after = rankIndividual({ ...candidate, level }, settings({ partyMode: 'current' })).results.practical
    expect(after).toMatchObject({ score: 150, rank: 'SSS', caps: [] })
    expect(after.slots.map(({ weight }) => weight)).toEqual([10, 10, 10, 10, level === 70 ? 3 : 10])
  })

  it('allows practical SSS even when berry finding unlocks at Lv80', () => {
    const candidate = individual([bonus, speedM, speedS, '睡眠EXPボーナス', berry], {
      species: 'ピカチュウ', nature: 'いじっぱり', level: 50,
    })
    const { practical } = rankIndividual(candidate, settings()).results
    expect(practical).toMatchObject({ score: 113, rank: 'SSS', caps: [] })
  })

  it('does not cap other roles for a late berry finder', () => {
    const last = [speedM, bonus, speedS, skillM, berry]
    const skill = rankIndividual(individual(last, { species: 'ヒコザル' }), settings())
    expect(skill).toMatchObject({ score: 106, chance: 40, rank: 'SS', caps: [] })
    const food = rankIndividual(individual([speedM, bonus, speedS, ingredientM, berry]), settings())
    expect(food).toMatchObject({ score: 132, chance: 32, rank: 'SSS', caps: [] })
  })

  it('allows SS without berry finding in both modes', () => {
    const candidate = individual([bonus, speedM, speedS], { species: 'ピカチュウ', nature: 'ゆうかん' })
    for (const result of Object.values(rankIndividual(candidate, settings()).results)) {
      expect(result).toMatchObject({ score: 90, provisionalRank: 'SS', rank: 'SS', caps: [] })
    }
    const early = rankIndividual(individual([speedM, speedS, berry], { species: 'ピカチュウ', nature: 'ゆうかん' }), settings())
    expect(early).toMatchObject({ score: 120, rank: 'SSS', caps: [] })
  })

  it.each([
    [[berry], 'まじめ', 60, 'A'],
    [[speedM, speedS], 'ゆうかん', 60, 'A'],
    [[berry, speedS], 'おくびょう', 60, 'A'],
    [[berry, ingredientS], 'ようき', 65, 'A'],
    [[berry, ingredientM], 'まじめ', 55, 'B'],
    [[berry], 'れいせい', 55, 'B'],
    [[berry, ingredientM], 'ひかえめ', 35, 'C'],
    [[bonus, speedM, speedS], 'いじっぱり', 95, 'SS'],
  ] as const)('scores berry builds by points alone: %s, %s', (skills, nature, score, rank) => {
    const candidate = individual(skills, { species: 'ピカチュウ', nature })
    for (const result of Object.values(rankIndividual(candidate, settings()).results)) {
      expect(result).toMatchObject({ score, chance: 0, provisionalRank: rank, rank, caps: [] })
    }
  })

  it('weights the berry role ingredient penalty without rounding or adding to chance', () => {
    const candidate = individual([berry, bonus, speedM, skillS, ingredientM], { species: 'ピカチュウ' })
    const { practical, complete } = rankIndividual(candidate, settings()).results
    expect(practical).toMatchObject({ score: 113.5, chance: 0, rank: 'SSS' })
    expect(complete).toMatchObject({ score: 110, chance: 0, rank: 'SSS' })
  })

  it.each(SUBSKILL_UNLOCK_LEVELS)('holds an unread Lv%i slot in both modes', (level) => {
    const candidate = individual([], { species: 'ミズゴロウ' })
    candidate.subskills = candidate.subskills.filter((slot) => slot.unlockLevel !== level)
    for (const result of Object.values(rankIndividual(candidate, settings()).results)) {
      expect(result).toMatchObject({ rank: 'pending', score: null, caps: [], missing: [`サブスキルLv${level}の名前`] })
    }
  })

  it('counts S and M once each, both signs of nature and only one bonus', () => {
    const candidate = individual([speedS, speedM, speedS, bonus, bonus], { nature: 'ひかえめ' })
    const result = rankIndividual(candidate, settings())
    expect(result).toMatchObject({ score: 109, chance: 25, rank: 'SS' })
    expect(result.results.complete.score).toBe(115)
    expect(result.slots.map(({ score }) => score)).toEqual([10, 20, 0, 24, 0])
    expect(result.reasons.join('')).toContain('スピード↓（-1点）')
  })

  // #89 で元の性格・サブスキルが示されていない4例は、構成以外の小計を再現する合成入力。
  it.each([
    ['カメックス', 6356, ['モーモーミルク', 'リラックスカカオ', 'モーモーミルク'],
      [ingredientM, speedM], 'ABA', 'B', 45, 'B', 45],
    ['リザードン', 5661, ['マメミート', 'マメミート', 'げきからハーブ'],
      [ingredientM, neutral[1], neutral[2], neutral[3], ingredientS], 'AAC', 'B', 56, 'A', 70],
    ['マスカーニャ', 6076, ['ほっこりポテト', 'モーモーミルク', 'あったかジンジャー'],
      [ingredientM, speedM, speedS], 'ABC', 'B', 50, 'B', 50],
    ['クワッス', 533, [soy, leek, leek],
      [ingredientS, neutral[1], neutral[2], neutral[3], speedM], 'ABB', 'A', 61, 'A', 75],
  ] as const)('scores the #89 example for %s SP%i', (species, _sp, food, skills, pattern, rank, score, finalRank, finalScore) => {
    const candidate = individual(skills, {
      species, level: species === 'クワッス' ? 12 : 60,
      ingredients: food.map((name) => ({ name, count: null })) as IndividualDraft['ingredients'],
    })
    const result = rankIndividual(candidate, settings())
    expect(result.results.practical).toMatchObject({ rank, score, composition: { pattern } })
    expect(result.results.complete).toMatchObject({ rank: finalRank, score: finalScore, composition: { pattern } })
  })

  it.each([
    ['AAA', [soy, soy, soy], 40, 'SSS'],
    ['ABB', [soy, leek, leek], 35, 'SSS'],
    ['AAB', [soy, soy, leek], 10, 'SS'],
    ['AAC', [soy, soy, oil], 10, 'SS'],
    ['ABA', [soy, leek, soy], -15, 'S'],
    ['ABC', [soy, leek, oil], -20, 'S'],
  ] as const)('scores %s once with no composition cap before and after Lv60', (pattern, names, points, rank) => {
    const candidate = individual([ingredientM, ingredientS, speedM], {
      nature: 'れいせい',
      ingredients: names.map((name) => ({ name, count: null })) as IndividualDraft['ingredients'],
    })
    for (const level of [59, 60]) {
      const ranked = rankIndividual({ ...candidate, level }, settings({ targetIngredient: 'モーモーミルク' }))
      expect(ranked.evaluated.assumedSpecies).toBe('ウェーニバル')
      expect(ranked.evaluated.ingredients[2].unlocked).toBe(level === 60)
      for (const result of Object.values(ranked.results)) {
        expect(result).toMatchObject({
          composition: { pattern, score: points }, score: 105 + points, chance: 85, rank, caps: [],
        })
      }
    }
  })

  it.each([
    ['ABA', soy, 104, 'SS', 115],
    ['ABC', oil, 99, 'S', 110],
  ] as const)('applies the %s deduction to the total only at the practical SS boundary', (pattern, third, score, rank, complete) => {
    const candidate = individual([ingredientM, ingredientS, bonus, speedM, speedS], {
      level: 50, nature: 'さみしがり',
      ingredients: [abb[0], abb[1], { name: third, count: null }],
    })
    const results = rankIndividual(candidate, settings()).results
    expect(results.practical).toMatchObject({ composition: { pattern }, score, rank, chance: 60, caps: [] })
    expect(results.complete).toMatchObject({ score: complete, rank: 'SS', chance: 60, caps: [] })
  })

  it.each([
    ['ABA', soy, 130, 'SSS'],
    ['ABC', oil, 125, 'SS'],
  ] as const)('checks the complete SSS boundary for %s with both ingredient skills and a favorable nature', (pattern, third, score, rank) => {
    const candidate = individual([ingredientM, ingredientS, bonus, speedM, speedS], {
      nature: 'れいせい',
      ingredients: [abb[0], abb[1], { name: third, count: null }],
    })
    expect(rankIndividual(candidate, settings()).results.complete).toMatchObject({
      composition: { pattern }, score, rank, chance: 85, caps: [],
    })
  })

  it('keeps composition independent of counts, automatic tie breaking and manual targets', () => {
    const candidate = individual([ingredientM], { ingredients: abb })
    const automatic = rankIndividual(candidate, settings())
    expect(automatic).toMatchObject({
      targetIngredient: leek, targetIngredientAssumed: true, composition: { pattern: 'ABB', score: 35 }, score: 75,
    })
    const aab = individual([], { ingredients: [abb[0], abb[0], abb[2]] })
    expect(rankIndividual(aab, settings())).toMatchObject({ targetIngredient: soy, score: 10 })
    for (const targetIngredient of [soy, leek, oil]) {
      const manual = rankIndividual(candidate, settings({ targetIngredient }))
      expect(manual).toMatchObject({ targetIngredient, targetIngredientAssumed: false, results: automatic.results })
    }
    candidate.ingredients[0].count = 99
    expect(rankIndividual(candidate, settings()).results).toEqual(automatic.results)
  })

  it('ranks by total score even when ingredient chance is zero or negative', () => {
    const candidate = individual([speedM, speedS, bonus])
    for (const result of Object.values(rankIndividual(candidate, settings()).results)) {
      expect(result).toMatchObject({
        score: 100, provisionalRank: 'SS', rank: 'SS', chance: 0, caps: [],
      })
    }
    const negative = individual([speedM, speedS, bonus, ingredientS], { nature: 'いじっぱり' })
    expect(rankIndividual(negative, settings()).results).toMatchObject({
      practical: { score: 96, provisionalRank: 'S', rank: 'S', chance: -14, caps: [] },
      complete: { score: 100, provisionalRank: 'SS', rank: 'SS', chance: -10, caps: [] },
    })
  })

  it.each([
    ['いじっぱり', 140, 'SS'],
    ['わんぱく', 130, 'S'],
    ['しんちょう', 130, 'S'],
    ['ようき', 130, 'S'],
  ] as const)('applies the ingredient penalty for %s separately from speed and clears both with a mint', (nature, score, practicalRank) => {
    const candidate = individual([bonus, speedM, speedS, ingredientS, ingredientM], { level: 50, nature })
    const ranked = rankIndividual(candidate, settings())
    expect(ranked.reasons).toContain(`性格「${nature}」食材おてつだい確率↓（-3点）`)
    expect(ranked.results.practical).toMatchObject({
      score: score - 32, chance: -2, rank: practicalRank, caps: [],
    })
    expect(ranked.results.complete).toMatchObject({ score, chance: 30, rank: 'SSS', caps: [] })
    const minted = rankIndividual({ ...candidate, mintUsed: true }, settings())
    expect(minted.results.practical).toMatchObject({ score: 128, chance: 28, rank: 'SS', caps: [] })
    expect(minted.results.complete).toMatchObject({ score: 160, chance: 60, rank: 'SSS', caps: [] })
  })

  it('requires the speed boost from nature to reach SSS with ABB and lowered ingredient chance', () => {
    const candidate = individual([ingredientM, ingredientS, bonus, speedM, speedS], {
      ingredients: abb, nature: 'いじっぱり', level: 50,
    })
    const ranked = rankIndividual(candidate, settings())
    expect(ranked.results.complete).toMatchObject({ score: 135, chance: 30, rank: 'SSS' })
    expect(ranked.results.practical).toMatchObject({ score: 124, chance: 30, rank: 'SS' })
    const other = rankIndividual({ ...candidate, nature: 'ようき' }, settings())
    expect(other.results.complete).toMatchObject({ score: 125, chance: 30, rank: 'SS' })
  })

  it('does not guess B or C for customizable slots with the same first two names', () => {
    const candidate = individual([ingredientM], {
      species: 'ミュウ', ingredients: [abb[0], abb[0], abb[2]],
    })
    expect(rankIndividual(candidate, settings({ rankRole: 'ingredient' }))).toMatchObject({
      composition: { pattern: 'AAB・AAC', score: 10 }, score: 50,
    })
  })

  it.each([0, 1, 2])('holds both modes when ingredient index %i is unread or cannot be mapped', (index) => {
    const candidate = individual([], { level: 12 })
    for (const name of [null, 'モーモーミルク']) {
      candidate.ingredients[index].name = name
      const ranked = rankIndividual(candidate, settings())
      expect(ranked.targetIngredient).toBeNull()
      const missing = name ? `食材${index + 1}枠「${name}」の対応` : `食材${index + 1}枠の名前`
      for (const result of Object.values(ranked.results)) {
        expect(result).toMatchObject({ rank: 'pending', composition: null, score: null, missing: [missing] })
      }
    }
  })

  it('counts only weighted probability skills and relevant nature toward the chance cap', () => {
    const candidate = individual([berry, speedM, bonus, skillM, speedS], { species: 'ヒコザル' })
    const result = rankIndividual(candidate, settings())
    expect(result).toMatchObject({ score: 113, chance: 40, rank: 'SS', caps: [] })
    const down = rankIndividual({ ...candidate, nature: 'むじゃき' }, settings())
    expect(down).toMatchObject({ score: 83, chance: 10, caps: [{ limit: 'A', reason: 'スキル確率補正が1点（0点超4点未満）' }] })
    const noChance = individual([berry, speedM, bonus, speedS], { species: 'ヒコザル', nature: 'ゆうかん' })
    expect(rankIndividual(noChance, settings())).toMatchObject({ score: 88, rank: 'B', provisionalRank: 'S', chance: 0 })
    const food = individual([speedM, speedS, bonus, ingredientM, skillM], { nature: 'ようき' })
    expect(rankIndividual(food, settings())).toMatchObject({ chance: 2, score: 102, rank: 'SS', caps: [] })
  })

  it.each([
    [null, 8, 3, 117, 'SSS'],
    [1, 8, 3, 117, 'SSS'],
    [69, 8, 3, 117, 'SSS'],
    [70, 10, 3, 129, 'SSS'],
    [75, 10, 3, 129, 'SSS'],
    [79, 10, 3, 129, 'SSS'],
    [80, 10, 10, 150, 'SSS'],
    [100, 10, 10, 150, 'SSS'],
  ] as const)('applies the recorded level %s only to practical scoring', (level, weight70, weight80, score, rank) => {
    const candidate = individual([speedM, speedS, '最大所持数アップL', berry, bonus], {
      species: 'ピカチュウ', nature: 'ゆうかん', level,
    })
    const ranked = rankIndividual(candidate, { ...DEFAULT_EVALUATION_SETTINGS, partyTargetLevel: 100 })
    expect(ranked).toMatchObject({
      mode: 'complete', rank: 'SSS', score: 150, missing: [], caps: [],
      evaluated: { currentLevel: level, assumedLevel: level },
    })
    const { practical, complete } = ranked.results
    expect(complete.slots.map(({ weight }) => weight)).toEqual([10, 10, 10, 10, 10])
    expect(practical).toMatchObject({ score, rank, missing: [] })
    expect(practical.slots.map(({ weight }) => weight)).toEqual([10, 10, 10, weight70, weight80])
    if (level == null) expect(ranked.helpingBonusNote).toContain('解放不明')
    expect(candidate.level).toBe(level)
  })

  it('still requires names and an evolution choice with a blank level', () => {
    const candidate = individual([], { ingredients: [{ name: soy, count: null }, abb[1], { name: null, count: 5 }] })
    expect(rankIndividual(candidate, settings()).missing).toEqual(['食材3枠の名前'])
    expect(rankIndividual({ ...candidate, species: 'ピカチュウ' }, settings()).score).toBe(0)
    const eevee = { ...candidate, species: 'イーブイ', level: null }
    expect(rankIndividual(eevee, settings()).missing).toContain('進化先')
    expect(rankIndividual(eevee, settings({ evolutionByIndividualId: { candidate: '0914' } })).missing).toContain('進化先')
    const resolved = rankIndividual(eevee, settings({ evolutionByIndividualId: { candidate: '0134' } }))
    expect(resolved).toMatchObject({ missing: [], rank: 'C', results: { complete: { rank: 'C' } } })
    expect(rankIndividual({ ...candidate, level: null }, settings()).missing).toEqual(['食材3枠の名前'])
    expect(rankIndividual({ ...candidate, nature: '未登録' }, settings()).missing).toContain('性格の対応')
    expect(rankIndividual({ ...candidate, species: null }, settings()).missing).toContain('種族')
    const mew = { ...candidate, species: 'ミュウ' }
    expect(rankIndividual(mew, settings()).missing).toContain('想定する役割')
    expect(rankIndividual(mew, settings({ rankRole: 'skill' })).rank).toBe('C')
    expect(RANK_TABLE_VERSION).toBe('3')
  })

  it.each(['berry', 'ingredient', 'skill'] as const)('awards the same three points for helping bonus in the %s role', (rankRole) => {
    const candidate = individual([bonus], { species: 'ミュウ', specialty: 'オール' })
    const ranked = rankIndividual(candidate, settings({ rankRole }))
    expect(ranked.role).toBe(rankRole)
    for (const result of Object.values(ranked.results)) {
      expect(result.slots[0]).toMatchObject({ name: bonus, base: 3, score: 30 })
      expect(result.chance).toBe(0)
    }
  })

  it.each(SUBSKILL_UNLOCK_LEVELS)('keeps the Lv%i bonus separate from active party members and simulated levels', (level) => {
    const names = SUBSKILL_UNLOCK_LEVELS.map((unlock, i) => unlock === level ? bonus : neutral[i])
    const member = individual(names, { level: 16, species: 'ピカチュウ' })
    const other = { ...individual([], { level: 16, species: 'ピカチュウ' }), id: 'other' }
    const original = structuredClone(member)
    const before = rankIndividual(member, settings())
    expect(before.score).toBe(level === 70 ? 24 : level === 80 ? 9 : 30)
    expect(before.results.complete.score).toBe(30)
    expect(rankIndividual(other, settings()).score).toBe(0)
    const party = createParty('編成', [member.id, null, null, null, null])
    const roster = new Map([[member.id, member], [other.id, other]])
    expect(summarizeParty(party, roster).helpingBonusCount).toBe(level === 10 ? 1 : 0)
    const trained = evaluatePartyMember(member, settings({ partyTargetLevel: 80 }))
    roster.set(member.id, evaluatedAsIndividual(member, trained))
    expect(summarizeParty(party, roster).helpingBonusCount).toBe(1)
    party.slots[0] = other.id
    expect(summarizeParty(party, roster).helpingBonusCount).toBe(0)
    expect(rankIndividual(member, settings({ partyMode: 'current', partyTargetLevel: 80 }))).toEqual(before)
    expect(member).toEqual(original)
  })

  it('separates skill levels and skill identity from activation suitability', () => {
    const candidate = individual(['スキルレベルアップM', 'スキルレベルアップS', skillM], { species: 'プクリン' })
    const config = settings()
    const result = rankIndividual(candidate, config)
    expect(result).toMatchObject({ score: 50, rank: 'B', mainSkill: { source: 'missing' } })
    expect(result.slots.filter(({ name, score }) => name.includes('スキルレベルアップ') && score === 0)).toHaveLength(2)
    expect(result.unconfirmed.join('、')).toContain('発動適性のみ')
    const recorded = rankIndividual({ ...candidate, mainSkill: 'かいりきバサミ(食材セレクトS)' }, config)
    expect(recorded.mainSkill).toEqual({
      display: 'かいりきバサミ(食材セレクトS)', classified: '食材セレクトS', source: 'individual',
    })
    expect(recorded.results).toEqual(result.results)
  })

  it('uses only the recorded effect for Mew and preserves its full display', () => {
    const config = settings({ rankRole: 'skill' })
    const mainSkill = 'オールマイティー(きのみバースト)'
    const mew = individual([], { species: 'ミュウ', specialty: 'オール', mainSkill })
    expect(rankIndividual(mew, config).mainSkill).toEqual({
      display: mainSkill, classified: 'きのみバースト', source: 'individual',
    })
    const older = rankIndividual({ ...mew, mainSkill: 'オールマイティー' }, config)
    expect(older.mainSkill.classified).toBeNull()
    expect(older.unconfirmed).toContain('オールマイティーの設定中のスキル')
  })

  it('uses the confirmed evolved skill and preserves the original record', () => {
    const candidate = individual([], { species: 'プリン', mainSkill: 'ゆびをふる' })
    const result = rankIndividual(candidate, settings({ rankRole: 'skill' }))
    expect(result.evaluated.recordedMainSkill).toBe('ゆびをふる')
    expect(result.mainSkill).toMatchObject({ display: 'げんきオールS', source: 'master' })
    expect(result.premises.some((line) => line.includes('げんきオールS'))).toBe(true)
  })

  it('uses the individual record when the evolved skill is unverified', () => {
    const catalog = structuredClone(publishedMasterCatalog)
    catalog.pokemonById.get('0914')!.mainSkill = null
    const candidate = individual([], { mainSkill: 'かいりきバサミ(食材セレクトS)' })
    const evaluated = evaluateIndividual(candidate, settings(), catalog)
    expect(evaluated.mainSkill).toBeNull()
    expect(evaluated.notes).toContain('進化後のメインスキルはマスターに未登録です。')
    expect(resolveRankedMainSkill(evaluated)).toEqual({
      display: 'かいりきバサミ(食材セレクトS)', classified: '食材セレクトS', source: 'individual',
    })
  })
})
