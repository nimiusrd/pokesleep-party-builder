import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ribbonHeader } from '../test/ribbonHeader.ts'
import { extractRibbonFeature, findRibbonRegion, matchRibbonFeature, parseRibbonDictionary } from './ribbonIcon.ts'

const source = JSON.parse(readFileSync('public/ocr/ribbon-features.json', 'utf8'))
const dictionary = parseRibbonDictionary(source)

describe('ribbon dictionary and distance thresholds', () => {
  it('pairs all four hours with the earned bonuses and rejects incomplete or incompatible data', () => {
    expect(dictionary.map(({ bonus }) => bonus)).toEqual([1, 3, 6, 8])
    for (const sample of dictionary) expect(matchRibbonFeature(sample.vector, dictionary).bonus).toBe(sample.bonus)
    for (const mutate of [
      (d: typeof source) => d.version++,
      (d: typeof source) => d.vectorOrder.reverse(),
      (d: typeof source) => d.rgb.blue.minB--,
      (d: typeof source) => d.gates.minBoxMarginPx--,
      (d: typeof source) => d.maxDistance++,
      (d: typeof source) => d.ribbons.pop(),
      (d: typeof source) => { d.ribbons[1].hours = 200 },
      (d: typeof source) => { d.ribbons[0].bonus = 0 },
      (d: typeof source) => { d.ribbons[2].bonus = 8 },
      (d: typeof source) => d.ribbons[0].vector.pop(),
      (d: typeof source) => d.ribbons[0].vector.fill(0),
      ...[-1, 1.01, NaN].map((v) => (d: typeof source) => { d.ribbons[0].vector[1] = v }),
    ]) {
      const copy = structuredClone(source)
      mutate(copy)
      expect(() => parseRibbonDictionary(copy)).toThrow()
    }
  })

  it('holds a distant match and the midpoint between the two highest stages', () => {
    const [, , lower, upper] = dictionary
    const midpoint = lower.vector.map((v, i) => (v + upper.vector[i]) / 2)
    expect(matchRibbonFeature(midpoint, dictionary)).toEqual({ bonus: null, reason: 'gap' })
    const far = [...lower.vector]
    far[1] -= 0.181
    expect(matchRibbonFeature(far, dictionary)).toEqual({ bonus: null, reason: 'distance' })
    expect(matchRibbonFeature([], dictionary)).toEqual({ bonus: null, reason: 'pixels' })
    expect(matchRibbonFeature(lower.vector, dictionary.slice(0, 3))).toEqual({ bonus: null, reason: 'dictionary' })
  })
})

describe('ribbon header and color moments', () => {
  it.each([1206, 900, 720, 540])('compares synthetic blocks at two header positions at width %i', (width) => {
    for (const bonus of [1, 3, 6, 8] as const) for (const dy of [0, 80]) {
      const { boxes, pixels } = ribbonHeader(width, bonus, dy)
      const region = findRibbonRegion(boxes, pixels)
      if (typeof region === 'string') throw new Error(region)
      const feature = extractRibbonFeature(pixels, region)
      expect(matchRibbonFeature(feature!, dictionary)).toEqual({ bonus, reason: 'matched' })
    }
  })

  it('uses inclusive bounds, pixel centers, population deviation and per-color fractions', () => {
    const data = new Uint8ClampedArray(12 * 12 * 4).fill(255)
    for (let y = 1; y <= 10; y++) for (let x = 1; x <= 10; x++) {
      data.set(y < 6 ? [55, 80, 85, 255] : [155, 130, 95, 255], (y * 12 + x) * 4)
    }
    expect(extractRibbonFeature({ data, width: 12, height: 12 }, { left: 0, top: 0, side: 12 })).toEqual([
      1, 0.5, 0.5, 0.25, 0.2872, 0.1414, 0.2, 0, 0.5, 0.5, 0.75, 0.2872, 0.1414, 0.2, 0.4,
    ])
  })

  it('rejects a missing, clipped, ambiguous or untrusted header even with good colors at the reference position', () => {
    const { pixels, boxes: [left, right] } = ribbonHeader(1206, 6)
    for (const boxes of [
      [], [right], [left], [left, { ...right, score: 0.4 }], [left, { ...right, x: 1080 }],
      [right, { ...left, x: 1050 }], [left, { ...right, y: 380 }], [left, right, { ...left, x: 480 }],
    ]) expect(findRibbonRegion(boxes, pixels)).toBe('header')
    expect(findRibbonRegion([left, right], { ...pixels, height: 276 })).toBe('header')
    expect(findRibbonRegion([left, right, { ...left, text: '証 の 一覧' }], pixels)).toBe('dialog')
    expect(findRibbonRegion([left, right, { ...left, text: '証の' }, { ...right, text: '一覧' }], pixels)).toBe('dialog')
  })

  it('never auto-selects zero for a blank space, a neighboring favorite, or yellow alone', () => {
    const { pixels, boxes } = ribbonHeader(1206, 0)
    expect(findRibbonRegion(boxes, pixels)).toBe('header')
    for (const x of [1115, 982]) {
      for (let row = 222; row < 272; row++) for (let col = x - 25; col < x + 25; col++) {
        pixels.data.set([250, 190, 30, 255], (row * pixels.width + col) * 4)
      }
      const region = findRibbonRegion(boxes, pixels)
      if (x === 1115) expect(region).toBe('header')
      else expect(typeof region === 'object' && extractRibbonFeature(pixels, region)).toBeNull()
    }
  })

  it('rejects undersized masks and sparse individual colors', () => {
    const { pixels } = ribbonHeader(1206, 6)
    expect(extractRibbonFeature(pixels, { left: 872, top: 137, side: 220 })).toBeNull()
    const region = { left: 934, top: 199, side: 96 }
    for (let y = 210; y < 278; y++) for (let x = 946; x < 1018; x++) {
      const i = (y * pixels.width + x) * 4
      if (pixels.data[i] === 240) pixels.data.set([255, 255, 255, 255], i)
    }
    pixels.data.set([240, 190, 40, 255], (247 * pixels.width + 982) * 4)
    expect(extractRibbonFeature(pixels, region)).toBeNull()
  })

  it('holds a mask touching the boundary, dim background and transparent gaps', () => {
    const { pixels } = ribbonHeader(1206, 8)
    const region = { left: 934, top: 199, side: 96 }
    expect(extractRibbonFeature(pixels, { ...region, left: 942 })).toBeNull()
    const dim = pixels.data.map((v, i) => i % 4 !== 3 && v === 255 ? 215 : v)
    expect(extractRibbonFeature({ ...pixels, data: dim }, region)).toBeNull()
    pixels.data[(247 * pixels.width + 982) * 4 + 3] = 0
    expect(extractRibbonFeature(pixels, region)).toBeNull()
  })
})
