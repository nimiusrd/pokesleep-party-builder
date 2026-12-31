import { afterEach, describe, expect, it, vi } from 'vitest'
import { rememberIngredientFeature } from './featureStore.ts'
import { DEFAULT_BACKGROUND, extractIngredientFeature } from './ingredientIcon.ts'
import { recognizeImage } from './engine.ts'
import { cropCanvas, discardLoadedImage, loadImageFile } from './imageIo.ts'
import { recognizeScreenshot } from './pipeline.ts'

vi.mock('./engine.ts', () => ({ recognizeImage: vi.fn() }))
vi.mock('./imageIo.ts', () => ({
  loadImageFile: vi.fn(),
  cropCanvas: vi.fn(() => document.createElement('canvas')),
  discardCanvas: vi.fn(),
  discardLoadedImage: vi.fn(),
}))

function box(text: string, x: number, y: number, width = 70) {
  return { text, x: x - width / 2, y: y - 16, width, height: 32, score: 0.96 }
}

describe('detail pipeline on synthetic pixels', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it.each([true, false])('recovers a missing column from a crop when available (%s) and matches icons independently', async (success) => {
    const size = { width: 603, height: 700 }
    const data = new Uint8ClampedArray(size.width * size.height * 4)
    const colors = [[200, 40, 40], [40, 200, 40], [40, 40, 200]]
    for (let y = 0; y < size.height; y++) {
      for (let x = 0; x < size.width; x++) {
        const index = [297, 396, 495].findIndex((center) => Math.abs(center - x) < 24 && Math.abs(y - 185) < 24)
        data.set([...(colors[index] ?? DEFAULT_BACKGROUND), 255], (y * size.width + x) * 4)
      }
    }
    for (const [i, color] of colors.entries()) {
      const feature = extractIngredientFeature({ data: Uint8Array.from([...color, 255]), width: 1, height: 1 })
      await rememberIngredientFeature(`合成${i}`, feature)
    }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
    const canvas = document.createElement('canvas')
    vi.mocked(loadImageFile).mockResolvedValueOnce({
      bitmap: {} as ImageBitmap, canvas, pixels: { ...size, data },
    })
    const full = { size, boxes: [box('×2', 325, 225), box('x7', 523, 225)], backend: 'wasm', elapsedMs: 1 }
    vi.mocked(recognizeImage).mockResolvedValueOnce(full).mockImplementationOnce(async () => {
      const [, region] = vi.mocked(cropCanvas).mock.calls[0]
      return { ...full, boxes: success ? [box('×5', 424 - region.x, 225 - region.y)] : [] }
    })
    const result = await recognizeScreenshot(new Blob(), 'detail')
    expect(recognizeImage).toHaveBeenCalledTimes(2)
    expect(result.detail?.ingredients.map((s) => s.count.value)).toEqual([2, success ? 5 : null, 7])
    expect(result.detail?.ingredients.map((s) => s.candidate)).toEqual(['合成0', '合成1', '合成2'])
    expect(result.detail?.ingredients.every((s) => s.name.value == null)).toBe(true)
    expect(result.dictionaryError).toContain('503')
    expect(discardLoadedImage).toHaveBeenCalledOnce()
  })
})
