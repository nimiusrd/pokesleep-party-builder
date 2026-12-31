import { readFileSync } from 'node:fs'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { describe, expect, it } from 'vitest'
import schema from '../data/schema/berry-features.schema.json'
import { berryAboveCard, berryByLabel, extractBerryFeature, matchBerryFeature, parseBerryDictionary } from './berryIcon.ts'
import type { PixelBuffer } from './types.ts'

const source = JSON.parse(readFileSync('public/ocr/berry-features.json', 'utf8')) as {
  version: number; variants: string[]; berries: Record<string, { type: string; vectors: number[][] }>
}
const validate = new Ajv2020().compile(schema)
const vector = (index: number) => Array.from({ length: 216 }, (_, i) => Number(i === index))

function pixels(width: number): PixelBuffer {
  return { width, height: width, data: new Uint8ClampedArray(4 * width * width) }
}

function fill(image: PixelBuffer, x: number, y: number, width: number, height: number, rgb: number[]) {
  for (let i = y; i < y + height; i++) for (let j = x; j < x + width; j++) {
    image.data.set([...rgb, 255], (i * image.width + j) * 4)
  }
}

describe('berry dictionary', () => {
  it('validates every type and all restored full and partial vectors', () => {
    expect(validate(source), JSON.stringify(validate.errors)).toBe(true)
    const dictionary = parseBerryDictionary(source)
    expect(new Set(dictionary.map((entry) => entry.type)).size).toBe(18)
    for (const entry of dictionary) for (const row of entry.vectors) {
      expect(Math.hypot(...row)).toBeCloseTo(1)
      expect(matchBerryFeature(row, dictionary).type).toBe(entry.type)
    }
  })
  it('rejects a different format, key set, order, dimensions, range or zero norm', () => {
    for (const mutate of [
      (v: typeof source) => v.version++,
      (v: typeof source) => v.variants.reverse(),
      (v: typeof source) => { v.berries = {} },
      (v: typeof source) => { v.berries.other = v.berries.キーのみ; delete v.berries.キーのみ },
      (v: typeof source) => v.berries.キーのみ.vectors.pop(),
      (v: typeof source) => v.berries.キーのみ.vectors[0].pop(),
      (v: typeof source) => v.berries.キーのみ.vectors[0].fill(0),
      ...[-1, 0.5, 256].map((n) => (v: typeof source) => { v.berries.キーのみ.vectors[0][0] = n }),
    ]) {
      const broken = structuredClone(source)
      mutate(broken)
      expect(validate(broken)).toBe(false)
      expect(() => parseBerryDictionary(broken)).toThrow()
    }
    const duplicate = structuredClone(source)
    duplicate.berries.キーのみ.type = 'ほのお'
    expect(() => parseBerryDictionary(duplicate)).toThrow()
  })
  it('uses only the maximum per type and holds low scores, zero input and ties', () => {
    const first = { name: 'a', type: 'A', vectors: [vector(2), vector(1), vector(1)] }
    const second = { ...first, name: 'b', type: 'B' }
    expect(matchBerryFeature(vector(1), [first]).candidate?.variant).toBe('top20')
    expect(matchBerryFeature(vector(1), [first, second])).toMatchObject({ type: null, reason: 'tie' })
    expect(matchBerryFeature(vector(-1), [first]).reason).toBe('pixels')
    const query = vector(1)
    query[1] = 0.9
    query[3] = Math.sqrt(1 - 0.9 ** 2)
    expect(matchBerryFeature(query, [first]).type).toBe('A')
    query[1] = 0.89
    expect(matchBerryFeature(query, [first])).toMatchObject({ type: null, reason: 'similarity', candidate: { name: 'a' } })
  })
})

describe('visible berry pixels only', () => {
  it.each([600, 1206])('detects the card and clips the green bar at width %i', (width) => {
    const image = pixels(width)
    const bottom = Math.floor(width * 0.1)
    fill(image, 0, bottom, width, 1, [190, 150, 140])
    fill(image, 0, 0, width, bottom - 1, [0, 200, 0])
    const narrow = berryAboveCard(image)!
    expect(extractBerryFeature(image, narrow, null)).toBeNull()
    const top = Math.floor(width * 0.06)
    fill(image, 0, top, width, bottom - top, [20, 30, 255])
    const area = berryAboveCard(image)!
    expect(area).toEqual({ left: Math.floor(width * 0.443), right: Math.floor(width * 0.545), top, bottom })
    expect(extractBerryFeature(image, area, null)).toEqual(vector(5))
  })
  it('does not infer from missing, hidden or displaced regions', () => {
    const image = pixels(600)
    expect(berryAboveCard(image)).toBeNull()
    fill(image, 0, 90, 600, 1, [200, 0, 0])
    expect(berryAboveCard(image)).toBeNull()
    fill(image, 0, 0, 600, 1, [200, 0, 0])
    expect(berryAboveCard(image)).toBeNull()
  })
  it('uses the label and quantity to follow a shifted icon without counting the badge or adjacent food', () => {
    const image = pixels(1000)
    const label = { x: 140, y: 440, width: 100, height: 40, text: 'きのみ', score: 1 }
    const badge = { ...label, x: 560, width: 40, y: 480, text: '×2' }
    const region = berryByLabel(image, label, badge)!
    fill(image, 500, 400, 65, 120, [255, 0, 0])
    fill(image, 560, 480, 40, 40, [0, 255, 0])
    fill(image, 600, 400, 100, 120, [0, 0, 255])
    expect(extractBerryFeature(image, region, badge)).toEqual(vector(180))
  })
  it('uses a scaled 500-pixel minimum, a 50-channel cutoff and square-root frequencies', () => {
    const image = pixels(1206)
    const region = { left: 0, right: 60, top: 0, bottom: 90 }
    fill(image, 0, 0, 50, 90, [0, 49, 0])
    fill(image, 0, 0, 50, 9, [50, 0, 0])
    expect(extractBerryFeature(image, region, null)).toBeNull()
    fill(image, 0, 9, 50, 1, [0, 0, 50])
    const result = extractBerryFeature(image, region, null)!
    expect(result[36] / result[1]).toBeCloseTo(3)
  })
})
