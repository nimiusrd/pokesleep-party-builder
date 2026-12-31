import { loadShippedDictionary } from '../ocr/ingredientDictionary.ts'
import { publicWorkerPath } from './assetPaths.ts'

export type AssetCheckResult = {
  dictionaryOk: boolean
  dictionaryPreview: string
  publicWorkerOk: boolean
  bundledWorkerOk: boolean
}

function pingWorker(worker: Worker): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      worker.terminate()
      reject(new Error('Worker の応答がタイムアウトしました'))
    }, 4000)

    worker.onmessage = (event: MessageEvent<{ ok?: boolean }>) => {
      window.clearTimeout(timeout)
      worker.terminate()
      resolve(event.data?.ok === true)
    }

    worker.onerror = () => {
      window.clearTimeout(timeout)
      worker.terminate()
      reject(new Error('Worker を起動できませんでした'))
    }

    worker.postMessage({ type: 'ping' })
  })
}

export async function verifyLocalAssetPaths(): Promise<AssetCheckResult> {
  const dictionary = await loadShippedDictionary()
  const publicWorker = new Worker(publicWorkerPath())
  const bundledWorker = new Worker(
    new URL('../workers/asset-check.worker.ts', import.meta.url),
    { type: 'module' },
  )

  const [publicWorkerOk, bundledWorkerOk] = await Promise.all([
    pingWorker(publicWorker),
    pingWorker(bundledWorker),
  ])

  return {
    dictionaryOk: true,
    dictionaryPreview: `食材 ${Object.keys(dictionary.ingredients).length}種類`,
    publicWorkerOk,
    bundledWorkerOk,
  }
}
