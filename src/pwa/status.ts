import { OCR_MODEL_FILES, ocrModelUrl, ocrOrtWasmPath, ocrWorkerUrl } from '../ocr/assets.ts'
import { normalizeBaseUrl, resolvePublicAsset } from '../lib/assetPaths.ts'
import { isShellReadyFromCache } from './cachePolicy.ts'

export type PrecacheManifest = {
  version: string
  ocrVersion: string
  scope: string
  shellCache: string
  ocrCache: string
  indexUrl: string
  shell: string[]
  ocr: string[]
}

export type OfflineReadiness = {
  supported: boolean
  online: boolean
  controlled: boolean
  shellReady: boolean
  ocrReady: boolean
  quotaExceeded: boolean
  updateWaiting: boolean
  error: string | null
}

export function precacheManifestUrl(baseUrl: string = import.meta.env.BASE_URL): string {
  return resolvePublicAsset('precache-manifest.json', baseUrl)
}

export async function readPrecacheManifest(
  baseUrl: string = import.meta.env.BASE_URL,
): Promise<PrecacheManifest | null> {
  try {
    const response = await fetch(precacheManifestUrl(baseUrl), { cache: 'no-store' })
    if (!response.ok) {
      return null
    }
    return (await response.json()) as PrecacheManifest
  } catch {
    return null
  }
}

// 旧版のキャッシュも使えるため、現在の OCR キャッシュだけでは欠落を判定しない。
export async function isOcrModuleMissingOffline(): Promise<boolean> {
  if (navigator.onLine !== false || !navigator.serviceWorker?.controller || !('caches' in globalThis)) return false
  try {
    const manifest = await readPrecacheManifest()
    const moduleUrl = manifest?.ocr.find((url) => url.includes('/assets/dist-') && url.endsWith('.js'))
    return !!moduleUrl && !(await caches.match(moduleUrl, { ignoreSearch: true }))
  } catch {
    // キャッシュを調べられない環境では通常どおり読み込みを試す。
    return false
  }
}

async function cacheHasAll(cacheName: string, urls: string[]): Promise<boolean> {
  if (!('caches' in globalThis) || urls.length === 0) {
    return false
  }

  const cache = await caches.open(cacheName)
  const matches = await Promise.all(urls.map((url) => cache.match(url, { ignoreSearch: true })))
  return matches.every(Boolean)
}

async function findCurrentCacheName(preferred?: string): Promise<string | null> {
  if (!('caches' in globalThis) || !preferred) {
    return null
  }

  const keys = await caches.keys()
  return keys.includes(preferred) ? preferred : null
}

export function ocrRuntimeUrls(): string[] {
  return [
    ocrWorkerUrl(),
    ocrModelUrl(OCR_MODEL_FILES.det),
    ocrModelUrl(OCR_MODEL_FILES.rec),
    `${ocrOrtWasmPath()}ort-wasm-simd-threaded.wasm`,
  ]
}

export async function inspectOfflineReadiness(
  registration?: ServiceWorkerRegistration | null,
): Promise<OfflineReadiness> {
  const supported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'caches' in globalThis
  const online = typeof navigator === 'undefined' ? true : navigator.onLine
  const waiting = Boolean(registration?.waiting)
  const controlled = Boolean(typeof navigator !== 'undefined' && navigator.serviceWorker?.controller)

  if (!supported) {
    return {
      supported: false,
      online,
      controlled: false,
      shellReady: false,
      ocrReady: false,
      quotaExceeded: false,
      updateWaiting: false,
      error: null,
    }
  }

  try {
    const manifest = await readPrecacheManifest()
    const shellCache = await findCurrentCacheName(manifest?.shellCache)
    const ocrCache = await findCurrentCacheName(manifest?.ocrCache)
    const shellUrls = manifest?.shell?.length
      ? manifest.shell.map((path) => new URL(path, window.location.origin).href)
      : [resolvePublicAsset('index.html'), window.location.origin + normalizeBaseUrl(import.meta.env.BASE_URL)]
    const ocrUrls = manifest?.ocr?.length
      ? manifest.ocr.map((path) => new URL(path, window.location.origin).href)
      : ocrRuntimeUrls()

    const shellReady = shellCache ? await cacheHasAll(shellCache, shellUrls) : false
    const ocrReady = ocrCache ? await cacheHasAll(ocrCache, ocrUrls) : false

    let quotaExceeded = false
    if (navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate()
      if (estimate.quota && estimate.usage && estimate.usage / estimate.quota > 0.98) {
        quotaExceeded = true
      }
    }

    return {
      supported: true,
      online,
      controlled,
      shellReady: isShellReadyFromCache(shellReady),
      ocrReady,
      quotaExceeded,
      updateWaiting: waiting,
      error: null,
    }
  } catch (error) {
    const quotaExceeded = error instanceof DOMException && error.name === 'QuotaExceededError'
    return {
      supported: true,
      online,
      controlled,
      shellReady: false,
      ocrReady: false,
      quotaExceeded,
      updateWaiting: waiting,
      error: quotaExceeded
        ? '空き容量が不足しているため、オフライン用のファイルをすべて保存できませんでした。手入力と保存は続けられます。'
        : error instanceof Error
          ? error.message
          : 'オフライン準備の状態を確認できませんでした。',
    }
  }
}

export async function prepareOcrAssets(): Promise<{ ok: boolean; quotaExceeded: boolean; error: string | null }> {
  try {
    const manifest = await readPrecacheManifest()
    const urls = manifest?.ocr?.length
      ? manifest.ocr.map((path) => new URL(path, window.location.origin).href)
      : ocrRuntimeUrls()
    const cache =
      manifest?.ocrCache && 'caches' in globalThis ? await caches.open(manifest.ocrCache) : null
    for (const url of urls) {
      const response = await fetch(url, { cache: 'reload' })
      if (!response.ok) {
        return {
          ok: false,
          quotaExceeded: false,
          error: `オフライン用のOCRツールをダウンロードできませんでした (${response.status})。手入力と保存は続けられます。`,
        }
      }
      if (cache) {
        try {
          await cache.put(url, response.clone())
        } catch (error) {
          const quotaExceeded = error instanceof DOMException && error.name === 'QuotaExceededError'
          return {
            ok: false,
            quotaExceeded,
            error: quotaExceeded
              ? '空き容量が不足しているため、オフライン用のOCRツールを保存できませんでした。手入力と保存は続けられます。'
              : 'オフライン用のOCRツールを保存できませんでした。手入力と保存は続けられます。',
          }
        }
      }
    }
    return { ok: true, quotaExceeded: false, error: null }
  } catch (error) {
    const quotaExceeded = error instanceof DOMException && error.name === 'QuotaExceededError'
    return {
      ok: false,
      quotaExceeded,
      error: quotaExceeded
        ? '空き容量が不足しているため、オフライン用のOCRツールを保存できませんでした。手入力と保存は続けられます。'
        : 'オフライン用のOCRツールをダウンロードできませんでした。手入力と保存は続けられます。',
    }
  }
}
