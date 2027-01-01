import { afterEach, describe, expect, it, vi } from 'vitest'
import source from '../data/ingredient-features.json'
import master from '../data/pokemon-master.json'
import { INGREDIENTS } from './dictionaries.ts'
import { parseIngredientDictionary, suggestIngredients } from './ingredientDictionary.ts'
import { loadLocalIngredientFeatures, rememberIngredientFeature } from './featureStore.ts'
import { matchIngredientFeature, restoreFeature } from './ingredientIcon.ts'

function query(vector: number[]) {
  return { vector, bands: [null, null, null, null], state: 'unlocked' as const, visibleRatio: 1, clipped: false }
}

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

  it('ranks each ingredient by its best sample and keeps the top three scores before applying the threshold', async () => {
    const vector = (offset: number) => [255, offset, ...Array(123).fill(0)]
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      ...shipped,
      ingredients: {
        低類似度: [vector(55)],
        第三候補: [vector(50)],
        第一候補: [vector(30), vector(0)],
        第二候補: [vector(15), vector(20)],
      },
    })))
    const { matches } = await suggestIngredients([query(restoreFeature(vector(0))), null], { allowLocalFeatures: false })
    expect(matches[0]?.candidates.map((c) => c.name)).toEqual(['第一候補', '第二候補', '第三候補'])
    expect(matches[0]?.candidates[2].score).toBeLessThan(shipped.threshold)
    expect(matches[0]?.margin).toBeCloseTo(1 - matches[0]!.candidates[1].score)
    expect(matches[0]?.accepted).toBe(true)
    expect(matches[1]).toBeNull()
  })

  it('matches the shipped representatives on first use and retains two additional confirmed vectors per food', async () => {
    const fetch = vi.fn(async () => Response.json(shipped))
    vi.stubGlobal('fetch', fetch)
    const [name, vectors] = Object.entries(shipped.ingredients).find(([, items]) => items.length === 2)!
    const first = restoreFeature(vectors[0])
    const local = Array.from({ length: 125 }, (_, i) => Number(i === 0))
    const other = Array.from({ length: 125 }, (_, i) => Number(i === 1))
    const before = await suggestIngredients([first, local, other].map(query))
    expect(before.error).toBeNull()
    expect(before.matches.map((m) => m?.candidates[0]?.name)).toEqual([name, undefined, undefined])
    await rememberIngredientFeature(name, local)
    await rememberIngredientFeature(name, other)
    const after = await suggestIngredients([first, local, other, restoreFeature(vectors[1])].map(query))
    expect(after.matches.map((m) => m?.candidates[0]?.name)).toEqual([name, name, name, name])
    const demo = await suggestIngredients([first, local].map(query), { allowLocalFeatures: false })
    expect(demo.matches.map((m) => m?.candidates[0]?.name)).toEqual([name, undefined])
  })

  it('keeps the old normal threshold for every shipped vector and leaves ties for review', () => {
    const dictionary = parseIngredientDictionary(shipped)
    for (const [name, vectors] of Object.entries(shipped.ingredients)) {
      for (const vector of vectors) {
        const feature = query(restoreFeature(vector))
        const normal = matchIngredientFeature(feature, dictionary)
        expect(normal.candidates[0].name).toBe(name)
        expect(normal.accepted).toBe(true)
        for (const change of [{ clipped: true }, { state: 'locked' }, { state: 'unknown' }] as const) {
          expect(matchIngredientFeature({ ...feature, ...change }, dictionary).accepted).toBe(false)
        }
      }
    }
    const v = restoreFeature(Object.values(shipped.ingredients)[0][0])
    const tied = matchIngredientFeature(query(v), { ...dictionary, ingredients: { A: [v], B: [v] } })
    expect(tied).toMatchObject({ margin: 0, accepted: false })
  })

  it('compares only corresponding visible bands of the same state in shipped samples', () => {
    const point = (index: number) => Array.from({ length: 125 }, (_, i) => i === index ? 255 : 0)
    const top = point(0), bottom = point(1), full = point(2)
    const sample = { state: 'unlocked', vector: full, bands: [top, top, bottom, bottom], clipped: false }
    const dictionary = parseIngredientDictionary({
      ...shipped, ingredients: { A: [full], B: [full] },
      samples: { A: [sample], B: [{ ...sample, bands: [bottom, bottom, top, top] }] },
    })
    const feature = { ...query(bottom), bands: [null, null, bottom, bottom], clipped: true, visibleRatio: 0.48 }
    const result = matchIngredientFeature(feature, dictionary)
    expect(result).toMatchObject({ candidates: [{ name: 'A', score: 1 }], accepted: false, visibleRatio: 0.48 })
    expect(matchIngredientFeature({ ...feature, state: 'locked' }, dictionary).candidates).toEqual([])
    for (const broken of [{ state: 'other' }, { bands: [top] }, { bands: [[], null, null, null] }, { vector: [] }]) {
      expect(() => parseIngredientDictionary({ ...dictionary, samples: { A: [{ ...sample, ...broken }] } })).toThrow(/食材辞書/)
    }
  })

  it('keeps previously saved vectors and separate samples after confirming locked and cropped icons', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })))
    const vector = (k: number) => Array.from({ length: 125 }, (_, i) => Number(i === k))
    const old = vector(0), normal = vector(1), pale = vector(2)
    const locked = { ...query(pale), state: 'locked' as const, bands: [pale, pale, pale, pale] }
    const clipped = { ...query(normal), clipped: true, bands: [null, null, normal, normal] }
    await rememberIngredientFeature('A', old)
    await rememberIngredientFeature('A', clipped)
    for (let i = 0; i < 3; i++) await rememberIngredientFeature('A', locked)
    const records = await loadLocalIngredientFeatures()
    expect(records.A.vectors).toEqual([old])
    expect(records.A.samples?.map((s) => s.state)).toEqual(['unlocked', 'locked', 'locked'])
    const { matches } = await suggestIngredients([query(old), query(pale), locked, clipped, query(normal)])
    expect(matches.map((match) => match?.candidates[0]?.name)).toEqual(['A', undefined, 'A', 'A', undefined])
    expect(matches.map((match) => match?.accepted)).toEqual([true, false, false, false, false])
  })

  it('rejects an HTTP 200 empty dictionary and reloads without reprocessing an image', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ ...shipped, ingredients: {} }))
      .mockResolvedValueOnce(Response.json(shipped))
    vi.stubGlobal('fetch', fetch)
    const [name, vectors] = Object.entries(shipped.ingredients)[0]
    const features = [query(restoreFeature(vectors[0]))]
    expect((await suggestIngredients(features)).error).toContain('空')
    const result = await suggestIngredients(features, { retry: true })
    expect(result.error).toBeNull()
    expect(result.matches[0]?.candidates[0]?.name).toBe(name)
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
    expect(matchIngredientFeature(query(vector.map(() => 0)), valid).candidates).toEqual([])
  })

  it('continues using local data on a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
    const local = Array(125).fill(0)
    local[0] = 1
    await rememberIngredientFeature('手動', local)
    const result = await suggestIngredients([query(local)])
    expect(result.error).toContain('503')
    expect(result.matches[0]?.candidates[0]?.name).toBe('手動')
  })
})
