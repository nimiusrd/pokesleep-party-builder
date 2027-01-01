import { normalizeBaseUrl, resolvePublicAsset } from '../lib/assetPaths.ts'
import { serviceWorkerUrls } from './cachePolicy.ts'

declare global {
  interface Window {
    appWorkerRegistration?: Promise<ServiceWorkerRegistration | null>
  }
}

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
    const started = await window.appWorkerRegistration
    // 画面を開いたまま登録が消えた場合、起動時のオブジェクトを再利用しない。
    const registration = started?.scope === origin + scope && started === await navigator.serviceWorker.getRegistration(scope)
      ? started
      : await navigator.serviceWorker.register(scriptUrl, { scope, updateViaCache: 'none' })
    return { registration, error: null }
  } catch (error) {
    return {
      registration: null,
      error: error instanceof Error ? error.message : 'オフライン準備を開始できませんでした。',
    }
  }
}

// 開いたままの画面でも更新を検出する。適用は既存の更新ダイアログに任せる。
export async function checkForAppUpdate(registration?: ServiceWorkerRegistration): Promise<void> {
  try {
    const scope = resolvePublicAsset('')
    const current = registration ?? await navigator.serviceWorker?.getRegistration(scope)
    if (current?.scope === scope && current.active && !current.installing && !current.waiting) {
      await current.update()
    }
  } catch {
    // 確認できなくても再試行や手入力を妨げない。
  }
}

// キャッシュの有無では判定できない。実際の共有先を担当する Worker に、画像や POST を使わずに問い合わせる。
export async function canReceiveShare(): Promise<boolean> {
  const workers = navigator.serviceWorker
  const controller = workers?.controller
  if (!controller || typeof MessageChannel === 'undefined') return false

  const action = resolvePublicAsset('share-target')
  const { port1, port2 } = new MessageChannel()
  let timer: number | undefined
  try {
    const registration = await workers.getRegistration(action)
    if (registration?.active !== controller) return false
    const matches = await new Promise<boolean>((resolve) => {
      timer = window.setTimeout(() => resolve(false), 3000)
      port1.onmessage = ({ data }) => resolve(data === action)
      port1.onmessageerror = () => resolve(false)
      controller.postMessage({ type: 'CHECK_SHARE_TARGET' }, [port2])
    })
    return matches && controller.state === 'activated' &&
      workers.controller === controller && registration.active === controller
  } catch {
    return false
  } finally {
    window.clearTimeout(timer)
    port1.close()
  }
}

export function watchForWaitingWorker(
  registration: ServiceWorkerRegistration,
  onWaiting: (worker: ServiceWorker) => void,
): () => void {
  if (registration.waiting) {
    onWaiting(registration.waiting)
  }

  const watched = new Set<ServiceWorker>()

  const notifyIfWaiting = (worker: ServiceWorker) => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
      onWaiting(worker)
    }
  }

  const onStateChange = (event: Event) => {
    notifyIfWaiting(event.target as ServiceWorker)
  }

  const watchWorker = (worker: ServiceWorker | null) => {
    if (!worker || watched.has(worker)) {
      return
    }
    watched.add(worker)
    notifyIfWaiting(worker)
    worker.addEventListener('statechange', onStateChange)
  }

  const onUpdateFound = () => {
    watchWorker(registration.installing)
  }

  watchWorker(registration.installing)
  registration.addEventListener('updatefound', onUpdateFound)
  return () => {
    registration.removeEventListener('updatefound', onUpdateFound)
    for (const worker of watched) {
      worker.removeEventListener('statechange', onStateChange)
    }
  }
}

export function applyWaitingWorker(worker: ServiceWorker): void {
  worker.postMessage({ type: 'SKIP_WAITING' })
}
