import { describe, expect, it } from 'vitest'
import { publishedMasterCatalog } from '../data/masterCatalog.ts'
import { evaluateIndividual } from './evaluation.ts'
import { createEmptyDraft, createIndividual } from './individual.ts'
import {
  DEFAULT_EVALUATION_SETTINGS,
  type EvaluationSettings,
} from './evaluationSettings.ts'
import { rankIndividual, resolveRankedMainSkill } from './rankEvaluation.ts'
import { RANK_TABLE_VERSION } from './rankTable.ts'

function individual(
  overrides: Partial<ReturnType<typeof createEmptyDraft>> & { id?: string } = {},
) {
  const { id, ...draft } = overrides
  return createIndividual({ ...createEmptyDraft(), ...draft }, id)
}

function trained(overrides: Partial<EvaluationSettings> = {}): EvaluationSettings {
  return {
    ...DEFAULT_EVALUATION_SETTINGS,
    evolutionByIndividualId: {},
    ...overrides,
  }
}

function ingredientAce() {
  return individual({
    id: 'ing-ace',
    species: 'クワッス',
    nickname: 'しょくざい',
    level: 12,
    sp: 80,
    specialty: '食材',
    nature: 'れいせい',
    mainSkill: 'エナジーチャージM',
    ingredients: [
      { name: 'ワカクサ大豆', count: 2 },
      { name: 'ワカクサ大豆', count: 2 },
      { name: 'ワカクサ大豆', count: 6 },
    ],
    subskills: [
      { unlockLevel: 10, name: '食材確率アップM' },
      { unlockLevel: 25, name: 'おてつだいスピードM' },
      { unlockLevel: 50, name: 'おてつだいボーナス' },
      { unlockLevel: 70, name: '睡眠EXPボーナス' },
      { unlockLevel: 80, name: 'スキルレベルアップM' },
    ],
  })
}

function berryAce() {
  return individual({
    id: 'berry-ace',
    species: 'ピカチュウ',
    nickname: 'きのみ',
    level: 8,
    specialty: 'きのみ',
    nature: 'いじっぱり',
    ingredients: [
      { name: 'とくせんリンゴ', count: 1 },
      { name: 'あったかジンジャー', count: 2 },
      { name: 'マメミート', count: 3 },
    ],
    subskills: [
      { unlockLevel: 10, name: 'きのみの数S' },
      { unlockLevel: 25, name: 'おてつだいスピードM' },
      { unlockLevel: 50, name: 'おてつだいスピードS' },
      { unlockLevel: 70, name: null },
      { unlockLevel: 80, name: null },
    ],
  })
}

function skillAce() {
  return individual({
    id: 'skill-ace',
    species: 'プリン',
    nickname: 'すきる',
    level: 15,
    specialty: 'スキル',
    nature: 'なまいき',
    mainSkill: 'ゆびをふる',
    ingredients: [
      { name: 'あまいミツ', count: 1 },
      { name: 'ピュアなオイル', count: 2 },
      { name: 'リラックスカカオ', count: 2 },
    ],
    subskills: [
      { unlockLevel: 10, name: 'スキル確率アップM' },
      { unlockLevel: 25, name: 'スキル確率アップS' },
      { unlockLevel: 50, name: 'おてつだいスピードM' },
      { unlockLevel: 70, name: 'スキルレベルアップM' },
      { unlockLevel: 80, name: null },
    ],
  })
}

describe('role rank evaluation', () => {
  it('ranks each role from trained assumptions without using current Lv or SP', () => {
    const ingredient = rankIndividual(
      ingredientAce(),
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆' }),
    )
    const berry = rankIndividual(berryAce(), trained({ rankRole: 'berry' }))
    const skill = rankIndividual(skillAce(), trained({ rankRole: 'skill', targetLevel: 70 }))

    expect(ingredient.tableVersion).toBe(RANK_TABLE_VERSION)
    expect(ingredient.rank).toBe('S')
    expect(ingredient.evaluated.assumedSpecies).toBe('ウェーニバル')
    expect(ingredient.evaluated.assumedLevel).toBe(60)
    expect(ingredient.premises.some((line) => line.includes('ウェーニバル'))).toBe(true)
    expect(ingredient.reasons.some((reason) => reason.text.includes('AAA'))).toBe(true)
    expect(ingredient.helpingBonusNote).toContain('チーム貢献')

    expect(berry.rank).toBe('S')
    expect(berry.evaluated.assumedSpecies).toBe('ライチュウ')
    expect(berry.reasons.some((reason) => reason.text.includes('きのみの数S'))).toBe(true)
    expect(berry.reasons.some((reason) => reason.text.includes('AAAは必須ではない'))).toBe(false)

    expect(skill.rank).toBe('S')
    expect(skill.reasons.some((reason) => reason.text.includes('スキル確率アップM'))).toBe(true)
    expect(skill.evaluated.recordedMainSkill).toBe('ゆびをふる')
    expect(skill.mainSkill.display).toBe('げんきオールS')
    expect(skill.mainSkill.source).toBe('master')
    expect(skill.premises.some((line) => line.includes('げんきオールS'))).toBe(true)

    const low = rankIndividual(
      { ...ingredientAce(), level: 5, sp: 10 },
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆' }),
    )
    const high = rankIndividual(
      { ...ingredientAce(), level: 55, sp: 900 },
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆' }),
    )
    expect(low.rank).toBe(high.rank)
    expect(low.score).toBe(high.score)
    expect(low.reasons.map((reason) => reason.text)).toEqual(high.reasons.map((reason) => reason.text))
  })

  it('does not require AAA or berry finder for every role', () => {
    const berryWithoutFinder = rankIndividual(
      individual({
        id: 'berry-speed',
        species: 'ピカチュウ',
        specialty: 'きのみ',
        nature: 'いじっぱり',
        ingredients: [
          { name: 'とくせんリンゴ', count: 1 },
          { name: 'あったかジンジャー', count: 2 },
          { name: 'マメミート', count: 3 },
        ],
        subskills: [
          { unlockLevel: 10, name: 'おてつだいスピードM' },
          { unlockLevel: 25, name: 'おてつだいスピードS' },
          { unlockLevel: 50, name: '最大所持数アップM' },
          { unlockLevel: 70, name: null },
          { unlockLevel: 80, name: null },
        ],
      }),
      trained({ rankRole: 'berry' }),
    )
    expect(berryWithoutFinder.rank).not.toBe('pending')
    expect(['S', 'A', 'B']).toContain(berryWithoutFinder.rank)
    expect(berryWithoutFinder.reasons.some((reason) => reason.text.includes('AAA配列を必須にしていません'))).toBe(
      true,
    )

    const ingredientAbc = rankIndividual(
      individual({
        id: 'ing-abc',
        species: 'クワッス',
        specialty: '食材',
        nature: 'れいせい',
        ingredients: [
          { name: 'ワカクサ大豆', count: 2 },
          { name: 'ふといながねぎ', count: 2 },
          { name: 'ピュアなオイル', count: 6 },
        ],
        subskills: [
          { unlockLevel: 10, name: '食材確率アップM' },
          { unlockLevel: 25, name: '食材確率アップS' },
          { unlockLevel: 50, name: 'おてつだいスピードM' },
          { unlockLevel: 70, name: null },
          { unlockLevel: 80, name: null },
        ],
      }),
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆' }),
    )
    expect(ingredientAbc.rank).not.toBe('pending')
    expect(ingredientAbc.reasons.some((reason) => reason.text.includes('きのみの数Sを必須にしていません'))).toBe(
      true,
    )
  })

  it('cancels a nature drop when the matching subskill is already unlocked', () => {
    const dropped = individual({
      id: 'cancel',
      species: 'クワッス',
      specialty: '食材',
      nature: 'ようき',
      ingredients: [
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ワカクサ大豆', count: 6 },
      ],
      subskills: [
        { unlockLevel: 10, name: '最大所持数アップS' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })
    const cancelled = {
      ...dropped,
      subskills: [
        { unlockLevel: 10, name: '食材確率アップM' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    }

    const withoutCancel = rankIndividual(dropped, trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆' }))
    const withCancel = rankIndividual(cancelled, trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆' }))

    expect(withoutCancel.reasons.some((reason) => reason.kind === 'minus' && reason.text.includes('食材おてつだい確率が下がる'))).toBe(
      true,
    )
    expect(withCancel.reasons.some((reason) => reason.text.includes('相殺'))).toBe(true)
    expect(withCancel.reasons.some((reason) => reason.kind === 'minus' && reason.text.includes('食材おてつだい確率が下がる'))).toBe(
      false,
    )
    expect((withCancel.score ?? 0) > (withoutCancel.score ?? 0)).toBe(true)
  })

  it('changes rank after a locked subskill unlocks and when the target level changes', () => {
    const lockedBerry = individual({
      id: 'unlock-berry',
      species: 'ピカチュウ',
      specialty: 'きのみ',
      nature: 'いじっぱり',
      ingredients: [
        { name: 'とくせんリンゴ', count: 1 },
        { name: 'あったかジンジャー', count: 2 },
        { name: 'マメミート', count: 3 },
      ],
      subskills: [
        { unlockLevel: 10, name: 'おてつだいスピードS' },
        { unlockLevel: 25, name: '最大所持数アップS' },
        { unlockLevel: 50, name: 'きのみの数S' },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })

    const at49 = rankIndividual(lockedBerry, trained({ rankRole: 'berry', targetLevel: 49 }))
    const at50 = rankIndividual(lockedBerry, trained({ rankRole: 'berry', targetLevel: 50 }))
    expect(at49.unreleased.some((item) => item.includes('きのみの数S'))).toBe(true)
    expect(at49.unconfirmed.some((item) => item.includes('きのみの数S'))).toBe(false)
    expect(at50.reasons.some((reason) => reason.text.includes('きのみの数S'))).toBe(true)
    expect(at49.rank).not.toBe(at50.rank)
    expect(at49.nextUnlock?.level).toBe(50)
    expect(at49.nextUnlock?.rankWouldChange).toBe(true)

    const ingredientUnlock = individual({
      id: 'unlock-ing',
      species: 'クワッス',
      specialty: '食材',
      nature: 'れいせい',
      ingredients: [
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ワカクサ大豆', count: 6 },
      ],
      subskills: [
        { unlockLevel: 10, name: '食材確率アップS' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })
    const at30 = rankIndividual(
      ingredientUnlock,
      trained({ rankRole: 'ingredient', targetLevel: 30, targetIngredient: 'ワカクサ大豆' }),
    )
    const at60 = rankIndividual(
      ingredientUnlock,
      trained({ rankRole: 'ingredient', targetLevel: 60, targetIngredient: 'ワカクサ大豆' }),
    )
    expect(at30.unreleased.some((item) => item.includes('食材3枠'))).toBe(true)
    expect(at30.rank).not.toBe(at60.rank)
  })

  it('holds judgment when role-required information is missing and ignores unrelated gaps', () => {
    const pendingNature = rankIndividual(
      individual({
        id: 'pending',
        species: 'ピカチュウ',
        specialty: 'きのみ',
        nature: null,
        ingredients: [
          { name: 'とくせんリンゴ', count: 1 },
          { name: 'あったかジンジャー', count: 2 },
          { name: 'マメミート', count: 3 },
        ],
      }),
      trained({ rankRole: 'berry' }),
    )
    expect(pendingNature.rank).toBe('pending')
    expect(pendingNature.missing).toContain('性格')

    const pendingBranch = rankIndividual(
      individual({
        id: 'eevee',
        species: 'イーブイ',
        specialty: 'スキル',
        nature: 'なまいき',
      }),
      trained({ rankRole: 'skill' }),
    )
    expect(pendingBranch.rank).toBe('pending')
    expect(pendingBranch.missing).toContain('進化先')

    const berryWithoutSkill = rankIndividual(
      {
        ...berryAce(),
        mainSkill: null,
        sp: null,
      },
      trained({ rankRole: 'berry' }),
    )
    expect(berryWithoutSkill.rank).not.toBe('pending')
    expect(berryWithoutSkill.missing).not.toContain('メインスキル')
    expect(berryWithoutSkill.missing).not.toContain('SP')
  })

  it('uses the individual confirmed main skill when the evolved master skill is unregistered', () => {
    const catalog = structuredClone(publishedMasterCatalog)
    catalog.pokemonById.get('0914')!.mainSkill = null
    const evaluated = evaluateIndividual(
      individual({
        id: 'recorded-skill',
        species: 'クワッス',
        specialty: '食材',
        nature: 'れいせい',
        mainSkill: 'かいりきバサミ(食材セレクトS)',
        ingredients: [
          { name: 'ワカクサ大豆', count: 2 },
          { name: 'ふといながねぎ', count: 2 },
          { name: 'ピュアなオイル', count: 6 },
        ],
      }),
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆' }),
      catalog,
    )

    expect(evaluated.mainSkill).toBeNull()
    expect(evaluated.notes).toContain('進化後のメインスキルはマスターで未確認です。')
    expect(resolveRankedMainSkill(evaluated)).toEqual({
      display: 'かいりきバサミ(食材セレクトS)',
      classified: '食材セレクトS',
      source: 'individual',
    })
  })

  it('changes selection reasons between ingredient focus and helping-bonus focus', () => {
    const ingredientFocused = ingredientAce()
    const bonusFocused = individual({
      id: 'bonus',
      species: 'クワッス',
      specialty: '食材',
      nature: 'まじめ',
      ingredients: [
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ふといながねぎ', count: 2 },
        { name: 'ピュアなオイル', count: 6 },
      ],
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: 'おてつだいボーナス' },
        { unlockLevel: 50, name: '最大所持数アップS' },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })

    const roleIngredient = rankIndividual(
      ingredientFocused,
      trained({ rankRole: 'ingredient', rankEmphasis: 'role', targetIngredient: 'ワカクサ大豆' }),
    )
    const roleBonus = rankIndividual(
      bonusFocused,
      trained({ rankRole: 'ingredient', rankEmphasis: 'role', targetIngredient: 'ワカクサ大豆' }),
    )
    const helpIngredient = rankIndividual(
      ingredientFocused,
      trained({ rankRole: 'ingredient', rankEmphasis: 'helpingBonus', targetIngredient: 'ワカクサ大豆' }),
    )
    const helpBonus = rankIndividual(
      bonusFocused,
      trained({ rankRole: 'ingredient', rankEmphasis: 'helpingBonus', targetIngredient: 'ワカクサ大豆' }),
    )

    expect(roleIngredient.helpingBonusNote).toContain('役割特化のランク点には入れていません')
    expect(helpIngredient.helpingBonusNote).toContain('ランク点にも入れています')
    expect(helpIngredient.reasons.some((reason) => reason.text.includes('おてつだいボーナス'))).toBe(true)
    expect(roleIngredient.reasons.some((reason) => reason.text.includes('解放済み「おてつだいボーナス」'))).toBe(false)
    expect(roleBonus.helpingBonusNote).toContain('役割特化のランク点には入れていません')
    expect(roleBonus.reasons.some((reason) => reason.text.includes('おてつだいボーナス'))).toBe(false)
    expect(helpBonus.reasons.some((reason) => reason.text.includes('おてつだいボーナス'))).toBe(true)
    expect(helpBonus.helpingBonusNote).toContain('ランク点にも入れています')
    expect((roleIngredient.score ?? 0) > (roleBonus.score ?? 0)).toBe(true)
    expect((helpBonus.score ?? 0) > (roleBonus.score ?? 0)).toBe(true)
    expect(helpBonus.reasons.map((reason) => reason.text)).not.toEqual(
      roleBonus.reasons.map((reason) => reason.text),
    )
  })

  it('keeps the current assumed form when previewing the next unlock', () => {
    const eevee = individual({
      id: 'eevee-current',
      species: 'イーブイ',
      nickname: 'ぶい',
      level: 24,
      specialty: 'スキル',
      nature: 'なまいき',
      ingredients: [
        { name: 'モーモーミルク', count: 1 },
        { name: 'リラックスカカオ', count: 1 },
        { name: 'マメミート', count: 3 },
      ],
      subskills: [
        { unlockLevel: 10, name: 'スキル確率アップS' },
        { unlockLevel: 25, name: 'スキル確率アップM' },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })

    const ranked = rankIndividual(
      eevee,
      trained({ mode: 'current', rankRole: 'skill' }),
    )

    expect(ranked.rank).not.toBe('pending')
    expect(ranked.evaluated.assumedSpecies).toBe('イーブイ')
    expect(ranked.evaluated.assumedLevel).toBe(24)
    expect(ranked.nextUnlock?.level).toBe(25)
    expect(ranked.nextUnlock?.nextRank).not.toBe('pending')
    expect(ranked.nextUnlock?.summary).not.toContain('判定保留')
    expect(ranked.missing).not.toContain('進化先')
  })

  it('returns the same rank and reasons for the same input and premises', () => {
    const settings = trained({ rankRole: 'skill', rankEmphasis: 'role' })
    const first = rankIndividual(skillAce(), settings)
    const second = rankIndividual(skillAce(), settings)
    expect(second.rank).toBe(first.rank)
    expect(second.score).toBe(first.score)
    expect(second.reasons).toEqual(first.reasons)
    expect(second.premises).toEqual(first.premises)
    expect(second.nextUnlock).toEqual(first.nextUnlock)
  })
})
