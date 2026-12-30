import { normalizeBaseUrl } from '../lib/assetPaths.ts'
import { serviceWorkerUrls } from './cachePolicy.ts'

export type ServiceWorkerRegistrationResult = {
  registration: ServiceWorkerRegistration | null
  error: string | null
}

export async function registerAppServiceWorker(
  baseUrl: string = import.meta.env.BASE_URL,
): Promise<ServiceWorkerRegistrationResult> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return { registration: null, error: null }
  }

  if (!import.meta.env.PROD) {
    return { registration: null, error: null }
  }

  const origin = window.location.origin
  const { scriptUrl, scope } = serviceWorkerUrls(normalizeBaseUrl(baseUrl), origin)

  try {
    const registration = await navigator.serviceWorker.register(scriptUrl, { scope })
    return { registration, error: null }
  } catch (error) {
    return {
      registration: null,
      error: error instanceof Error ? error.message : 'オフライン準備を開始できませんでした。',
    }
  }
}

export function watchForWaitingWorker(
  registration: ServiceWorkerRegistration,
  onWaiting: (worker: ServiceWorker) => void,
): () => void {
  if (registration.waiting) {
    onWaiting(registration.waiting)
  }

  const onUpdateFound = () => {
    const worker = registration.installing
    if (!worker) {
      return
    }
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        onWaiting(worker)
      }
    })
  }

  registration.addEventListener('updatefound', onUpdateFound)
  return () => {
    registration.removeEventListener('updatefound', onUpdateFound)
  }
}

export function applyWaitingWorker(worker: ServiceWorker): void {
  worker.postMessage({ type: 'SKIP_WAITING' })
}
