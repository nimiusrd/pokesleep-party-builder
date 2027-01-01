import { afterEach, describe, expect, it, vi } from 'vitest'
import { resetOcrEngine, type PaddleOcrLike } from './engine.ts'
import { recognizeScreenshot } from './pipeline.ts'

const create = vi.hoisted(() => vi.fn())
vi.mock('@paddleocr/paddleocr-js', () => ({ PaddleOCR: { create } }))

const size = { width: 1200, height: 2600 }
function quantity(text: string, x: number, y: number) {
  return { text, score: 1, poly: [[x - 24, y - 16], [x + 24, y + 16]] as Array<[number, number]> }
}

function mockImage() {
  const bitmap = { ...size, close: vi.fn() }
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap))
  const canvases: HTMLCanvasElement[] = []
  const draw = vi.fn()
  const read = vi.fn(() => {
    const data = new Uint8ClampedArray(size.width * size.height * 4)
    for (let y = 1910; y < 1970; y++) for (let x = 764; x < 824; x++) {
      data.set([220, 30, 30, 255], (y * size.width + x) * 4)
    }
    return { ...size, data }
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    canvases.push(this)
    return { canvas: this, drawImage: draw, getImageData: read } as unknown as CanvasRenderingContext2D
  })
  const predict = vi.fn<PaddleOcrLike['predict']>().mockResolvedValueOnce([{
    image: size,
    items: [quantity('×3', 650, 2020), quantity('×9', 1050, 2020)],
  }])
  create.mockResolvedValue({ predict, dispose: vi.fn() })
  const atFetch: number[] = []
  const fetchDictionary = vi.fn(async () => {
    atFetch.push(...canvases.map((canvas) => canvas.width * canvas.height))
    return new Response(null, { status: 503 })
  })
  vi.stubGlobal('fetch', fetchDictionary)
  return { bitmap, canvases, draw, read, predict, atFetch }
}

describe('screenshot image resources', () => {
  afterEach(async () => {
    await resetOcrEngine()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    create.mockReset()
  })

  it('limits detection only and uses original coordinates for a missing count and icon below 1440px', async () => {
    const { bitmap, canvases, draw, read, predict, atFetch } = mockImage()
    predict.mockResolvedValueOnce([{
      image: { width: 200, height: 96 },
      items: [quantity('×6', 100, 48)],
    }])
    const result = await recognizeScreenshot(new Blob(), { allowLocalFeatures: false })
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      initialize: false, textDetLimitType: 'max', textDetLimitSideLen: 1440,
    }))
    expect(draw).toHaveBeenNthCalledWith(1, bitmap, 0, 0)
    expect(bitmap.close).toHaveBeenCalledOnce()
    expect(bitmap.close).toHaveBeenCalledBefore(predict)
    expect(predict).toHaveBeenCalledBefore(read)
    expect(read).toHaveBeenCalledWith(0, 0, size.width, size.height)
    expect(draw).toHaveBeenNthCalledWith(2, canvases[0], 750, 1972, 200, 96, 0, 0, 200, 96)
    expect(result.detail.ingredients.map((item) => item.count.value)).toEqual([3, 6, 9])
    expect(result.features.map(Boolean)).toEqual([false, true, false])
    expect(result).toMatchObject(size)
    expect(atFetch).toEqual([0, 0])
    expect(canvases).toHaveLength(2)
    for (const canvas of canvases) expect(canvas).toMatchObject({ width: 0, height: 0 })
  })

  it('closes the bitmap without copying it when canceled during decoding', async () => {
    const { bitmap, canvases } = mockImage()
    const controller = new AbortController()
    const pending = recognizeScreenshot(new Blob(), { signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(bitmap.close).toHaveBeenCalledOnce()
    expect(canvases).toHaveLength(0)
    expect(create).not.toHaveBeenCalled()
  })

  it('releases both canvases on abort without waiting for the worker to respond', async () => {
    const { bitmap, canvases, predict, atFetch } = mockImage()
    const controller = new AbortController()
    predict.mockImplementationOnce(() => {
      controller.abort()
      return new Promise(() => {})
    })
    await expect(recognizeScreenshot(new Blob(), { signal: controller.signal }))
      .rejects.toMatchObject({ name: 'AbortError' })
    expect(bitmap.close).toHaveBeenCalledOnce()
    expect(canvases).toHaveLength(2)
    for (const canvas of canvases) expect(canvas).toMatchObject({ width: 0, height: 0 })
    expect(atFetch).toHaveLength(0)
  })

  it.each(['draw', 'detect', 'pixels', 'crop'])('releases resources on %s failure', async (stage) => {
    const { bitmap, canvases, draw, read, predict } = mockImage()
    function fail(): never { throw new Error(stage) }
    if (stage === 'draw') draw.mockImplementationOnce(fail)
    if (stage === 'detect') predict.mockReset().mockImplementationOnce(fail)
    if (stage === 'pixels') read.mockImplementationOnce(fail)
    if (stage === 'crop') draw.mockImplementationOnce(() => {}).mockImplementationOnce(fail)
    await expect(recognizeScreenshot(new Blob())).rejects.toThrow(stage)
    expect(bitmap.close).toHaveBeenCalledOnce()
    if (stage === 'draw' || stage === 'detect') expect(read).not.toHaveBeenCalled()
    expect(canvases).toHaveLength(stage === 'crop' ? 2 : 1)
    for (const canvas of canvases) expect(canvas).toMatchObject({ width: 0, height: 0 })
  })
})
