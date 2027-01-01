import { describe, expect, it } from 'vitest'
import { reviewIngredient } from './ingredientReview.ts'
import { selectedSpecies, suggestSpeciesForms, type SpeciesEvidence } from './suggestSpecies.ts'
import type { IngredientRanking } from './types.ts'

function image(names: string[], state: IngredientRanking['state'] = 'unlocked'): IngredientRanking {
  return {
    candidates: names.map((name, index) => ({ name, score: 0.97 - index / 100 })),
    accepted: false, margin: 0.01, clipped: false, visibleRatio: 0.9, state,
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
  it('uses other slots to promote the third candidate despite a different species nickname', () => {
    const best = suggestSpeciesForms(evidence)[0]
    expect(best.sameName).toBe(false)
    expect(best.conflicts).toEqual([])
    for (const [i, slot] of evidence.ingredients.entries()) {
      const review = reviewIngredient(slot.image!, i, evidence, best.entry, false)
      expect(review.candidates[0].name).toBe(nut)
      expect(review.automatic).toEqual([])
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
  })

  it('keeps a mixed lineup, missing counts, ties and conflicts for review', () => {
    const avocado = 'つやつやアボカド'
    const tomato = 'あんみんトマト'
    const mixed = { ...evidence, ingredients: [
      evidence.ingredients[0],
      { name: null, count: 3, image: image([nut, avocado]) },
      { name: null, count: 7, image: image([tomato, nut]) },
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
