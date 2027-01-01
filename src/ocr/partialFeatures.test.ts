import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { INGREDIENTS } from './dictionaries.ts'
import { INGREDIENT_FEATURE_SIZE } from './ingredientIcon.ts'

function dictionary(name: string) {
  return JSON.parse(readFileSync(`public/ocr/${name}.json`, 'utf8'))
}

describe('部分特徴量の配布辞書', () => {
  it('食材ごとに両状態の4帯がそろい、各帯は量子化済みの色分布である', () => {
    const { samples, feature } = dictionary('ingredient-partial-features')
    expect(feature).toBe(dictionary('ingredient-features').feature)
    expect(Object.keys(samples).sort()).toEqual([...INGREDIENTS].sort())
    for (const name of INGREDIENTS) {
      const complete = new Set<string>()
      for (const { state, bands } of samples[name]) {
        expect(['locked', 'unlocked']).toContain(state)
        expect(bands).toHaveLength(4)
        if (bands.every(Boolean)) complete.add(state)
        expect(bands.some(Boolean)).toBe(true)
        for (const band of bands) {
          if (band === null) continue
          expect(band).toHaveLength(INGREDIENT_FEATURE_SIZE)
          expect(band.every((v: number) => Number.isInteger(v) && v >= 0 && v <= 255)).toBe(true)
          expect(band.some(Boolean)).toBe(true)
        }
      }
      expect(complete).toEqual(new Set(['locked', 'unlocked']))
    }
  })

  it('リボンの段階と色条件が既存辞書に一致し、各段階に上下3通りの統計がある', () => {
    const data = dictionary('ribbon-partial-features')
    const base = dictionary('ribbon-features')
    expect(data.rgb).toEqual(base.rgb)
    expect(data.roi).toEqual(base.roi)
    expect(data.ribbons).toHaveLength(base.ribbons.length)
    for (const { hours, bonus } of base.ribbons) {
      const row = data.ribbons.find((r: { hours: number }) => r.hours === hours)
      expect(row.bonus).toBe(bonus)
      expect(row.parts).toHaveLength(6)
      for (const edge of ['top', 'bottom']) {
        for (const fraction of [0.25, 0.5, 0.75]) {
          const part = row.parts.find((p: { edge: string, fraction: number }) =>
            p.edge === edge && p.fraction === fraction)
          expect(part.vector).toHaveLength(12)
          expect(part.vector.every((v: number) => Number.isFinite(v) && v >= 0 && v <= 1)).toBe(true)
          expect(part.vector.some(Boolean)).toBe(true)
        }
      }
    }
  })
})
