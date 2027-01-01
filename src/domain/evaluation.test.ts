import { describe, expect, it } from 'vitest'
import { createEmptyDraft, createIndividual } from './individual.ts'
import {
  evaluatePartyMember,
  evaluatedAsIndividual,
  formatAssumedState,
  planEvolution,
} from './evaluation.ts'
import {
  DEFAULT_EVALUATION_SETTINGS,
  EVALUATION_SETTINGS_KEY,
  loadEvaluationSettings,
  saveEvaluationSettings,
  type EvaluationSettings,
} from './evaluationSettings.ts'
import { summarizeParty } from './partySummary.ts'
import { createParty } from './party.ts'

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

describe('trained evaluation', () => {
  it.each([
    ['ピカチュウ', 'ハロウィン', '0025-halloween'],
    ['イーブイ', 'ハロウィン', '0133-halloween'],
    ['バケッチャ', null, '0711'],
    ['パンプジン', null, '0711'],
  ] as const)('does not infer a hat color or size for a saved %s', (species, form, legacyId) => {
    const saved = individual({ species, form })
    const result = evaluatePartyMember(saved, trained({ evolutionByIndividualId: { [saved.id]: legacyId } }))
    expect(result.assumedSpecies).toBe(species)
    expect(result.assumedForm).toBe(form)
    expect(result.assumedMasterId).toBeNull()
    expect(result.evolution.options).toEqual([])
  })

  it('defaults to trained Lv60 and does not lower an individual already above the target', () => {
    const low = individual({
      id: 'low',
      species: 'クワッス',
      level: 20,
      ingredients: [
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ふといながねぎ', count: 2 },
        { name: 'ピュアなオイル', count: 6 },
      ],
    })
    const high = individual({ id: 'high', species: 'クワッス', level: 75 })

    const lowEval = evaluatePartyMember(low, trained())
    const highEval = evaluatePartyMember(high, trained({ partyTargetLevel: 60 }))

    expect(lowEval.assumedLevel).toBe(60)
    expect(lowEval.ingredients[1]?.unlocked).toBe(true)
    expect(lowEval.ingredients[2]?.unlocked).toBe(true)
    expect(highEval.assumedLevel).toBe(75)
    expect(highEval.keptAboveTarget).toBe(true)
    expect(formatAssumedState(lowEval)).toContain('ウェーニバル')
    expect(formatAssumedState(lowEval)).toContain('Lv60')
  })

  it('follows Quaxly uniquely to Quaquaval and can keep a mid form', () => {
    const quaxly = individual({
      id: 'quaxly',
      species: 'クワッス',
      type: 'みず',
      specialty: '食材',
      mainSkill: 'エナジーチャージM',
      nature: 'ようき',
      ingredients: [
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ふといながねぎ', count: 2 },
        { name: 'ピュアなオイル', count: 6 },
      ],
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: 'きのみの数S' },
        { unlockLevel: 50, name: '最大所持数アップM' },
        { unlockLevel: 70, name: '睡眠EXPボーナス' },
        { unlockLevel: 80, name: 'スキルレベルアップM' },
      ],
    })

    const plan = planEvolution(quaxly)
    expect(plan.uniqueFinalId).toBe('0914')
    expect(plan.options.map((option) => option.id)).toEqual(['0912', '0913', '0914'])
    expect(plan.needsChoice).toBe(false)

    const evolved = evaluatePartyMember(quaxly, trained())
    expect(evolved.assumedSpecies).toBe('ウェーニバル')
    expect(evolved.type).toBe('かくとう')
    expect(evolved.specialty).toBe('食材')
    expect(evolved.nature).toBe('ようき')
    expect(evolved.mainSkill).toBe('エナジーチャージM')
    expect(evolved.notes.some((note) => note.includes('メインスキルはマスターで未確認'))).toBe(false)
    expect(evolved.ingredients.map((slot) => slot.name)).toEqual([
      'ワカクサ大豆',
      'ふといながねぎ',
      'ピュアなオイル',
    ])
    expect(evolved.ingredients.map((slot) => slot.correspondence)).toEqual(['kept', 'kept', 'kept'])
    expect(evolved.ingredients.map((slot) => slot.count)).toEqual([2, 2, 6])
    expect(evolved.sp).toBe(quaxly.sp)

    const mid = evaluatePartyMember(
      quaxly,
      trained({ evolutionByIndividualId: { quaxly: '0913' } }),
    )
    expect(mid.assumedSpecies).toBe('ウェルカモ')
    expect(mid.type).toBe('みず')
    expect(mid.mainSkill).toBe('エナジーチャージM')
  })

  it('asks for a choice when Eevee branches and does not mix holiday Eevee', () => {
    const eevee = individual({ id: 'eevee', species: 'イーブイ', type: 'ノーマル' })
    const holiday = individual({
      id: 'holiday',
      species: 'イーブイ',
      form: 'ホリデー',
      type: 'ノーマル',
    })

    const eeveePlan = planEvolution(eevee)
    expect(eeveePlan.needsChoice).toBe(true)
    expect(eeveePlan.uniqueFinalId).toBeNull()
    expect(eeveePlan.options.map((option) => option.species).sort()).toEqual(
      ['イーブイ', 'エーフィ', 'シャワーズ', 'サンダース', 'ニンフィア', 'ブースター', 'ブラッキー', 'リーフィア', 'グレイシア'].sort(),
    )

    const unchosen = evaluatePartyMember(eevee, trained())
    expect(unchosen.assumedSpecies).toBe('イーブイ')
    expect(unchosen.notes.some((note) => note.includes('分岐'))).toBe(true)

    const evolvedEevee = evaluatePartyMember(
      eevee,
      trained({ evolutionByIndividualId: { eevee: '0134' } }),
    )
    expect(evolvedEevee.assumedSpecies).toBe('シャワーズ')
    expect(evolvedEevee.type).toBe('みず')

    const ownedVaporeon = individual({ id: 'vaporeon', species: 'シャワーズ', type: 'みず' })
    const vaporeonPlan = planEvolution(ownedVaporeon)
    expect(vaporeonPlan.options.map((option) => option.species)).toEqual(['シャワーズ'])
    expect(vaporeonPlan.options.map((option) => option.species)).not.toContain('サンダース')
    expect(vaporeonPlan.options.map((option) => option.species)).not.toContain('ブースター')
    expect(vaporeonPlan.options.map((option) => option.species)).not.toContain('イーブイ')
    expect(vaporeonPlan.needsChoice).toBe(false)
    const unreachableChoice = evaluatePartyMember(
      ownedVaporeon,
      trained({ evolutionByIndividualId: { vaporeon: '0135' } }),
    )
    expect(unreachableChoice.assumedSpecies).toBe('シャワーズ')
    expect(unreachableChoice.type).toBe('みず')

    const holidayPlan = planEvolution(holiday)
    expect(holidayPlan.missingEvolutionInfo).toBe(true)
    expect(holidayPlan.options.map((option) => option.id)).toEqual(['0133-holiday'])
    const holidayEval = evaluatePartyMember(holiday, trained())
    expect(holidayEval.assumedForm).toBe('ホリデー')
    expect(holidayEval.assumedSpecies).toBe('イーブイ')
    expect(holidayEval.notes.some((note) => note.includes('最終進化とは断定していません'))).toBe(true)
  })

  it('keeps regular Wooper and Paldean Wooper on separate evolution lines', () => {
    const regular = individual({ id: 'wooper', species: 'ウパー', type: 'みず' })
    const paldea = individual({
      id: 'paldea',
      species: 'ウパー',
      form: 'パルデア',
      type: 'どく',
    })

    expect(planEvolution(regular).uniqueFinalId).toBe('0195')
    expect(planEvolution(paldea).uniqueFinalId).toBe('0980')

    const regularEval = evaluatePartyMember(regular, trained())
    const paldeaEval = evaluatePartyMember(paldea, trained())
    expect(regularEval.assumedSpecies).toBe('ヌオー')
    expect(regularEval.assumedForm).toBeNull()
    expect(regularEval.type).toBe('みず')
    expect(paldeaEval.assumedSpecies).toBe('ドオー')
    expect(paldeaEval.type).toBe('どく')
    expect(paldeaEval.mainSkill).toBe('げんきチャージS')
  })

  it('does not treat missing evolution records as a final evolution', () => {
    const missing = individual({
      id: 'missing',
      species: 'ホリデーイーブイもどき',
      form: null,
    })
    const plan = planEvolution(missing)
    expect(plan.missingMaster).toBe(true)
    const evaluated = evaluatePartyMember(missing, trained())
    expect(evaluated.assumedSpecies).toBe('ホリデーイーブイもどき')
    expect(evaluated.notes.some((note) => note.includes('マスターに無い'))).toBe(true)
  })

  it('unlocks ingredient and subskill slots around Lv30, 50, 60, 70, and 80', () => {
    const target = individual({
      id: 'unlocks',
      species: 'ピカチュウ',
      level: 10,
      ingredients: [
        { name: 'とくせんリンゴ', count: 1 },
        { name: 'あったかジンジャー', count: 2 },
        { name: 'マメミート', count: 3 },
      ],
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: 'きのみの数S' },
        { unlockLevel: 50, name: '最大所持数アップM' },
        { unlockLevel: 70, name: '睡眠EXPボーナス' },
        { unlockLevel: 80, name: 'スキルレベルアップM' },
      ],
    })

    const at = (level: number) =>
      evaluatePartyMember(target, trained({ partyTargetLevel: level, evolutionByIndividualId: { unlocks: '0025' } }))

    expect(at(29).ingredients[1]?.unlocked).toBe(false)
    expect(at(30).ingredients[1]?.unlocked).toBe(true)
    expect(at(49).subskills.filter((slot) => slot.name && (at(49).assumedLevel ?? 0) >= slot.unlockLevel).map((slot) => slot.unlockLevel)).toEqual([10, 25])
    expect(at(50).assumedLevel).toBe(50)
    expect(at(59).ingredients[2]?.unlocked).toBe(false)
    expect(at(60).ingredients[2]?.unlocked).toBe(true)
    expect(at(69).assumedLevel).toBe(69)
    expect(
      at(70).subskills
        .filter((slot) => slot.name && 70 >= slot.unlockLevel)
        .map((slot) => slot.unlockLevel),
    ).toEqual([10, 25, 50, 70])
    expect(
      at(80).subskills
        .filter((slot) => slot.name && 80 >= slot.unlockLevel)
        .map((slot) => slot.unlockLevel),
    ).toEqual([10, 25, 50, 70, 80])
  })

  it('uses current form and level when switched to current, and persists settings', () => {
    const quaxly = individual({ id: 'current', species: 'クワッス', level: 12, type: 'みず' })
    const current = evaluatePartyMember(quaxly, trained({ partyMode: 'current' }))
    expect(current.assumedSpecies).toBe('クワッス')
    expect(current.assumedLevel).toBe(12)
    expect(current.type).toBe('みず')

    const memory = new Map<string, string>()
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value)
      },
    }
    saveEvaluationSettings(trained({ partyTargetLevel: 70, partyMode: 'trained' }), storage)
    expect(loadEvaluationSettings(storage)).toEqual(trained({ partyTargetLevel: 70, partyMode: 'trained' }))
    saveEvaluationSettings(
      trained({ rankRole: 'berry', rankMode: 'complete', targetIngredient: 'とくせんリンゴ' }),
      storage,
    )
    expect(loadEvaluationSettings(storage)).toEqual(
      trained({ rankRole: 'berry', rankMode: 'complete', targetIngredient: 'とくせんリンゴ' }),
    )
  })

  it.each(['role', 'helpingBonus'])('migrates %s and keeps only the party level on reload', (rankEmphasis) => {
    const choices = { evolutionByIndividualId: { eevee: '0134' }, targetIngredient: 'とくせんリンゴ' }
    const legacy = { ...choices, mode: 'current', targetLevel: 77, rankEmphasis }
    const memory = new Map([[EVALUATION_SETTINGS_KEY, JSON.stringify(legacy)]])
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => memory.set(key, value),
    }
    const migrated = loadEvaluationSettings(storage)
    expect(migrated).toEqual(trained({ ...choices, partyMode: 'current', partyTargetLevel: 77, rankMode: 'practical' }))
    const updated = { ...migrated, rankMode: 'complete' as const }
    saveEvaluationSettings(updated, storage)
    expect(JSON.parse(memory.get(EVALUATION_SETTINGS_KEY)!)).toEqual(updated)
    expect(loadEvaluationSettings(storage)).toEqual(updated)
  })

  it('summarizes a trial party from evaluated views without changing the original individual', () => {
    const quaxly = individual({
      id: 'trial',
      species: 'クワッス',
      nickname: 'くわ',
      level: 20,
      type: 'みず',
      ingredients: [
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ふといながねぎ', count: 2 },
        { name: 'ピュアなオイル', count: 6 },
      ],
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: 'おてつだいボーナス' },
        { unlockLevel: 80, name: null },
      ],
    })
    const evaluated = evaluatePartyMember(quaxly, trained())
    const view = evaluatedAsIndividual(quaxly, evaluated)
    const summary = summarizeParty(createParty('仮', [quaxly.id, null, null, null, null]), new Map([[quaxly.id, view]]))

    expect(quaxly.species).toBe('クワッス')
    expect(quaxly.level).toBe(20)
    expect(view.species).toBe('ウェーニバル')
    expect(view.level).toBe(60)
    expect(summary.types).toEqual([{ name: 'かくとう', count: 1 }])
    expect(summary.ingredients).toEqual([
      { name: 'ピュアなオイル', count: 6 },
      { name: 'ふといながねぎ', count: 2 },
      { name: 'ワカクサ大豆', count: 2 },
    ])
    expect(summary.helpingBonusCount).toBe(1)
  })
})
