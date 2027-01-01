import { describe, expect, it } from 'vitest'
import { createMasterCatalog, publishedMasterCatalog as catalog } from '../data/masterCatalog.ts'
import { leadingSpecies, orderSpeciesSuggestions, suggestSpeciesForms, trainingCandidateIds } from '../ocr/suggestSpecies.ts'
import { evaluateTrainingPreview } from './evaluation.ts'
import { DEFAULT_EVALUATION_SETTINGS as settings } from './evaluationSettings.ts'
import { createEmptyDraft } from './individual.ts'
import { rankEvaluated, rankIndividual } from './rankEvaluation.ts'
import { resolveTrainingTargets } from './trainingTargets.ts'

const pokemon = [...catalog.pokemonById.values()]

describe('training destinations', () => {
  it('uses the whole leading group after inventory matching, independent of display order', () => {
    const ranked = suggestSpeciesForms({
      displayName: '', type: 'くさ', specialty: 'きのみ', mainSkill: 'エナジーチャージS', ingredients: [],
      inventory: { level: 5, observedInventory: 30, subskills: [], ribbonBonus: null },
    })
    for (const purpose of ['none', 'training', 'trained'] as const) {
      const ids = trainingCandidateIds(leadingSpecies(orderSpeciesSuggestions(ranked, purpose)))
      expect(ids.sort()).toEqual(['0153', '0154'])
      expect(resolveTrainingTargets(ids)).toMatchObject({ kind: 'common', target: { id: '0154' } })
    }
    const [first] = ranked
    const lower = { ...first, conflicts: ['矛盾'] }
    const fourth = { ...first, entry: { ...first.entry, id: '0080' } }
    const all = [first, ...['0152', '0154'].map((id) => ({ ...first, entry: { ...first.entry, id } })), fourth]
    expect(leadingSpecies([...all, lower])).toEqual(all)
    expect(resolveTrainingTargets(trainingCandidateIds(leadingSpecies(all))).kind).toBe('choice')
  })

  it('holds absent, nickname-only, inferred-only and conflicting evidence', () => {
    const blank = { displayName: '', type: '', specialty: '', mainSkill: '', ingredients: [] }
    for (const evidence of [blank, { ...blank, displayName: 'イーブイ' }, { ...blank, berryType: 'どく' }]) {
      expect(trainingCandidateIds(leadingSpecies(suggestSpeciesForms(evidence)))).toEqual([])
    }
    const [candidate] = suggestSpeciesForms({ ...blank, type: 'くさ', specialty: 'きのみ' })
    expect(trainingCandidateIds([{ ...candidate, conflicts: ['矛盾'] }])).toEqual([])
    expect(trainingCandidateIds([{ ...candidate, inventoryRank: 'mismatch' }])).toEqual([])
    expect(resolveTrainingTargets([])).toMatchObject({ kind: 'pending', target: null })
  })

  it('uses the union, validates choices against every start and keeps all routes', () => {
    const ids = ['0280', '0282']
    const result = resolveTrainingTargets(ids)
    expect(result).toMatchObject({ kind: 'choice', target: null })
    expect(result.options.map((option) => option.pokemon.id).sort()).toEqual(['0282', '0475'])
    const paths = result.options.flatMap(({ paths }) => paths.map((path) => path.map(({ id }) => id)))
    expect(paths).toContainEqual(['0280', '0281', '0475'])
    expect(paths).toContainEqual(['0282'])
    expect(resolveTrainingTargets(ids, '0282').target?.species).toBe('サーナイト')
    expect(resolveTrainingTargets(['0280'], '0475').target?.species).toBe('エルレイド')
    expect(resolveTrainingTargets(ids, '0475').target).toBeNull()
    expect(resolveTrainingTargets(ids, '0281').target).toBeNull()
    expect(resolveTrainingTargets(['0133'])).toMatchObject({ kind: 'choice', target: null })
    expect(resolveTrainingTargets(['0133']).options).toHaveLength(8)
    expect(resolveTrainingTargets(['0080', '0199'], '0080').target).toBeNull()
  })

  it('distinguishes final forms even with identical species names', () => {
    const ids = ['0710-small', '0711-small', '0710-medium', '0711-jumbo']
    const result = resolveTrainingTargets(ids, '0711-small')
    expect(result.target).toBeNull()
    expect(result.options.map(({ pokemon }) => pokemon.id).sort()).toEqual(['0711-jumbo', '0711-medium', '0711-small'])
  })

  it('accepts converging paths but holds all candidates if even one path is broken', () => {
    const edges = [
      { from: '0147', to: '0148' }, { from: '0148', to: '0149' }, { from: '0147', to: '0149' },
    ]
    const graph = createMasterCatalog(pokemon, edges)
    const result = resolveTrainingTargets(['0147'], undefined, graph)
    expect(result.target?.id).toBe('0149')
    expect(result.options[0].paths).toHaveLength(2)
    for (const invalid of [
      [], [...edges, { from: '0148', to: '0147' }], [...edges, { from: '0147', to: 'missing' }],
      [...edges, { from: 'missing', to: '0147' }], [...edges, { from: '0148', to: '0148' }],
    ]) {
      expect(resolveTrainingTargets(['0149', '0147'], '0149', createMasterCatalog(pokemon, invalid)))
        .toMatchObject({ kind: 'pending', target: null })
    }
    graph.evolutionsTo.delete('0149')
    expect(resolveTrainingTargets(['0147'], undefined, graph).kind).toBe('pending')
    const oneSided = createMasterCatalog(pokemon, edges)
    oneSided.evolutionsFrom.delete('0148')
    expect(resolveTrainingTargets(['0147'], undefined, oneSided).kind).toBe('pending')
    const gap = createMasterCatalog(pokemon, [{ from: '0175', to: '0176' }])
    for (const id of ['0175', '0176', '0468', 'missing']) {
      expect(resolveTrainingTargets([id], undefined, gap).kind).toBe('pending')
    }
  })
})

describe('unconfirmed species rank preview', () => {
  const draft = { ...createEmptyDraft(), id: 'preview', level: 25, nature: 'まじめ', mainSkillLevel: 3 }
  const names = ['最大所持数アップS', 'おてつだいボーナス', 'きのみの数S', '食材確率アップM', 'おてつだいスピードS']
  draft.subskills.forEach((slot, i) => { slot.name = names[i] })
  it('respects an existing individual’s selected stage without applying it to an unknown species', () => {
    const local = { ...settings, evolutionByIndividualId: { preview: '0148' } }
    const linked = evaluateTrainingPreview({ ...draft, species: 'ミニリュウ' }, local, ['0153', '0154'])
    expect(linked.input.assumedMasterId).toBe('0148')
    expect(evaluateTrainingPreview(draft, local, ['0147', '0148']).input.assumedMasterId).toBe('0149')
  })
  it.each([
    [['0147', '0148'], '0149'],
    [['0153', '0154'], '0154'],
  ] as const)('matches both single ranks for every starting stage of %j', (ids, target) => {
    const individual = structuredClone(draft)
    const end = catalog.pokemonById.get(target)!
    end.ingredientSlots.forEach((slot, i) => { individual.ingredients[i] = slot.candidates[0] })
    const original = structuredClone(individual)
    const { input } = evaluateTrainingPreview(individual, settings, ids)
    expect(input).toMatchObject({
      currentSpecies: null, currentForm: null, assumedMasterId: target, type: end.type,
      specialty: end.specialty, mainSkill: end.mainSkill, currentLevel: 25, assumedLevel: 25, mainSkillLevel: null,
    })
    const rank = rankEvaluated(input, settings)
    expect(rank.results.practical.score).not.toBeNull()
    expect(rank.results.complete.score).not.toBe(rank.results.practical.score)
    for (const id of ids) {
      const { species, form } = catalog.pokemonById.get(id)!
      expect(rank.results).toEqual(rankIndividual({ ...individual, species, form }, settings).results)
    }
    expect(individual).toEqual(original)
  })

  it('keeps missing inputs pending, without inventing a level, ingredients or a path-dependent skill', () => {
    const { input } = evaluateTrainingPreview({ ...draft, level: null }, settings, ['0147', '0148'])
    const { results } = rankEvaluated(input, settings)
    expect(input.currentLevel).toBeNull()
    for (const result of Object.values(results)) {
      expect(result.missing).toContain('食材1枠の名前')
      expect(result.missing).not.toContain('現在Lv')
    }
    const graph = structuredClone(catalog)
    graph.pokemonById.get('0149')!.mainSkill = null
    const missing = evaluateTrainingPreview({ ...draft, mainSkill: 'ゆびをふる' }, settings, ['0147', '0148'], undefined, graph)
    expect(rankEvaluated(missing.input, settings).mainSkill.source).toBe('missing')
    const branch = evaluateTrainingPreview(draft, settings, ['0280', '0282'], '0475')
    expect(rankEvaluated(branch.input, settings).rank).toBe('pending')
  })
})
