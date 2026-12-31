import { describe, expect, it } from 'vitest'
import { publishedMasterCatalog } from '../data/masterCatalog.ts'
import { evaluateIndividual } from './evaluation.ts'
import { DEFAULT_EVALUATION_SETTINGS, type EvaluationSettings } from './evaluationSettings.ts'
import { createEmptyDraft, createIndividual } from './individual.ts'
import { rankIndividual, resolveRankedMainSkill } from './rankEvaluation.ts'
import { rankFromScore, RANK_TABLE_VERSION } from './rankTable.ts'
import { compareSameSpecies } from './sameSpeciesCompare.ts'
import { SUBSKILL_UNLOCK_LEVELS, type IndividualDraft } from './types.ts'

const berry = 'きのみの数S'
const speedM = 'おてつだいスピードM'
const speedS = 'おてつだいスピードS'
const ingredientM = '食材確率アップM'
const ingredientS = '食材確率アップS'
const skillM = 'スキル確率アップM'
const skillS = 'スキル確率アップS'
const bonus = 'おてつだいボーナス'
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
      { name: 'A', count: 1 },
      { name: 'A', count: 2 },
      { name: 'A', count: 3 },
    ],
    subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, index) => ({
      unlockLevel,
      name: index < names.length ? names[index] : neutral[index],
    })),
    ...overrides,
  }, 'candidate')
}

function settings(overrides: Partial<EvaluationSettings> = {}): EvaluationSettings {
  return { ...DEFAULT_EVALUATION_SETTINGS, ...overrides }
}

const abb: IndividualDraft['ingredients'] = [
  { name: 'A', count: 1 },
  { name: 'B', count: 2 },
  { name: 'B', count: 3 },
]

describe('rank table v2', () => {
  it.each([
    [-3, 'C'], [3, 'C'], [4, 'B'], [5, 'B'], [6, 'A'], [7, 'A'],
    [8, 'S'], [9, 'S'], [10, 'SS'], [12, 'SS'], [13, 'SSS'], [14, 'SSS'],
  ] as const)('maps %i points to %s before caps', (score, rank) => {
    expect(rankFromScore(score)).toBe(rank)
  })

  // #48 の12例。指定のない枠には確認済みの0点の効果を入れる。
  it.each([
    ['berry', 60, 'まじめ', [berry], null, 4, 'B', 4, 'B'],
    ['berry', 60, 'まじめ', [berry, bonus], null, 4, 'B', 8, 'S'],
    ['berry', 60, 'まじめ', [berry, speedM, bonus], null, 7, 'A', 11, 'SS'],
    ['berry', 60, 'ゆうかん', [berry, speedM, bonus], null, 9, 'S', 13, 'SSS'],
    ['berry', 60, 'ゆうかん', [speedM, bonus], null, 5, 'B', 9, 'B'],
    ['ingredient', 60, 'まじめ', [], 'A', 4, 'B', 4, 'B'],
    ['ingredient', 60, 'まじめ', [ingredientS, ingredientM, bonus], 'A', 9, 'S', 12, 'SS'],
    ['ingredient', 60, 'ゆうかん', [bonus, ingredientS, '睡眠EXPボーナス', ingredientM], 'B', 6, 'A', 9, 'S'],
    ['ingredient', 70, 'ゆうかん', [bonus, ingredientS, '睡眠EXPボーナス', ingredientM], 'B', 9, 'S', 12, 'SS'],
    ['ingredient', 60, 'ようき', [ingredientM], 'A', 5, 'B', 5, 'B'],
    ['skill', 60, 'なまいき', [skillM, speedS, berry], null, 10, 'SS', 10, 'SS'],
    ['skill', 70, 'むじゃき', [skillM, speedM, berry, bonus], null, 5, 'B', 8, 'A'],
  ] as const)('matches #48 example %# for %s Lv%i in both views', (
    rankRole, targetLevel, nature, skills, targetIngredient, score, rank, teamScore, teamRank,
  ) => {
    const candidate = individual(skills, { nature, ...(targetIngredient === 'B' ? { ingredients: abb } : {}) })
    for (const rankEmphasis of ['role', 'helpingBonus'] as const) {
      const config = settings({ rankRole, rankEmphasis, targetIngredient, targetLevel })
      const single = rankIndividual(candidate, config)
      expect(single.tableVersion).toBe('2')
      expect(single.results.role).toMatchObject({ score, rank })
      expect(single.results.helpingBonus).toMatchObject({ score: teamScore, rank: teamRank })
      expect(single).toMatchObject(single.results[rankEmphasis])
      expect(compareSameSpecies(candidate, [candidate], config).aligned[0]?.ranked).toEqual(single)
    }
  })

  it('uses the assumed form, ignores SP and never reduces a level above the target', () => {
    const low = individual([ingredientM, speedM, bonus], { sp: 10, specialty: 'きのみ' })
    const result = rankIndividual(low, settings())
    expect(RANK_TABLE_VERSION).toBe('2')
    expect(result).toMatchObject({ role: 'ingredient', evaluated: { assumedSpecies: 'ウェーニバル', assumedLevel: 60 } })
    expect(rankIndividual({ ...low, level: 55, sp: 900 }, settings()).results).toEqual(result.results)
    const above = rankIndividual({ ...low, level: 71 }, settings())
    expect(above.evaluated.assumedLevel).toBe(71)
    expect(above.nextUnlock?.level).toBe(80)
    expect(rankIndividual(low, settings({ mode: 'current' })).role).toBe('berry')
  })

  it('counts S and M once each, keeps both signs of nature and applies the team bonus only once', () => {
    const config = settings({ rankRole: 'ingredient', targetLevel: 80 })
    const result = rankIndividual(individual([speedS, speedM, speedS, bonus, bonus], { nature: 'ひかえめ' }), config)
    expect(result.results.role).toMatchObject({ score: 4 + 1 + 2 + 2 - 1, rank: 'S' })
    expect(result.results.helpingBonus.score).toBe(11)
    expect(result.reasons.some(({ kind, text }) => kind === 'minus' && text.includes('スピード'))).toBe(true)
    expect(result.nextUnlock).toBeNull()
    expect(rankIndividual(individual([berry, speedS, speedM], { nature: 'ようき' }), settings({ rankRole: 'berry' })).score).toBe(8)
  })

  it('selects the maximum weighted unlocked match, breaking ties by earliest slot', () => {
    const candidate = individual([], { ingredients: abb })
    const early = rankIndividual(candidate, settings({ targetLevel: 50 }))
    expect(early).toMatchObject({ targetIngredient: 'A', targetIngredientAssumed: true, score: 1 })
    const full = rankIndividual(candidate, settings())
    expect(full).toMatchObject({ targetIngredient: 'B', targetIngredientAssumed: true, score: 3 })
    expect(early.nextUnlock?.results).toEqual(full.results)
    expect(early.nextUnlock?.targetIngredient).toBe('B')
    const aab = individual([], { ingredients: [abb[0], abb[0], abb[2]] })
    expect(rankIndividual(aab, settings())).toMatchObject({ targetIngredient: 'A', score: 2 })
    const explicit = rankIndividual(candidate, settings({ targetIngredient: 'A' }))
    expect(explicit).toMatchObject({ targetIngredientAssumed: false, score: 1 })
    expect(explicit.reasons.some(({ text }) => text.includes('B×3') && text.includes('0点'))).toBe(true)
  })

  it('shows a future matching slot without granting points before it opens', () => {
    const candidate = individual([ingredientS, bonus], { ingredients: abb })
    const result = rankIndividual(candidate, settings({ targetLevel: 24, targetIngredient: 'B' }))
    expect(result).toMatchObject({ score: 2, rank: 'C' })
    expect(result.nextUnlock?.level).toBe(25)
    expect(result.unreleased.join('、')).toContain('目的のB）はLv30で解放')
    expect(result.unreleased.join('、')).toContain('目的のB）はLv60で解放')
  })

  it('applies the strictest match and chance cap, retaining the provisional rank and both reasons', () => {
    const candidate = individual([speedM, speedS, bonus], { ingredients: abb, nature: 'ゆうかん' })
    const evaluate = (targetIngredient: string) =>
      rankIndividual(candidate, settings({ targetIngredient, rankEmphasis: 'helpingBonus' }))
    expect(evaluate('A')).toMatchObject({ score: 8, provisionalRank: 'S', rank: 'B' })
    expect(evaluate('A').caps.map(({ limit }) => limit)).toEqual(['B', 'A'])
    expect(evaluate('B')).toMatchObject({ score: 10, provisionalRank: 'SS', rank: 'A' })
    expect(evaluate('C')).toMatchObject({ score: 7, provisionalRank: 'A', rank: 'C' })
  })

  it.each([
    ['むじゃき', skillS, 'B'], ['まじめ', '最大所持数アップM', 'B'],
    ['むじゃき', skillM, 'A'], ['まじめ', skillS, 'A'],
    ['なまいき', '最大所持数アップM', 'A'], ['まじめ', skillM, 'SS'],
  ] as const)('caps skill chance for %s and %s at %s', (nature, skill, rank) => {
    const candidate = individual([speedM, berry, bonus, skill, speedS], { nature })
    const result = rankIndividual(candidate, settings({ rankRole: 'skill', targetLevel: 80, rankEmphasis: 'helpingBonus' }))
    expect(result.rank).toBe(rank)
  })

  it('separates skill levels and skill identity from activation suitability', () => {
    const candidate = individual(['スキルレベルアップM', 'スキルレベルアップS', skillM])
    const config = settings({ rankRole: 'skill', evolutionByIndividualId: { candidate: '0912' } })
    const result = rankIndividual(candidate, config)
    expect(result).toMatchObject({ score: 4, rank: 'B', mainSkill: { source: 'missing' } })
    expect(result.reasons.filter(({ text }) => text.includes('育成コスト'))).toHaveLength(2)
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

describe('unlocks and unknown inputs', () => {
  it('previews both results at Lv70 without using the new skill at Lv60', () => {
    const candidate = individual([bonus, ingredientS, speedS, ingredientM], { ingredients: abb })
    const lv60 = rankIndividual(candidate, settings())
    const lv70 = rankIndividual(candidate, settings({ targetLevel: 70 }))
    expect(lv60.results.role).toMatchObject({ score: 6, rank: 'A' })
    expect(lv60.results.helpingBonus).toMatchObject({ score: 9, rank: 'S' })
    expect(lv60.nextUnlock).toMatchObject({ level: 70, results: lv70.results, rankWouldChange: true })
    expect(lv70.results.role).toMatchObject({ score: 9, rank: 'S' })
    expect(lv70.results.helpingBonus).toMatchObject({ score: 12, rank: 'SS' })
    expect(lv60.nextUnlock?.summary).toContain(ingredientM)
    expect(lv60.reasons.some(({ text }) => text.includes(ingredientM))).toBe(false)
  })

  it.each(SUBSKILL_UNLOCK_LEVELS)('requires the subskill name only from Lv%i', (level) => {
    const candidate = individual()
    candidate.subskills = candidate.subskills.filter((slot) => slot.unlockLevel !== level)
    const before = rankIndividual(candidate, settings({ rankRole: 'berry', targetLevel: level - 1 }))
    expect(before).toMatchObject({ rank: 'C', score: 0 })
    expect(before.nextUnlock).toMatchObject({ level, nextRank: 'pending' })
    const after = rankIndividual(candidate, settings({ rankRole: 'berry', targetLevel: level }))
    expect(after.missing).toEqual([`サブスキルLv${level}の名前`])
    for (const result of Object.values(after.results)) {
      expect(result).toEqual({ rank: 'pending', score: null, provisionalRank: 'pending' })
    }
  })

  it('holds only the roles requiring an unknown unlocked ingredient, ignoring unknown counts', () => {
    const candidate = individual([ingredientS, ingredientM, null], {
      ingredients: [{ name: 'A', count: null }, { name: null, count: 5 }, abb[2]],
    })
    expect(rankIndividual(candidate, settings({ targetLevel: 29 }))).toMatchObject({ score: 6, rank: 'B' })
    const pending = rankIndividual(candidate, settings({ targetLevel: 30 }))
    expect(pending.missing).toEqual(['食材2枠の名前'])
    expect(pending.rank).toBe('pending')
    expect(rankIndividual(candidate, settings({ targetLevel: 30, rankRole: 'skill' })).score).toBe(0)
    expect(rankIndividual(candidate, settings()).missing).toEqual(['食材2枠の名前', 'サブスキルLv50の名前'])
  })

  it('lists missing level, role, nature and evolution, allowing a manual role for オール', () => {
    const candidate = individual([], { species: 'イーブイ', specialty: 'オール', nature: null, level: null })
    const current = settings({ mode: 'current' })
    expect(rankIndividual(candidate, current).missing).toEqual(['仮定するLv', '性格', '想定する役割'])
    expect(rankIndividual(candidate, settings()).missing).toContain('進化先')
    const stale = settings({ evolutionByIndividualId: { candidate: '0914' } })
    expect(rankIndividual(candidate, stale).missing).toContain('進化先')
    const valid = { ...candidate, nature: 'まじめ', level: 24 }
    expect(rankIndividual(valid, current).rank).toBe('pending')
    const manual = rankIndividual(valid, { ...current, rankRole: 'skill' })
    expect(manual.rank).toBe('C')
    expect(manual.nextUnlock).toMatchObject({ level: 25, nextRank: 'C' })
    expect(rankIndividual({ ...valid, nature: '未登録' }, current).missing).toContain('性格の対応')
  })
})
