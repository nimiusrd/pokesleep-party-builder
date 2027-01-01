import { afterEach, describe, expect, it, vi } from 'vitest'
import source from '../data/ingredient-features.json'
import master from '../data/pokemon-master.json'
import { INGREDIENTS } from './dictionaries.ts'
import { parseIngredientDictionary, suggestIngredients } from './ingredientDictionary.ts'
import { rememberIngredientFeature } from './featureStore.ts'
import { matchIngredientFeature, restoreFeature } from './ingredientIcon.ts'

const shipped = {
  version: source.schemaVersion,
  feature: 'bg-diff-direction-hist-125',
  binsPerChannel: source.descriptor.binsPerChannel,
  background: source.descriptor.backgroundRgb,
  threshold: source.matching.suggestedThreshold,
  ingredients: source.ingredients,
}

describe('ingredient dictionary', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('covers every master ingredient in OCR and the evaluation options', () => {
    const names = new Set(master.pokemon.flatMap((pokemon) =>
      pokemon.ingredientSlots.flatMap((slot) => slot.candidates.map((item) => item.name))))
    expect(Object.keys(shipped.ingredients)).toEqual(expect.arrayContaining([...names]))
    expect(INGREDIENTS).toEqual(expect.arrayContaining([...names]))
  })

  it('ranks each ingredient by its best sample and drops alternatives below the threshold', async () => {
    const vector = (offset: number) => [255, offset, ...Array(123).fill(0)]
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      ...shipped,
      ingredients: {
        低類似度: [vector(55)],
        第三候補: [vector(35)],
        第一候補: [vector(30), vector(0)],
        第二候補: [vector(15), vector(20)],
      },
    })))
    const { matches } = await suggestIngredients([restoreFeature(vector(0)), null])
    expect(matches).toEqual([
      { name: '第一候補', score: 1, alternatives: ['第二候補', '第三候補'] },
      null,
    ])
  })

  it('matches the shipped representatives on first use and retains two additional confirmed vectors per food', async () => {
    const fetch = vi.fn(async () => Response.json(shipped))
    vi.stubGlobal('fetch', fetch)
    const [name, vectors] = Object.entries(shipped.ingredients).find(([, items]) => items.length === 2)!
    const first = restoreFeature(vectors[0])
    const local = Array.from({ length: 125 }, (_, i) => Number(i === 0))
    const other = Array.from({ length: 125 }, (_, i) => Number(i === 1))
    const before = await suggestIngredients([first, local, other])
    expect(before.error).toBeNull()
    expect(before.matches.map((m) => m?.name)).toEqual([name, undefined, undefined])
    await rememberIngredientFeature(name, local)
    await rememberIngredientFeature(name, other)
    const after = await suggestIngredients([first, local, other, restoreFeature(vectors[1])])
    expect(after.matches.map((m) => m?.name)).toEqual([name, name, name, name])
    const demo = await suggestIngredients([first, local], { allowLocalFeatures: false })
    expect(demo.matches.map((m) => m?.name)).toEqual([name, undefined])
  })

  it('rejects an HTTP 200 empty dictionary and reloads without reprocessing an image', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ ...shipped, ingredients: {} }))
      .mockResolvedValueOnce(Response.json(shipped))
    vi.stubGlobal('fetch', fetch)
    const [name, vectors] = Object.entries(shipped.ingredients)[0]
    const features = [restoreFeature(vectors[0])]
    expect((await suggestIngredients(features)).error).toContain('空')
    const result = await suggestIngredients(features, { retry: true })
    expect(result.error).toBeNull()
    expect(result.matches[0]?.name).toBe(name)
    expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining('ocr/ingredient-features.json'), { cache: 'reload' })
  })

  it('reports invalid formats, dimensions, ranges and empty vectors', () => {
    const vector = Array(125).fill(1)
    for (const broken of [null, {}, { ...shipped, version: 2 }, { ...shipped, threshold: 0.7 },
      ...[[], [vector.slice(1)], [vector.map(() => 256)], [vector.map(() => -1)], [vector.map(() => 0)]]
        .map((items) => ({ ...shipped, ingredients: { test: items } })),
    ]) {
      expect(() => parseIngredientDictionary(broken)).toThrow(/食材辞書/)
    }
    const valid = parseIngredientDictionary(shipped)
    expect(matchIngredientFeature(vector.map(() => 0), valid)).toBeNull()
  })

  it('continues using local data on a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
    const local = Array(125).fill(0)
    local[0] = 1
    await rememberIngredientFeature('手動', local)
    const result = await suggestIngredients([local])
    expect(result.error).toContain('503')
    expect(result.matches[0]?.name).toBe('手動')
  })
})
