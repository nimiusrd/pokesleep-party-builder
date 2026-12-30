import {
  OCR_DET_MODEL,
  OCR_LANG,
  OCR_REC_MODEL,
  OCR_VERSION,
  OCR_MODEL_FILES,
  ocrModelUrl,
  ocrOrtWasmPath,
  ocrWorkerUrl,
} from './assets.ts'
import { boxesFromOcrItems } from './geometry.ts'
import type { ImageSize, OcrBox } from './types.ts'

export type OcrEngineResult = {
  boxes: OcrBox[]
  size: ImageSize
  backend: string
  elapsedMs: number
}

export type PaddleOcrLike = {
  predict: (input: unknown) => Promise<
    Array<{
      image: ImageSize
      items: Array<{ text: string; score: number; poly: Array<[number, number]> }>
      runtime?: { detProvider?: string; requestedBackend?: string }
      metrics?: { totalMs?: number }
    }>
  >
  dispose: () => Promise<void>
}

let enginePromise: Promise<PaddleOcrLike> | null = null
let engineBackend: 'auto' | 'wasm' = 'auto'
let engineFactory: (backend: 'auto' | 'wasm') => Promise<PaddleOcrLike> = createEngine

async function createEngine(backend: 'auto' | 'wasm'): Promise<PaddleOcrLike> {
  const { PaddleOCR } = await import('@paddleocr/paddleocr-js')
  const engine = await PaddleOCR.create({
    lang: OCR_LANG,
    ocrVersion: OCR_VERSION,
    textDetectionModelName: OCR_DET_MODEL,
    textRecognitionModelName: OCR_REC_MODEL,
    textDetectionModelAsset: { url: ocrModelUrl(OCR_MODEL_FILES.det) },
    textRecognitionModelAsset: { url: ocrModelUrl(OCR_MODEL_FILES.rec) },
    worker: {
      createWorker: () => new Worker(ocrWorkerUrl(), { type: 'module' }),
    },
    ortOptions: {
      backend,
      wasmPaths: ocrOrtWasmPath(),
      numThreads: 1,
      simd: true,
    },
  })
  return engine as PaddleOcrLike
}

export function setOcrEngineFactoryForTests(
  factory: ((backend: 'auto' | 'wasm') => Promise<PaddleOcrLike>) | null,
): void {
  engineFactory = factory ?? createEngine
}

export async function getOcrEngine(backend: 'auto' | 'wasm' = 'auto'): Promise<PaddleOcrLike> {
  if (!enginePromise || engineBackend !== backend) {
    if (enginePromise) {
      const previous = await enginePromise.catch(() => null)
      await previous?.dispose()
    }
    engineBackend = backend
    const pending = engineFactory(backend)
    enginePromise = pending
    try {
      return await pending
    } catch (error) {
      if (enginePromise === pending) {
        enginePromise = null
      }
      throw error
    }
  }

  try {
    return await enginePromise
  } catch (error) {
    enginePromise = null
    throw error
  }
}

export async function resetOcrEngine(): Promise<void> {
  if (!enginePromise) {
    engineFactory = createEngine
    return
  }
  const current = enginePromise
  enginePromise = null
  const engine = await current.catch(() => null)
  await engine?.dispose()
}

export async function recognizeImage(
  image: Blob | HTMLCanvasElement | ImageBitmap,
  options: { backend?: 'auto' | 'wasm'; signal?: AbortSignal } = {},
): Promise<OcrEngineResult> {
  if (options.signal?.aborted) {
    throw new DOMException('読み取りを中止しました。', 'AbortError')
  }

  const started = performance.now()
  const engine = await getOcrEngine(options.backend ?? 'auto')
  if (options.signal?.aborted) {
    throw new DOMException('読み取りを中止しました。', 'AbortError')
  }

  const [result] = await engine.predict(image)
  if (options.signal?.aborted) {
    throw new DOMException('読み取りを中止しました。', 'AbortError')
  }
  if (!result) {
    throw new Error('読み取り結果を取得できませんでした。')
  }

  return {
    boxes: boxesFromOcrItems(result.items),
    size: result.image,
    backend: result.runtime?.detProvider ?? result.runtime?.requestedBackend ?? 'unknown',
    elapsedMs: result.metrics?.totalMs ?? performance.now() - started,
  }
}
