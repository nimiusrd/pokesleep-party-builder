import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './Icon.tsx'
import { InstallAppButton } from './InstallAppButton.tsx'
import { resolvePublicAsset } from '../lib/assetPaths.ts'
import {
  applyWaitingWorker,
  canReceiveShare,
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
    return '空き容量が不足しています。オフライン用のファイルを保存できないことがあります。手入力と保存は続けられます。'
  }
  if (!readiness.online && !readiness.shellReady) {
    return 'オフラインで開く準備がまだです。一度オンラインで開いてください。'
  }
  if (readiness.shellReady) {
    const available = 'オフラインでも手持ち・編成の閲覧、手入力、保存ができます。'
    if (readiness.ocrReady) return available + 'スクショも読み取れます。'
    if (!readiness.online) return available + 'スクショを読み取るには、インターネットに接続してオフライン用のOCRツールをダウンロードしてください。'
    return available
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

function AppUpdatePrompt({ deferred, updatedElsewhere, onUpdate }: {
  deferred: boolean
  updatedElsewhere: boolean
  onUpdate: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const dismissed = useRef(false)

  function openPrompt() {
    dismissed.current = false
    if (!dialog.current?.open) dialog.current?.showModal()
  }

  function dismissPrompt() {
    dismissed.current = true
    dialog.current?.close()
  }

  useEffect(() => {
    if (!deferred && !dismissed.current) openPrompt()
  }, [deferred])

  if (deferred) return null

  return (
    <>
      <button type="button" className="update-trigger" aria-haspopup="dialog" onClick={openPrompt}>
        更新あり
      </button>
      <dialog
        className="dialog update-dialog"
        ref={dialog}
        onCancel={dismissPrompt}
        aria-labelledby="update-title"
        aria-describedby="update-notice"
      >
        <h2 id="update-title">{updatedElsewhere ? '画面を再読み込みしますか？' : 'アプリを更新しますか？'}</h2>
        <div id="update-notice">
          <p>
            {updatedElsewhere ? '別の画面でアプリを更新しました。' : '更新時に画面を再読み込みします。'}<br />
            保存済みの手持ちと編成は残ります。
          </p>
          <p>
            <strong>未保存の変更は失われます。</strong><br />
            編集中なら「あとで」を選び、先に保存してください。
          </p>
        </div>
        <div className="button-row">
          <button type="button" className="secondary-button" onClick={dismissPrompt}>
            あとで
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={updatedElsewhere ? () => window.location.reload() : onUpdate}
          >
            {updatedElsewhere ? '画面を再読み込みする' : 'アプリを更新する'}
          </button>
        </div>
      </dialog>
    </>
  )
}

export function OfflineStatus({ deferUpdate = false }: { deferUpdate?: boolean }) {
  const android = /Android/.test(navigator.userAgent)
  const [shareReady, setShareReady] = useState<boolean | null>(null)
  const [readiness, setReadiness] = useState<OfflineReadiness>(EMPTY_READINESS)
  const [registrationError, setRegistrationError] = useState<string | null>(null)
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null)
  const [preparingOcr, setPreparingOcr] = useState(false)
  const [ocrMessage, setOcrMessage] = useState<string | null>(null)
  const [updatedElsewhere, setUpdatedElsewhere] = useState(false)
  const reloadAfterUpdate = useRef(false)
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null)
  const [checking, setChecking] = useState(true)

  // 更新を要求した後に取り込みが始まった場合も、切り替え時の自動再読み込みを止める。
  useLayoutEffect(() => {
    if (deferUpdate) reloadAfterUpdate.current = false
  }, [deferUpdate])

  async function reportClientCache() {
    const manifest = await readPrecacheManifest()
    navigator.serviceWorker?.controller?.postMessage({
      type: 'CLIENT_CACHE',
      shellCache: manifest?.shellCache,
      ocrCache: manifest?.ocrCache,
    })
  }

  async function refresh(registration?: ServiceWorkerRegistration | null, prepare = true) {
    const status = await inspectOfflineReadiness(registration)
    setReadiness(status)
    setChecking(false)
    if (prepare && status.controlled && status.online && !status.shellReady && !status.error) {
      navigator.serviceWorker.controller?.postMessage({ type: 'PREPARE_SHELL' })
    }
    await reportClientCache()
  }

  useEffect(() => {
    let cancelled = false
    let stopWatching: (() => void) | undefined
    let registration: ServiceWorkerRegistration | null = null
    let controller = navigator.serviceWorker?.controller
    let checkId = 0

    async function checkShare(recover = false) {
      if (!android) return
      const id = ++checkId
      const ready = await canReceiveShare()
      if (cancelled || id !== checkId) return
      setShareReady(ready)
      if (recover && !ready && navigator.onLine && !registration?.waiting) void start()
    }

    async function start() {
      const result = await registerAppServiceWorker()
      if (cancelled) {
        return
      }
      registration = result.registration
      registrationRef.current = registration
      setRegistrationError(result.error)
      stopWatching?.()
      if (registration) {
        stopWatching = watchForWaitingWorker(registration, (worker) => {
          if (!cancelled) {
            setWaitingWorker(worker)
          }
        })
        if (registration.active && !registration.installing && !registration.waiting) {
          void registration.update().catch(() => undefined)
        }
      }
      void checkShare()
      await refresh(registration)
    }

    void start()

    const onResume = (event: Event) => {
      if (document.visibilityState === 'hidden') return
      void checkShare(true)
      if (event.type !== 'visibilitychange') void refresh(registration)
    }
    window.addEventListener('online', onResume)
    window.addEventListener('offline', onResume)
    document.addEventListener('visibilitychange', onResume)

    const onControllerChange = () => {
      if (reloadAfterUpdate.current) {
        window.location.reload()
        return
      }
      if (controller) {
        setUpdatedElsewhere(true)
      }
      controller = navigator.serviceWorker.controller
      setShareReady(null)
      void checkShare()
      void refresh(registration)
    }
    const onWorkerMessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'SHELL_READY' || event.data?.type === 'SHELL_UNAVAILABLE') {
        void refresh(registration, false)
      }
      // 初回インストールでも APP_UPDATED が届く。すでに認識した Worker の通知は無視する。
      if (event.data?.type === 'APP_UPDATED' && !reloadAfterUpdate.current && controller && event.source !== controller) {
        setUpdatedElsewhere(true)
      }
    }
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange)
    navigator.serviceWorker?.addEventListener('message', onWorkerMessage)

    return () => {
      cancelled = true
      stopWatching?.()
      window.removeEventListener('online', onResume)
      window.removeEventListener('offline', onResume)
      document.removeEventListener('visibilitychange', onResume)
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange)
      navigator.serviceWorker?.removeEventListener('message', onWorkerMessage)
    }
  }, [android])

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
  const canInstall = !android || shareReady === true
  const checkingShare = checking || shareReady === null
  const notice = warning ? '保存状態を確認'
    : !canInstall ? (checkingShare ? '共有準備中' : '共有未確認')
      : !readiness.online ? 'オフライン'
        : readiness.shellReady ? 'オフライン対応済み' : '端末内保存'

  return (
    <>
      {(waitingWorker || updatedElsewhere) && (
        <AppUpdatePrompt deferred={deferUpdate} updatedElsewhere={updatedElsewhere} onUpdate={onApplyUpdate} />
      )}
      <StorageMenu
        autoOpen={!!warning}
        summary={<><Icon name="lock" size={16} /><span aria-live="polite">{notice}</span></>}
      >
        {canInstall && <link rel="manifest" href={resolvePublicAsset('manifest.webmanifest')} />}
        {android && (
          <p>{shareReady ? '共有の受け取りを確認しました。'
            : checkingShare ? '共有の受け取りを確認中です。確認が終わるまで共有は使わないでください。'
            : '共有を使わないでください。画像が配信サーバーに送られるおそれがあります。オンラインでアプリを開き直すか、「スクショを選ぶ」を使ってください。'}</p>
        )}
        <p>{statusMessage(readiness, registrationError, checking)}</p>
        {readiness.error ? <p className="status-error">{readiness.error}</p> : null}
        {canPrepareOcrAssets(readiness) && (
          <div className="offline-download">
            <p id="ocr-download-notice">
              <strong>スクショ読み取りの準備（任意）</strong><br />
              OCRツールはスクショの文字を読み取ります。オンラインでは初回の読み取り時に自動でダウンロードします。
            </p>
            <button
              type="button"
              className="secondary-button"
              aria-describedby="ocr-download-notice"
              onClick={() => void onPrepareOcr()}
              disabled={preparingOcr}
            >
              {preparingOcr ? 'OCRツールをダウンロード中…' : <span>オフライン用の<wbr />OCRツールをダウンロード</span>}
            </button>
          </div>
        )}
        {ocrMessage ? <p className="status-error">{ocrMessage}</p> : null}
        <p className="hint">
          オフライン用に保存するのはアプリのファイルだけです。入力画像、読み取り結果、バックアップは含めません。
        </p>
        <div className="offline-status-actions">
          {canInstall && <InstallAppButton />}
        </div>
      </StorageMenu>
    </>
  )
}
