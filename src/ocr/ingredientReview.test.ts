import { describe, expect, it } from 'vitest'
import { reviewIngredient } from './ingredientReview.ts'
import { selectedSpecies, suggestSpeciesForms, type SpeciesEvidence } from './suggestSpecies.ts'
import type { IngredientRanking } from './types.ts'

function image(names: string[], state: IngredientRanking['state'] = 'unlocked', topScore = 0.97, margin = 0.01): IngredientRanking {
  return {
    candidates: names.map((name, index) => ({ name, score: topScore - index * margin })),
    accepted: false, margin, clipped: false, visibleRatio: 0.9, state,
  }
}

const nut = 'ひとくちナッツ'
const meat = 'マメミート'
const selected = selectedSpecies('エルフーン', '')
const evidence: SpeciesEvidence = {
  displayName: 'リザードン', type: '', specialty: '', mainSkill: 'げんきチャージS',
  ingredients: [
    { name: null, count: 2, image: { ...image([nut, meat]), clipped: true } },
    { name: null, count: 5, image: image([nut, 'ほっこりポテト']) },
    { name: null, count: 7, image: image([meat, 'リラックスカカオ', nut], 'locked') },
  ],
}

describe('independent ingredient review', () => {
  it('compares tied scores within the highest supported group after reordering', () => {
    const ranking = image([meat, nut, 'あんみんトマト'], 'locked', 0.9, 0)
    const input = { ...evidence, ingredients: [2, 5, 7].map((count) => ({ name: null, count })) }
    const first = reviewIngredient(ranking, 0, input, selected, true)
    expect(first.candidates[0].name).toBe(nut)
    expect(first.leaderCount).toBe(1)
    const third = reviewIngredient(ranking, 2, input, selected, true)
    expect(third.leaderCount).toBe(2)
    expect(third.automatic).toEqual([])
    expect(reviewIngredient(ranking, 2, input, undefined, true).leaderCount).toBe(3)
    expect(reviewIngredient(image([]), 2, input, selected, true).leaderCount).toBe(0)
  })

  it('counts distinct same-quantity names across tied forms, including names outside the image ranking', () => {
    const apple = 'とくせんリンゴ'
    const ginger = 'あったかジンジャー'
    const confident = { ...image([apple]), candidates: [{ name: apple, score: 1 }], margin: null, accepted: true }
    const input = {
      ...evidence, displayName: 'ピカチュウ', mainSkill: 'エナジーチャージS', berryType: 'でんき',
      ingredients: [1, 2, 4].map((count) => ({ name: null, count })),
    }
    const pikachu = selectedSpecies('ピカチュウ', '')!
    const leaders = [pikachu, selectedSpecies('ライチュウ', '')!]
    const result = reviewIngredient(confident, 1, input, undefined, false, leaders)
    expect(result.candidates).toEqual(confident.candidates)
    expect(result.automatic).toEqual([apple])
    expect(result.alternatives).toEqual([ginger])
    expect(reviewIngredient(confident, 0, input, pikachu, true)).toMatchObject({ automatic: [apple], alternatives: [] })
    expect(reviewIngredient(confident, 1, input, undefined, true, leaders))
      .toMatchObject({ automatic: [], alternatives: [] })
  })

  it('does not promote a tied or excluded original image leader to an automatic choice', () => {
    const pikachu = selectedSpecies('ピカチュウ', '')!
    const input = { ...evidence, ingredients: [{ name: null, count: 1 }, { name: null, count: 2 }] }
    const tied = {
      ...image(['とくせんリンゴ', 'あったかジンジャー']), margin: 0, accepted: true,
      candidates: ['とくせんリンゴ', 'あったかジンジャー'].map((name) => ({ name, score: 1 })),
    }
    for (const ranking of [tied, { ...tied, firstExcluded: true, candidates: tied.candidates.slice(1), margin: null }]) {
      expect(reviewIngredient(ranking, 1, input, pikachu, true)).toMatchObject({ automatic: [], alternatives: [] })
    }
  })

  it('requires all tied current forms as well as independent evidence for an accepted image', () => {
    const confident = { ...image([nut]), accepted: true }
    const leaders = [selected!, selectedSpecies('モンメン', '')!]
    expect(reviewIngredient(confident, 0, evidence, undefined, false, leaders).automatic).toEqual([nut])
    expect(reviewIngredient(confident, 0, evidence, undefined, true, leaders).automatic).toEqual([])
    expect(reviewIngredient(confident, 0, evidence, undefined, false, [...leaders, selectedSpecies('ヒトカゲ', '')!])
      .automatic).toEqual([])
  })
  it('uses other slots to promote the third candidate despite a different species nickname', () => {
    const best = suggestSpeciesForms(evidence)[0]
    expect(best.sameName).toBe(false)
    expect(best.conflicts).toEqual([])
    for (const [i, slot] of evidence.ingredients.entries()) {
      const review = reviewIngredient(slot.image!, i, evidence, best.entry, false)
      expect(review.candidates[0].name).toBe(nut)
      expect(review.automatic).toEqual(i === 0 ? [nut] : [])
    }
    expect(evidence.ingredients[2].image?.candidates[0].name).toBe(meat)
  })

  it('does not feed an image back through the inferred species, even with a matching nickname', () => {
    const confident = { ...image([nut]), accepted: true }
    const only = { ...evidence, displayName: 'エルフーン', ingredients: [{ name: null, count: 2, image: confident }] }
    expect(suggestSpeciesForms(only)[0].entry).toEqual(selected)
    expect(reviewIngredient(confident, 0, only, selected, false).automatic).toEqual([])
    expect(reviewIngredient(confident, 0, only, selected, true).automatic).toEqual([nut])
    expect(reviewIngredient(confident, 0, only, undefined, true).automatic).toEqual([])
    expect(reviewIngredient(confident, 0, only, selectedSpecies('ミュウ', ''), true).automatic).toEqual([])
    const clipped = { ...image([nut]), clipped: true }
    expect(reviewIngredient(clipped, 0, only, selected, false).automatic).toEqual([])
    expect(reviewIngredient(clipped, 0, only, selected, true).automatic).toEqual([nut])
  })

  it('requires a single original image leader and unanimous, unambiguous counts for clipped slots', () => {
    const clipped = { ...image([nut, meat]), clipped: true }
    expect(reviewIngredient(clipped, 0, evidence, undefined, false).automatic).toEqual([nut])
    expect(reviewIngredient(clipped, 0, evidence, undefined, true).automatic).toEqual([])
    expect(reviewIngredient(clipped, 0, evidence, selectedSpecies('ヒトカゲ', ''), false).automatic).toEqual([])
    expect(reviewIngredient(clipped, 0, evidence, selectedSpecies('ミュウ', ''), true).automatic).toEqual([])
    const tied = { ...clipped, margin: 0, candidates: clipped.candidates.map((item) => ({ ...item, score: 1 })) }
    expect(reviewIngredient(tied, 0, evidence, selected, true).automatic).toEqual([])
    const reordered = reviewIngredient({ ...image([meat, nut]), clipped: true }, 0, evidence, selected, true)
    expect(reordered.candidates[0].name).toBe(nut)
    expect(reordered.automatic).toEqual([])
    // Lv.60 の7個はナッツとトマトの両方に一致する。
    expect(reviewIngredient(clipped, 2, evidence, selected, true).automatic).toEqual([])
    for (const count of [null, 99]) {
      const input = { ...evidence, ingredients: [{ name: null, count, image: clipped }] }
      expect(reviewIngredient(clipped, 0, input, selected, true).automatic).toEqual([])
    }
  })

  it.each(['locked', 'unknown', 'unlocked'] as const)(
    'fills later %s slots when the original leader agrees with a unique count match in every form',
    (state) => {
      const avocado = 'つやつやアボカド'
      const input = { ...evidence, ingredients: [
        evidence.ingredients[0],
        { name: null, count: 5, image: image([nut, meat], state, 0.89) },
        { name: null, count: 5, image: image([avocado, nut], state, 0.89) },
      ] }
      const leaders = [selected!, selectedSpecies('モンメン', '')!]
      for (const index of [1, 2]) {
        const ranking = input.ingredients[index].image!
        const expected = [ranking.candidates[0].name]
        expect(reviewIngredient(ranking, index, input, selected, false).automatic).toEqual(expected)
        expect(reviewIngredient(ranking, index, input, undefined, false, leaders).automatic).toEqual(expected)
        expect(reviewIngredient(ranking, index, input, undefined, false, [...leaders, selectedSpecies('ウパー', '')!])
          .automatic).toEqual([])
        expect(reviewIngredient(ranking, index, input, undefined, true, leaders).automatic).toEqual([])
        expect(reviewIngredient(ranking, index, input, selectedSpecies('ミュウ', ''), true).automatic).toEqual([])
      }
    },
  )

  it('holds tied, filtered and ambiguous image leaders even with a manually selected species', () => {
    const ranking = image([nut, meat], 'locked')
    const tied = { ...ranking, margin: 0, candidates: ranking.candidates.map((item) => ({ ...item, score: 1 })) }
    expect(reviewIngredient(tied, 1, evidence, selected, true).automatic).toEqual([])
    expect(reviewIngredient({ ...ranking, firstExcluded: true }, 1, evidence, selected, true).automatic).toEqual([])
    expect(reviewIngredient(ranking, 2, evidence, selected, true).automatic).toEqual([])
    expect(reviewIngredient(ranking, 1, evidence, selected, true).automatic).toEqual([nut])
  })

  it.each([
    [0.90, 0.1, false], [0.9399, 0.1, false], [0.94, 0.015, true],
    [0.94, 0.0149, false], [0.99, 0.01, false], [0.96, 0.02, true],
  ] as const)('checks a later image at %s with margin %s against multiple names sharing the count', (score, margin, fills) => {
    const pikachu = selectedSpecies('ピカチュウ', '')
    const input = { ...evidence, ingredients: [1, 2, 3].map((count) => ({ name: null, count })) }
    const names = ['とくせんリンゴ', 'あったかジンジャー', 'とくせんエッグ']
    for (const index of [1, 2]) {
      const ranking = image(names.slice(index - 1), 'unlocked', score, margin)
      const result = reviewIngredient(ranking, index, input, pikachu, true)
      expect(result.automatic).toEqual(fills ? [names[index - 1]] : [])
      expect(ranking.accepted).toBe(false)
      for (const change of [{ clipped: true }, { state: 'locked' }, { state: 'unknown' }, { firstExcluded: true }] as const) {
        expect(reviewIngredient({ ...ranking, ...change }, index, input, pikachu, true).automatic).toEqual([])
      }
    }
    expect(reviewIngredient(image(names, 'unlocked', score), 0, input, pikachu, true).automatic).toEqual([])
  })

  it('keeps a weak initial image, reordered and ambiguous candidates, and missing or conflicting counts for review', () => {
    const avocado = 'つやつやアボカド'
    const tomato = 'あんみんトマト'
    const mixed = { ...evidence, ingredients: [
      { name: null, count: 2, image: image([nut, meat]) },
      { name: null, count: 3, image: image([nut, avocado]) },
      { name: null, count: 7, image: image([tomato, nut], 'unlocked', 0.89) },
    ] }
    const reviews = mixed.ingredients.map((slot, i) => reviewIngredient(slot.image!, i, mixed, selected, true))
    expect(reviews.map((r) => r.candidates[0].name)).toEqual([nut, avocado, tomato])
    expect(reviews.every((r) => !r.automatic.length)).toBe(true)
    const confident = { ...image([nut]), accepted: true }
    for (const count of [null, 99]) {
      const input = { ...mixed, ingredients: [{ name: null, count, image: confident }] }
      expect(reviewIngredient(confident, 0, input, selected, true).automatic).toEqual([])
    }
  })
})
