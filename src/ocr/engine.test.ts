import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getOcrEngine,
  OcrModuleLoadError,
  resetOcrEngine,
  setOcrEngineFactoryForTests,
  type PaddleOcrLike,
} from './engine.ts'

function fakeEngine(): PaddleOcrLike {
  return {
    predict: async () => [],
    dispose: async () => undefined,
  }
}

describe('OCR engine cache', () => {
  afterEach(async () => {
    vi.doUnmock('@paddleocr/paddleocr-js')
    vi.unstubAllGlobals()
    setOcrEngineFactoryForTests(null)
    await resetOcrEngine()
  })

  it('identifies an SDK import failure independently of the browser error text', async () => {
    vi.doMock('@paddleocr/paddleocr-js', () => { throw new TypeError('Importing a module script failed.') })
    await expect(getOcrEngine()).rejects.toBeInstanceOf(OcrModuleLoadError)
  })

  it('avoids a failed import offline, then loads the SDK when reconnected', async () => {
    const moduleUrl = '/assets/dist-test.js'
    const match = vi.fn().mockResolvedValue(undefined)
    const device = { onLine: false, serviceWorker: { controller: {} } }
    vi.stubGlobal('navigator', device)
    vi.stubGlobal('caches', { match })
    vi.stubGlobal('fetch', async () => Response.json({ ocr: ['/ocr/models/det.tar', moduleUrl] }))
    const load = vi.fn(() => ({ PaddleOCR: { create: fakeEngine } }))
    vi.doMock('@paddleocr/paddleocr-js', load)

    await expect(getOcrEngine()).rejects.toBeInstanceOf(OcrModuleLoadError)
    expect(match).toHaveBeenCalledWith(moduleUrl, { ignoreSearch: true })
    expect(load).not.toHaveBeenCalled()
    device.onLine = true
    await getOcrEngine()
    expect(load).toHaveBeenCalledOnce()
  })

  it('does not treat an SDK initialization error as an import failure', async () => {
    const error = new Error('初期化に失敗しました。')
    vi.doMock('@paddleocr/paddleocr-js', () => ({ PaddleOCR: { create: vi.fn().mockRejectedValue(error) } }))
    await expect(getOcrEngine()).rejects.toBe(error)
  })

  it('retries initialization after a failed create', async () => {
    const factory = vi
      .fn<(backend: 'auto' | 'wasm') => Promise<PaddleOcrLike>>()
      .mockRejectedValueOnce(new Error('モデルを取得できませんでした'))
      .mockResolvedValueOnce(fakeEngine())
    setOcrEngineFactoryForTests(factory)

    await expect(getOcrEngine('wasm')).rejects.toThrow('モデルを取得できませんでした')
    await expect(getOcrEngine('wasm')).resolves.toEqual(expect.objectContaining({ predict: expect.any(Function) }))
    expect(factory).toHaveBeenCalledTimes(2)
  })

  it('waits for the old worker to finish disposal before retrying, even during initialization', async () => {
    let finish!: () => void
    const disposing = new Promise<void>((resolve) => { finish = resolve })
    const dispose = vi.fn(() => disposing)
    const factory = vi.fn()
      .mockResolvedValueOnce({ ...fakeEngine(), dispose })
      .mockResolvedValueOnce(fakeEngine())
    setOcrEngineFactoryForTests(factory)

    const first = getOcrEngine()
    const reset = resetOcrEngine()
    const retry = getOcrEngine()
    await first
    expect(dispose).toHaveBeenCalledOnce()
    expect(factory).toHaveBeenCalledOnce()
    finish()
    await reset
    expect(await retry).toBe(await getOcrEngine())
    expect(factory).toHaveBeenCalledTimes(2)
  })
})
