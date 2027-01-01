import { isOcrModuleMissingOffline } from '../pwa/status.ts'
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
let disposing = Promise.resolve()

export class OcrModuleLoadError extends Error {
  constructor(cause?: unknown) {
    super('OCRツールを読み込めませんでした。', { cause })
  }
}

async function loadPaddleOcr() {
  // import() の失敗を記憶するブラウザでも、接続復帰後に同じ画面で再試行できるようにする。
  if (await isOcrModuleMissingOffline()) throw new OcrModuleLoadError()

  // ブラウザごとの例外文言に依存せず、SDK の取得失敗と初期化・推論の失敗を区別する。
  try {
    const { PaddleOCR } = await import('@paddleocr/paddleocr-js')
    return PaddleOCR
  } catch (cause) {
    throw new OcrModuleLoadError(cause)
  }
}

async function createEngine(backend: 'auto' | 'wasm'): Promise<PaddleOcrLike> {
  const PaddleOCR = await loadPaddleOcr()
  const engine = await PaddleOCR.create({
    // 初回 predict でモデルを読み込む。取得中でも dispose できるようにする。
    initialize: false,
    lang: OCR_LANG,
    ocrVersion: OCR_VERSION,
    textDetectionModelName: OCR_DET_MODEL,
    textRecognitionModelName: OCR_REC_MODEL,
    // 検出だけを縮小する。PaddleOCR が返す枠と文字認識用の切り出しは原寸座標。
    textDetLimitType: 'max',
    textDetLimitSideLen: 1440,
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
  if (enginePromise && engineBackend === backend) return enginePromise
  if (enginePromise) void resetOcrEngine()

  // 中止直後の再試行でも、前の Worker と次のモデルの初期化を重ねない。
  engineBackend = backend
  const pending = disposing.then(() => engineFactory(backend))
  enginePromise = pending
  try {
    return await pending
  } catch (error) {
    if (enginePromise === pending) enginePromise = null
    throw error
  }
}

export function resetOcrEngine(): Promise<void> {
  if (!enginePromise) return disposing
  const current = enginePromise
  enginePromise = null
  disposing = current.then((engine) => engine.dispose()).catch(() => {
    // 初期化・破棄に失敗したインスタンスは再利用しない。
  })
  return disposing
}

// SDK の初期化・推論が応答する前でも、呼び出し側の finally で Canvas を解放する。
function waitForOcr<T>(pending: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return pending
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    void pending.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

export async function recognizeImage(
  image: Blob | HTMLCanvasElement | ImageBitmap,
  options: { backend?: 'auto' | 'wasm'; signal?: AbortSignal } = {},
): Promise<OcrEngineResult> {
  const { signal } = options
  signal?.throwIfAborted()
  const started = performance.now()
  const pending = getOcrEngine(options.backend).then((engine) => {
    signal?.throwIfAborted()
    return engine.predict(image)
  })
  const [result] = await waitForOcr(pending, signal)
  signal?.throwIfAborted()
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
