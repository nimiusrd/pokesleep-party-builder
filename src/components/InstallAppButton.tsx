import { useEffect, useId, useState } from 'react'
import { Icon } from './Icon.tsx'

type InstallChoice = { outcome: 'accepted' | 'dismissed' }
type InstallPrompt = Event & {
  prompt: () => Promise<InstallChoice | void>
  userChoice: Promise<InstallChoice>
}

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches ||
    ('standalone' in navigator && navigator.standalone === true)
}

function installInstructions() {
  const { userAgent, maxTouchPoints } = navigator
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    return (
      <>
        <p>iOS・iPadOS 16.4以降では、Safariのほか、Chrome、Edge、Firefoxからも追加できます。16.3以前はSafariをお使いください。</p>
        <p>ブラウザの「共有」→「ホーム画面に追加」を選びます。「ウェブアプリとして開く」があればオンにして「追加」をタップします。</p>
        <p>ブラウザとアプリでは保存先が異なります。手持ちと編成を引き継ぐには、元のブラウザの「バックアップ」でJSONを書き出し、アプリで復元してください。</p>
      </>
    )
  }
  if (/Android/.test(userAgent)) {
    return <p>Chromeのメニュー（⋮）で「ホーム画面に追加」または「インストールしてショートカットを作成」を選び、画面の案内に従ってください。</p>
  }
  return (
    <>
      <p>ChromeやEdgeでこのページを開き、アドレスバーのインストールアイコンか、メニューのインストール項目を選んでください。</p>
      {/Macintosh/.test(userAgent) && <p>MacのSafariでは「共有」→「Dockに追加」を選びます。</p>}
    </>
  )
}

export function InstallAppButton() {
  const guideId = useId()
  const [installed, setInstalled] = useState(isStandalone)
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  const [pending, setPending] = useState(false)
  const [showGuide, setShowGuide] = useState(false)

  useEffect(() => {
    if (installed) return

    function onPrompt(event: Event) {
      event.preventDefault()
      setPrompt(event as InstallPrompt)
      setShowGuide(false)
    }
    function onInstalled() {
      setInstalled(true)
      setPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [installed])

  async function install() {
    if (!prompt) {
      setShowGuide((open) => !open)
      return
    }

    // Each event can prompt only once. A new event may arrive as the dialog closes.
    setPrompt(null)
    setPending(true)
    try {
      const choice = (await prompt.prompt()) ?? await prompt.userChoice
      if (choice.outcome === 'accepted') setInstalled(true)
    } catch {
      setShowGuide(true)
    } finally {
      setPending(false)
    }
  }

  if (installed) return null
  return (
    <>
      <button
        type="button"
        className="secondary-button"
        disabled={pending}
        aria-expanded={prompt || pending ? undefined : showGuide}
        aria-controls={showGuide ? guideId : undefined}
        onClick={() => void install()}
      >
        <Icon name="install" size={17} />
        ホーム画面に追加
      </button>
      {showGuide && <div id={guideId} className="install-guide">{installInstructions()}</div>}
    </>
  )
}
