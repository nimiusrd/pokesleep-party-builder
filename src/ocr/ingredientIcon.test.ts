import { describe, expect, it } from 'vitest'
import { cropIngredientPixels, DEFAULT_BACKGROUND, planIngredientCrops, readIngredientFeature } from './ingredientIcon.ts'
import type { OcrBox } from './types.ts'

const size = { width: 1206, height: 400 }
function box(text: string, x: number, y: number, width = 40, height = 30): OcrBox {
  return { text, score: 0.97, x: x - width / 2, y: y - height / 2, width, height }
}
const counts = [box('×2', 654, 263), box('×5', 854, 263), box('×7', 1054, 263)]
const lv30 = box('Ｌｖ．３０', 805, 125, 80)
const lv60 = box('Lv.60', 1005, 125, 80)
function canvas() {
  const data = new Uint8ClampedArray(size.width * size.height * 4)
  function paint(x: number, y: number, width: number, height: number, color: number[]) {
    for (let row = y; row < y + height; row++) for (let col = x; col < x + width; col++) {
      data.set(color, (row * size.width + col) * 4)
    }
  }
  paint(0, 0, size.width, size.height, [...DEFAULT_BACKGROUND, 255])
  return { data, paint, ...size }
}

describe('ingredient visibility and unlock state', () => {
  it.each([
    [[lv30], null, 'locked', 'unknown'],
    [[box('Lv.', 780, 125), box('30', 825, 125)], null, 'locked', 'unknown'],
    [[lv60], null, 'unknown', 'locked'],
    [[lv30, lv60], null, 'locked', 'locked'],
    [[], null, 'unknown', 'unknown'],
    [[], 29, 'locked', 'locked'],
    [[], 30, 'unlocked', 'locked'],
    [[], 60, 'unlocked', 'unlocked'],
    [[lv30], 30, 'unknown', 'locked'],
    [[{ ...lv60, score: 0.3 }], null, 'unknown', 'unknown'],
  ] as [OcrBox[], number | null, string, string][])('keeps the crops with labels %j and level %s', (labels, level, second, third) => {
    const crops = planIngredientCrops(size, counts, labels, level)
    expect(crops.map((c) => c?.state)).toEqual(['unlocked', second, third])
    expect(crops.map((c) => c?.size)).toEqual([125, 125, 125])
  })

  it('keeps the pale icon between the lock and text, excluding only overlaps', () => {
    const crop = planIngredientCrops(size, counts, [box('🔒', 950, 125, 24), lv60])[2]!
    const image = canvas()
    image.paint(crop.x, crop.y, 125, 125, [250, 200, 150, 255])
    image.paint(945, 125, 8, 8, [240, 200, 20, 255])
    image.paint(990, 125, 6, 8, [90, 45, 35, 255])
    const pixels = cropIngredientPixels(image, crop)!
    const alpha = (x: number, y: number) => pixels.data[((y - crop.y) * crop.size + x - crop.x) * 4 + 3]
    expect(alpha(950, 128)).toBe(0)
    expect(alpha(992, 128)).toBe(0)
    expect(alpha(963, 128)).toBe(255)
    expect(alpha(1010, 128)).toBe(255)
    expect(alpha(crop.x + 120, crop.y + 120)).toBe(0)
    expect(readIngredientFeature(image, crop)).toMatchObject({ state: 'locked', clipped: false })
  })

  it('uses the remaining bands at the same offsets for different overlaps and screen edges', () => {
    const image = canvas()
    const first = planIngredientCrops(size, counts)[0]!
    image.paint(first.x, 0, first.size, first.y + first.size, [215, 100, 30, 255])
    const visible = [0, 32, 63, 94].map((height) => {
      const feature = readIngredientFeature(image, { ...first, headerLimit: first.y + height })!
      expect(feature.clipped).toBe(height > 0)
      expect(feature.bands.map(Boolean)).toEqual([0, 32, 63, 94].map((offset) => offset >= height))
      return feature.visibleRatio
    })
    expect(visible).toEqual([...visible].sort((a, b) => b - a))
    const clipped = readIngredientFeature(image, { ...first, y: -63 })!
    expect(clipped.bands.map(Boolean)).toEqual([false, false, true, true])
    expect(clipped.visibleRatio).toBeCloseTo(visible[2])
    image.paint(0, first.y + 60, first.x + first.size, 3, [250, 90, 50, 255])
    expect(readIngredientFeature(image, first)?.visibleRatio).toBeCloseTo(visible[2])
  })

  it('holds off-screen, covered, background-only and sparse inputs', () => {
    const image = canvas()
    const crop = planIngredientCrops(size, counts)[0]!
    expect(readIngredientFeature(image, crop)).toBeNull()
    image.paint(crop.x, crop.y, 3, 3, [200, 20, 20, 255])
    expect(readIngredientFeature(image, crop)).toBeNull()
    image.paint(crop.x, crop.y, crop.size, crop.size, [200, 20, 20, 255])
    expect(readIngredientFeature(image, { ...crop, headerLimit: crop.y + crop.size })).toBeNull()
    expect(readIngredientFeature(image, { ...crop, y: -crop.size })).toBeNull()
    expect(readIngredientFeature(image, { ...crop, x: -1 })).toBeNull()
    expect(readIngredientFeature(image, { ...crop, y: size.height })).toBeNull()
  })
})
