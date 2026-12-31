import { describe, expect, it } from 'vitest'
import { createEmptyDraft, createIndividual } from './individual.ts'
import {
  DEFAULT_EVALUATION_SETTINGS,
  type EvaluationSettings,
} from './evaluationSettings.ts'
import { rankIndividual } from './rankEvaluation.ts'
import {
  compareSameSpecies,
  defaultSharedEvolutionId,
  initialSharedEvolutionId,
  ranksMatchSingleEvaluation,
  sameSpeciesCandidates,
  settingsForSharedCompare,
  sortCompared,
} from './sameSpeciesCompare.ts'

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

function quaxly(
  id: string,
  overrides: Partial<ReturnType<typeof createEmptyDraft>> = {},
) {
  return individual({
    id,
    species: 'クワッス',
    specialty: '食材',
    type: 'みず',
    ingredients: [
      { name: 'ワカクサ大豆', count: 2 },
      { name: 'ふといながねぎ', count: 2 },
      { name: 'ピュアなオイル', count: 6 },
    ],
    ...overrides,
  })
}

describe('same species comparison', () => {
  it('compares six Quaxly under the same evolution and target level', () => {
    const roster = [
      quaxly('q1', { nickname: 'いち', level: 12, nature: 'れいせい' }),
      quaxly('q2', { nickname: 'に', level: 12, nature: 'れいせい' }),
      quaxly('q3', { nickname: 'さん', level: 18, nature: 'ようき' }),
      quaxly('q4', { nickname: 'よん', level: 20, nature: 'まじめ' }),
      quaxly('q5', { nickname: 'ご', level: 22, nature: null }),
      quaxly('q6', {
        nickname: 'ろく',
        level: 24,
        nature: 'れいせい',
        ingredients: [
          { name: 'ワカクサ大豆', count: 2 },
          { name: 'ワカクサ大豆', count: 2 },
          { name: 'ワカクサ大豆', count: 6 },
        ],
        subskills: [
          { unlockLevel: 10, name: '食材確率アップM' },
          { unlockLevel: 25, name: 'おてつだいスピードM' },
          { unlockLevel: 50, name: 'おてつだいボーナス' },
          { unlockLevel: 70, name: null },
          { unlockLevel: 80, name: null },
        ],
      }),
    ]
    const origin = roster[0]!
    expect(sameSpeciesCandidates(origin, roster)).toHaveLength(6)
    expect(defaultSharedEvolutionId(roster)).toBe('0914')

    const result = compareSameSpecies(
      origin,
      roster,
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆', targetLevel: 60 }),
    )

    expect(result.sharedEvolutionLabel).toBe('ウェーニバル')
    expect(result.aligned).toHaveLength(5)
    expect(result.pending).toHaveLength(1)
    expect(result.pending[0]?.identity.individualId).toBe('q5')
    expect(result.pending[0]?.place).toBeNull()
    expect(result.unaligned).toHaveLength(0)
    expect(result.aligned.every((entry) => entry.ranked.evaluated.assumedSpecies === 'ウェーニバル')).toBe(
      true,
    )
    expect(result.aligned.every((entry) => entry.ranked.evaluated.assumedLevel === 60)).toBe(true)
    expect(result.aligned[0]?.place).toBe(1)
    expect(result.aligned.map((entry) => entry.identity.label).join(' ')).toContain('ID:')
    expect(result.aligned.some((entry) => entry.fields.some((field) => field.key === 'ingredients'))).toBe(
      true,
    )
    expect(result.differingFieldKeys).toContain('ingredients')
    expect(result.differingFieldKeys).toContain('nature')
  })

  it('gives tied scores the same place and does not rank pending as last', () => {
    const left = quaxly('tie-a', { nickname: '同点A', level: 10, nature: 'まじめ' })
    const right = quaxly('tie-b', { nickname: '同点B', level: 10, nature: 'まじめ' })
    const pending = quaxly('pending', { nickname: '保留', level: 10, nature: null })
    const result = compareSameSpecies(
      left,
      [left, right, pending],
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆' }),
    )

    expect(result.aligned).toHaveLength(2)
    expect(result.aligned[0]?.ranked.score).toBe(result.aligned[1]?.ranked.score)
    expect(result.aligned[0]?.place).toBe(1)
    expect(result.aligned[1]?.place).toBe(1)
    expect(result.pending).toHaveLength(1)
    expect(result.pending[0]?.ranked.rank).toBe('pending')
    expect(result.pending[0]?.place).toBeNull()
    expect(result.aligned.every((entry) => entry.place != null && entry.place < 3)).toBe(true)
  })

  it('shows ingredient focus and team contribution as separate comparison fields', () => {
    const ingredient = quaxly('ing', {
      nickname: 'しょくざい',
      nature: 'れいせい',
      ingredients: [
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ワカクサ大豆', count: 6 },
      ],
      subskills: [
        { unlockLevel: 10, name: '食材確率アップM' },
        { unlockLevel: 25, name: 'おてつだいスピードM' },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })
    const bonus = quaxly('bonus', {
      nickname: 'ぼうなす',
      nature: 'まじめ',
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: 'おてつだいボーナス' },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })
    const role = compareSameSpecies(
      ingredient,
      [ingredient, bonus],
      trained({ rankRole: 'ingredient', rankEmphasis: 'role', targetIngredient: 'ワカクサ大豆' }),
    )
    const helping = compareSameSpecies(
      ingredient,
      [ingredient, bonus],
      trained({
        rankRole: 'ingredient',
        rankEmphasis: 'helpingBonus',
        targetIngredient: 'ワカクサ大豆',
      }),
    )

    const roleIngredient = role.aligned.find((entry) => entry.identity.individualId === 'ing')
    const roleBonus = role.aligned.find((entry) => entry.identity.individualId === 'bonus')
    expect(roleIngredient?.fields.find((field) => field.key === 'team')?.value).toContain(
      'チーム貢献としては別枠で見ます',
    )
    expect(roleBonus?.fields.find((field) => field.key === 'team')?.value).toContain('おてつだいボーナス: 2')
    expect((roleIngredient?.ranked.score ?? 0) > (roleBonus?.ranked.score ?? 0)).toBe(true)

    const helpBonus = helping.aligned.find((entry) => entry.identity.individualId === 'bonus')
    expect(helpBonus?.fields.find((field) => field.key === 'team')?.value).toContain('ランク点にも入れています')
    expect(helping.differingFieldKeys).toContain('team')
    expect(helping.differingFieldKeys).toContain('ingredients')
  })

  it('keeps unconfirmed values visible and does not invent them', () => {
    const unknown = quaxly('unknown', {
      nickname: 'ふめい',
      nature: 'れいせい',
      mainSkill: null,
      ingredients: [
        { name: 'ワカクサ大豆', count: 2 },
        { name: null, count: null },
        { name: null, count: null },
      ],
      subskills: [
        { unlockLevel: 10, name: '食材確率アップS' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })
    const known = quaxly('known', { nickname: 'かくにん', nature: 'れいせい' })
    const result = compareSameSpecies(
      unknown,
      [unknown, known],
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆' }),
      '0912', // 進化を仮定せず、個体に未入力の項目を比較する
    )
    const unknownEntry = [...result.aligned, ...result.pending].find(
      (entry) => entry.identity.individualId === 'unknown',
    )
    expect(unknownEntry?.fields.find((field) => field.key === 'unconfirmed')?.value).toContain('未確認')
    expect(unknownEntry?.fields.find((field) => field.key === 'mainSkill')?.value).toBe('未確認')
    expect(unknownEntry?.ranked.evaluated.mainSkill).toBeNull()
    expect(unknownEntry?.ranked.mainSkill.display).toBeNull()
  })

  it('switches current and trained views and matches single evaluation', () => {
    const first = quaxly('cur-a', { nickname: 'げんざいA', level: 18, nature: 'れいせい' })
    const second = quaxly('cur-b', { nickname: 'げんざいB', level: 18, nature: 'ようき' })
    const trainedSettings = trained({
      rankRole: 'ingredient',
      targetIngredient: 'ワカクサ大豆',
      targetLevel: 60,
    })
    const currentSettings = trained({
      mode: 'current',
      rankRole: 'ingredient',
      targetIngredient: 'ワカクサ大豆',
      targetLevel: 60,
    })

    const trainedResult = compareSameSpecies(first, [first, second], trainedSettings)
    const currentResult = compareSameSpecies(first, [first, second], currentSettings)

    expect(trainedResult.aligned[0]?.ranked.evaluated.mode).toBe('trained')
    expect(trainedResult.aligned[0]?.ranked.evaluated.assumedSpecies).toBe('ウェーニバル')
    expect(currentResult.aligned[0]?.ranked.evaluated.mode).toBe('current')
    expect(currentResult.aligned[0]?.ranked.evaluated.assumedSpecies).toBe('クワッス')
    expect(currentResult.aligned[0]?.ranked.evaluated.assumedLevel).toBe(18)

    for (const individual of [first, second]) {
      expect(ranksMatchSingleEvaluation(individual, trainedSettings, '0914')).toBe(true)
      expect(ranksMatchSingleEvaluation(individual, currentSettings, '0914')).toBe(true)
      const compared = trainedResult.aligned.find((entry) => entry.identity.individualId === individual.id)
      const single = rankIndividual(
        individual,
        settingsForSharedCompare(individual, trainedSettings, '0914'),
      )
      expect(compared?.ranked.rank).toBe(single.rank)
      expect(compared?.ranked.reasons.map((reason) => reason.text)).toEqual(
        single.reasons.map((reason) => reason.text),
      )
    }
  })

  it('keeps form and unreachable evolution differences out of the same ranking', () => {
    const regular = individual({
      id: 'wooper',
      species: 'ウパー',
      nickname: '通常',
      level: 14,
      specialty: '食材',
      nature: 'れいせい',
      ingredients: [
        { name: 'あじわいキノコ', count: 2 },
        { name: 'あじわいキノコ', count: 5 },
        { name: 'あじわいキノコ', count: 7 },
      ],
    })
    const paldea = individual({
      id: 'paldea',
      species: 'ウパー',
      form: 'パルデア',
      nickname: 'パルデア',
      level: 14,
      specialty: '食材',
      nature: 'れいせい',
      ingredients: [
        { name: 'リラックスカカオ', count: 2 },
        { name: 'リラックスカカオ', count: 5 },
        { name: 'リラックスカカオ', count: 7 },
      ],
    })
    const overTarget = quaxly('over', {
      nickname: 'たかLv',
      level: 75,
      nature: 'れいせい',
    })
    const low = quaxly('low', { nickname: 'ひくLv', level: 20, nature: 'れいせい' })

    const forms = compareSameSpecies(
      regular,
      [regular, paldea],
      trained({ rankRole: 'ingredient' }),
    )
    expect(forms.cannotShareEvolution).toBe(true)
    expect(forms.aligned).toHaveLength(0)
    expect(forms.unaligned).toHaveLength(2)
    expect(forms.unaligned.some((entry) => entry.mismatchReasons.some((reason) => reason.includes('すがた')))).toBe(
      true,
    )

    const levels = compareSameSpecies(
      low,
      [low, overTarget],
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆', targetLevel: 60 }),
    )
    expect(levels.aligned.map((entry) => entry.identity.individualId)).toEqual(['low'])
    expect(levels.unaligned[0]?.identity.individualId).toBe('over')
    expect(levels.unaligned[0]?.mismatchReasons.some((reason) => reason.includes('目標Lv'))).toBe(true)
  })

  it('sorts comparison rows without changing stored identities', () => {
    const first = quaxly('sort-a', { nickname: 'あ', level: 30, nature: 'れいせい' })
    const second = quaxly('sort-b', { nickname: 'い', level: 10, nature: 'ようき' })
    const result = compareSameSpecies(
      first,
      [first, second],
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆' }),
    )
    const byName = sortCompared(result.aligned, 'name')
    expect(byName.map((entry) => entry.identity.individualId)).toEqual(['sort-a', 'sort-b'])
    expect(first.nickname).toBe('あ')
    expect(second.level).toBe(10)
  })

  it('ignores saved individual evolutions until a shared evolution is chosen', () => {
    const vaporeon = individual({
      id: 'eevee-a',
      species: 'イーブイ',
      nickname: 'シャワー',
      level: 20,
      specialty: 'スキル',
      nature: 'なまいき',
      ingredients: [
        { name: 'モーモーミルク', count: 1 },
        { name: 'リラックスカカオ', count: 1 },
        { name: 'マメミート', count: 3 },
      ],
    })
    const jolteon = individual({
      id: 'eevee-b',
      species: 'イーブイ',
      nickname: 'サンダ',
      level: 20,
      specialty: 'スキル',
      nature: 'なまいき',
      ingredients: [
        { name: 'モーモーミルク', count: 1 },
        { name: 'リラックスカカオ', count: 1 },
        { name: 'マメミート', count: 3 },
      ],
    })
    const saved = trained({
      rankRole: 'skill',
      evolutionByIndividualId: { 'eevee-a': '0134', 'eevee-b': '0135' },
    })

    const unresolved = compareSameSpecies(vaporeon, [vaporeon, jolteon], saved, null)
    expect(unresolved.needsSharedEvolutionChoice).toBe(true)
    expect(unresolved.aligned).toHaveLength(0)
    expect(unresolved.pending).toHaveLength(2)
    expect(unresolved.pending.every((entry) => entry.ranked.rank === 'pending')).toBe(true)
    expect(unresolved.pending.every((entry) => entry.ranked.missing.includes('進化先'))).toBe(true)
    expect(unresolved.pending.every((entry) => entry.place == null)).toBe(true)
    expect(unresolved.pending.map((entry) => entry.ranked.evaluated.assumedSpecies)).toEqual([
      'イーブイ',
      'イーブイ',
    ])

    const shared = compareSameSpecies(vaporeon, [vaporeon, jolteon], saved, '0134')
    expect(shared.needsSharedEvolutionChoice).toBe(false)
    expect(shared.aligned).toHaveLength(2)
    expect(shared.aligned.every((entry) => entry.ranked.evaluated.assumedSpecies === 'シャワーズ')).toBe(
      true,
    )
  })

  it('computes differing fields across unaligned candidates too', () => {
    const low = quaxly('low-diff', { nickname: 'ひくい', level: 12, nature: 'れいせい' })
    const over = quaxly('over-diff', { nickname: 'たかい', level: 75, nature: 'ようき' })
    const result = compareSameSpecies(
      low,
      [low, over],
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆', targetLevel: 60 }),
    )
    expect(result.aligned.map((entry) => entry.identity.individualId)).toEqual(['low-diff'])
    expect(result.unaligned.map((entry) => entry.identity.individualId)).toEqual(['over-diff'])
    expect(result.differingFieldKeys).toContain('assumed')
    expect(result.differingFieldKeys).toContain('nature')
  })

  it('sorts recorded levels numerically and puts missing levels last', () => {
    const lv2 = quaxly('lv2', { nickname: 'に', level: 2, nature: 'れいせい' })
    const lv10 = quaxly('lv10', { nickname: 'じゅう', level: 10, nature: 'れいせい' })
    const lv20 = quaxly('lv20', { nickname: 'にじゅう', level: 20, nature: 'れいせい' })
    const lv100 = quaxly('lv100', { nickname: 'ひゃく', level: 100, nature: 'れいせい' })
    const missing = quaxly('lv-missing', { nickname: 'なし', level: null, nature: 'れいせい' })
    const result = compareSameSpecies(
      lv2,
      [lv100, lv2, missing, lv20, lv10],
      trained({ rankRole: 'ingredient', targetIngredient: 'ワカクサ大豆', targetLevel: 60 }),
    )
    const sorted = sortCompared(
      [...result.aligned, ...result.pending, ...result.unaligned],
      'recordedLevel',
    )
    expect(sorted.map((entry) => entry.identity.individualId)).toEqual([
      'lv2',
      'lv10',
      'lv20',
      'lv100',
      'lv-missing',
    ])
    expect(sorted.at(-1)?.identity.recordedLevelLabel).toBe('記録Lv未入力')
  })

  it('uses a saved branch evolution as the initial shared compare condition', () => {
    const eevee = individual({
      id: 'eevee-saved',
      species: 'イーブイ',
      nickname: 'ブイ',
      level: 20,
      specialty: 'スキル',
      nature: 'なまいき',
      ingredients: [
        { name: 'モーモーミルク', count: 1 },
        { name: 'リラックスカカオ', count: 1 },
        { name: 'マメミート', count: 3 },
      ],
    })
    const saved = trained({
      rankRole: 'skill',
      evolutionByIndividualId: { 'eevee-saved': '0134' },
    })

    expect(defaultSharedEvolutionId([eevee])).toBeNull()
    expect(initialSharedEvolutionId([eevee], saved)).toBe('0134')

    const unresolved = compareSameSpecies(eevee, [eevee], saved, null)
    expect(unresolved.needsSharedEvolutionChoice).toBe(true)
    expect(unresolved.pending).toHaveLength(1)

    const sharedId = initialSharedEvolutionId([eevee], saved)
    const result = compareSameSpecies(eevee, [eevee], saved, sharedId)
    const single = rankIndividual(eevee, saved)
    expect(result.needsSharedEvolutionChoice).toBe(false)
    expect(result.sharedEvolutionLabel).toBe('シャワーズ')
    expect(result.pending).toHaveLength(0)
    expect(result.aligned).toHaveLength(1)
    expect(result.aligned[0]?.ranked.evaluated.assumedSpecies).toBe('シャワーズ')
    expect(result.aligned[0]?.ranked.rank).toBe(single.rank)
    expect(result.aligned[0]?.ranked.reasons.map((reason) => reason.text)).toEqual(
      single.reasons.map((reason) => reason.text),
    )
  })

  it('does not reuse saved branch evolutions when selected individuals disagree', () => {
    const left = individual({
      id: 'eevee-left',
      species: 'イーブイ',
      nickname: 'ひだり',
      level: 20,
      specialty: 'スキル',
      nature: 'なまいき',
    })
    const right = individual({
      id: 'eevee-right',
      species: 'イーブイ',
      nickname: 'みぎ',
      level: 20,
      specialty: 'スキル',
      nature: 'なまいき',
    })
    const mixed = trained({
      rankRole: 'skill',
      evolutionByIndividualId: { 'eevee-left': '0134', 'eevee-right': '0135' },
    })
    expect(initialSharedEvolutionId([left, right], mixed)).toBeNull()
  })

  it('ranks remaining same-form candidates after the origin is deselected', () => {
    const regular = individual({
      id: 'wooper-origin',
      species: 'ウパー',
      nickname: 'ウパ',
      level: 20,
      specialty: '食材',
      nature: 'れいせい',
      ingredients: [
        { name: 'あじわいキノコ', count: 2 },
        { name: 'あじわいキノコ', count: 5 },
        { name: 'あじわいキノコ', count: 7 },
      ],
    })
    const paldeaA = individual({
      id: 'paldea-a',
      species: 'ウパー',
      form: 'パルデア',
      nickname: 'ぱるぱる',
      level: 20,
      specialty: '食材',
      nature: 'れいせい',
      ingredients: [
        { name: 'リラックスカカオ', count: 2 },
        { name: 'リラックスカカオ', count: 5 },
        { name: 'リラックスカカオ', count: 7 },
      ],
    })
    const paldeaB = individual({
      id: 'paldea-b',
      species: 'ウパー',
      form: 'パルデア',
      nickname: 'ぱるぱる',
      level: 20,
      specialty: '食材',
      nature: 'ようき',
      ingredients: [
        { name: 'リラックスカカオ', count: 2 },
        { name: 'めざましコーヒー', count: 4 },
        { name: 'ほっこりポテト', count: 9 },
      ],
    })
    const settings = trained({ rankRole: 'ingredient', targetIngredient: 'リラックスカカオ' })

    const mixed = compareSameSpecies(regular, [regular, paldeaA, paldeaB], settings)
    expect(mixed.cannotShareEvolution).toBe(true)
    expect(mixed.aligned).toHaveLength(0)
    expect(mixed.unaligned).toHaveLength(3)

    const remaining = compareSameSpecies(
      regular,
      [paldeaA, paldeaB],
      settings,
      defaultSharedEvolutionId([paldeaA, paldeaB]),
    )
    expect(remaining.cannotShareEvolution).toBe(false)
    expect(remaining.sharedEvolutionLabel).toBe('ドオー')
    expect(remaining.unaligned).toHaveLength(0)
    expect(remaining.aligned).toHaveLength(2)
    expect(remaining.aligned.every((entry) => entry.place != null)).toBe(true)
    expect(
      remaining.aligned.every((entry) =>
        entry.mismatchReasons.every((reason) => !reason.includes('比較の起点')),
      ),
    ).toBe(true)
  })
})
