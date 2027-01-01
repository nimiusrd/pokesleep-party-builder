import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getOcrEngine,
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
    setOcrEngineFactoryForTests(null)
    await resetOcrEngine()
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
