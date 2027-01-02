import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseIngredientDictionary, parseIngredientPartialDictionary, suggestIngredients } from './ingredientDictionary.ts'
import { matchIngredientFeature } from './ingredientIcon.ts'
import { reviewIngredient } from './ingredientReview.ts'
import { selectedSpecies, suggestSpeciesForms } from './suggestSpecies.ts'
import type { IngredientFeature, IngredientPartialDictionary } from './types.ts'

const source = JSON.parse(readFileSync('public/ocr/ingredient-partial-features.json', 'utf8'))
const whole = JSON.parse(readFileSync('public/ocr/ingredient-features.json', 'utf8'))
const mushroom = 'あじわいキノコ'
const egg = 'とくせんエッグ'
const vector = (offset: number) => [255, offset, ...Array(123).fill(0)]
const a = vector(0), b = [0, 255, ...Array(123).fill(0)]
const query: IngredientFeature = {
  state: 'unlocked', clipped: true, visibleRatio: 0.48, vector: a, bands: [null, null, a, b],
}
const original = parseIngredientDictionary({ ...whole, ingredients: {
  [egg]: [vector(20)], マメミート: [vector(30)], めざましコーヒー: [vector(40)], [mushroom]: [vector(90)],
} })
const partial: IngredientPartialDictionary = {
  [mushroom]: [{ state: 'unlocked', bands: [null, b, a, b] }],
}

describe('見切れた食材の部分辞書', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('validates the distributed data and rejects wrong metadata, keys, states and bands', () => {
    expect(parseIngredientPartialDictionary(source)).toEqual(source.samples)
    for (const change of [
      (d: typeof source) => d.version++,
      (d: typeof source) => { d.bandOrder = 'reverse' },
      (d: typeof source) => { d.extra = 1 },
      (d: typeof source) => { delete d.samples[egg] },
      (d: typeof source) => { d.samples[egg][0].state = 'unknown' },
      (d: typeof source) => { d.samples[egg][0].vector = a },
      (d: typeof source) => d.samples[egg][0].bands.pop(),
      (d: typeof source) => d.samples[egg][0].bands.fill(null),
      ...[[1], Array(125).fill(0), vector(Infinity), vector(-1), vector(256), vector(0.1)].map((bad) =>
        (d: typeof source) => { d.samples[egg][0].bands[0] = bad }),
    ]) {
      const copy = structuredClone(source)
      change(copy)
      expect(() => parseIngredientPartialDictionary(copy)).toThrow()
    }
  })

  it('combines maxima before the top three, without using a new winner for species or autofill', () => {
    const previous = matchIngredientFeature(query, original)
    const next = matchIngredientFeature(query, original, partial)
    expect(previous.candidates.map((c) => c.name)).toEqual([egg, 'マメミート', 'めざましコーヒー'])
    expect(next.baseline?.candidates).toEqual(previous.candidates)
    expect(next.candidates.map((c) => c.name)).toEqual([mushroom, egg, 'マメミート'])
    expect(next.candidates[0]).toEqual({ name: mushroom, score: 1, matchedBands: 2 })
    expect(next.accepted).toBe(false)
    expect(next.margin).toBeCloseTo(1 - previous.candidates[0].score)
    const input = { displayName: '', type: '', mainSkill: '', specialty: '',
      ingredients: [{ name: null, count: 2, image: next }] }
    expect(suggestSpeciesForms(input)).toEqual(suggestSpeciesForms({
      ...input, ingredients: [{ name: null, count: 2, image: previous }],
    }))
    const species = selectedSpecies('ヌオー', '')
    expect(reviewIngredient(next, 0, input, species, true).automatic).toEqual([])
    // 見切れた初期枠は従来の単独首位でも画像からは補わない。
    const same = matchIngredientFeature(query, { ...original, ingredients: { [mushroom]: [vector(20)] } }, partial)
    expect(reviewIngredient(same, 0, input, species, true).automatic).toEqual([])
    const tied = matchIngredientFeature(query, { ...original, ingredients: {
      [mushroom]: [vector(20)], [egg]: [vector(20)],
    } }, partial)
    expect(reviewIngredient(tied, 0, input, species, true).automatic).toEqual([])
    const outside = matchIngredientFeature({ ...query, outsideFrame: true }, original, partial)
    expect(reviewIngredient(outside, 0, input, species, true).automatic).toEqual([])
  })

  it('uses only the pre-merge ranking for clipped Lv.30 and Lv.60 autofill', () => {
    const species = selectedSpecies('ヌオー', '')
    const input = { displayName: '', type: '', mainSkill: '', specialty: '',
      ingredients: [2, 5, 7].map((count) => ({ name: null, count })) }
    const feature = { ...query, topClip: { height: 100, hiddenRows: 50 } }
    const compare = (ingredients: typeof original.ingredients) =>
      matchIngredientFeature(feature, { ...original, ingredients }, partial)
    const normal = compare({ [mushroom]: [vector(20)], [egg]: [vector(90)] })
    const promoted = compare({ [egg]: [vector(20)], [mushroom]: [vector(90)] })
    const tied = compare({ [egg]: [vector(90)], [mushroom]: [vector(90)] })
    const partialOnly = compare({})
    const outside = matchIngredientFeature({ ...feature, outsideFrame: true }, original, partial)
    for (const index of [1, 2]) {
      expect(reviewIngredient(normal, index, input, species, true).automatic).toEqual([mushroom])
      expect(reviewIngredient(tied, index, input, species, true).trialCandidate).toBe(mushroom)
      for (const image of [promoted, tied, partialOnly, outside]) {
        expect(image.candidates[0].name).toBe(mushroom)
        expect(reviewIngredient(image, index, input, species, true).automatic).toEqual([])
      }
    }
  })

  it('restores a supported original leader displaced from the top three by partial matches', () => {
    const image = matchIngredientFeature(query, { ...original, ingredients: { [mushroom]: [vector(90)] } }, {
      [egg]: partial[mushroom], マメミート: partial[mushroom], めざましコーヒー: partial[mushroom],
    })
    expect(image.margin).toBe(0)
    const input = { displayName: '', type: '', mainSkill: '', specialty: '',
      ingredients: [2, 5, 7].map((count) => ({ name: null, count })) }
    const review = reviewIngredient(image, 1, input, selectedSpecies('ヌオー', ''), true)
    expect(review.automatic).toEqual([mushroom])
    expect(review.candidates.map(({ name }) => name)).toEqual([mushroom, egg, 'マメミート'])
    expect(review.leaderCount).toBe(1)
    expect(image.candidates[0].name).toBe(egg)
  })

  it('collapses repeated samples by name before computing the margin and preserves the strongest evidence', () => {
    const [row] = partial[mushroom]
    const feature = { ...query, topClip: { height: 100, hiddenRows: 50 } }
    const result = matchIngredientFeature(feature, original, {
      [mushroom]: [{ ...row, bands: [null, null, a, null] }, row, row],
    })
    expect(result.candidates.filter((c) => c.name === mushroom)).toEqual([{ name: mushroom, score: 1, matchedBands: 2 }])
    expect(result.candidates[1].name).toBe(egg)
    expect(result.margin).toBeCloseTo(1 - result.candidates[1].score)
    expect(result.topClip).toEqual(feature.topClip)
  })

  it('compares only common positions with the same known state and averages over those bands', () => {
    const empty = { ...original, ingredients: {} }
    const match = matchIngredientFeature({ ...query, state: 'locked' }, empty, {
      A: [{ state: 'locked', bands: [null, null, a, a] }],
      B: [{ state: 'locked', bands: [b, null, null, b] }],
      C: [{ state: 'locked', bands: [a, b, null, null] }],
      ...partial,
    })
    expect(match.candidates).toEqual([
      { name: 'B', score: 1, matchedBands: 1 }, { name: 'A', score: 0.5, matchedBands: 2 },
    ])
    for (const change of [{ state: 'unknown' }, { clipped: false }, { bands: [null, null, null, null] }] as const) {
      const feature = { ...query, ...change, bands: [...(change.bands ?? query.bands)] }
      expect(matchIngredientFeature(feature, original, partial)).toEqual(matchIngredientFeature(feature, original))
    }
  })

  it('requests the optional dictionary only for usable bands, keeps existing scores on failure, and retries', async () => {
    const fetch = vi.fn(async (url: string, options: RequestInit) => {
      if (!url.endsWith('ingredient-partial-features.json')) return Response.json(whole)
      return options.cache === 'reload' ? Response.json(source) : Response.json({ ...source, samples: {} })
    })
    vi.stubGlobal('fetch', fetch)
    const options = { allowLocalFeatures: false }
    await suggestIngredients([null, { ...query, clipped: false }, { ...query, state: 'unknown' },
      { ...query, bands: [null, null, null, null] }], options)
    expect(fetch).toHaveBeenCalledTimes(1)
    const bands = parseIngredientPartialDictionary(source)[mushroom].find((row) =>
      row.state === query.state && row.bands.every(Boolean))!.bands
    const feature = { ...query, bands: [null, null, bands[2], bands[3]] }
    const fallback = await suggestIngredients([feature, feature], options)
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(fallback.error).toContain('部分辞書')
    expect(fallback.matches[0]).toEqual(matchIngredientFeature(feature, parseIngredientDictionary(whole)))
    const retry = await suggestIngredients([feature], { ...options, retry: true })
    expect(retry.error).toBeNull()
    expect(retry.matches[0]?.candidates[0]).toMatchObject({ name: mushroom, matchedBands: 2 })
  })
})
