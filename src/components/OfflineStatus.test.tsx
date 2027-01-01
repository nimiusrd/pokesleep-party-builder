import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import { OcrModuleLoadError } from '../ocr/engine.ts'
import { extractDetail } from '../ocr/extractDetail.ts'
import * as pipeline from '../ocr/pipeline.ts'
import * as worker from '../pwa/register.ts'
import * as screenshots from '../pwa/screenshots.ts'
import * as status from '../pwa/status.ts'
import { indexedDbRepository } from '../storage/repository.ts'
import { OfflineStatus } from './OfflineStatus.tsx'

function renderWithUpdate(entry?: string) {
  const serviceWorker = Object.assign(document.createDocumentFragment(), { controller: { postMessage: vi.fn() } })
  vi.stubGlobal('navigator', { userAgent: 'test', serviceWorker, onLine: true })
  const waiting = { postMessage: vi.fn() }
  const registration = Object.assign(new EventTarget(), { waiting }) as unknown as ServiceWorkerRegistration
  vi.spyOn(worker, 'registerAppServiceWorker').mockResolvedValue({ registration, error: null })
  vi.spyOn(status, 'readPrecacheManifest').mockResolvedValue(null)
  vi.spyOn(status, 'inspectOfflineReadiness').mockResolvedValue({
    supported: true, online: true, controlled: true, shellReady: true, ocrReady: false,
    quotaExceeded: false, updateWaiting: true, error: null,
  })
  render(
    <MemoryRouter initialEntries={entry ? [entry] : undefined}>
      {entry ? <App /> : <OfflineStatus />}
    </MemoryRouter>,
  )
  return { serviceWorker, waiting }
}

function mockSuccessfulScan() {
  const size = { width: 1080, height: 2400 }
  vi.spyOn(pipeline, 'recognizeScreenshot').mockResolvedValue({
    ...size, detail: extractDetail([], size), features: [], dictionaryError: null, backend: 'wasm', elapsedMs: 1,
  })
}

describe('OfflineStatus', () => {
  beforeAll(() => {
    // jsdom は dialog の open 属性だけを実装している。
    if (typeof HTMLDialogElement.prototype.showModal === 'function') return
    Object.assign(HTMLDialogElement.prototype, {
      showModal(this: HTMLDialogElement) { this.open = true },
      close(this: HTMLDialogElement) { this.open = false },
    })
    return () => {
      Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
      Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('warns about unsaved edits and lets users update without downloading OCR files', async () => {
    const download = vi.spyOn(status, 'prepareOcrAssets')
    const { waiting } = renderWithUpdate()
    const dialog = await screen.findByRole('dialog', { name: 'アプリを更新しますか？' })
    expect(dialog).toHaveAccessibleDescription(/保存済みの手持ちと編成は残ります。.*未保存の変更は失われます/)
    expect(dialog).not.toHaveTextContent('ダウンロード')
    expect(screen.getByTitle('保存状態・バックアップ').closest('details')).not.toHaveAttribute('open')

    fireEvent.click(within(dialog).getByRole('button', { name: 'アプリを更新する' }))
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(download).not.toHaveBeenCalled()
  })

  it('lets users defer the update, use the storage menu, and reopen the prompt', async () => {
    const { waiting } = renderWithUpdate()
    fireEvent.click(await screen.findByRole('button', { name: 'あとで' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent(window, new Event('online'))
    fireEvent.click(screen.getByTitle('保存状態・バックアップ'))
    const prepare = screen.getByRole('button', { name: 'オフライン用のOCRツールをダウンロード' })
    expect(prepare).toHaveAccessibleDescription(/スクショ読み取りの準備（任意）.*スクショの文字を読み取ります/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '更新あり' }))
    expect(screen.getByRole('dialog', { name: 'アプリを更新しますか？' })).toBeVisible()
    expect(waiting.postMessage).not.toHaveBeenCalled()
  })

  it('replaces a pending update with a reload when another tab updates first', async () => {
    const { serviceWorker } = renderWithUpdate()
    await screen.findByRole('button', { name: 'アプリを更新する' })
    fireEvent(serviceWorker, new Event('controllerchange'))
    const dialog = await screen.findByRole('dialog', { name: '画面を再読み込みしますか？' })
    expect(dialog).toHaveAccessibleDescription(/別の画面でアプリを更新しました。.*未保存の変更は失われます/)
    expect(within(dialog).getByRole('button', { name: '画面を再読み込みする' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'アプリを更新する' })).not.toBeInTheDocument()
  })

  it('waits for the shared screenshot to be received, reviewed and saved before offering an update', async () => {
    let deliver!: (file: File) => void
    vi.spyOn(screenshots, 'takeSharedScreenshot').mockReturnValue(new Promise((resolve) => { deliver = resolve }))
    mockSuccessfulScan()
    const { waiting } = renderWithUpdate('/roster/add#share=one')
    await screen.findByText('画像を受け取っています…')
    await screen.findByText(/オフラインでも手持ち/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '更新あり' })).not.toBeInTheDocument()

    deliver(new File(['image'], 'shared.png', { type: 'image/png' }))
    await screen.findByText('読み取り結果は下の入力欄で修正できます。')
    fireEvent.click(screen.getByText('基本情報を編集'))
    fireEvent.change(screen.getByLabelText('表示名'), { target: { value: 'すず' } })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    expect(await screen.findByRole('dialog', { name: 'アプリを更新しますか？' })).toBeVisible()
    expect(await indexedDbRepository.listIndividuals()).toMatchObject([{ nickname: 'すず' }])
    expect(waiting.postMessage).not.toHaveBeenCalled()
  })

  it('keeps the update dialog closed during a failed save and opens it when review is cancelled', async () => {
    vi.spyOn(screenshots, 'takeSharedScreenshot').mockResolvedValue(new File(['image'], 'shared.png'))
    mockSuccessfulScan()
    let failSave!: (error: Error) => void
    vi.spyOn(indexedDbRepository, 'createIndividual').mockImplementationOnce(
      () => new Promise((_, reject) => { failSave = reject }),
    )
    const { waiting } = renderWithUpdate('/roster/add#share=one')
    await screen.findByText('読み取り結果は下の入力欄で修正できます。')
    fireEvent.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByRole('button', { name: '保存しています…' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    failSave(new Error('保存に失敗しました。'))
    await screen.findByText('保存に失敗しました。')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(await screen.findByRole('dialog', { name: 'アプリを更新しますか？' })).toBeVisible()
    expect(await indexedDbRepository.listIndividuals()).toHaveLength(0)
    expect(waiting.postMessage).not.toHaveBeenCalled()
  })

  it('defers a reload requested by another tab until the scan is cancelled', async () => {
    vi.spyOn(screenshots, 'takeSharedScreenshot').mockResolvedValue(new File(['image'], 'shared.png'))
    vi.spyOn(pipeline, 'recognizeScreenshot').mockReturnValue(new Promise(() => {}))
    const { serviceWorker } = renderWithUpdate('/roster/add#share=one')
    const cancel = await screen.findByRole('button', { name: '中止' })
    fireEvent(serviceWorker, new Event('controllerchange'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '更新あり' })).not.toBeInTheDocument()
    fireEvent.click(cancel)
    expect(await screen.findByRole('dialog', { name: '画面を再読み込みしますか？' })).toBeVisible()
  })

  it('reopens an update dialog interrupted by the file chooser only after the whole batch', async () => {
    mockSuccessfulScan()
    renderWithUpdate('/roster/add')
    const input = screen.getByLabelText('PNG / JPEG を選ぶ')
    const prompt = { name: 'アプリを更新しますか？' }
    // ファイル選択中に更新案内が開き、「あとで」を押す前に選択結果が届く。
    expect(await screen.findByRole('dialog', prompt)).toBeVisible()
    fireEvent.change(input, {
      target: { files: ['first.png', 'second.png'].map(name => new File(['image'], name, { type: 'image/png' })) },
    })
    await screen.findByText('読み取り結果は下の入力欄で修正できます。')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('2 / 2 枚目')
    const next = await screen.findByRole('button', { name: '保存せず次へ' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(next)
    expect(await screen.findByRole('dialog', prompt)).toBeVisible()
    expect(await indexedDbRepository.listIndividuals()).toHaveLength(1)
  })

  it('explains how to recover a missing OCR module without applying a deferred update', async () => {
    const cause = new TypeError('Failed to fetch dynamically imported module: https://example.test/assets/dist-old.js')
    vi.spyOn(pipeline, 'recognizeScreenshot').mockRejectedValue(new OcrModuleLoadError(cause))
    const { waiting } = renderWithUpdate('/roster/add')
    fireEvent.click(await screen.findByRole('button', { name: 'あとで' }))
    fireEvent.change(screen.getByLabelText('PNG / JPEG を選ぶ'), {
      target: { files: [new File(['image'], 'selected.png', { type: 'image/png' })] },
    })
    await screen.findByRole('button', { name: '再試行' })
    const message = screen.getByRole('status')
    expect(message).toHaveTextContent(/OCRツールを読み込めませんでした。.*「キャンセル」.*「更新あり」.*スクショを選び直し/)
    expect(message).not.toHaveTextContent(/dynamically imported|https:/)
    expect(screen.getByRole('button', { name: '手入力で続ける' })).toBeEnabled()
    expect(waiting.postMessage).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '更新あり' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(await screen.findByRole('button', { name: '更新あり' })).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ignores the first install but offers to reload on the next activation in the same tab', async () => {
    const serviceWorker = document.createDocumentFragment()
    vi.stubGlobal('navigator', { userAgent: 'test', serviceWorker, onLine: true })
    vi.spyOn(status, 'readPrecacheManifest').mockResolvedValue(null)
    render(<MemoryRouter><OfflineStatus /></MemoryRouter>)
    const controller = { postMessage: vi.fn() }
    Object.assign(serviceWorker, { controller })
    fireEvent(serviceWorker, new Event('controllerchange'))
    fireEvent(serviceWorker, Object.assign(new Event('message'), { data: { type: 'APP_UPDATED' }, source: controller }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    Object.assign(serviceWorker, { controller: { postMessage: vi.fn() } })
    fireEvent(serviceWorker, new Event('controllerchange'))
    expect(await screen.findByRole('dialog', { name: '画面を再読み込みしますか？' })).toBeVisible()
  })

  it('offers Android installation only while the share handler is verified', async () => {
    const serviceWorker = document.createDocumentFragment()
    vi.stubGlobal('navigator', { userAgent: 'Android', serviceWorker, onLine: true })
    const register = vi.spyOn(worker, 'registerAppServiceWorker')
    const check = vi.spyOn(worker, 'canReceiveShare').mockResolvedValue(false)
    render(<MemoryRouter><OfflineStatus /></MemoryRouter>)
    const manifest = () => document.head.querySelector('link[rel="manifest"]')
    const install = () => screen.queryByText('ホーム画面に追加')
    expect(manifest()).toBeNull()
    await screen.findByText(/共有を使わないでください/)
    expect(install()).toBeNull()
    expect(manifest()).toBeNull()

    check.mockResolvedValue(true)
    fireEvent(serviceWorker, new Event('controllerchange'))
    await screen.findByText('共有の受け取りを確認しました。')
    expect(install()).toBeInTheDocument()
    expect(manifest()).toHaveAttribute('href', location.origin + '/manifest.webmanifest')

    check.mockResolvedValue(false)
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(manifest()).toBeNull())
    expect(install()).toBeNull()
    expect(register).toHaveBeenCalledTimes(2)
    check.mockResolvedValueOnce(false).mockResolvedValue(true)
    fireEvent(window, new Event('online'))
    await waitFor(() => expect(install()).toBeInTheDocument())
    expect(register).toHaveBeenCalledTimes(3)
  })

  it('keeps manual use available when offline support cannot be confirmed', async () => {
    render(
      <MemoryRouter>
        <OfflineStatus />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/手入力と保存は続けられます/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'バックアップ' })).toHaveAttribute('href', '/backup')
    expect(screen.getByText(/入力画像、読み取り結果、バックアップは含めません/)).toBeInTheDocument()
  })

  it('defers the browser prompt until the user opens the storage menu and chooses to install', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><OfflineStatus /></MemoryRouter>)
    const prompt = vi.fn().mockResolvedValue({ outcome: 'accepted' })
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt })
    fireEvent(window, event)
    expect(event.defaultPrevented).toBe(true)
    await user.click(screen.getByTitle('保存状態・バックアップ'))
    expect(prompt).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'ホーム画面に追加' }))
    expect(prompt).toHaveBeenCalledOnce()
    expect(screen.queryByText('ホーム画面に追加')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'バックアップ' })).toBeVisible()
  })
})
