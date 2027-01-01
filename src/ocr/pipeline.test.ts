import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ribbonHeader } from '../test/ribbonHeader.ts'
import { rememberIngredientFeature } from './featureStore.ts'
import { DEFAULT_BACKGROUND, extractIngredientFeature, quantizeFeature } from './ingredientIcon.ts'
import { recognizeImage } from './engine.ts'
import { cropCanvas, discardCanvas, loadImageFile } from './imageIo.ts'
import { recognizeScreenshot } from './pipeline.ts'
import { readSubskillLocks } from './subskillLayout.ts'

vi.mock('./engine.ts', () => ({ recognizeImage: vi.fn() }))
vi.mock('./imageIo.ts', () => ({
  loadImageFile: vi.fn(),
  cropCanvas: vi.fn(() => document.createElement('canvas')),
  discardCanvas: vi.fn(),
}))

function box(text: string, x: number, y: number, width = 70) {
  return { text, x: x - width / 2, y: y - 16, width, height: 32, score: 0.96 }
}

describe('detail pipeline on synthetic pixels', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it.each(['badge', 'missing key', 'low score', 'wrong column', 'conflict'])(
    'checks the lock and skill text even when inventory needs a second pass (%s)', async (mode) => {
      const size = { width: 600, height: 600 }
      const data = new Uint8ClampedArray(size.width * size.height * 4)
      function paint(x: number, y: number, w: number, h: number, color: number[]) {
        for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) {
          data.set([...color, 255], (row * size.width + col) * 4)
        }
      }
      paint(324, 301, 62, 14, [150, 110, 80])
      if (mode !== 'missing key') paint(334, 304, 6, 8, [255, 255, 255])
      paint(355, 304, 12, 8, [255, 255, 255])
      paint(135, 190, 50, 20, [40, 40, 40])
      paint(415, 190, 50, 20, [175, 175, 175])
      const badge = {
        text: mode === 'wrong column' ? 'Lv.80' : 'Lv.70',
        x: 342, y: 302, width: 36, height: 12, score: mode === 'low score' ? 0.5 : 1,
      }
      const boxes = [
        box('最大所持数', 150, 70, 180), box('最大所持数アップS', 160, 200), box('きのみの数S', 440, 200),
        box('食材確率アップS', 160, 350), box('おてつだいボーナス', 440, 350), box('最大所持数アップL', 160, 500),
        badge, box('Lv.80', 90, 458),
      ]
      if (mode === 'conflict') boxes.push({ ...badge, text: 'Lv.70解放済み', score: 0.9 })
      vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })))
      vi.mocked(loadImageFile).mockResolvedValueOnce({
        canvas: document.createElement('canvas'), readPixels: () => ({ ...size, data }),
      })
      const full = { size, boxes, backend: 'wasm', elapsedMs: 1 }
      vi.mocked(recognizeImage).mockResolvedValueOnce(full).mockImplementationOnce(async () => {
        const [, region] = vi.mocked(cropCanvas).mock.calls[0]
        return { ...full, boxes: [box('32個', 420 - region.x, 70 - region.y)] }
      })
      const { detail } = await recognizeScreenshot(new Blob())
      expect(detail.observedInventory.value).toBe(32)
      expect(detail.subskillLocks).toEqual(mode === 'badge'
        ? [false, null, null, true, null] : [null, null, null, null, null])
    })

  it('reads a key beside or inside a label and rejects conflicting states for one slot', () => {
    const boxes = [box('🔒', 360, 300, 30), box('Lv.70', 420, 300), box('🔒Lv.80', 120, 420)]
    expect(readSubskillLocks(boxes)).toEqual([null, null, null, true, true])
    expect(readSubskillLocks([...boxes, box('Lv.70解放済み', 420, 300)])).toEqual([null, null, null, null, null])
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
      canvas: document.createElement('canvas'), readPixels: () => ({ ...size, data }),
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
    expect(discardCanvas).toHaveBeenCalledOnce()
  })

  it.each(['ok', 'missing', 'offline', 'invalid', 'no header', 'unearned', 'dialog'])(
    'uses the ribbon only for a readable header and keeps other readings independent (%s)', async (mode) => {
      const { pixels, boxes } = ribbonHeader(720, mode === 'unearned' ? 0 : 8)
      if (mode === 'no header') boxes.length = 0
      if (mode === 'dialog') boxes.push(box('証の一覧', 350, 200))
      const { width, height } = pixels
      vi.mocked(loadImageFile).mockResolvedValueOnce({
        canvas: document.createElement('canvas'), readPixels: () => pixels,
      })
      vi.mocked(recognizeImage).mockResolvedValueOnce({ size: { width, height }, boxes, backend: 'wasm', elapsedMs: 1 })
      const fetchDictionary = vi.fn(async (url: string) => {
        if (!url.endsWith('/ocr/ribbon-features.json') || mode === 'missing') return new Response(null, { status: 404 })
        if (mode === 'offline') throw new Error('offline')
        if (mode === 'invalid') return Response.json({})
        return new Response(readFileSync('public/ocr/ribbon-features.json', 'utf8'))
      })
      vi.stubGlobal('fetch', fetchDictionary)
      const { detail } = await recognizeScreenshot(new Blob(), { allowLocalFeatures: false })
      const skipped = ['no header', 'unearned', 'dialog'].includes(mode)
      expect(fetchDictionary.mock.calls.some(([url]) => url.endsWith('-partial-features.json'))).toBe(false)
      expect(fetchDictionary.mock.calls.some(([url]) => url.endsWith('/ocr/ribbon-features.json'))).toBe(!skipped)
      if (mode === 'ok') expect(detail.ribbon).toEqual({ bonus: 8, reason: 'matched' })
      else expect(detail.ribbon).toEqual({ bonus: null, reason: mode === 'dialog' ? 'dialog' : skipped ? 'header' : 'dictionary' })
      expect(detail.observedInventory.value).toBeNull()
      expect(detail.subskills.every((skill) => skill.value == null)).toBe(true)
      expect(discardCanvas).toHaveBeenCalledOnce()
      expect(discardCanvas).toHaveBeenCalledBefore(fetchDictionary)
    })

  it.each(['ok', 'invalid', 'missing'])('fetches only the partial ribbon dictionary for a clipped header (%s)', async (mode) => {
    const { pixels, boxes } = ribbonHeader(1206, 1)
    pixels.height = 247
    const { width, height } = pixels
    vi.mocked(loadImageFile).mockResolvedValueOnce({
      canvas: document.createElement('canvas'), readPixels: () => pixels,
    })
    vi.mocked(recognizeImage).mockResolvedValueOnce({ size: { width, height }, boxes, backend: 'wasm', elapsedMs: 1 })
    const fetchDictionary = vi.fn(async (url: string) => {
      if (!url.endsWith('/ocr/ribbon-partial-features.json') || mode === 'missing') return new Response(null, { status: 404 })
      if (mode === 'invalid') return Response.json({})
      return new Response(readFileSync('public/ocr/ribbon-partial-features.json', 'utf8'))
    })
    vi.stubGlobal('fetch', fetchDictionary)
    const { detail } = await recognizeScreenshot(new Blob(), { allowLocalFeatures: false })
    expect(discardCanvas).toHaveBeenCalledBefore(fetchDictionary)
    expect(fetchDictionary.mock.calls.filter(([url]) => url.includes('/ocr/ribbon'))).toEqual([
      [expect.stringMatching(/\/ocr\/ribbon-partial-features\.json$/), expect.any(Object)],
    ])
    expect(detail.ribbon).toMatchObject(mode === 'ok'
      ? { bonus: null, reason: 'partial', candidate: { hours: 200, bonus: 1, edge: 'top', fraction: 0.5 } }
      : { bonus: null, reason: 'dictionary' })
  })

  it.each([true, false])('reads the inventory crop unless overlapping values conflict (%s)', async (conflict) => {
    const size = { width: 600, height: 800 }
    const canvas = document.createElement('canvas')
    vi.mocked(loadImageFile).mockResolvedValueOnce({
      canvas, readPixels: () => ({ ...size, data: new Uint8ClampedArray(600 * 800 * 4) }),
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

  function mockIngredientRow(cardBottom: number) {
    const size = { width: 603, height: 350 }
    const data = new Uint8ClampedArray(size.width * size.height * 4).fill(255)
    const color = [180, 100, 50, 255]
    for (let x = 0; x < 340; x++) data.set([240, 90, 50, 255], (cardBottom * size.width + x) * 4)
    for (let y = cardBottom + 1; y < 210; y++) for (let x = 275; x < 320; x++) data.set(color, (y * size.width + x) * 4)
    const boxes = [box('×2', 325, 225, 32), box('×5', 424, 225, 32), box('×7', 523, 225, 32)]
    vi.mocked(loadImageFile).mockResolvedValueOnce({
      canvas: document.createElement('canvas'), readPixels: () => ({ ...size, data }),
    })
    vi.mocked(recognizeImage).mockResolvedValueOnce({ size, boxes, backend: 'wasm', elapsedMs: 1 })
    return color
  }

  it('keeps the count and clipping flag when the name card leaves too few pixels for a feature', async () => {
    mockIngredientRow(210)
    const fetch = vi.fn(async () => new Response(null, { status: 503 }))
    vi.stubGlobal('fetch', fetch)
    const { detail, features } = await recognizeScreenshot(new Blob(), { allowLocalFeatures: false })
    expect(features[0]).toBeNull()
    expect(detail.ingredients[0]).toMatchObject({ state: 'unlocked', clipped: true, count: { value: 2 } })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('keeps the count and presents a new match below the name card without entering the name', async () => {
    const color = mockIngredientRow(189)
    const band = quantizeFeature(extractIngredientFeature({ data: Uint8Array.from(color), width: 1, height: 1 }))
    const similar = [...band]
    similar[similar.indexOf(0)] = 30
    const whole = JSON.parse(readFileSync('public/ocr/ingredient-features.json', 'utf8'))
    const partial = JSON.parse(readFileSync('public/ocr/ingredient-partial-features.json', 'utf8'))
    whole.ingredients = { めざましコーヒー: [similar] }
    partial.samples.あじわいキノコ.push({ state: 'unlocked', bands: [null, null, band, band] })
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      Response.json(url.endsWith('/ocr/ingredient-partial-features.json') ? partial : whole)))
    const { detail, dictionaryError } = await recognizeScreenshot(new Blob(), { allowLocalFeatures: false })
    expect(dictionaryError).toBeNull()
    const [first] = detail.ingredients
    expect(first.count.value).toBe(2)
    expect(first.name.value).toBeNull()
    expect(first.image).toMatchObject({ clipped: true, accepted: false })
    expect(first.image?.candidates[0]).toEqual({ name: 'あじわいキノコ', score: 1, matchedBands: 2 })
    expect(first.image?.baseline?.candidates[0].name).toBe('めざましコーヒー')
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
      canvas, readPixels: () => ({ ...size, data }),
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
    expect(discardCanvas).toHaveBeenCalledTimes(2)
    expect(discardCanvas).toHaveBeenLastCalledWith(canvas)
  })
})
