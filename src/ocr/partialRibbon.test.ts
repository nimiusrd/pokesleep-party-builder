import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ribbonHeader } from '../test/ribbonHeader.ts'
import {
  extractPartialRibbonFeature, matchPartialRibbonFeature, parseRibbonPartialDictionary, readRibbonFeature,
} from './ribbonIcon.ts'

const source = JSON.parse(readFileSync('public/ocr/ribbon-partial-features.json', 'utf8'))
const dictionary = parseRibbonPartialDictionary(source)
const region = { left: 934, top: 199, side: 96 }

describe('おやすみリボンの部分辞書', () => {
  it('validates every stage and strip and rejects incompatible or missing fields', () => {
    expect(dictionary).toHaveLength(24)
    for (const change of [
      (d: typeof source) => d.version++,
      (d: typeof source) => d.vectorOrder.reverse(),
      (d: typeof source) => d.roi.centerX++,
      (d: typeof source) => d.geometry.outerXDistanceExclusive++,
      (d: typeof source) => { d.ribbons[0].bonus = 0 },
      (d: typeof source) => d.ribbons.pop(),
      (d: typeof source) => d.ribbons[0].parts.pop(),
      (d: typeof source) => { d.ribbons[0].parts[1] = d.ribbons[0].parts[0] },
      (d: typeof source) => { d.ribbons[0].parts[0].extra = true },
      (d: typeof source) => d.ribbons[0].parts[0].vector.pop(),
      ...[0, -1, NaN, Infinity, 1.1].map((v) => (d: typeof source) => { d.ribbons[0].parts[0].vector[0] = v }),
    ]) {
      const copy = structuredClone(source)
      change(copy)
      expect(() => parseRibbonPartialDictionary(copy)).toThrow()
    }
  })

  it('only compares like strips and never applies a bonus, even at zero distance', () => {
    for (const part of dictionary) {
      const { edge, fraction, bonus, hours } = part
      expect(matchPartialRibbonFeature(part, dictionary)).toMatchObject({
        reason: 'partial', bonus: null, candidate: { bonus, hours, edge, fraction, distance: 0 },
      })
    }
    const [, , a, b] = dictionary.filter((p) => p.edge === 'bottom' && p.fraction === 0.5)
    const midpoint = a.vector.map((v, i) => (v + b.vector[i]) / 2)
    expect(matchPartialRibbonFeature({ ...a, vector: midpoint }, dictionary)).toEqual({ bonus: null, reason: 'gap' })
    expect(matchPartialRibbonFeature({ ...a, vector: Array(12).fill(1) }, dictionary)).toEqual({ bonus: null, reason: 'distance' })
    expect(matchPartialRibbonFeature(a, dictionary.filter((p) => p !== b))).toEqual({ bonus: null, reason: 'dictionary' })
  })

  it('uses the original square for positions, strip area for density and zeros for an empty color', () => {
    const data = new Uint8ClampedArray(8 * 4 * 4).fill(255)
    for (let y = 0; y < 4; y++) for (let x = 2; x < 6; x++) data.set([40, 80, 180, 255], (y * 8 + x) * 4)
    const pixels = { data, width: 8, height: 4 }
    expect(extractPartialRibbonFeature(pixels, { left: 0, top: -4, side: 8 })).toEqual({
      edge: 'bottom', fraction: 0.5, vector: [0.5, 0.5, 0.75, 0.1398, 0.1398, 0, 0, 0, 0, 0, 0, 0],
    })
    expect(extractPartialRibbonFeature(pixels, { left: -1, top: 0, side: 8 })).toBeNull()
    expect(extractPartialRibbonFeature(pixels, { left: 0, top: -2, side: 8 })).toBeNull()
  })

  it.each([0.25, 0.5, 0.75])('takes the largest fully visible strip (%s) at either edge', (fraction) => {
    const { boxes, pixels } = ribbonHeader(1206, 1)
    const rows = region.side * fraction + 3
    const upper = readRibbonFeature(boxes, { ...pixels, height: region.top + rows })
    expect(upper).toMatchObject({ edge: 'top', fraction })
    for (let y = region.top; y < region.top + region.side - rows; y++) {
      const i = (y * pixels.width + region.left) * 4
      pixels.data.fill(0, i, i + region.side * 4)
    }
    expect(readRibbonFeature(boxes, pixels)).toMatchObject({ edge: 'bottom', fraction })
  })

  it('corrects the shared header translation after scaling and keeps the full match when possible', () => {
    for (const width of [1206, 603]) {
      const { boxes, pixels } = ribbonHeader(width, 1, 26)
      expect(readRibbonFeature(boxes, pixels)).toHaveLength(15)
      pixels.height = Math.round(273 * width / 1206)
      const expected = readRibbonFeature(boxes, pixels)
      expect(expected).toMatchObject({ edge: 'top', fraction: 0.5 })
      for (const box of boxes) box.x -= 10
      pixels.data.copyWithin(0, 40)
      expect(readRibbonFeature(boxes, pixels)).toEqual(expected)
      boxes[0].x -= 40
      expect(readRibbonFeature(boxes, pixels)).toBe('header')
    }
  })

  it('holds missing headers, dialogs, too few rows, holes, blank areas and stars', () => {
    const { pixels, boxes } = ribbonHeader(1206, 1)
    pixels.height = 247
    expect(readRibbonFeature([], pixels)).toBe('header')
    expect(readRibbonFeature(boxes.slice(1), pixels)).toBe('header')
    expect(readRibbonFeature([...boxes, { ...boxes[0], text: '証の一覧' }], pixels)).toBe('dialog')
    expect(extractPartialRibbonFeature({ ...pixels, height: region.top + 23 }, region)).toBeNull()
    pixels.data[(220 * pixels.width + 982) * 4 + 3] = 0
    expect(extractPartialRibbonFeature(pixels, region)).toBeNull()
    const blank = ribbonHeader(1206, 0).pixels
    blank.height = 247
    expect(readRibbonFeature(boxes, blank)).toBe('header')
    for (const x of [1115, 982]) {
      for (let y = 220; y < 247; y++) for (let col = x - 25; col < x + 25; col++) {
        blank.data.set([250, 190, 30, 255], (y * blank.width + col) * 4)
      }
      expect(readRibbonFeature(boxes, blank)).toBe('header')
    }
  })
})
