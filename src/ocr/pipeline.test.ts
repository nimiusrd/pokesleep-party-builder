import { readFileSync } from 'node:fs'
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

  it.each(['ok', 'offline', 'invalid'])('reads the berry count independently from the dictionary (%s)', async (mode) => {
    const size = { width: 600, height: 800 }
    const data = new Uint8ClampedArray(size.width * size.height * 4)
    for (let y = 180; y < 215; y++) for (let x = 275; x < 305; x++) {
      data.set([255, 0, 0, 255], (y * size.width + x) * 4)
    }
    const dictionary = JSON.parse(readFileSync('public/ocr/berry-features.json', 'utf8'))
    dictionary.berries.キーのみ.vectors[4] = Array.from({ length: 216 }, (_, i) => i === 180 ? 255 : 0)
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (!url.endsWith('/ocr/berry-features.json')) return new Response(null, { status: 503 })
      if (mode === 'offline') throw new Error('offline')
      return Response.json(mode === 'invalid' ? {} : dictionary)
    }))
    vi.mocked(loadImageFile).mockResolvedValueOnce({
      bitmap: {} as ImageBitmap, canvas: document.createElement('canvas'), pixels: { ...size, data },
    })
    vi.mocked(recognizeImage).mockResolvedValueOnce({ size, backend: 'wasm', elapsedMs: 1,
      boxes: [box('きのみ', 130, 200), box('×2', 328, 233, 38), box('食材', 130, 300),
        box('xl', 328, 333), box('×5', 426, 333), box('×7', 524, 333)] })
    const { detail } = await recognizeScreenshot(new Blob())
    expect(detail.berryCount?.value).toBe(2)
    expect(detail.ingredients.map((item) => item.count.value)).toEqual([1, 5, 7])
    expect(detail.berry).toMatchObject(mode === 'ok'
      ? { type: 'ノーマル', candidate: { variant: 'top80' } }
      : { type: null, reason: 'dictionary' })
    expect(discardLoadedImage).toHaveBeenCalledOnce()
  })

  it.each([true, false])('reads the inventory crop unless overlapping values conflict (%s)', async (conflict) => {
    const size = { width: 600, height: 800 }
    const canvas = document.createElement('canvas')
    vi.mocked(loadImageFile).mockResolvedValueOnce({
      bitmap: {} as ImageBitmap, canvas, pixels: { ...size, data: new Uint8ClampedArray(600 * 800 * 4) },
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
    const full = { size, boxes: [box('最大所持数', 150, 300, 180)], backend: 'wasm', elapsedMs: 1 }
    vi.mocked(recognizeImage).mockResolvedValueOnce(full).mockImplementationOnce(async () => {
      const [, region] = vi.mocked(cropCanvas).mock.calls[0]
      const count = box('１９個', 420 - region.x, 300 - region.y)
      return { ...full, boxes: conflict ? [count, { ...count, text: '12個' }] : [count] }
    })
    const result = await recognizeScreenshot(new Blob())
    expect(recognizeImage).toHaveBeenCalledTimes(2)
    expect(result.detail.observedInventory.value).toBe(conflict ? null : 19)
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
      if (i === 1) await rememberIngredientFeature('合成1別候補', feature)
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
    const result = await recognizeScreenshot(new Blob())
    expect(recognizeImage).toHaveBeenCalledTimes(2)
    expect(result.detail.ingredients.map((s) => s.count.value)).toEqual([2, success ? 5 : null, 7])
    expect(result.detail.ingredients.map((s) => s.image?.candidates[0]?.name)).toEqual(['合成0', '合成1', '合成2'])
    expect(result.detail.ingredients[1].image?.candidates.map((c) => c.name)).toEqual(['合成1', '合成1別候補'])
    expect(result.detail.ingredients[1].image).toMatchObject({ margin: 0, accepted: false })
    expect(result.detail.ingredients.every((s) => s.name.value == null)).toBe(true)
    expect(result.dictionaryError).toContain('503')
    expect(discardLoadedImage).toHaveBeenCalledOnce()
  })
})
