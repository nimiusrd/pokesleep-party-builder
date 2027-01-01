import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './Icon.tsx'
import { InstallAppButton } from './InstallAppButton.tsx'
import {
  applyWaitingWorker,
  registerAppServiceWorker,
  watchForWaitingWorker,
} from '../pwa/register.ts'
import { canPrepareOcrAssets } from '../pwa/cachePolicy.ts'
import {
  inspectOfflineReadiness,
  prepareOcrAssets,
  readPrecacheManifest,
  type OfflineReadiness,
} from '../pwa/status.ts'

const EMPTY_READINESS: OfflineReadiness = {
  supported: true,
  online: true,
  controlled: false,
  shellReady: false,
  ocrReady: false,
  quotaExceeded: false,
  updateWaiting: false,
  error: null,
}

function statusMessage(
  readiness: OfflineReadiness,
  registrationError: string | null,
  checking: boolean,
): string {
  if (checking) {
    return 'オフライン準備の状態を確認しています。'
  }
  if (registrationError) {
    return `${registrationError} 手入力と保存は続けられます。`
  }
  if (!readiness.supported) {
    return 'この環境ではオフライン準備を使えません。手入力と保存は続けられます。'
  }
  if (readiness.quotaExceeded) {
    return '保存領域が不足しています。オフライン用の資産を残せないことがあります。手入力と保存は続けられます。'
  }
  if (!readiness.online && !readiness.shellReady) {
    return 'オフラインで開く準備がまだです。一度オンラインで開いてください。'
  }
  if (!readiness.online && readiness.shellReady) {
    return readiness.ocrReady
      ? 'オフラインです。手持ち・編成の閲覧、手入力、保存ができます。読み取り資産も準備済みです。'
      : 'オフラインです。手持ち・編成の閲覧、手入力、保存ができます。読み取りは資産を取得するまで使えません。'
  }
  if (readiness.shellReady) {
    return readiness.ocrReady
      ? 'オフラインで使える準備ができています。読み取り資産も保存済みです。'
      : 'オフラインで使える準備ができています。読み取り資産は初回起動では取得しません。'
  }
  return 'オンラインで開くと、オフライン用の準備を始めます。'
}

export function StorageMenu({ summary, children, autoOpen = false }: {
  summary: ReactNode
  children: ReactNode
  autoOpen?: boolean
}) {
  const menu = useRef<HTMLDetailsElement>(null)
  return (
    <details className="offline-status" ref={menu} open={autoOpen}>
      <summary title="保存状態・バックアップ">
        {summary}
        <Icon name="down" size={15} />
      </summary>
      <aside aria-live="polite">
        {children}
        <Link
          className="secondary-button backup-link"
          to="/backup"
          onClick={() => { if (menu.current) menu.current.open = false }}
        >
          <Icon name="backup" size={17} />バックアップ
        </Link>
      </aside>
    </details>
  )
}

export function OfflineStatus() {
  const [readiness, setReadiness] = useState<OfflineReadiness>(EMPTY_READINESS)
  const [registrationError, setRegistrationError] = useState<string | null>(null)
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null)
  const [preparingOcr, setPreparingOcr] = useState(false)
  const [ocrMessage, setOcrMessage] = useState<string | null>(null)
  const [updatedElsewhere, setUpdatedElsewhere] = useState(false)
  const reloadAfterUpdate = useRef(false)
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null)
  const [checking, setChecking] = useState(true)

  async function reportClientCache() {
    const manifest = await readPrecacheManifest()
    navigator.serviceWorker?.controller?.postMessage({
      type: 'CLIENT_CACHE',
      shellCache: manifest?.shellCache,
      ocrCache: manifest?.ocrCache,
    })
  }

  async function refresh(registration?: ServiceWorkerRegistration | null) {
    setReadiness(await inspectOfflineReadiness(registration))
    setChecking(false)
    await reportClientCache()
  }

  useEffect(() => {
    let cancelled = false
    let stopWatching: (() => void) | undefined
    let registration: ServiceWorkerRegistration | null = null
    const hadController = Boolean(navigator.serviceWorker?.controller)

    async function start() {
      const result = await registerAppServiceWorker()
      if (cancelled) {
        return
      }
      registration = result.registration
      registrationRef.current = registration
      setRegistrationError(result.error)
      if (registration) {
        stopWatching = watchForWaitingWorker(registration, (worker) => {
          if (!cancelled) {
            setWaitingWorker(worker)
          }
        })
        await registration.update().catch(() => undefined)
      }
      if (!cancelled) {
        await refresh(registration)
      }
    }

    void start()

    const onOnline = () => {
      void refresh(registration)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOnline)

    const onControllerChange = () => {
      if (reloadAfterUpdate.current) {
        window.location.reload()
        return
      }
      if (hadController) {
        setUpdatedElsewhere(true)
      }
      void refresh(registration)
    }
    const onWorkerMessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'APP_UPDATED' && !reloadAfterUpdate.current && hadController) {
        setUpdatedElsewhere(true)
      }
    }
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange)
    navigator.serviceWorker?.addEventListener('message', onWorkerMessage)

    return () => {
      cancelled = true
      stopWatching?.()
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOnline)
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange)
      navigator.serviceWorker?.removeEventListener('message', onWorkerMessage)
    }
  }, [])

  async function onPrepareOcr() {
    setPreparingOcr(true)
    setOcrMessage(null)
    const result = await prepareOcrAssets()
    setOcrMessage(result.error)
    await refresh()
    setPreparingOcr(false)
  }

  function onApplyUpdate() {
    const worker = registrationRef.current?.waiting ?? waitingWorker
    if (!worker) {
      return
    }
    reloadAfterUpdate.current = true
    applyWaitingWorker(worker)
  }

  const warning = registrationError || readiness.error || readiness.quotaExceeded || ocrMessage
  const notice = waitingWorker || updatedElsewhere ? '更新あり'
    : warning ? '保存状態を確認'
      : !readiness.online ? 'オフライン'
        : readiness.shellReady ? 'オフライン対応済み' : '端末内保存'

  return (
    <StorageMenu
      autoOpen={!!(warning || waitingWorker || updatedElsewhere)}
      summary={<><Icon name="lock" size={16} /><span aria-live="polite">{notice}</span></>}
    >
      <p>{statusMessage(readiness, registrationError, checking)}</p>
      {readiness.error ? <p className="status-error">{readiness.error}</p> : null}
      {ocrMessage ? <p className="status-error">{ocrMessage}</p> : null}
      {updatedElsewhere ? (
        <p>別の画面で更新しました。編集中の内容を保存してから再読み込みしてください。</p>
      ) : null}
      <p className="hint">
        キャッシュするのは配信資産だけです。入力画像、読み取り結果、バックアップは含めません。
      </p>
      <div className="offline-status-actions">
        {canPrepareOcrAssets(readiness) ? (
          <button
            type="button"
            className="secondary-button"
            onClick={() => void onPrepareOcr()}
            disabled={preparingOcr}
          >
            {preparingOcr ? '読み取り資産を準備しています…' : '読み取り資産を準備する'}
          </button>
        ) : null}
        {waitingWorker ? (
          <button type="button" className="secondary-button" onClick={onApplyUpdate}>
            保存してから更新する
          </button>
        ) : null}
        {updatedElsewhere ? (
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              window.location.reload()
            }}
          >
            保存してから再読み込みする
          </button>
        ) : null}
        <InstallAppButton />
      </div>
    </StorageMenu>
  )
}
