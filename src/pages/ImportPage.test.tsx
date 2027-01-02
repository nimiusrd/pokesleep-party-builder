import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import { createDemoRepository } from '../demo.ts'
import { DEFAULT_EVALUATION_SETTINGS } from '../domain/evaluationSettings.ts'
import { createEmptyDraft } from '../domain/individual.ts'
import { createIndexedDbRepository, type AppRepository } from '../storage/repository.ts'
import * as dictionary from '../ocr/ingredientDictionary.ts'
import * as engine from '../ocr/engine.ts'
import * as speciesSuggestions from '../ocr/suggestSpecies.ts'
import * as worker from '../pwa/register.ts'
import { loadLocalIngredientFeatures } from '../ocr/featureStore.ts'
import type { RecognitionOutput } from '../ocr/pipeline.ts'
import type { DetailExtraction, IngredientRanking } from '../ocr/types.ts'

const recognizeScreenshot = vi.fn()
const rememberIngredientFeatureMock = vi.hoisted(() => vi.fn())

vi.mock('../ocr/pipeline.ts', () => ({
  recognizeScreenshot: (...args: unknown[]) => recognizeScreenshot(...args),
}))

vi.mock('../ocr/featureStore.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ocr/featureStore.ts')>()
  return {
    ...actual,
    rememberIngredientFeature: (...args: Parameters<typeof actual.rememberIngredientFeature>) =>
      rememberIngredientFeatureMock(...args),
  }
})

function renderImport(repository?: AppRepository) {
  return render(
    <MemoryRouter initialEntries={['/import']}>
      <App repository={repository} />
    </MemoryRouter>,
  )
}

function ranked(...names: string[]): IngredientRanking {
  return {
    candidates: names.map((name, i) => ({ name, score: 1 - i * 0.005 })),
    visibleRatio: 1, state: 'unlocked', clipped: false, margin: names.length > 1 ? 0.005 : null, accepted: true,
  }
}

function detailExtraction(overrides: Partial<DetailExtraction> = {}): DetailExtraction {
  return {
    nickname: { raw: 'すず', value: 'すず', status: 'ok', score: 0.9 },
    speciesHint: { raw: null, value: null, status: 'unread', score: null },
    level: { raw: '32', value: 32, status: 'ok', score: 0.9 },
    sp: { raw: '10', value: 10, status: 'ok', score: 0.9 },
    observedInventory: { raw: null, value: null, status: 'unread', score: null },
    nature: { raw: 'ずぶとい', value: 'ずぶとい', status: 'ok', score: 0.9 },
    mainSkill: { raw: null, value: null, status: 'unread', score: null },
    mainSkillLevel: { raw: null, value: null, status: 'unread', score: null },
    ingredients: [
      {
        name: { raw: null, value: null, status: 'needs-review', score: null },
        count: { raw: 'x2', value: 2, status: 'ok', score: 0.9 },
      },
      {
        name: { raw: null, value: null, status: 'needs-review', score: null },
        count: { raw: 'x1', value: 1, status: 'ok', score: 0.9 },
      },
      {
        name: { raw: null, value: null, status: 'needs-review', score: null },
        count: { raw: 'x4', value: 4, status: 'ok', score: 0.9 },
      },
    ],
    subskills: [
      { raw: null, value: null, status: 'unread', score: null },
      { raw: null, value: null, status: 'unread', score: null },
      { raw: null, value: null, status: 'unread', score: null },
      { raw: null, value: null, status: 'unread', score: null },
      { raw: null, value: null, status: 'unread', score: null },
    ],
    ...overrides,
  }
}

function wooperExtraction() {
  const extraction = detailExtraction({
    nickname: { raw: 'ウパー', value: 'ウパー', score: 0.99, status: 'ok' },
    mainSkill: { raw: 'げんきチャージS', value: 'げんきチャージS', score: 0.99, status: 'ok' },
  })
  extraction.ingredients.forEach((slot, i) => { slot.count.value = [2, 5, 7][i] })
  return extraction
}

function regularWooperExtraction() {
  const detail = wooperExtraction()
  detail.berry = { type: 'みず', candidate: { name: 'オレンのみ', type: 'みず', score: 0.99, variant: 'top40' } }
  return detail
}

function conflictingWooperExtraction() {
  const detail = regularWooperExtraction()
  detail.ingredients[0].image = ranked('リラックスカカオ')
  for (const slot of detail.ingredients.slice(1)) {
    slot.count = { raw: null, value: null, status: 'unread', score: null }
  }
  return detail
}

function detailResult(
  detail: DetailExtraction = detailExtraction(),
  features: RecognitionOutput['features'] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((vector) => ({ vector, bands: [null, null, null, null], visibleRatio: 1, state: 'unlocked', clipped: false })),
): RecognitionOutput {
  return {
    dictionaryError: null,
    backend: 'wasm',
    elapsedMs: 10,
    width: 1206,
    height: 2622,
    features,
    detail,
  }
}

async function seedIndividual(
  draft: Partial<ReturnType<typeof createEmptyDraft>> & { nickname?: string | null },
) {
  const repository = createIndexedDbRepository()
  return repository.createIndividual({
    ...createEmptyDraft(),
    ...draft,
    ingredients: draft.ingredients ?? createEmptyDraft().ingredients,
    subskills: draft.subskills ?? createEmptyDraft().subskills,
  })
}

describe('Import page', () => {
  beforeEach(async () => {
    recognizeScreenshot.mockReset()
    rememberIngredientFeatureMock.mockReset()
    const actual = await vi.importActual<typeof import('../ocr/featureStore.ts')>('../ocr/featureStore.ts')
    rememberIngredientFeatureMock.mockImplementation(actual.rememberIngredientFeature)
  })

  describe('evaluating consecutive individuals', () => {
    const screenshot = (name: string) => new File(['detail'], name, { type: 'image/png' })
    const next = () => screen.getByRole('button', { name: '保存せず次へ' })
    const add = () => screen.getByRole('button', { name: '手持ちに追加' })

    it('starts a fresh manual evaluation after skipping or adding, and only saves an explicit choice', async () => {
      const user = userEvent.setup()
      const repository = createIndexedDbRepository()
      renderImport(repository)
      await user.type(screen.getByLabelText('種族'), 'ピカチュウ{Enter}')
      await user.type(screen.getByLabelText('ニックネーム'), 'みおくり{Enter}')
      await user.click(screen.getByLabelText('まっしろミント使用済み'))
      expect(next()).toHaveClass('primary-button')
      expect(add()).toHaveClass('secondary-button')
      expect(screen.getByText(/博士に送る操作はゲーム内/)).toBeVisible()
      await user.click(next())
      expect(screen.getByRole('heading', { name: '個体を評価' })).toHaveFocus()
      expect(screen.getByLabelText('種族')).toHaveValue('')
      expect(screen.getByLabelText('ニックネーム')).toHaveValue('')
      expect(screen.getByLabelText('まっしろミント使用済み')).not.toBeChecked()
      expect(await repository.listIndividuals()).toEqual([])

      await user.type(screen.getByLabelText('ニックネーム'), 'のこす')
      await user.click(add())
      await user.click(await screen.findByRole('button', { name: '手入力で評価' }))
      expect(screen.getByLabelText('ニックネーム')).toHaveValue('')
      expect(await repository.listIndividuals()).toMatchObject([{ nickname: 'のこす', species: null }])
    })

    it('skips a linked scan even with invalid input, without updating the roster or learning corrections', async () => {
      const user = userEvent.setup()
      const repository = createIndexedDbRepository()
      const existing = await repository.createIndividual({ ...createEmptyDraft(), nickname: '手持ち' })
      recognizeScreenshot.mockResolvedValue(detailResult())
      renderImport(repository)
      await user.type(screen.getByLabelText('ニックネーム'), '手入力中')
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), screenshot('first.png'))
      await user.selectOptions(await screen.findByLabelText('保存方法'), 'link')
      await user.selectOptions(screen.getByLabelText('既存個体'), existing.id)
      await user.type(screen.getByLabelText('食材1'), 'とくせんリンゴ{Enter}')
      await user.click(screen.getByText('基本情報を編集'))
      await user.type(screen.getByLabelText('SP'), 'x')
      expect(screen.getByRole('button', { name: '変更を保存' })).toBeDisabled()
      await user.click(next())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText('読み取りの詳細')).not.toBeInTheDocument()
      expect(screen.getByLabelText('ニックネーム')).toHaveValue('')
      expect(screen.getByLabelText('貼り付けて読み取る')).toBeEnabled()
      expect(await repository.listIndividuals()).toEqual([existing])
      expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), screenshot('next.png'))
      expect(await screen.findByLabelText('保存方法')).toHaveValue('create')
      expect(screen.getByLabelText('SP')).toHaveValue('10')
      expect(screen.getByLabelText('食材1')).toHaveValue('')
    })

    it('reads the next screenshot only after a decision and advances only after a successful save', async () => {
      const user = userEvent.setup()
      const repository = createIndexedDbRepository()
      const create = vi.spyOn(repository, 'createIndividual').mockRejectedValueOnce(new Error('容量不足'))
      recognizeScreenshot.mockImplementation(async (file: File) => detailResult(detailExtraction({
        nickname: { value: file.name, raw: file.name, status: 'ok', score: 1 },
      })))
      renderImport(repository)
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), ['a.png', 'b.png', 'c.png'].map(screenshot))
      expect(await screen.findByLabelText('表示名')).toHaveValue('a.png')
      expect(recognizeScreenshot).toHaveBeenCalledOnce()
      await user.type(screen.getByLabelText('食材1'), 'とくせんリンゴ{Enter}')
      await user.click(next())
      expect(create).not.toHaveBeenCalled()
      expect(await screen.findByLabelText('表示名')).toHaveValue('b.png')
      expect(screen.getByLabelText('食材1')).toHaveValue('')
      expect(screen.getByText('2 / 3 枚目')).toBeVisible()
      await user.click(add())
      expect(await screen.findByRole('alert')).toHaveTextContent('容量不足')
      expect(screen.getByLabelText('表示名')).toHaveValue('b.png')
      expect(recognizeScreenshot).toHaveBeenCalledTimes(2)
      await user.click(add())
      await screen.findByDisplayValue('c.png')
      expect(screen.getByText('3 / 3 枚目')).toBeVisible()
      await user.click(next())
      expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeEnabled()
      expect(screen.getByRole('status')).toHaveTextContent('3枚の評価が完了しました。1件保存しました。')
      expect(await repository.listIndividuals()).toMatchObject([{ nickname: 'b.png' }])
      expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
    })

    it('allows skipping a failed read and stops the remaining batch on cancellation', async () => {
      const user = userEvent.setup()
      recognizeScreenshot.mockRejectedValueOnce(new Error('形式エラー')).mockImplementationOnce(() => new Promise(() => {}))
      renderImport()
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), ['a.png', 'b.png', 'c.png'].map(screenshot))
      await screen.findByText(/形式エラー/)
      await user.click(next())
      expect(screen.getByText('選択中: b.png')).toBeVisible()
      const { signal } = recognizeScreenshot.mock.calls[1][1]
      await user.click(screen.getByRole('button', { name: '連続評価を中止' }))
      expect(signal.aborted).toBe(true)
      expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeEnabled()
      expect(recognizeScreenshot).toHaveBeenCalledTimes(2)
    })
  })

  describe('screenshot sources', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    })

    it('reuses the worker within the import page and releases it when leaving', async () => {
      const user = userEvent.setup()
      const reset = vi.spyOn(engine, 'resetOcrEngine')
      recognizeScreenshot.mockResolvedValue(detailResult())
      renderImport()
      const input = screen.getByLabelText('PNG / JPEG を選ぶ')
      for (const name of ['first.png', 'next.png']) {
        await user.upload(input, new File(['detail'], name, { type: 'image/png' }))
        expect(await screen.findByText(`選択中: ${name}`)).toBeInTheDocument()
      }
      expect(reset).not.toHaveBeenCalled()
      await user.click(screen.getByRole('link', { name: '手持ち一覧に戻る' }))
      expect(reset).toHaveBeenCalledOnce()
    })

    it('discards a failed engine and aborts a pending retry on cancel', async () => {
      const user = userEvent.setup()
      const reset = vi.spyOn(engine, 'resetOcrEngine')
      const check = vi.spyOn(worker, 'checkForAppUpdate')
      recognizeScreenshot
        .mockRejectedValueOnce(new Error('初期化に失敗しました。'))
        .mockImplementationOnce(() => new Promise(() => {}))
      renderImport()
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['image'], 'test.png', { type: 'image/png' }))
      expect(await screen.findByText(/初期化に失敗しました。/)).toBeVisible()
      expect(check).not.toHaveBeenCalled()
      await user.click(await screen.findByRole('button', { name: '再試行' }))
      expect(screen.getByRole('status')).toHaveClass('status-running')
      expect(reset).toHaveBeenCalledOnce()
      const { signal } = recognizeScreenshot.mock.calls[1][1]
      expect(signal.aborted).toBe(false)
      await user.click(screen.getByRole('button', { name: '中止' }))
      expect(signal.aborted).toBe(true)
      expect(reset).toHaveBeenCalledTimes(2)
    })

    it('offers an offline retry of the same file without suggesting an update', async () => {
      const user = userEvent.setup()
      const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      const check = vi.spyOn(worker, 'checkForAppUpdate')
      recognizeScreenshot.mockRejectedValueOnce(new engine.OcrModuleLoadError(new TypeError('offline')))
        .mockResolvedValueOnce(detailResult())
      renderImport()
      const file = new File(['detail'], 'test.png', { type: 'image/png' })
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), file)
      const message = await screen.findByText(/インターネットに接続して「再試行」/)
      expect(message).not.toHaveTextContent(/更新|再読み込み/)
      expect(check).not.toHaveBeenCalled()
      online.mockReturnValue(true)
      await user.click(screen.getByRole('button', { name: '再試行' }))
      expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
      expect(recognizeScreenshot.mock.calls[1][0]).toBe(file)
    })

    it('checks for an update and gives batch-specific recovery steps without discarding the queue', async () => {
      const user = userEvent.setup()
      const check = vi.spyOn(worker, 'checkForAppUpdate').mockResolvedValue()
      recognizeScreenshot.mockRejectedValueOnce(new engine.OcrModuleLoadError(new TypeError('missing')))
        .mockResolvedValue(detailResult())
      renderImport()
      const files = ['first.png', 'second.png'].map(name => new File(['detail'], name, { type: 'image/png' }))
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), files)
      const message = await screen.findByText(/「連続評価を中止」.*「更新あり」/)
      expect(message).not.toHaveTextContent('キャンセル')
      expect(check).toHaveBeenCalledOnce()
      await user.click(screen.getByRole('button', { name: '再試行' }))
      expect(await screen.findByText('1 / 2 枚目')).toBeVisible()
      await user.click(await screen.findByRole('button', { name: '保存せず次へ' }))
      expect(await screen.findByText('2 / 2 枚目')).toBeVisible()
      expect(recognizeScreenshot.mock.calls[1][0]).toBe(files[0])
      expect(recognizeScreenshot.mock.calls[2][0]).toBe(files[1])
    })

    it('shows Android update steps on demand when the app is missing from the share sheet', async () => {
      const user = userEvent.setup()
      renderImport()
      await user.click(screen.getByText('Android の共有・iPhone の貼り付け方法'))
      expect(screen.getByText(/共有の受け取りを確認しました/)).toBeVisible()
      expect(screen.getByText(/405 エラーが出たら再共有せず/)).toBeVisible()
      const address = screen.getByText('chrome://webapks')
      expect(address).not.toBeVisible()
      await user.click(screen.getByText('共有先に表示されないときの更新方法'))
      expect(screen.getByText(/Wi-Fi に接続して充電/)).toBeVisible()
      expect(address).toBeVisible()
      expect(screen.getByText(/「Update」を押します/)).toBeVisible()
      expect(screen.getByText(/ショートカットだけ/)).toBeVisible()
      expect(recognizeScreenshot).not.toHaveBeenCalled()
    })

    it('explains both flows and reads only the image on a paste tap, with review before save', async () => {
      const user = userEvent.setup()
      const getType = vi.fn().mockResolvedValue(new Blob(['image'], { type: 'image/png' }))
      const read = vi.spyOn(navigator.clipboard, 'read').mockResolvedValue([
        { types: ['text/plain', 'image/png'], getType, presentationStyle: 'unspecified' },
      ])
      const repository = createIndexedDbRepository()
      recognizeScreenshot.mockResolvedValue(detailResult())
      renderImport(repository)
      const guide = screen.getByText('Android の共有・iPhone の貼り付け方法')
      await user.click(guide)
      expect(screen.getByText(/「共有」で「ポケスリパーティービルダー」/)).toBeVisible()
      expect(screen.getByText(/コピーして削除/)).toBeVisible()
      expect(screen.getByText(/「写真をコピー」/)).toBeVisible()
      expect(read).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: '貼り付けて読み取る' }))
      expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
      expect(read).toHaveBeenCalledTimes(1)
      expect(getType).toHaveBeenCalledExactlyOnceWith('image/png')
      expect(recognizeScreenshot.mock.calls[0][0]).toMatchObject({ type: 'image/png', size: 5 })
      expect(await repository.listIndividuals()).toHaveLength(0)
      await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
      await screen.findByText('個体を保存しました。')
      expect(await repository.listIndividuals()).toHaveLength(1)
    })

    it('keeps manual input and file selection available after denial or a text-only paste', async () => {
      const user = userEvent.setup()
      vi.spyOn(navigator.clipboard, 'read')
        .mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'))
        .mockResolvedValueOnce([{ types: ['text/plain'], getType: vi.fn(), presentationStyle: 'unspecified' }])
      renderImport()
      await user.type(screen.getByLabelText('ニックネーム'), '手入力中')
      const paste = screen.getByRole('button', { name: '貼り付けて読み取る' })
      await user.click(paste)
      expect(await screen.findByRole('alert')).toHaveTextContent('ペーストを許可')
      await user.click(paste)
      expect(await screen.findByRole('alert')).toHaveTextContent('1枚コピー')
      expect(screen.getByLabelText('ニックネーム')).toHaveValue('手入力中')
      expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeEnabled()
      expect(recognizeScreenshot).not.toHaveBeenCalled()
    })

    it('takes the shared image once on startup and removes the one-time key from the URL', async () => {
      const file = new File(['shared'], 'demo.jpg', { type: 'image/jpeg' })
      const take = vi.fn()
      vi.stubGlobal('MessageChannel', class {
        port1 = { onmessage: (_event: { data: File }) => {}, close: vi.fn() }
        port2 = { postMessage: (data: File) => this.port1.onmessage({ data }) }
      })
      const controller = {
        postMessage(data: { type: string, id: string }, ports: MessagePort[]) {
          if (data.type === 'TAKE_SCREENSHOT') {
            take(data.id)
            ports[0].postMessage(file)
          }
        },
      }
      vi.stubGlobal('navigator', { serviceWorker: Object.assign(new EventTarget(), { controller }) })
      recognizeScreenshot.mockResolvedValue(detailResult())
      const repository = createIndexedDbRepository()
      function Location() {
        const { pathname, hash } = useLocation()
        return <span>{pathname + hash}</span>
      }
      render(
        <StrictMode>
          <MemoryRouter initialEntries={['/roster/add#share=one']}>
            <App repository={repository} />
            <Location />
          </MemoryRouter>
        </StrictMode>,
      )
      expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
      expect(await screen.findByText('/roster/add')).toBeVisible()
      expect(take).toHaveBeenCalledExactlyOnceWith('one')
      expect(recognizeScreenshot).toHaveBeenCalledExactlyOnceWith(file, expect.anything())
      expect(await repository.listIndividuals()).toHaveLength(0)
    })

    it.each(['expired', 'invalid'])('offers local file selection after an %s share', async (id) => {
      render(<MemoryRouter initialEntries={[`/roster/add#share=${id}`]}><App /></MemoryRouter>)
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('スクショを選ぶ')
      expect(alert).not.toHaveTextContent('共有してください')
      expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeEnabled()
      expect(recognizeScreenshot).not.toHaveBeenCalled()
    })
  })

  it('rates a scan before saving, applies corrections with the selected mode and keeps the saved result', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const detail = detailExtraction({ nature: { raw: 'まじめ', value: 'まじめ', status: 'ok', score: 1 } })
    detail.subskills[0] = { raw: 'きのみの数S', value: 'きのみの数S', status: 'ok', score: 1 }
    detail.subskills[1] = { raw: 'おてつだいボーナス', value: 'おてつだいボーナス', status: 'ok', score: 1 }
    detail.subskills[3] = { raw: 'おてつだいスピードS', value: 'おてつだいスピードS', status: 'ok', score: 1 }
    detail.subskills[4] = { raw: '最大所持数アップM', value: '最大所持数アップM', status: 'ok', score: 1 }
    recognizeScreenshot.mockResolvedValue(detailResult(detail))
    render(
      <MemoryRouter initialEntries={['/roster']}>
        <App repository={repository} evaluationSettings={{
          ...DEFAULT_EVALUATION_SETTINGS, rankMode: 'complete',
        }} />
      </MemoryRouter>,
    )
    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'test.png', { type: 'image/png' }))
    const preview = await screen.findByRole('region', { name: '評価結果' })
    expect(within(preview).getByText('完成 判定保留')).toBeVisible()
    expect(preview).toHaveTextContent('サブスキルLv50の名前')
    await user.click(screen.getByText('基本情報を編集'))
    await user.type(screen.getByLabelText('種族'), 'ピカチュウ{Enter}')
    await user.type(screen.getByLabelText('Lv.50'), 'おてつだいスピードM{Enter}')
    expect(within(preview).getByText('完成 SSS 13点')).toBeVisible()
    await user.type(screen.getByLabelText('性格'), 'ゆうかん{Enter}')
    expect(within(preview).getByText('完成 SSS 15点')).toBeVisible()
    const breakdown = within(preview).getByRole('region', { name: '役割別の評価' })
    expect(breakdown).not.toBeVisible()
    await user.click(within(preview).getByText('評価結果'))
    expect(breakdown).toBeVisible()
    expect(await repository.listIndividuals()).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    const saved = await screen.findByRole('region', { name: '保存した個体の評価' })
    expect(within(saved).getByText('完成 SSS 15点')).toBeVisible()
    expect(saved).not.toHaveTextContent('段階差')
    await user.click(within(saved).getByText('評価の詳細'))
    expect(within(saved).getByText('14.7点・SSS')).toBeVisible()
    await user.click(screen.getByRole('link', { name: '手持ちに戻る' }))
    expect(await screen.findByText('すず')).toBeVisible()
  })

  it('keeps the same ABB points in the preview, saved detail and roster with a manual target', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const read = <T,>(value: T) => ({ raw: String(value), value, status: 'ok' as const, score: 1 })
    const detail = detailExtraction({
      level: read(13),
      nature: read('さみしがり'),
      ingredients: [
        { name: read('ワカクサ大豆'), count: read(2) },
        { name: read('ふといながねぎ'), count: read(2) },
        { name: read('ふといながねぎ'), count: read(4) },
      ],
      subskills: [
        read('おてつだいボーナス'), read('スキルレベルアップS'), read('食材確率アップS'),
        read('食材確率アップM'), read('スキル確率アップS'),
      ],
    })
    recognizeScreenshot.mockResolvedValue(detailResult(detail))
    render(
      <MemoryRouter initialEntries={['/roster/add']}>
        <App repository={repository} evaluationSettings={{
          ...DEFAULT_EVALUATION_SETTINGS, targetIngredient: 'ワカクサ大豆',
        }} />
      </MemoryRouter>,
    )
    await user.upload(await screen.findByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'test.png', { type: 'image/png' }))
    const preview = await screen.findByRole('region', { name: '評価結果' })
    await user.click(screen.getByText('基本情報を編集'))
    await user.type(screen.getByLabelText('種族'), 'クワッス{Enter}')
    async function checkBreakdown(region: HTMLElement) {
      await user.click(within(region).getByText('評価の前提と点数の内訳'))
      expect(within(region).getByText('食材構成 ABB（+3.5点）')).toBeVisible()
      expect(region).toHaveTextContent('実用12.7点・SS')
      expect(region).toHaveTextContent('完成13.5点・SSS')
      expect(region).toHaveTextContent('ワカクサ大豆（一致）')
      expect(region).not.toHaveTextContent('上限')
    }
    await user.click(within(preview).getByText('評価結果'))
    await checkBreakdown(preview)
    const level = screen.getByLabelText('Lv')
    await user.clear(level)
    expect(within(preview).getByText(/現在Lvが未入力のため/)).toBeVisible()
    expect(preview).toHaveTextContent('実用12.7点・SS')
    await user.type(level, '70{Enter}')
    expect(preview).toHaveTextContent('実用13.5点・SSS')
    expect(within(preview).queryByText(/現在Lvが未入力のため/)).not.toBeInTheDocument()
    await user.clear(level)
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    const saved = await screen.findByRole('region', { name: '保存した個体の評価' })
    expect((await repository.listIndividuals())[0].level).toBeNull()
    await user.click(within(saved).getByText('評価の詳細'))
    await checkBreakdown(saved)
    await user.click(screen.getByRole('link', { name: '手持ちに戻る' }))
    const button = await screen.findByRole('button', { name: 'すずの評価の詳細' })
    expect(button).toHaveTextContent('SSS 13.5点')
    expect(button).toHaveTextContent('現在Lv未入力')
    await user.click(button)
    await checkBreakdown(screen.getByRole('region', { name: 'すずの役割ランク' }))
  })

  it('retains unfinished manual input on cancel and never rates an invalid number', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(detailResult())
    renderImport()
    await user.type(screen.getByLabelText('ニックネーム'), '手入力中')
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'test.png', { type: 'image/png' }))
    await screen.findByLabelText('表示名')
    await user.click(screen.getByText('基本情報を編集'))
    await user.type(screen.getByLabelText('SP'), 'x')
    expect(screen.getByText('数値として読めない入力があります。')).toBeVisible()
    expect(screen.queryByRole('region', { name: '評価結果' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(screen.getByLabelText('ニックネーム')).toHaveValue('手入力中')
  })

  it('puts the rating before the profile and editable fields in a scan review', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(detailResult(regularWooperExtraction()))
    renderImport()
    expect(screen.getByLabelText('SP')).toBeVisible()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const edit = await screen.findByText('基本情報を編集')
    const profile = edit.closest('summary')!
    expect(profile).toHaveTextContent('ウパー')
    expect(profile).toHaveTextContent('Lv.32')
    expect(profile).toHaveTextContent('みず / 食材')
    expect(profile).toHaveTextContent('げんきチャージS')
    const otherFields = [
      'SP', 'タイプ', '得意', 'Lv', '表示名', '種族', 'フォルム', 'きのみの表示個数',
      '最大所持数（表示値）', 'メインスキル', 'メインスキルLv',
    ].map((label) => screen.getByLabelText(label))
    for (const item of otherFields) expect(item).not.toBeVisible()
    const primaryFields = [
      'Lv.10', 'Lv.25', 'Lv.50', 'Lv.70', 'Lv.80',
      '食材1', '食材1の個数', '食材2', '食材2の個数', '食材3', '食材3の個数', '性格',
    ].map((label) => screen.getByLabelText(label))
    for (const item of primaryFields) expect(item).toBeVisible()
    const rating = screen.getByRole('region', { name: '評価結果' })
    expect(rating).toHaveTextContent('判定保留')
    expect(rating).not.toHaveTextContent('段階差')
    const order = [rating, profile, ...primaryFields, screen.getByLabelText('保存方法')]
    for (let i = 1; i < order.length; i++) expect(order[i - 1]).toAppearBefore(order[i])

    await user.click(edit)
    for (const item of otherFields) expect(item).toBeVisible()
    await user.type(screen.getByLabelText('表示名'), 'さん')
    await user.clear(screen.getByLabelText('種族'))
    await user.type(screen.getByLabelText('種族'), 'ウパー{Enter}')
    await user.click(edit)
    expect(profile).toHaveTextContent('ウパーさん / ウパー')
    expect(screen.getByLabelText('表示名')).not.toBeVisible()
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const savedRating = screen.getByRole('region', { name: '保存した個体の評価' })
    expect(savedRating).toHaveTextContent('判定保留')
    expect(savedRating).not.toHaveTextContent('段階差')
    const [saved] = await createIndexedDbRepository().listIndividuals()
    expect(saved).toMatchObject({ nickname: 'ウパーさん', species: 'ウパー', level: 32, mainSkill: 'げんきチャージS' })
  })

  it.each([
    ['complete', '完成 SS 9点', '実用 A（2段階差）'],
    ['practical', '実用 A 7.8点', '完成 SS（2段階差）'],
  ] as const)('shows the same large rank gap before and after saving a scan in %s mode', async (rankMode, score, badge) => {
    const user = userEvent.setup()
    const read = (value: string) => ({ raw: value, value, status: 'ok' as const, score: 1 })
    const detail = detailExtraction({
      level: { raw: null, value: null, status: 'unread', score: null },
      nickname: read('ピカチュウ'), nature: read('まじめ'),
      subskills: [
        read('おてつだいボーナス'), read('睡眠EXPボーナス'), read('最大所持数アップS'),
        read('きのみの数S'), read('最大所持数アップL'),
      ],
    })
    recognizeScreenshot.mockResolvedValue(detailResult(detail))
    render(
      <MemoryRouter initialEntries={['/roster/add']}>
        <App evaluationSettings={{ ...DEFAULT_EVALUATION_SETTINGS, rankMode }} />
      </MemoryRouter>,
    )
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'scan.png', { type: 'image/png' }))
    const preview = await screen.findByRole('region', { name: '評価結果' })
    await user.click(screen.getByText('基本情報を編集'))
    await user.type(screen.getByLabelText('種族'), 'ピカチュウ{Enter}')
    expect(within(preview).getByText(score)).toBeVisible()
    expect(within(preview).getByText(badge)).toBeVisible()
    expect(within(preview).getByText('評価の前提と点数の内訳')).not.toBeVisible()
    await user.click(within(preview).getByRole('link', { name: '同じ育成先の手持ちと比較' }))
    const comparison = await screen.findByRole('region', { name: '育成先で比較' })
    expect(within(comparison).getByText(badge)).toBeVisible()
    await user.click(within(comparison).getByRole('link', { name: '取り込みに戻る' }))

    // 同じ構成でもLv.70できのみの数Sが満額になり、両方ともSSになる。
    await user.type(screen.getByLabelText('Lv'), '70{Enter}')
    expect(preview).not.toHaveTextContent('段階差')
    await user.clear(screen.getByLabelText('Lv'))
    expect(within(preview).getByText(badge)).toBeVisible()
    await user.clear(screen.getByLabelText('性格'))
    expect(preview).toHaveTextContent('判定保留')
    expect(preview).not.toHaveTextContent('段階差')
    await user.type(screen.getByLabelText('性格'), 'まじめ{Enter}')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    const saved = await screen.findByRole('region', { name: '保存した個体の評価' })
    expect(within(saved).getByText(score)).toBeVisible()
    expect(within(saved).getByText(badge)).toBeVisible()
    expect(within(saved).getByText('評価の前提と点数の内訳')).not.toBeVisible()
  })

  it('updates the ingredient pattern in the heading as the user corrects a scan', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(detailResult(regularWooperExtraction()))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const heading = await screen.findByRole('heading', { name: /食材の構成/ })
    expect(within(heading).getByText('AAA')).toBeVisible()
    await user.click(screen.getByText('基本情報を編集'))
    await user.click(screen.getByRole('link', { name: '種族の候補を確認' }))
    await user.click(screen.getByRole('button', { name: 'ウパー（通常）を選択中' }))

    const third = screen.getByLabelText('食材3')
    await user.clear(third)
    expect(heading).toHaveTextContent('AA?')
    await user.type(third, 'ほっこりポテト{Enter}')
    expect(heading).toHaveTextContent('AAB')
    await user.clear(screen.getByLabelText('食材2の個数'))
    await user.type(screen.getByLabelText('食材2の個数'), '6{Enter}')
    expect(screen.getByLabelText('食材2')).toHaveValue('ほっこりポテト')
    expect(heading).toHaveTextContent('ABB')
    await user.clear(third)
    await user.type(third, 'マメミート{Enter}')
    expect(heading).toHaveTextContent('ABC')
    expect(recognizeScreenshot).toHaveBeenCalledOnce()
  })

  it('puts collapsed recognition details below the actions', async () => {
    const user = userEvent.setup()
    const detail = regularWooperExtraction()
    detail.berryCount = { raw: '×1', value: 1, status: 'ok', score: 1 }
    recognizeScreenshot.mockResolvedValue(detailResult(detail))
    renderImport()
    expect(screen.queryByText('読み取りの詳細')).not.toBeInTheDocument()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    await screen.findByLabelText('表示名')
    const save = screen.getByRole('button', { name: '手持ちに追加' })
    const summary = screen.getByText('読み取りの詳細')
    expect(screen.getByLabelText('保存方法')).toAppearBefore(save)
    expect(save).toAppearBefore(summary)
    expect(screen.getByRole('button', { name: 'キャンセル' })).toAppearBefore(summary)
    const diagnostics = [
      screen.getByText('選択中: detail.png'),
      screen.getByText(/1206×2622 .*wasm.*10 ms/),
      screen.getByText(/表示名の読取原文/),
      screen.getByText(/きのみの個数の読取原文/),
      screen.getByText(/メインスキルの読取原文/),
      screen.getByText(/読み取り時に要確認の項目/),
      screen.getByLabelText('おやすみリボンの累計加算'),
      screen.getByText('種族・すがたの候補（推定）'),
      screen.getByText('食材3', { selector: 'strong' }),
    ]
    for (const item of diagnostics) {
      expect(summary).toAppearBefore(item)
      expect(item).not.toBeVisible()
    }
    await user.click(summary)
    for (const item of diagnostics) expect(item).toBeVisible()
    await user.click(summary)
    await user.click(screen.getByRole('link', { name: '食材の候補を確認' }))
    const candidates = screen.getByText(/ウパーのLv.60候補/)
    expect(candidates).not.toBeVisible()
    await user.click(screen.getByText('食材3', { selector: 'strong' }))
    expect(candidates).toBeVisible()
    await user.click(summary)
    await user.click(screen.getByText('基本情報を編集'))
    await user.click(screen.getByRole('link', { name: '種族の候補を確認' }))
    expect(screen.getByRole('button', { name: 'ウパー（パルデア）を選択' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(summary).not.toBeInTheDocument()
  })

  it('keeps unknown OCR readings for review and saves only the selected corrections', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const extraction = detailExtraction({
      nature: { raw: '誤読', value: '誤読', status: 'needs-review', score: 0.6 },
      mainSkill: { raw: '未判定', value: '未判定', status: 'needs-review', score: 0.6 },
    })
    extraction.subskills[0] = { raw: '候補外', value: '候補外', status: 'needs-review', score: 0.6 }
    extraction.ingredients.forEach((slot) => { slot.count.value = null })
    extraction.ingredients[0].image = ranked('古い端末辞書の値')
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport(repository)
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByText(/性格の読取「誤読」/)).toBeInTheDocument()
    expect(screen.getByText(/メインスキルの読取原文は「未判定」/)).toBeInTheDocument()
    expect(screen.getByText(/サブスキルの読取「候補外」/)).toBeInTheDocument()
    for (const label of ['性格', 'メインスキル', 'Lv.10', '食材1']) {
      expect(screen.getByRole('combobox', { name: label })).toHaveValue('')
    }
    await user.type(screen.getByLabelText('性格'), 'ズブ')
    await user.click(screen.getByRole('option', { name: 'ずぶとい' }))
    await user.type(screen.getByLabelText('食材1'), 'かかお')
    expect(screen.getByLabelText('種族')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await repository.listIndividuals()
    expect(saved).toMatchObject({ nature: 'ずぶとい', mainSkill: null, species: null })
    expect(saved.subskills[0].name).toBeNull()
    expect(saved.ingredients[0].name).toBeNull()
    expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
  })

  it('estimates unread berries from the current form and skills without using the estimate to rank species', async () => {
    const user = userEvent.setup()
    const detail = regularWooperExtraction()
    detail.level = { raw: '9', value: 9, status: 'ok', score: 1 }
    detail.subskills[0] = { raw: 'きのみの数S', value: 'きのみの数S', status: 'ok', score: 1 }
    recognizeScreenshot.mockResolvedValue(detailResult(detail))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const count = await screen.findByLabelText('きのみの表示個数')
    expect(count).toHaveValue('1')
    expect(screen.getByText(/きのみを1個と推定/)).not.toBeVisible()
    await user.click(screen.getByText('基本情報を編集'))
    expect(screen.getByText(/きのみを1個と推定/)).toBeVisible()
    expect(screen.queryByText(/得意ときのみ個数が一致/)).not.toBeInTheDocument()
    await user.clear(screen.getByLabelText('種族'))
    expect(count).toHaveValue('')
    expect(screen.getByText(/種族か得意を選んでください/)).toBeVisible()
    await user.type(screen.getByLabelText('種族'), 'ピカチュウ{Enter}')
    expect(count).toHaveValue('2')
    await user.type(screen.getByLabelText('Lv'), '10{Enter}')
    expect(count).toHaveValue('3')
    await user.type(screen.getByLabelText('フォルム'), 'ホリデー{Enter}')
    expect(count).toHaveValue('2')
    await user.clear(screen.getByLabelText('Lv.10'))
    expect(count).toHaveValue('')
    expect(screen.getByText(/Lvとサブスキルを確認してください/)).toBeVisible()
    await user.type(screen.getByLabelText('Lv.10'), 'おてつだいボーナス{Enter}')
    expect(count).toHaveValue('1')
    await user.type(screen.getByLabelText('得意'), 'オール{Enter}')
    expect(count).toHaveValue('2')
    await user.type(count, '3{Enter}')
    await user.type(screen.getByLabelText('得意'), 'スキル{Enter}')
    expect(count).toHaveValue('3')
    expect(screen.queryByText('推定 ×')).not.toBeInTheDocument()
    await user.clear(count)
    await user.type(screen.getByLabelText('得意'), '食材{Enter}')
    expect(count).toHaveValue('')
    expect(screen.queryByText(/きのみを.*個と推定/)).not.toBeInTheDocument()
  })

  it('keeps an observed berry count and only estimates an untrusted reading on a new import', async () => {
    const user = userEvent.setup()
    const detail = regularWooperExtraction()
    detail.level = { raw: '8', value: 8, status: 'ok', score: 1 }
    detail.berryCount = { raw: '×2', value: 2, status: 'ok', score: 1 }
    recognizeScreenshot.mockResolvedValueOnce(detailResult(detail)).mockResolvedValueOnce(detailResult({
      ...detail, berryCount: { raw: '×2', value: 2, status: 'needs-review', score: 0.4 },
    }))
    renderImport()
    const upload = (label: string) => user.upload(screen.getByLabelText(label),
      new File(['test'], 'detail.png', { type: 'image/png' }))
    await upload('PNG / JPEG を選ぶ')
    await user.click(await screen.findByText('基本情報を編集'))
    await user.type(screen.getByLabelText('得意'), '食材{Enter}')
    expect(screen.getByLabelText('きのみの表示個数')).toHaveValue('2')
    expect(screen.queryByText('推定 ×')).not.toBeInTheDocument()
    await upload('画像を変更')
    await user.click(await screen.findByText('基本情報を編集'))
    expect(screen.getByLabelText('きのみの表示個数')).toHaveValue('1')
    expect(screen.getByText('推定 ×')).toBeVisible()
    expect(screen.getByText(/きのみの個数の読取原文.*×2/)).toBeInTheDocument()
  })

  it('shows both conflicting forms and recomputes on type and initial food corrections', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(detailResult(conflictingWooperExtraction()))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const warning = /タイプ「みず」と初期食材「リラックスカカオ」.*自動入力を保留/
    expect(await screen.findByText(warning)).toBeVisible()
    const species = screen.getByLabelText('種族')
    expect(species).toHaveValue('')
    expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
    expect(screen.getByLabelText('食材1')).toHaveValue('')
    await user.click(screen.getByRole('link', { name: '種族の候補を確認' }))
    expect(screen.getByRole('button', { name: 'ウパー（パルデア）を選択' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'ウパー（通常）を選択' })).toBeVisible()
    expect(screen.getByText('タイプ どく 初期食材 リラックスカカオ')).toBeVisible()
    expect(screen.getByText('タイプ みず 初期食材 あじわいキノコ')).toBeVisible()

    await user.click(screen.getByText('基本情報を編集'))
    await user.type(screen.getByLabelText('タイプ'), 'どく{Enter}')
    expect(screen.queryByText(warning)).not.toBeInTheDocument()
    expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
    await user.click(screen.getByRole('button', { name: 'タイプの推定に戻す' }))
    expect(species).toHaveValue('')
    expect(screen.getByText(warning)).toBeVisible()
    await user.type(screen.getByLabelText('食材1'), 'あじわいキノコ{Enter}')
    expect(species).toHaveValue('ウパー')
    expect(screen.getByLabelText('フォルム')).toHaveValue('')
    expect(screen.queryByText(warning)).not.toBeInTheDocument()
  })

  it('respects a link, a manual choice and an explicit hold across conflicting evidence', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({ species: 'イーブイ' })
    recognizeScreenshot.mockResolvedValue(detailResult(conflictingWooperExtraction()))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const mode = await screen.findByLabelText('保存方法')
    const species = screen.getByLabelText('種族')
    await user.selectOptions(mode, 'link')
    await user.selectOptions(screen.getByLabelText('既存個体'), existing.id)
    expect(screen.queryByText(/種族の自動入力を保留/)).not.toBeInTheDocument()
    const type = screen.getByLabelText('タイプ')
    await user.clear(type)
    await user.type(type, 'どく{Enter}')
    expect(species).toHaveValue('イーブイ')
    await user.selectOptions(mode, 'create')
    await user.click(screen.getByRole('button', { name: 'タイプの推定に戻す' }))
    expect(species).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'ウパー（通常）を選択' }))
    expect(screen.queryByText(/種族の自動入力を保留/)).not.toBeInTheDocument()
    await user.clear(type)
    await user.type(type, 'どく{Enter}')
    expect(screen.getByLabelText('フォルム')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    await user.click(screen.getByRole('button', { name: 'タイプの推定に戻す' }))
    await user.type(screen.getByLabelText('食材1'), 'あじわいキノコ{Enter}')
    expect(species).toHaveValue('')
    expect(screen.queryByText(/種族の自動入力を保留/)).not.toBeInTheDocument()
  })

  it('ranks forms from a berry, and honors manual overrides, release and explicit holds', async () => {
    const user = userEvent.setup()
    const detail = wooperExtraction()
    detail.berry = { type: 'どく', candidate: { name: 'カゴのみ', type: 'どく', score: 0.947, variant: 'top40' } }
    detail.berryCount = { raw: '×2', value: 2, status: 'ok', score: 1 }
    recognizeScreenshot.mockResolvedValue(detailResult(detail))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('フォルム')).toHaveValue('パルデア')
    expect(screen.getByText(/カゴのみ.*0.947/)).toBeInTheDocument()
    expect(screen.getByText(/得意の推定 食材・オール/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'きのみのタイプ推定を解除' }))
    expect(screen.getByLabelText('種族')).toHaveValue('')
    expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'きのみのタイプ推定を使う' }))
    await user.clear(screen.getByLabelText('タイプ'))
    await user.type(screen.getByLabelText('タイプ'), 'みず{Enter}')
    expect(screen.getByLabelText('フォルム')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'タイプの推定に戻す' }))
    expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    await user.type(screen.getByLabelText('Lv.10'), 'きのみの数S{Enter}')
    expect(screen.getByText(/得意の推定 食材.*解放済み.*補正後 1個/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Lv'))
    await user.type(screen.getByLabelText('Lv'), '9{Enter}')
    expect(screen.getByText(/得意の推定 オール/)).toBeInTheDocument()
    await user.clear(screen.getAllByLabelText('個数')[0])
    expect(screen.getByText(/得意の推定 きのみ・オール/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('得意'), 'スキル{Enter}')
    await user.clear(screen.getByLabelText('きのみの表示個数'))
    expect(screen.getByLabelText('得意')).toHaveValue('スキル')
    await user.click(screen.getByRole('button', { name: '得意の推定に戻す' }))
    expect(screen.getByText(/得意の推定 保留/)).toBeInTheDocument()
    expect(screen.getByLabelText('種族')).toHaveValue('')
    expect(screen.getByLabelText('表示名')).toHaveValue('ウパー')
  })

  it('does not fill or save a species, type or specialty from berry estimates alone', async () => {
    const user = userEvent.setup()
    const detail = detailExtraction({ berry: { type: 'みず' },
      berryCount: { raw: '×1', value: 1, status: 'ok', score: 1 } })
    detail.ingredients.forEach((item) => { item.count = { raw: null, value: null, status: 'unread', score: null } })
    detail.ingredients[0].count = { raw: '×2', value: 2, status: 'needs-review', score: 0.4 }
    recognizeScreenshot.mockResolvedValue(detailResult(detail))
    const repository = createIndexedDbRepository()
    renderImport(repository)
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('')
    expect(screen.getByText(/得意の推定 食材・スキル/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    expect((await repository.listIndividuals())[0]).toMatchObject({ nickname: 'すず', type: null, specialty: null, species: null })
  })

  it('opens detail review directly and discards the result on cancel', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(detailResult())
    const repository = createIndexedDbRepository()
    renderImport(repository)

    const file = new File(['synthetic'], 'detail.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), file)

    expect(await screen.findByLabelText('表示名')).toHaveValue('すず')
    expect(screen.getByLabelText('Lv')).toHaveValue('32')
    expect(screen.queryByLabelText('編成名')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(await screen.findByText('取り込みをキャンセルしました。保存データは変更していません。')).toBeInTheDocument()
    expect(await repository.listIndividuals()).toHaveLength(0)
    expect(await repository.listParties()).toHaveLength(0)
  })

  describe('inline OCR suggestions', () => {
    async function scan(detail: DetailExtraction) {
      const user = userEvent.setup()
      recognizeScreenshot.mockResolvedValue(detailResult(detail))
      renderImport()
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
      await screen.findByText('基本情報を編集')
      return user
    }

    it('offers a single species even with the profile collapsed, and undoes only that choice', async () => {
      const detail = detailExtraction({ nickname: { raw: 'フシギダネ', value: 'フシギダネ', status: 'ok', score: 1 } })
      detail.ingredients.forEach((slot) => { slot.count.value = null })
      const user = await scan(detail)
      const species = screen.getByLabelText('種族')
      const offer = { name: '種族に第一候補「フシギダネ」を使う' }
      expect(species).toBeVisible()
      expect(species).toHaveValue('')
      expect(screen.getByLabelText('表示名')).not.toBeVisible()
      expect(screen.getByRole('button', offer)).toBeVisible()
      await user.click(screen.getByRole('button', offer))
      expect(species).toHaveValue('フシギダネ')
      expect(screen.getByLabelText('食材1')).toHaveValue('あまいミツ')
      await user.type(screen.getByLabelText('性格'), 'まじめ{Enter}')
      await user.click(screen.getByRole('button', { name: '種族を元に戻す' }))
      expect(species).toHaveValue('')
      expect(screen.getByLabelText('食材1')).toHaveValue('')
      expect(screen.getByLabelText('性格')).toHaveValue('まじめ')
      await user.click(screen.getByRole('button', offer))
      await user.clear(species)
      expect(screen.queryByRole('button', offer)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '種族を元に戻す' })).not.toBeInTheDocument()
    })

    it.each([
      { nickname: 'ウパー', clipped: false },
      { nickname: 'すず', clipped: false },
      { nickname: 'すず', clipped: true },
    ])('preserves autofills after a conflicting choice for $nickname (clipped=$clipped)', async ({ nickname, clipped }) => {
      const detail = detailExtraction({
        nickname: { raw: nickname, value: nickname, status: 'ok', score: 1 },
        berry: { type: 'どく' },
      })
      const [first, second, third] = detail.ingredients
      first.image = ranked('リラックスカカオ')
      second.count = { raw: null, value: null, status: 'unread', score: null }
      second.image = { ...ranked('あまいミツ'), state: 'locked', accepted: false }
      // パルデアのLv.60枠は7個なら2種類、9個ならポテトだけ。
      const last = clipped ? { name: 'ほっこりポテト', count: 9 } : { name: 'めざましコーヒー', count: 7 }
      third.count = { raw: `×${last.count}`, value: last.count, status: 'ok', score: 1 }
      third.image = { ...ranked(last.name), clipped, accepted: !clipped }
      const user = await scan(detail)
      const hasSpecies = nickname === 'ウパー'
      function expectAutofills() {
        expect(screen.getByLabelText('種族')).toHaveValue(hasSpecies ? 'ウパー' : '')
        if (hasSpecies) {
          expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
          expect(screen.getByLabelText('タイプ')).toHaveValue('どく')
          expect(screen.getByLabelText('得意')).toHaveValue('食材')
          expect(screen.getByLabelText('メインスキル')).toHaveValue('げんきチャージS')
        }
        expect(screen.getByLabelText('食材1')).toHaveValue('リラックスカカオ')
        expect(screen.getByLabelText('食材3')).toHaveValue(last.name)
      }
      expectAutofills()
      const offer = { name: 'Lv.30の食材に第一候補「あまいミツ」を使う' }
      await user.click(screen.getByRole('button', offer))
      expect(screen.getByLabelText('食材2')).toHaveValue('あまいミツ')
      expectAutofills()
      if (hasSpecies) expect(screen.getByText(/自動入力した「ウパー（パルデア）」を残しています/)).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Lv.30の食材を元に戻す' }))
      expect(screen.getByLabelText('食材2')).toHaveValue('')
      expect(screen.queryByText(/自動入力した「ウパー（パルデア）」を残しています/)).not.toBeInTheDocument()
      expectAutofills()
      await user.click(screen.getByRole('button', offer))
      await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
      await screen.findByText('個体を保存しました。')
      const [saved] = await createIndexedDbRepository().listIndividuals()
      expect(saved).toMatchObject({
        species: hasSpecies ? 'ウパー' : null, form: hasSpecies ? 'パルデア' : null,
        ingredients: [
          { name: 'リラックスカカオ', count: 2 },
          { name: 'あまいミツ', count: null },
          last,
        ],
      })
      expect(rememberIngredientFeatureMock).toHaveBeenCalledExactlyOnceWith('あまいミツ', detailResult().features[1])
    })

    it('keeps the inferred first pair when accepting a different slot from the image details', async () => {
      const detail = regularWooperExtraction()
      detail.nickname = { raw: 'すず', value: 'すず', status: 'ok', score: 1 }
      const [first, second] = detail.ingredients
      first.clipped = true
      first.count = { raw: null, value: null, status: 'unread', score: null }
      second.image = { ...ranked('あまいミツ'), clipped: true, accepted: false }
      const user = await scan(detail)
      expect(screen.getByLabelText('種族')).toHaveValue('')
      const name = screen.getByLabelText('食材1')
      const count = screen.getByLabelText('食材1の個数')
      expect(name).toHaveValue('あじわいキノコ')
      expect(count).toHaveValue('2')
      await user.click(screen.getByRole('link', { name: '食材の候補を確認' }))
      await user.click(screen.getByText('食材2', { selector: 'strong' }))
      await user.click(screen.getByRole('button', { name: '候補「あまいミツ」を使う' }))
      expect(screen.getByLabelText('食材2')).toHaveValue('あまいミツ')
      expect(name).toHaveValue('あじわいキノコ')
      expect(count).toHaveValue('2')
      expect(screen.getByText(/初期食材の個数が不明です/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
      await screen.findByText('個体を保存しました。')
      const [saved] = await createIndexedDbRepository().listIndividuals()
      expect(saved.ingredients[0]).toEqual({ name: 'あじわいキノコ', count: 2 })
      expect(rememberIngredientFeatureMock).toHaveBeenCalledExactlyOnceWith('あまいミツ', detailResult().features[1])
    })

    it('uses the current review order per slot, preserving counts and learning only confirmed names', async () => {
      const detail = wooperExtraction()
      detail.berry = { type: 'どく' }
      detail.ingredients[0].image = ranked('リラックスカカオ')
      detail.ingredients[1].count.value = null
      detail.ingredients[1].image = { ...ranked('あまいミツ'), accepted: false }
      detail.ingredients[2].image = ranked('ほっこりポテト', 'あじわいキノコ', 'めざましコーヒー')
      const user = await scan(detail)
      expect(screen.getByLabelText('食材1')).toHaveValue('リラックスカカオ')
      expect(screen.queryByRole('button', { name: /初期の食材に第一候補/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /種族に第一候補/ })).not.toBeInTheDocument()
      const second = { name: 'Lv.30の食材に第一候補「あまいミツ」を使う' }
      const third = { name: 'Lv.60の食材に第一候補「めざましコーヒー」を使う' }
      const count = screen.getByLabelText('食材3の個数')
      expect(screen.getByRole('button', third)).toBeVisible()
      expect(count).toAppearBefore(screen.getByRole('button', third))
      await user.clear(count)
      expect(screen.getByRole('button', { name: 'Lv.60の食材に第一候補「ほっこりポテト」を使う' })).toBeVisible()
      await user.type(count, '7{Enter}')
      await user.click(screen.getByRole('button', third))
      await user.click(screen.getByRole('button', second))
      expect(screen.getByLabelText('食材2')).toHaveValue('あまいミツ')
      expect(screen.getByLabelText('食材1')).toHaveValue('リラックスカカオ')
      await user.click(screen.getByRole('button', { name: 'Lv.30の食材を元に戻す' }))
      expect(screen.getByLabelText('食材3')).toHaveValue('めざましコーヒー')
      await user.click(screen.getByRole('button', second))
      await user.click(screen.getByRole('button', { name: 'Lv.60の食材を元に戻す' }))
      expect(screen.getByLabelText('食材1')).toHaveValue('リラックスカカオ')
      expect(screen.getByLabelText('食材2')).toHaveValue('あまいミツ')
      expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
      await user.click(screen.getByRole('button', { name: 'Lv.30の食材を元に戻す' }))
      expect(screen.getByLabelText('食材2')).toHaveValue('')
      expect(screen.getByRole('button', second)).toBeVisible()
      await user.click(screen.getByRole('button', third))
      expect(screen.getByLabelText('食材3')).toHaveValue('めざましコーヒー')
      expect(count).toHaveValue('7')
      expect(screen.getByText('読み取りの詳細').closest('details')).not.toHaveAttribute('open')
      expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
      await screen.findByText('個体を保存しました。')
      const [saved] = await createIndexedDbRepository().listIndividuals()
      expect(saved.ingredients[1].name).toBeNull()
      expect(saved.ingredients[2]).toEqual({ name: 'めざましコーヒー', count: 7 })
      expect(rememberIngredientFeatureMock).toHaveBeenCalledExactlyOnceWith('めざましコーヒー', detailResult().features[2])
      expect(recognizeScreenshot).toHaveBeenCalledOnce()
    })

    it('still fills an empty species when a reordered suggestion resolves a conflict', async () => {
      const detail = conflictingWooperExtraction()
      detail.ingredients[0].image = ranked('リラックスカカオ', 'あじわいキノコ')
      detail.ingredients[1].image = { ...ranked('あまいミツ'), clipped: true, accepted: false }
      const user = await scan(detail)
      expect(screen.getByLabelText('種族')).toHaveValue('')
      await user.click(screen.getByRole('button', { name: '初期の食材に第一候補「あじわいキノコ」を使う' }))
      expect(screen.getByLabelText('種族')).toHaveValue('ウパー')
      expect(screen.getByLabelText('タイプ')).toHaveValue('みず')
      expect(screen.queryByText(/種族の自動入力を保留/)).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Lv.30の食材に第一候補「あまいミツ」を使う' }))
      expect(screen.getByLabelText('種族')).toHaveValue('ウパー')
      expect(screen.getByLabelText('タイプ')).toHaveValue('みず')
      await user.click(screen.getByRole('button', { name: '初期の食材を元に戻す' }))
      expect(screen.getByLabelText('種族')).toHaveValue('')
      expect(screen.getByLabelText('食材2')).toHaveValue('あまいミツ')
    })

    it('opens tied species and the matching ingredient details without selecting an arbitrary winner', async () => {
      const detail = wooperExtraction()
      detail.ingredients.forEach((slot) => { slot.count.value = null })
      const image = ranked('あまいミツ', 'マメミート', 'リラックスカカオ')
      image.candidates[1].score = image.candidates[0].score
      detail.ingredients[2].image = { ...image, accepted: false, margin: 0 }
      const user = await scan(detail)
      expect(screen.queryByRole('button', { name: /第一候補/ })).not.toBeInTheDocument()
      await user.click(screen.getByRole('link', { name: '種族の同率1位の2件を見る' }))
      expect(screen.getByRole('button', { name: 'ウパー（パルデア）を選択' })).toBeVisible()
      expect(screen.getByLabelText('種族')).toHaveValue('')
      await user.click(screen.getByText('読み取りの詳細'))
      await user.click(screen.getByRole('link', { name: 'Lv.60の食材の同率1位の2件を見る' }))
      expect(screen.getByRole('button', { name: '候補「マメミート」を使う' })).toBeVisible()
      expect(screen.getByText(/画像候補は同率1位が2件/)).toBeVisible()
      expect(screen.getByLabelText('食材3')).toHaveValue('')
      await user.type(screen.getByLabelText('食材3'), 'マメミート{Enter}')
      await user.clear(screen.getByLabelText('食材3'))
      expect(screen.queryByRole('link', { name: /Lv.60の食材の同率/ })).not.toBeInTheDocument()
    })

    it('shows every tied leader on request and keeps the form editable after a manual choice', async () => {
      const detail = detailExtraction({
        mainSkill: { raw: 'きのみバースト', value: 'きのみバースト', status: 'ok', score: 1 },
      })
      detail.ingredients.forEach((slot) => { slot.count.value = null })
      const user = await scan(detail)
      await user.click(screen.getByRole('link', { name: '種族の同率1位の10件を見る' }))
      const group = screen.getByRole('group', { name: '種族・すがたの候補（推定）' })
      expect(within(group).getAllByRole('button', { name: /を選択$/ })).toHaveLength(10)
      await user.type(screen.getByLabelText('種族'), 'ウパー{Enter}')
      expect(screen.getByLabelText('フォルム')).toBeVisible()
      expect(screen.queryByRole('button', { name: '種族を元に戻す' })).not.toBeInTheDocument()
    })

    it('keeps a regional suggestion paired, including after linking and undoing it', async () => {
      const existing = await seedIndividual({ species: 'イーブイ' })
      const user = await scan(conflictingWooperExtraction())
      await user.click(screen.getByRole('button', { name: '種族に第一候補「ウパー（パルデア）」を使う' }))
      expect(screen.getByLabelText('種族')).toHaveValue('ウパー')
      expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
      await user.selectOptions(screen.getByLabelText('保存方法'), 'link')
      await user.selectOptions(screen.getByLabelText('既存個体'), existing.id)
      expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
      await user.click(screen.getByRole('button', { name: '種族を元に戻す' }))
      expect(screen.getByLabelText('種族')).toHaveValue('イーブイ')
      expect(screen.getByLabelText('フォルム')).toHaveValue('')
      expect(screen.queryByRole('button', { name: /種族に第一候補/ })).not.toBeInTheDocument()
    })
  })

  describe('same-count ingredient choices', () => {
    const apple = 'とくせんリンゴ'
    const ginger = 'あったかジンジャー'
    const accepted = {
      ...ranked(apple, ginger), margin: 0.1,
      candidates: [{ name: apple, score: 1 }, { name: ginger, score: 0.9 }],
    }
    const choices = { name: 'Lv.30の食材候補' }

    async function review(image?: IngredientRanking, unread = false) {
      const user = userEvent.setup()
      const detail = detailExtraction({
        nickname: { raw: 'ピカチュウ', value: 'ピカチュウ', status: 'ok', score: 1 },
        mainSkill: { raw: 'エナジーチャージS', value: 'エナジーチャージS', status: 'ok', score: 1 },
      })
      detail.ingredients[0].count = { raw: '×1', value: 1, status: 'ok', score: 1 }
      detail.ingredients[1].count = unread ? { raw: null, value: null, status: 'unread', score: null }
        : { raw: '×2', value: 2, status: 'ok', score: 1 }
      detail.ingredients[1].image = image
      recognizeScreenshot.mockResolvedValue(detailResult(detail))
      renderImport()
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
      await user.click(await screen.findByText('基本情報を編集'))
      await user.type(screen.getByLabelText('種族'), 'ピカチュウ{Enter}')
      return user
    }

    async function save(user: ReturnType<typeof userEvent.setup>, name: string | null) {
      await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
      await screen.findByText('個体を保存しました。')
      const [saved] = await createIndexedDbRepository().listIndividuals()
      expect(saved.ingredients[1]).toEqual({ name, count: 2 })
    }

    it('explains the image choice before expanding the details and never learns or rescores the auto-filled name', async () => {
      const user = await review(accepted)
      expect(screen.getByLabelText('食材2')).toHaveValue(apple)
      expect(screen.getByText('読み取りの詳細').closest('details')).not.toHaveAttribute('open')
      expect(screen.getByRole('group', choices)).toHaveTextContent(/×2に合う食材は2種類.*画像の一致度が最も高い「とくせんリンゴ」/)
      expect(screen.getByText(/画像候補「とくせんリンゴ」を自動入力・要確認.*同じ個数の候補は2種類/)).toBeInTheDocument()
      expect(screen.getByText('食材1', { selector: 'strong' }).closest('summary'))
        .toHaveTextContent('個数から「とくせんリンゴ」を自動入力・要確認')
      const scoring = vi.spyOn(speciesSuggestions, 'suggestSpeciesForms')
      try {
        await user.type(screen.getByLabelText('表示名'), '2')
        const inputs = scoring.mock.calls.map(([input]) => input).filter((input) => input.displayName === 'ピカチュウ2')
        expect(inputs.length).toBeGreaterThan(0)
        for (const input of inputs) expect(input.ingredients[1]).toMatchObject({ name: null, count: 2, image: accepted })
      } finally {
        scoring.mockRestore()
      }
      await save(user, apple)
      expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
    })

    it('offers the other ingredient and a hold at the later-slot threshold', async () => {
      const user = await review({
        ...accepted, accepted: false, margin: 0.015,
        candidates: [{ name: apple, score: 0.94 }, { name: ginger, score: 0.925 }],
      })
      expect(screen.getByLabelText('食材2')).toHaveValue(apple)
      const options = within(screen.getByRole('group', choices))
      expect(options.getByRole('button', { name: '「あったかジンジャー」に変更' })).toBeInTheDocument()
      await user.click(options.getByRole('button', { name: '食材名を保留' }))
      expect(screen.getByLabelText('食材2')).toHaveValue('')
      await save(user, null)
      expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
    })

    it.each([true, false])('offers the alternative even outside the image ranking (ranked: %s)', async (inRanking) => {
      const user = await review(inRanking ? accepted : ranked(apple))
      await user.click(within(screen.getByRole('group', choices)).getByRole('button', { name: '「あったかジンジャー」に変更' }))
      expect(screen.getByLabelText('食材2')).toHaveValue(ginger)
      expect(screen.queryByRole('group', choices)).not.toBeInTheDocument()
      await save(user, ginger)
      if (inRanking) expect(rememberIngredientFeatureMock).toHaveBeenCalledExactlyOnceWith(ginger, detailResult().features[1])
      else expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
    })

    it('recomputes the choices after count edits without overwriting a manual name', async () => {
      const user = await review(accepted)
      const count = screen.getByLabelText('食材2の個数')
      const name = screen.getByLabelText('食材2')
      await user.clear(count)
      expect(name).toHaveValue('')
      expect(screen.queryByRole('group', choices)).not.toBeInTheDocument()
      await user.type(count, '2{Enter}')
      expect(screen.getByRole('group', choices)).toBeInTheDocument()
      await user.clear(name)
      await user.type(name, ginger + '{Enter}')
      await user.clear(count)
      await user.type(count, '2{Enter}')
      expect(name).toHaveValue(ginger)
      expect(screen.queryByRole('group', choices)).not.toBeInTheDocument()
      expect(recognizeScreenshot).toHaveBeenCalledOnce()
    })

    it.each(['hold', 'clear'])('keeps the count and leaves the name blank after %s', async (action) => {
      const user = await review(accepted)
      if (action === 'hold') await user.click(screen.getByRole('button', { name: '食材名を保留' }))
      else await user.clear(screen.getByLabelText('食材2'))
      await user.type(screen.getByLabelText('表示名'), '2')
      expect(screen.getByLabelText('食材2')).toHaveValue('')
      expect(screen.getByLabelText('食材2の個数')).toHaveValue('2')
      expect(screen.queryByRole('group', choices)).not.toBeInTheDocument()
      expect(screen.getByText(/食材名を保留中/)).toBeInTheDocument()
      await save(user, null)
      expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
    })

    it.each([
      { reason: 'no image', image: undefined },
      { reason: 'clipped', image: { ...accepted, clipped: true, accepted: false } },
      { reason: 'tied', image: { ...accepted, margin: 0, accepted: false,
        candidates: [apple, ginger].map((name) => ({ name, score: 1 })) } },
      { reason: 'small margin despite high similarity', image: ranked(apple, ginger) },
      { reason: 'unread count', image: accepted, unread: true },
    ])('does not fill the first name for $reason', async ({ image, unread }) => {
      await review(image, unread)
      expect(screen.getByLabelText('食材2')).toHaveValue('')
      expect(screen.queryByRole('group', choices)).not.toBeInTheDocument()
    })
  })

  it('saves the common first pair and unique clipped later matches without learning the images', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const extraction = detailExtraction({
      level: { raw: null, value: null, score: null, status: 'unread' },
      mainSkill: { raw: '料理パワーアップS', value: '料理パワーアップS', score: 1, status: 'ok' },
    })
    const ingredients = [
      { name: 'ほっこりポテト', count: 2 },
      { name: 'モーモーミルク', count: 6 },
      { name: 'あったかジンジャー', count: 8 },
    ]
    extraction.ingredients.forEach((slot, index) => {
      const { name, count } = ingredients[index]
      slot.count = { raw: `×${count}`, value: count, score: 1, status: 'ok' }
      slot.image = {
        ...ranked(name, 'とくせんエッグ'), clipped: true, topClip: { height: 125, hiddenRows: 8 },
        visibleRatio: 0.9036, state: index === 0 ? 'unlocked' : 'unknown', accepted: false,
      }
    })
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport(repository)
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('')
    ingredients.forEach(({ name, count }, index) => {
      expect(screen.getByLabelText(`食材${index + 1}`)).toHaveValue(name)
      expect(screen.getByLabelText(`食材${index + 1}の個数`)).toHaveValue(String(count))
      expect(screen.getByText(index === 0 ? /見切れ.*種族候補に共通する「ほっこりポテト ×2」を自動入力・要確認/
        : new RegExp(`見切れ.*画像候補「${name}」を自動入力・要確認`))).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    expect((await repository.listIndividuals())[0]).toMatchObject({ species: null, ingredients })
    expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
  })

  it('holds clipped slots with a filtered leader or an untrusted count and respects corrections', async () => {
    const user = userEvent.setup()
    const extraction = wooperExtraction()
    const mushroom = 'あじわいキノコ'
    const [first, second] = extraction.ingredients
    first.image = { ...ranked('古い端末辞書の値', mushroom), clipped: true, accepted: false }
    second.image = { ...ranked(mushroom), clipped: true, accepted: false }
    second.count.status = 'needs-review'
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    await user.click(await screen.findByRole('button', { name: 'ウパー（通常）を選択中' }))
    expect(screen.getByLabelText('食材1')).toHaveValue('')
    const name = screen.getByLabelText('食材2')
    const count = screen.getByLabelText('食材2の個数')
    expect(name).toHaveValue('')
    await user.clear(count)
    await user.type(count, '5{Enter}')
    expect(name).toHaveValue(mushroom)
    await user.clear(name)
    await user.clear(count)
    await user.type(count, '5{Enter}')
    expect(name).toHaveValue('')
  })

  it('offers reordered clipped candidates without autofilling a filtered or promoted original leader', async () => {
    const extraction = regularWooperExtraction()
    const [first, second, third] = extraction.ingredients
    const mushroom = 'あじわいキノコ'
    first.clipped = true
    second.image = {
      ...ranked(mushroom, 'とくせんエッグ'), clipped: true, accepted: false,
      baseline: ranked('古い端末辞書の値', mushroom),
    }
    third.image = { ...ranked('とくせんエッグ', mushroom), clipped: true, state: 'locked', accepted: false }
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    const user = userEvent.setup()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('食材1')).toHaveValue(mushroom)
    for (const [index, level] of [30, 60].entries()) {
      expect(screen.getByLabelText(`食材${index + 2}`)).toHaveValue('')
      expect(screen.getByRole('button', { name: `Lv.${level}の食材に第一候補「${mushroom}」を使う` })).toBeVisible()
    }
    expect(screen.getByText(/種族と個数で並べ替え/)).toBeInTheDocument()
  })

  it('fills a clipped first slot with no image features and respects clearing the count or the name', async () => {
    const user = userEvent.setup()
    const extraction = regularWooperExtraction()
    const [first] = extraction.ingredients
    first.state = 'unlocked'
    first.clipped = true
    recognizeScreenshot.mockResolvedValueOnce(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('ウパー')
    const name = screen.getByLabelText('食材1')
    const count = screen.getByLabelText('食材1の個数')
    expect(count).toHaveValue('2')
    expect(name).toHaveValue('あじわいキノコ')
    expect(screen.getByLabelText('食材2')).toHaveValue('あじわいキノコ')
    await user.clear(count)
    expect(count).toHaveValue('')
    expect(name).toHaveValue('')
    await user.type(count, '2{Enter}')
    expect(name).toHaveValue('あじわいキノコ')
    await user.clear(name)
    await user.click(screen.getByRole('button', { name: 'ウパー（通常）を選択中' }))
    expect(name).toHaveValue('')
    expect(count).toHaveValue('2')
  })

  it('fills an unread first pair without choosing a species or feeding the pair back into inference', async () => {
    const user = userEvent.setup()
    const extraction = regularWooperExtraction()
    extraction.nickname = { raw: null, value: null, status: 'unread', score: null }
    const [first] = extraction.ingredients
    first.clipped = true
    first.count = { raw: null, value: null, status: 'unread', score: null }
    recognizeScreenshot.mockResolvedValueOnce(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('')
    expect(screen.getByLabelText('食材1')).toHaveValue('あじわいキノコ')
    expect(screen.getByLabelText('食材1の個数')).toHaveValue('2')
    await user.clear(screen.getByLabelText('メインスキル'))
    await user.type(screen.getByLabelText('メインスキル'), '料理パワーアップS{Enter}')
    expect(screen.getByLabelText('食材1')).toHaveValue('')
    expect(screen.getByLabelText('食材1の個数')).toHaveValue('')
  })

  it('keeps the inferred first count only for the matching confirmed name when species are tied', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const extraction = regularWooperExtraction()
    extraction.nickname = { raw: 'すず', value: 'すず', status: 'ok', score: 1 }
    const [first] = extraction.ingredients
    const mushroom = 'あじわいキノコ'
    first.image = { ...ranked(mushroom, 'とくせんエッグ'), clipped: true, accepted: false }
    first.count = { raw: null, value: null, status: 'unread', score: null }
    recognizeScreenshot.mockResolvedValueOnce(detailResult(extraction))
    renderImport(repository)
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('')
    const count = screen.getByLabelText('食材1の個数')
    expect(screen.getByLabelText('食材1')).toHaveValue(mushroom)
    expect(count).toHaveValue('2')
    const candidate = screen.getByText(/あじわいキノコ（類似度/)
    await user.click(candidate.closest('details')!.querySelector('summary')!)
    await user.click(candidate)
    expect(count).toHaveValue('2')
    expect(screen.getByText(/食材名は確認済み・種族候補に共通する個数「×2」/)).toBeInTheDocument()
    await user.click(screen.getByText(/とくせんエッグ（類似度/))
    expect(count).toHaveValue('')
    await user.click(candidate)
    expect(count).toHaveValue('2')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await repository.listIndividuals()
    expect(saved.species).toBeNull()
    expect(saved.ingredients[0]).toEqual({ name: mushroom, count: 2 })
  })

  it('keeps an untrusted first count for review without replacing it with the consensus', async () => {
    const user = userEvent.setup()
    const extraction = regularWooperExtraction()
    extraction.ingredients[0].clipped = true
    extraction.ingredients[0].count.status = 'needs-review'
    recognizeScreenshot.mockResolvedValueOnce(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('食材1')).toHaveValue('')
    expect(screen.getByLabelText('食材1の個数')).toHaveValue('2')
  })

  it('fills from species despite a different clipped image winner and respects the manual choice', async () => {
    const user = userEvent.setup()
    const extraction = regularWooperExtraction()
    const mushroom = 'あじわいキノコ', egg = 'とくせんエッグ'
    extraction.ingredients[0].image = {
      ...ranked(egg, mushroom), clipped: true, accepted: false, visibleRatio: 0.21, margin: 0.06,
      topClip: { height: 100, hiddenRows: 75 },
      candidates: [{ name: egg, score: 0.99, matchedBands: 1 }, { name: mushroom, score: 0.93 }],
      baseline: { candidates: [{ name: egg, score: 0.93 }], margin: null },
    }
    recognizeScreenshot.mockResolvedValueOnce(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const field = await screen.findByLabelText('食材1')
    expect(field).toHaveValue(mushroom)
    expect(screen.getByText(/種族候補に共通する「あじわいキノコ ×2」を自動入力・要確認.*画像候補「とくせんエッグ」/)).toBeInTheDocument()
    expect(screen.getByText(/画像の可視率 21%.*上端の欠損率 75%.*上位2件の差 0.0600/)).toBeInTheDocument()
    const candidate = screen.getByText(/とくせんエッグ.*部分一致（4区画中1区画）/)
    await user.click(candidate.closest('details')!.querySelector('summary')!)
    await user.click(candidate)
    expect(field).toHaveValue(egg)
    await user.clear(screen.getByLabelText('表示名'))
    expect(field).toHaveValue(egg)
  })

  it('fills intact locked and unknown slots for review and preserves a manual clear on save', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const extraction = regularWooperExtraction()
    extraction.level = { raw: null, value: null, score: null, status: 'unread' }
    const [, second, third] = extraction.ingredients
    second.count = { raw: '×6', value: 6, score: 1, status: 'ok' }
    second.image = { ...ranked('ほっこりポテト', 'あじわいキノコ'), state: 'unknown', accepted: false }
    third.count = { raw: '×12', value: 12, score: 1, status: 'ok' }
    third.image = { ...ranked('マメミート', 'ほっこりポテト'), state: 'locked', accepted: false }
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport(repository)
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('ウパー')
    expect(screen.getByLabelText('食材2')).toHaveValue('ほっこりポテト')
    expect(screen.getByLabelText('食材3')).toHaveValue('マメミート')
    expect(screen.getByText(/解放状態不明.*画像候補「ほっこりポテト」を自動入力・要確認/)).toBeInTheDocument()
    expect(screen.getByText(/未解放.*画像候補「マメミート」を自動入力・要確認/)).toBeInTheDocument()

    await user.clear(screen.getByLabelText('食材2'))
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    expect(screen.getByLabelText('食材3')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'ウパー（通常）を選択' }))
    expect(screen.getByLabelText('食材2')).toHaveValue('')
    expect(screen.getByLabelText('食材3')).toHaveValue('マメミート')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await repository.listIndividuals()
    expect(saved.ingredients.slice(1)).toEqual([
      { name: null, count: 6 }, { name: 'マメミート', count: 12 },
    ])
    expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
  })

  it.each(['エルフーン', 'リザードン'])('offers three review choices with the original counts and lock for nickname %s', async (nickname) => {
    const user = userEvent.setup()
    const extraction = wooperExtraction()
    extraction.nickname = { value: nickname, raw: nickname, score: 1, status: 'ok' }
    const nut = 'ひとくちナッツ'
    const [first, second, third] = extraction.ingredients
    first.image = { ...ranked(nut, 'マメミート'), clipped: true, visibleRatio: 0.4, accepted: false }
    second.image = { ...ranked(nut), accepted: false }
    third.image = { ...ranked('マメミート', 'リラックスカカオ', nut), state: 'locked', accepted: false }
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('表示名')).toHaveValue(nickname)
    if (nickname === 'リザードン') expect(screen.getByLabelText('種族')).toHaveValue('')
    const rows = ['食材1', '食材2', '食材3'].map((label, i) => {
      expect(screen.getByLabelText(label)).toHaveValue(i === 0 ? nut : '')
      const row = screen.getByText(label, { selector: 'strong' }).closest('summary')!
      expect(row).toHaveTextContent(i === 0 ? '種族候補に共通する「ひとくちナッツ ×2」を自動入力・要確認' : '画像候補「ひとくちナッツ」・要確認')
      return row
    })
    expect(rows[0]).toHaveTextContent('見切れ')
    expect(rows[2]).toHaveTextContent('未解放')
    expect(screen.getByText(/種族と個数で並べ替え/)).toBeInTheDocument()
    for (const [i, row] of rows.entries()) {
      await user.click(row)
      const button = within(row.parentElement!).getAllByRole('button')[0]
      expect(button).toHaveAccessibleName('候補「ひとくちナッツ」を使う')
      await user.click(button)
      expect(screen.getByLabelText(`食材${i + 1}`)).toHaveValue(nut)
      expect(screen.getAllByLabelText('個数')[i]).toHaveValue(['2', '5', '7'][i])
    }
    expect(rows[2]).toHaveTextContent('未解放')
  })

  it('holds a contradictory image, and uses a compatible match after species selection', async () => {
    const user = userEvent.setup()
    const extraction = detailExtraction()
    extraction.nickname = { raw: 'マンキー', value: 'マンキー', status: 'ok', score: 1 }
    extraction.ingredients[0].image = ranked('マメミート')
    extraction.ingredients[2].image = ranked('あまいミツ')
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    const repository = createIndexedDbRepository()
    renderImport(repository)

    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('マンキー')
    expect(screen.getByLabelText('食材1')).toHaveValue('')
    expect(screen.getByText(/画像候補「マメミート」・要確認/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'マンキー（通常）を選択中' }))
    expect(screen.getByLabelText('食材2')).toHaveValue('あじわいキノコ')
    expect(screen.getByText('個数から「あじわいキノコ」を自動入力・要確認')).toBeInTheDocument()
    expect(screen.getByLabelText('食材3')).toHaveValue('あまいミツ')
    expect(screen.getByLabelText('食材1')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await repository.listIndividuals()
    expect(saved.ingredients).toEqual([
      { name: null, count: 2 },
      { name: 'あじわいキノコ', count: 1 },
      { name: 'あまいミツ', count: 4 },
    ])
    expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
  })

  it('reorders the top three on form or count changes and leaves conflicts for manual review', async () => {
    const user = userEvent.setup()
    const extraction = wooperExtraction()
    const [first, second, third] = extraction.ingredients
    first.image = ranked('リラックスカカオ')
    second.count = { raw: null, value: null, status: 'unread', score: null }
    second.image = ranked('めざましコーヒー', 'ほっこりポテト', 'あじわいキノコ')
    third.image = ranked('ほっこりポテト', 'あじわいキノコ', 'めざましコーヒー')
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('フォルム')).toHaveValue('パルデア')
    const counts = screen.getAllByLabelText('個数')
    expect(screen.getByLabelText('食材2')).toHaveValue('')
    expect(counts[1]).toHaveValue('')
    expect(screen.getByLabelText('食材3')).toHaveValue('')
    const paldea = screen.getByRole('button', { name: 'ウパー（パルデア）を選択中' })
    expect(paldea.parentElement).toHaveTextContent('Lv.60の画像候補と個数が一致')
    await user.click(paldea)
    const thirdRow = screen.getByText('食材3', { selector: 'strong' }).closest('summary')!
    expect(thirdRow).toHaveTextContent('画像候補「めざましコーヒー」・要確認')
    await user.clear(counts[2])
    expect(counts[2]).toHaveValue('')
    expect(thirdRow).toHaveTextContent('画像候補「ほっこりポテト」・要確認')
    await user.type(counts[2], '8{Enter}')
    expect(screen.getByLabelText('食材3')).toHaveValue('')
    expect(screen.getByText(/Lv.60候補.*入力した個数と不一致/)).toBeInTheDocument()
    await user.clear(counts[2])
    await user.type(counts[2], '7{Enter}')
    expect(thirdRow).toHaveTextContent('画像候補「めざましコーヒー」・要確認')
    await user.click(screen.getByRole('button', { name: 'ウパー（通常）を選択' }))
    expect(thirdRow).toHaveTextContent('画像候補「あじわいキノコ」・要確認')
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    expect(thirdRow).toHaveTextContent('画像候補「ほっこりポテト」・要確認')
    await user.click(screen.getByRole('button', { name: 'ウパー（パルデア）を選択' }))
    await user.type(counts[1], '4{Enter}')
    expect(screen.getByLabelText('食材2')).toHaveValue('めざましコーヒー')
    await user.click(thirdRow)
    await user.click(within(thirdRow.parentElement!).getByRole('button', { name: '候補「めざましコーヒー」を使う' }))
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await createIndexedDbRepository().listIndividuals()
    expect(saved.ingredients).toEqual([
      { name: 'リラックスカカオ', count: 2 },
      { name: 'めざましコーヒー', count: 4 },
      { name: 'めざましコーヒー', count: 7 },
    ])
    expect(rememberIngredientFeatureMock).toHaveBeenCalledExactlyOnceWith('めざましコーヒー', detailResult().features[2])
    expect(recognizeScreenshot).toHaveBeenCalledOnce()
  })

  it('keeps linked names and requires confirmation when the image disagrees with a unique count match', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({
      species: 'ウパー',
      ingredients: [
        { name: null, count: 2 },
        { name: null, count: null },
        { name: 'マメミート', count: null },
      ],
    })
    const extraction = wooperExtraction()
    extraction.ingredients[0].count.value = null
    extraction.ingredients[1].image = ranked('ほっこりポテト')
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    await user.selectOptions(await screen.findByLabelText('保存方法'), 'link')
    await user.selectOptions(screen.getByLabelText('既存個体'), existing.id)
    expect(screen.getByLabelText('食材1')).toHaveValue('あじわいキノコ')
    expect(screen.getByLabelText('食材2')).toHaveValue('')
    expect(screen.getByText(/画像候補「ほっこりポテト」・要確認/)).toBeInTheDocument()
    const slot = screen.getByText('食材2', { selector: 'strong' }).closest('details')!
    await user.click(within(slot).getByRole('button', { name: '種族候補から「あじわいキノコ」を使う' }))
    expect(screen.getByLabelText('食材3')).toHaveValue('マメミート')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await screen.findByText('個体を保存しました。')
    const saved = await createIndexedDbRepository().getIndividual(existing.id)
    expect(saved?.ingredients).toEqual([
      { name: 'あじわいキノコ', count: 2 },
      { name: 'あじわいキノコ', count: 5 },
      { name: 'マメミート', count: 7 },
    ])
    expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
  })

  it('fills an unread slot from its sole candidate and follows form changes without learning it', async () => {
    const user = userEvent.setup()
    const extraction = regularWooperExtraction()
    for (const slot of extraction.ingredients) {
      slot.count = { raw: null, value: null, status: 'unread', score: null }
    }
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const name = await screen.findByLabelText('食材1')
    const counts = screen.getAllByLabelText('個数')
    expect(name).toHaveValue('あじわいキノコ')
    expect(counts[0]).toHaveValue('2')
    expect(screen.getByText('唯一の候補「あじわいキノコ ×2」を自動入力・要確認')).toBeInTheDocument()
    expect(screen.queryByText(/初期の(食材|個数)/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('食材2')).toHaveValue('')
    expect(counts[1]).toHaveValue('')
    expect(screen.getByLabelText('食材3')).toHaveValue('')
    expect(counts[2]).toHaveValue('')
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    expect(name).toHaveValue('')
    expect(counts[0]).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'ウパー（パルデア）を選択' }))
    expect(name).toHaveValue('リラックスカカオ')
    expect(counts[0]).toHaveValue('2')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await createIndexedDbRepository().listIndividuals()
    expect(saved.ingredients).toEqual([
      { name: 'リラックスカカオ', count: 2 },
      { name: null, count: null },
      { name: null, count: null },
    ])
    expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
  })

  it('fills missing counts after the user chooses a name without scoring master counts', async () => {
    const user = userEvent.setup()
    const extraction = wooperExtraction()
    for (const slot of extraction.ingredients) {
      slot.image = ranked('リラックスカカオ')
      slot.count = { raw: null, value: null, status: 'unread', score: null }
    }
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('フォルム')).toHaveValue('パルデア')
    const counts = screen.getAllByLabelText('個数')
    expect(counts.map((item) => (item as HTMLInputElement).value)).toEqual(['', '', ''])
    for (const button of screen.getAllByRole('button', { name: '候補「リラックスカカオ」を使う' })) {
      await user.click(button)
    }
    expect(counts[0]).toHaveValue('2')
    expect(counts[1]).toHaveValue('5')
    expect(counts[2]).toHaveValue('7')
    expect(screen.queryByText(/食材と個数が一致/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '種族候補から「ほっこりポテト」を使う' }))
    expect(counts[2]).toHaveValue('9')
    await user.click(screen.getByRole('button', { name: 'ウパー（通常）を選択' }))
    expect(screen.getByLabelText('食材1')).toHaveValue('リラックスカカオ')
    expect(counts[0]).toHaveValue('')
    expect(screen.getByLabelText('食材2')).toHaveValue('リラックスカカオ')
    expect(counts[1]).toHaveValue('')
    expect(counts[2]).toHaveValue('10')
    await user.click(screen.getByRole('button', { name: 'ウパー（パルデア）を選択' }))
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await createIndexedDbRepository().listIndividuals()
    expect(saved.ingredients).toEqual([
      { name: 'リラックスカカオ', count: 2 },
      { name: 'リラックスカカオ', count: 5 },
      { name: 'ほっこりポテト', count: 9 },
    ])
  })

  it('preserves read counts, manual changes and deliberately cleared counts', async () => {
    const user = userEvent.setup()
    const extraction = wooperExtraction()
    extraction.ingredients.forEach((slot) => { slot.image = ranked('あじわいキノコ') })
    extraction.ingredients[0].count.value = 8
    extraction.ingredients[1].count.value = null
    extraction.ingredients[2].count.value = null
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const counts = await screen.findAllByLabelText('個数')
    expect(counts[0]).toHaveValue('8')
    expect(counts[1]).toHaveValue('')
    for (const button of screen.getAllByRole('button', { name: '候補「あじわいキノコ」を使う' }).slice(1)) {
      await user.click(button)
    }
    expect(counts[1]).toHaveValue('5')
    await user.clear(counts[1])
    await user.type(counts[1], '3{Enter}')
    await user.clear(counts[2])
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    await user.click(screen.getByRole('button', { name: 'ウパー（通常）を選択' }))
    expect(counts[1]).toHaveValue('3')
    expect(counts[2]).toHaveValue('')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await createIndexedDbRepository().listIndividuals()
    expect(saved.ingredients.map((slot) => slot.count)).toEqual([8, 3, null])
  })

  it('only reuses linked counts for the same ingredient and respects an explicit deletion', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({
      species: 'ウパー',
      ingredients: [
        { name: 'あじわいキノコ', count: 3 },
        { name: 'あじわいキノコ', count: 5 },
        { name: 'あじわいキノコ', count: null },
      ],
    })
    const extraction = wooperExtraction()
    extraction.ingredients.forEach((slot) => { slot.count.value = null })
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    await user.selectOptions(await screen.findByLabelText('保存方法'), 'link')
    await user.selectOptions(screen.getByLabelText('既存個体'), existing.id)
    const counts = screen.getAllByLabelText('個数')
    expect(counts[0]).toHaveValue('3')
    expect(counts[2]).toHaveValue('7')
    await user.clear(counts[0])
    await user.clear(screen.getByLabelText('食材2'))
    await user.type(screen.getByLabelText('食材2'), 'ほっこりポテト{Enter}')
    expect(counts[1]).toHaveValue('6')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await screen.findByText('個体を保存しました。')
    const saved = await createIndexedDbRepository().getIndividual(existing.id)
    expect(saved?.ingredients.map((slot) => slot.count)).toEqual([null, 6, 7])
  })

  it('lets the user continue with manual input after a recognition failure', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockRejectedValue(new Error('初期化に失敗しました。'))
    renderImport()

    const file = new File(['synthetic'], 'detail.jpg', { type: 'image/jpeg' })
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), file)

    expect(await screen.findByRole('button', { name: '再試行' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手入力で続ける' }))
    expect(screen.getByLabelText('表示名')).toBeVisible()
    expect(screen.getByLabelText('メインスキル')).toBeVisible()
    await user.type(screen.getByLabelText('表示名'), 'て入力')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))

    await waitFor(async () => {
      const repository = createIndexedDbRepository()
      const individuals = await repository.listIndividuals()
      expect(individuals).toHaveLength(1)
      expect(individuals[0]?.nickname).toBe('て入力')
    })
  })

  it('requires a selection before updating an existing individual', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(detailResult())
    const repository = createIndexedDbRepository()
    renderImport(repository)

    const file = new File(['synthetic'], 'detail.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), file)
    await user.selectOptions(await screen.findByLabelText('保存方法'), 'link')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('紐付ける個体を選んでください。')
    expect(await repository.listIndividuals()).toHaveLength(0)
  })

  it('does not learn leftover ingredient features after a later detail read fails', async () => {
    const user = userEvent.setup()
    recognizeScreenshot
      .mockResolvedValueOnce(detailResult())
      .mockRejectedValueOnce(new Error('読み取りに失敗しました。'))

    renderImport()
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['first'], 'detail-ok.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()

    await user.upload(
      screen.getByLabelText('画像を変更'),
      new File(['second'], 'detail-fail.png', { type: 'image/png' }),
    )
    expect(await screen.findByRole('button', { name: '手入力で続ける' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手入力で続ける' }))
    await user.type(screen.getByLabelText('食材1'), 'とくせんリンゴ{Enter}')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))

    await waitFor(async () => {
      expect(await loadLocalIngredientFeatures()).toEqual({})
    })
  })

  it('does not save ingredient corrections from a demo scan to the regular local dictionary', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(detailResult())
    const repository = await createDemoRepository()
    render(
      <MemoryRouter initialEntries={['/demo/roster/add']} basename="/demo">
        <App repository={repository} demo />
      </MemoryRouter>,
    )
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'test.png', { type: 'image/png' }))
    await user.type(await screen.findByLabelText('食材1'), 'とくせんリンゴ{Enter}')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))

    expect(await screen.findByText('個体を保存しました。')).toBeVisible()
    expect(recognizeScreenshot).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ allowLocalFeatures: false }))
    expect(await loadLocalIngredientFeatures()).toEqual({})
    expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
  })

  it('keeps a saved individual when ingredient feature learning fails', async () => {
    const user = userEvent.setup()
    rememberIngredientFeatureMock.mockRejectedValue(new Error('食材候補を保存できませんでした。'))
    recognizeScreenshot.mockResolvedValue(detailResult())
    const repository = createIndexedDbRepository()
    renderImport()

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
    await user.type(screen.getByLabelText('食材1'), 'とくせんリンゴ{Enter}')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))

    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()
    expect(rememberIngredientFeatureMock).toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '手持ちに追加' })).not.toBeInTheDocument()
    expect(await repository.listIndividuals()).toHaveLength(1)
  })

  it('preserves unread fields when updating an existing individual', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({
      mintUsed: true,
      species: 'ピカチュウ',
      form: '通常',
      nickname: 'すず',
      level: 32,
      type: 'でんき',
      specialty: 'きのみ',
      ingredients: [
        { name: 'とくせんリンゴ', count: 1 },
        { name: 'とくせんエッグ', count: 1 },
        { name: 'リラックスカカオ', count: 1 },
      ],
    })
    recognizeScreenshot.mockResolvedValue(detailResult())
    renderImport()

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
    expect(screen.getByLabelText('種族')).toHaveValue('')

    await user.selectOptions(screen.getByLabelText('保存方法'), 'link')
    expect(screen.queryByRole('region', { name: /評価結果|保存前の評価/ })).not.toBeInTheDocument()
    const select = await screen.findByLabelText('既存個体')
    await waitFor(() => {
      expect(within(select).getByRole('option', { name: /すず/ })).toBeInTheDocument()
    })
    await user.selectOptions(select, existing.id)

    expect(screen.getByLabelText('まっしろミント使用済み')).toBeChecked()
    const rating = screen.getByRole('region', { name: '保存前の評価' })
    expect(rating).toHaveTextContent('きのみ役')
    expect(screen.getByLabelText('種族')).toHaveValue('ピカチュウ')
    expect(screen.getByLabelText('フォルム')).toHaveValue('通常')
    expect(screen.getByLabelText('タイプ')).toHaveValue('でんき')
    expect(screen.getByLabelText('得意')).toHaveValue('きのみ')
    expect(screen.getByLabelText('食材1')).toHaveValue('とくせんリンゴ')
    expect(screen.getByLabelText('食材2')).toHaveValue('とくせんエッグ')
    expect(screen.getByLabelText('食材3')).toHaveValue('リラックスカカオ')

    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()

    const repository = createIndexedDbRepository()
    const saved = await repository.getIndividual(existing.id)
    expect(saved).toMatchObject({
      mintUsed: true,
      species: 'ピカチュウ',
      form: '通常',
      nickname: 'すず',
      level: 32,
      type: 'でんき',
      specialty: 'きのみ',
    })
    expect(saved?.ingredients.map((slot) => slot.name)).toEqual([
      'とくせんリンゴ',
      'とくせんエッグ',
      'リラックスカカオ',
    ])
    expect(saved?.ingredients.map((slot) => slot.count)).toEqual([2, 1, 4])
    expect(await repository.listIndividuals()).toHaveLength(1)
  })

  it('reloads the next individual after clearing a linked selection', async () => {
    const user = userEvent.setup()
    const first = await seedIndividual({
      mintUsed: true,
      species: 'ピカチュウ',
      nickname: 'いち',
      level: 20,
      type: 'でんき',
      specialty: 'きのみ',
      ingredients: [
        { name: 'とくせんリンゴ', count: 1 },
        { name: 'とくせんエッグ', count: 1 },
        { name: null, count: null },
      ],
    })
    const second = await seedIndividual({
      species: 'イーブイ',
      nickname: 'に',
      level: 18,
      type: 'ノーマル',
      specialty: 'スキル',
      ingredients: [
        { name: 'モーモーミルク', count: 2 },
        { name: 'あじわいキノコ', count: 1 },
        { name: null, count: 3 },
      ],
    })
    const extraction = wooperExtraction()
    extraction.ingredients[0].image = ranked('リラックスカカオ')
    extraction.ingredients[2].image = ranked('めざましコーヒー', 'モーモーミルク', 'マメミート')
    extraction.ingredients[2].count = { raw: null, value: null, status: 'unread', score: null }
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByLabelText('種族')).toHaveValue('ウパー')
    expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')

    await user.selectOptions(screen.getByLabelText('保存方法'), 'link')
    const select = await screen.findByLabelText('既存個体')
    await waitFor(() => {
      expect(within(select).getByRole('option', { name: /いち/ })).toBeInTheDocument()
    })
    await user.selectOptions(select, first.id)
    expect(screen.getByLabelText('まっしろミント使用済み')).toBeChecked()
    expect(screen.getByLabelText('種族')).toHaveValue('ピカチュウ')
    expect(screen.getByLabelText('フォルム')).toHaveValue('')
    expect(screen.getByLabelText('食材1')).toHaveValue('とくせんリンゴ')
    expect(screen.getByLabelText('食材3')).toHaveValue('')
    expect(screen.getByText(/画像候補「めざましコーヒー」・要確認/)).toBeInTheDocument()

    await user.selectOptions(select, '')
    expect(screen.getByLabelText('まっしろミント使用済み')).not.toBeChecked()
    expect(screen.getByLabelText('種族')).toHaveValue('ウパー')
    expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
    expect(screen.getByLabelText('タイプ')).toHaveValue('どく')
    expect(screen.getByLabelText('得意')).toHaveValue('食材')
    expect(screen.getByText(/画像候補「リラックスカカオ」/)).toBeInTheDocument()
    expect(screen.getByLabelText('食材3')).toHaveValue('')

    await user.selectOptions(select, second.id)
    expect(screen.getByLabelText('まっしろミント使用済み')).not.toBeChecked()
    expect(screen.getByLabelText('種族')).toHaveValue('イーブイ')
    expect(screen.getByLabelText('タイプ')).toHaveValue('ノーマル')
    expect(screen.getByLabelText('得意')).toHaveValue('スキル')
    expect(screen.getByLabelText('食材1')).toHaveValue('モーモーミルク')
    expect(screen.getByLabelText('食材2')).toHaveValue('あじわいキノコ')
    expect(screen.getByLabelText('食材3')).toHaveValue('')
    expect(screen.getAllByLabelText('個数')[2]).toHaveValue('3')
    await user.click(screen.getByRole('button', { name: '候補「マメミート」を使う' }))
    expect(screen.getByLabelText('食材3')).toHaveValue('マメミート')

    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()

    const repository = createIndexedDbRepository()
    expect(await repository.getIndividual(first.id)).toMatchObject({
      species: 'ピカチュウ',
      type: 'でんき',
    })
    expect(await repository.getIndividual(second.id)).toMatchObject({
      species: 'イーブイ',
      form: null,
      nickname: 'ウパー',
      type: 'ノーマル',
      specialty: 'スキル',
      level: 32,
    })
    expect((await repository.getIndividual(second.id))?.ingredients.map((slot) => slot.name)).toEqual([
      'モーモーミルク',
      'あじわいキノコ',
      'マメミート',
    ])
  })

  it('lets the user pick any individual even when similar candidates exist', async () => {
    const user = userEvent.setup()
    const renamed = await seedIndividual({
      species: 'ピカチュウ',
      nickname: '旧名',
      level: 25,
      type: 'でんき',
    })
    const decoy = await seedIndividual({
      species: 'ライチュウ',
      nickname: 'べつ',
      level: 32,
    })
    recognizeScreenshot.mockResolvedValue(
      detailResult(
        detailExtraction({
          nickname: { raw: '新名', value: '新名', status: 'ok', score: 0.9 },
        }),
      ),
    )
    renderImport()

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('新名')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('保存方法'), 'link')
    const detailSelect = await screen.findByLabelText('既存個体')
    await waitFor(() => {
      expect(within(detailSelect).getByRole('option', { name: /べつ/ })).toBeInTheDocument()
    })
    expect(within(detailSelect).getByRole('option', { name: /旧名/ })).toBeInTheDocument()
    expect(within(detailSelect).getByRole('group', { name: '候補' })).toBeInTheDocument()
    expect(within(detailSelect).getByRole('group', { name: 'すべての個体' })).toBeInTheDocument()

    await user.selectOptions(detailSelect, renamed.id)
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()

    const repository = createIndexedDbRepository()
    expect(await repository.getIndividual(renamed.id)).toMatchObject({
      nickname: '新名',
      species: 'ピカチュウ',
      type: 'でんき',
      level: 32,
    })
    expect(await repository.getIndividual(decoy.id)).toMatchObject({ nickname: 'べつ' })
  })

  it('blocks a new screenshot import until the current save finishes', async () => {
    const user = userEvent.setup()
    const base = createIndexedDbRepository()
    let releaseSave: (() => void) | undefined
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve
    })
    const repository: AppRepository = {
      ...base,
      async createIndividual(draft) {
        await saveGate
        return base.createIndividual(draft)
      },
      async listIndividuals() {
        await new Promise((resolve) => setTimeout(resolve, 80))
        return base.listIndividuals()
      },
    }
    recognizeScreenshot.mockResolvedValue(detailResult())
    renderImport(repository)

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['first'], 'detail-a.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    expect(await screen.findByRole('button', { name: '保存しています…' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '保存せず次へ' })).toBeDisabled()
    expect(screen.getByLabelText('画像を変更')).toBeDisabled()

    releaseSave?.()
    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()
    expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeEnabled()
    expect(await base.listIndividuals()).toHaveLength(1)
  })

  it('finalizes a saved individual even if reloading the roster fails', async () => {
    const user = userEvent.setup()
    const base = createIndexedDbRepository()
    let listCalls = 0
    const repository: AppRepository = {
      ...base,
      async listIndividuals() {
        listCalls += 1
        if (listCalls > 1) {
          throw new Error('手持ちを読み込めませんでした。')
        }
        return base.listIndividuals()
      },
    }
    recognizeScreenshot.mockResolvedValue(detailResult())
    renderImport(repository)

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['detail'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))

    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '手持ちに追加' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeEnabled()
    expect(await base.listIndividuals()).toHaveLength(1)
  })

  it('retries the latest failed screenshot after a canceled read settles later', async () => {
    const user = userEvent.setup()
    let resolveFirst: ((value: RecognitionOutput) => void) | undefined
    recognizeScreenshot
      .mockImplementationOnce(
        () =>
          new Promise<RecognitionOutput>((resolve) => {
            resolveFirst = resolve
          }),
      )
      .mockRejectedValueOnce(new Error('読み取りに失敗しました。'))
      .mockResolvedValueOnce(
        detailResult(
          detailExtraction({
            nickname: { raw: 'あと', value: 'あと', status: 'ok', score: 0.9 },
          }),
        ),
      )

    renderImport()
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['first'], 'detail-a.png', { type: 'image/png' }),
    )
    expect(await screen.findByText('端末内で読み取っています…')).toHaveClass('status-running')
    await user.click(screen.getByRole('button', { name: '中止' }))
    expect(await screen.findByText('取り込みをキャンセルしました。保存データは変更していません。')).not.toHaveClass('status-running')

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['second'], 'detail-b.png', { type: 'image/png' }),
    )
    expect(await screen.findByRole('button', { name: '再試行' })).toBeInTheDocument()
    expect(screen.getByRole('status')).not.toHaveClass('status-running')
    expect(screen.getByText('選択中: detail-b.png')).toBeInTheDocument()

    resolveFirst?.(detailResult())
    await waitFor(() => {
      expect(screen.getByText('選択中: detail-b.png')).toBeInTheDocument()
    })
    expect(screen.queryByDisplayValue('すず')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '再試行' }))
    expect(await screen.findByDisplayValue('あと')).toBeInTheDocument()
    expect(screen.getByRole('status')).not.toHaveClass('status-running')
    const retriedFile = recognizeScreenshot.mock.calls.at(-1)?.[0] as File
    expect(retriedFile.name).toBe('detail-b.png')
  })

  it('maps the fourth and fifth OCR subskill slots to Lv70 and Lv80', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(
      detailResult(
        detailExtraction({
          subskills: [
            { raw: 'おてつだいボーナス', value: 'おてつだいボーナス', status: 'ok', score: 0.9 },
            { raw: null, value: null, status: 'unread', score: null },
            { raw: null, value: null, status: 'unread', score: null },
            { raw: '睡眠EXPボーナス', value: '睡眠EXPボーナス', status: 'ok', score: 0.9 },
            { raw: 'スキルレベルアップM', value: 'スキルレベルアップM', status: 'ok', score: 0.9 },
          ],
        }),
      ),
    )
    const repository = createIndexedDbRepository()
    renderImport()

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('睡眠EXPボーナス')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()

    const saved = (await repository.listIndividuals())[0]
    expect(saved?.subskills).toEqual([
      { unlockLevel: 10, name: 'おてつだいボーナス' },
      { unlockLevel: 25, name: null },
      { unlockLevel: 50, name: null },
      { unlockLevel: 70, name: '睡眠EXPボーナス' },
      { unlockLevel: 80, name: 'スキルレベルアップM' },
    ])
  })

  it('fills and saves an unread main skill by form without using it to rank species or changing its level', async () => {
    const user = userEvent.setup()
    const extraction = detailExtraction({
      nickname: { raw: 'ピカチュウ', value: 'ピカチュウ', status: 'ok', score: 1 },
      mainSkillLevel: { raw: 'Lv.3', value: 3, status: 'ok', score: 1 },
    })
    extraction.ingredients.forEach((slot) => { slot.count.value = null })
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const skill = await screen.findByLabelText('メインスキル')
    expect(skill).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'ピカチュウ（通常）を選択' }))
    expect(skill).toHaveValue('エナジーチャージS')
    expect(screen.queryByText(/メインスキルが一致/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    expect(skill).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'ピカチュウ（ホリデー）を選択' }))
    expect(skill).toHaveValue('ゆめのかけらゲットS')
    expect(screen.queryByRole('button', { name: '候補「ゆめのかけらゲットS」を使う' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await createIndexedDbRepository().listIndividuals()
    expect(saved).toMatchObject({ form: 'ホリデー', mainSkill: 'ゆめのかけらゲットS', mainSkillLevel: 3 })
  })

  it('fills the full registered skill name and restores the OCR value on deferral', async () => {
    const user = userEvent.setup()
    const extraction = detailExtraction({
      nickname: { raw: 'クチート', value: 'クチート', status: 'ok', score: 1 },
      mainSkill: { raw: '食材セレクトS', value: '食材セレクトS', status: 'ok', score: 1 },
    })
    extraction.ingredients.forEach((slot) => { slot.count.value = null })
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const skill = await screen.findByLabelText('メインスキル')
    expect(skill).toHaveValue('かいりきバサミ(食材セレクトS)')
    expect(screen.getByText(/読取原文は「食材セレクトS」/)).toBeInTheDocument()
    await user.click(screen.getByText('基本情報を編集'))
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    expect(skill).toHaveValue('食材セレクトS')
    await user.clear(skill)
    await user.type(screen.getByLabelText('種族'), 'クチート{Enter}')
    expect(skill).toHaveValue('')
    await user.type(skill, '食材ゲットS{Enter}')
    expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
    await user.clear(screen.getByLabelText('種族'))
    await user.type(screen.getByLabelText('種族'), 'ウパー{Enter}')
    await user.type(screen.getByLabelText('フォルム'), 'パルデア{Enter}')
    expect(skill).toHaveValue('食材ゲットS')
  })

  it('narrows a main skill after species is entered and keeps the OCR text visible', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(
      detailResult(
        detailExtraction({
          nickname: { raw: 'リザードン', value: 'リザードン', status: 'ok', score: 0.9 },
          mainSkill: { raw: '食材ゲットS', value: '食材ゲットS', status: 'ok', score: 0.9 },
        }),
      ),
    )
    renderImport()

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('食材ゲットS')).toBeInTheDocument()
    expect(screen.getByLabelText('種族')).toHaveValue('')
    expect(screen.getByText(/ニックネームの可能性/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('種族'), 'リザードン{Enter}')
    expect(screen.getByText(/マスターのスキル「食材ゲットS」で候補を絞り込みました/)).toBeInTheDocument()
    expect(screen.getByLabelText('メインスキル')).toHaveValue('食材ゲットS')
  })

  it('does not offer a conflicting OCR spelling as a main skill replacement', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(
      detailResult(
        detailExtraction({
          nickname: { raw: 'リザードン', value: 'リザードン', status: 'ok', score: 0.9 },
          mainSkill: {
            raw: '料理パワーアップSS',
            value: '料理パワーアップS',
            status: 'corrected',
            score: 0.8,
          },
        }),
      ),
    )
    renderImport()

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('料理パワーアップS')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('種族'))
    await user.type(screen.getByLabelText('種族'), 'リザードン{Enter}')
    expect(screen.getByText(/マスターのスキル「食材ゲットS」と矛盾するため/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '候補「料理パワーアップSS」を使う' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '候補「料理パワーアップS」を使う' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('メインスキル')).toHaveValue('料理パワーアップS')
    await user.click(screen.getByRole('button', { name: '候補「食材ゲットS」を使う' }))
    expect(screen.getByLabelText('メインスキル')).toHaveValue('食材ゲットS')
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    expect(screen.getByLabelText('メインスキル')).toHaveValue('料理パワーアップS')
  })

  it('keeps a linked skill on an unread import and replaces it when the form changes', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({ species: 'ピカチュウ', mainSkill: '登録済み', mainSkillLevel: 4 })
    recognizeScreenshot.mockResolvedValue(detailResult())
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    await user.selectOptions(await screen.findByLabelText('保存方法'), 'link')
    await user.selectOptions(screen.getByLabelText('既存個体'), existing.id)
    expect(screen.getByLabelText('メインスキル')).toHaveValue('登録済み')
    await user.click(screen.getByText('基本情報を編集'))
    await user.type(screen.getByLabelText('フォルム'), 'ホリデー{Enter}')
    expect(screen.getByLabelText('メインスキル')).toHaveValue('ゆめのかけらゲットS')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await screen.findByText('個体を保存しました。')
    expect(await createIndexedDbRepository().getIndividual(existing.id)).toMatchObject({
      form: 'ホリデー', mainSkill: 'ゆめのかけらゲットS', mainSkillLevel: 4,
    })
  })

  it('keeps a dictionary-only species as a hint and does not fix a changeable skill', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(detailResult(detailExtraction({
      nickname: { raw: 'ジラーチ', value: 'ジラーチ', status: 'ok', score: 1 },
      mainSkill: { raw: '食材ゲットS', value: '食材ゲットS', status: 'ok', score: 1 },
    })))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByText(/表示名は辞書の種族名と一致/)).toBeInTheDocument()
    expect(screen.getByLabelText('種族')).not.toHaveValue('ジラーチ')
    await user.clear(screen.getByLabelText('種族'))
    await user.type(screen.getByLabelText('種族'), 'ピッピ{Enter}')
    expect(screen.getByText(/変更可能なスキル/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '候補「ゆびをふる」を使う' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('表示名')).toHaveValue('ジラーチ')
    expect(screen.getByLabelText('メインスキル')).toHaveValue('食材ゲットS')
  })

  it('offers Mew’s settings without filling an ingredient or overriding the current skill', async () => {
    const user = userEvent.setup()
    const skill = 'オールマイティー(食材ゲットS)'
    recognizeScreenshot.mockResolvedValue(detailResult(detailExtraction({
      nickname: { raw: 'ミュウ', value: 'ミュウ', status: 'ok', score: 1 },
      mainSkill: { raw: skill, value: skill, status: 'ok', score: 1 },
    })))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('ミュウ')
    expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
    const input = screen.getByLabelText<HTMLInputElement>('メインスキル')
    expect(input).toHaveValue(skill)
    await user.click(input)
    expect(screen.getByRole('option', { name: 'オールマイティー(ゆびをふる)' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.getByText(/ミュウのLv.60候補（変更可能）.*おいしいシッポ ×2/)).toBeInTheDocument()
    expect(screen.getByLabelText('食材1')).toHaveValue('')
    const count = screen.getAllByLabelText('個数')[2]
    await user.clear(count)
    await user.type(count, '2{Enter}')
    expect(screen.getByLabelText('食材3')).toHaveValue('')
    expect(screen.queryByRole('button', { name: '候補「オールマイティー」を使う' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await createIndexedDbRepository().listIndividuals()
    expect(saved).toMatchObject({ species: 'ミュウ', form: null, mainSkill: skill })
    expect(saved.ingredients.every((slot) => slot.name === null)).toBe(true)
  })

  describe('training preview before species selection', () => {
    const read = <T,>(value: T) => ({ raw: String(value), value, score: 1, status: 'ok' as const })
    function scan(mainSkill: string, food: string, counts: number[], inventory?: number) {
      const detail = detailExtraction({
        mainSkill: read(mainSkill), level: read(5), nature: read('まじめ'),
        subskills: [read('きのみの数S'), read('おてつだいボーナス'), read('最大所持数アップM'),
          read('食材確率アップM'), read('おてつだいスピードS')],
      })
      if (inventory) detail.observedInventory = read(inventory)
      detail.ingredients.forEach((slot, i) => {
        slot.image = ranked(food)
        slot.count = read(counts[i])
      })
      recognizeScreenshot.mockResolvedValueOnce(detailResult(detail))
    }

    it('compares a single Dragonite preview without changing the scan, settings or stored species', async () => {
      const user = userEvent.setup()
      const existing = await seedIndividual({ nickname: '比較用', species: 'ハクリュー' })
      const repository = createIndexedDbRepository()
      const before = await repository.listIndividuals()
      const settings = { ...DEFAULT_EVALUATION_SETTINGS, evolutionByIndividualId: { [existing.id]: '0148' } }
      scan('げんきチャージS', 'げきからハーブ', [2, 5, 7], 17)
      render(<MemoryRouter initialEntries={['/import']}><App repository={repository} evaluationSettings={settings} /></MemoryRouter>)
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'scan.png', { type: 'image/png' }))
      const card = await screen.findByRole('region', { name: '評価結果' })
      expect(screen.getByLabelText('種族')).toHaveValue('')
      expect(screen.getByLabelText('食材3')).toHaveValue('げきからハーブ')
      expect(card).toHaveTextContent('現在の種族は未確定')
      expect(within(card).getByText('カイリューまで育成した場合')).toBeVisible()
      expect(card).toHaveTextContent('ミニリュウ → ハクリュー → カイリュー')
      expect(card).toHaveTextContent('実用10.5点・SS')
      expect(card).toHaveTextContent('完成12点・SS')
      expect(card).not.toHaveTextContent('段階差')
      await user.selectOptions(screen.getByLabelText('用途（同順位の表示順）'), '育成済み')
      expect(card).toHaveTextContent('カイリューまで育成した場合')
      await user.click(within(card).getByRole('link', { name: '同じ育成先の手持ちと比較' }))
      const compare = await screen.findByRole('region', { name: '育成先で比較' })
      expect(compare).toHaveTextContent('共通の進化先: カイリュー')
      expect(compare).toHaveTextContent('比較用')
      expect(compare).toHaveTextContent('実用10.5点・SS')
      expect(compare).toHaveTextContent('完成12点・SS')
      expect(compare).not.toHaveTextContent('段階差')
      expect(await repository.listIndividuals()).toEqual(before)
      expect(settings.evolutionByIndividualId[existing.id]).toBe('0148')
      await user.click(screen.getByRole('link', { name: '取り込みに戻る' }))
      expect(card).toBeVisible()
      expect(screen.getByLabelText('種族')).toHaveValue('')
      await user.clear(screen.getByLabelText('食材3'))
      expect(card).toHaveTextContent('食材3枠の名前')
      await user.type(screen.getByLabelText('食材3'), 'げきからハーブ{Enter}')
      expect(card).toHaveTextContent('完成12点・SS')
      expect(screen.getByText(/メインスキルの読取原文/)).toHaveTextContent('げんきチャージS')
      expect(recognizeScreenshot).toHaveBeenCalledOnce()
      await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
      const saved = await screen.findByRole('region', { name: '保存した個体の評価' })
      expect(saved).toHaveTextContent('カイリューまで育成した場合')
      expect(saved).not.toHaveTextContent('段階差')
      const added = (await repository.listIndividuals()).find(({ id }) => id !== existing.id)!
      expect(added).toMatchObject({ species: null, form: null, specialty: null, type: null, level: 5 })
      expect(added).not.toHaveProperty('previewTargetId')
    })

    it('shows all branches and revalidates the target after selecting a current species', async () => {
      const user = userEvent.setup()
      scan('げんきオールS', 'とくせんリンゴ', [1, 2, 4])
      renderImport()
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'scan.png', { type: 'image/png' }))
      const card = await screen.findByRole('region', { name: '評価結果' })
      expect(card).toHaveTextContent('判定保留')
      expect(card).toHaveTextContent('ラルトス → キルリア → エルレイド')
      const select = within(card).getByLabelText('評価する進化先')
      expect(select).toHaveValue('')
      expect(within(select).getByRole('option', { name: /エルレイド/ })).toBeDisabled()
      await user.selectOptions(select, 'サーナイト')
      expect(card).toHaveTextContent('サーナイトまで育成した場合')
      expect(screen.getByLabelText('種族')).toHaveValue('')
      await user.click(screen.getByRole('button', { name: 'ラルトス（通常）を選択' }))
      expect(select).toHaveValue('')
      await user.selectOptions(select, 'エルレイド')
      expect(card).toHaveTextContent('エルレイドまで育成した場合')
      await user.click(screen.getByRole('button', { name: 'サーナイト（通常）を選択' }))
      expect(card).not.toHaveTextContent('エルレイド')
      expect(card).toHaveTextContent('サーナイト / 現在Lv5')
      expect(screen.getByLabelText('種族')).toHaveValue('サーナイト')
    })
  })

  describe('tied species guidance', () => {
    async function openSuggestions(detail: DetailExtraction) {
      const user = userEvent.setup()
      recognizeScreenshot.mockResolvedValue(detailResult(detail))
      renderImport()
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
      await user.click(await screen.findByText('基本情報を編集'))
      await user.click(screen.getByRole('link', { name: '種族の候補を確認' }))
      return user
    }

    it('keeps the tie for common evidence, updates on corrections and respects a manual choice', async () => {
      const detail = wooperExtraction()
      for (const slot of detail.ingredients.slice(1)) {
        slot.count = { raw: null, value: null, status: 'unread', score: null }
      }
      const user = await openSuggestions(detail)
      const species = screen.getByLabelText('種族')
      const type = screen.getByLabelText('タイプ')
      const tied = '同率首位は2件です。'
      expect(screen.getByText(tied)).toBeVisible()
      expect(screen.getByText(/タイプ、初期食材名.*確認すると/)).toBeVisible()
      expect(screen.getByText('タイプ みず 初期食材名 あじわいキノコ')).toBeVisible()
      expect(screen.getByText('タイプ どく 初期食材名 リラックスカカオ')).toBeVisible()
      expect(species).toHaveValue('')
      expect(type).toHaveValue('')
      expect(screen.getByLabelText('食材1')).toHaveValue('')

      await user.type(screen.getByLabelText('得意'), '食材{Enter}')
      expect(screen.getByText(tied)).toBeVisible()
      expect(species).toHaveValue('')
      await user.type(type, 'みず{Enter}')
      expect(screen.queryByText(tied)).not.toBeInTheDocument()
      expect(species).toHaveValue('ウパー')
      expect(screen.getByLabelText('フォルム')).toHaveValue('')
      await user.clear(type)
      expect(screen.getByText(tied)).toBeVisible()
      await user.type(screen.getByLabelText('食材1'), 'リラックスカカオ{Enter}')
      expect(screen.queryByText(tied)).not.toBeInTheDocument()
      expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
      await user.clear(screen.getByLabelText('食材1'))
      expect(screen.getByText(tied)).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'ウパー（通常）を選択' }))
      await user.type(type, 'どく{Enter}')
      expect(screen.queryByText(tied)).not.toBeInTheDocument()
      expect(screen.getByLabelText('フォルム')).toHaveValue('')
      expect(recognizeScreenshot).toHaveBeenCalledOnce()
    })

    it('uses differences beyond the visible three before reordering or expanding the list', async () => {
      const detail = detailExtraction({
        mainSkill: { raw: 'きのみバースト', value: 'きのみバースト', status: 'ok', score: 1 },
      })
      for (const slot of detail.ingredients) slot.count = { raw: null, value: null, status: 'unread', score: null }
      const user = await openSuggestions(detail)
      const group = within(screen.getByRole('group', { name: '種族・すがたの候補（推定）' }))
      const summary = () => group.getByText('同率首位は10件です。').parentElement!.textContent
      const original = summary()
      expect(original).toContain('タイプ、初期食材名')
      expect(group.getAllByText('タイプ くさ 初期食材名 とくせんエッグ')).toHaveLength(3)
      await user.selectOptions(group.getByLabelText('用途（同順位の表示順）'), '育成済み')
      expect(group.getByRole('button', { name: 'ラティオス（通常）を選択' })).toBeVisible()
      expect(summary()).toBe(original)
      await user.click(group.getByRole('button', { name: /ほかの候補を表示/ }))
      expect(group.getAllByRole('button', { name: /を選択/ }).length).toBeGreaterThan(3)
      expect(summary()).toBe(original)
      expect(screen.getByLabelText('種族')).toHaveValue('')
    })

    it('offers selection or deferral for indistinguishable forms after inventory ranking', async () => {
      const detail = detailExtraction({
        nickname: { raw: 'ピカチュウ', value: 'ピカチュウ', status: 'ok', score: 1 },
        mainSkill: { raw: 'エナジーチャージS', value: 'エナジーチャージS', status: 'ok', score: 1 },
        level: { raw: '5', value: 5, status: 'ok', score: 1 },
        observedInventory: { raw: '18', value: 18, status: 'ok', score: 1 },
      })
      for (const slot of detail.ingredients) slot.count = { raw: null, value: null, status: 'unread', score: null }
      const user = await openSuggestions(detail)
      expect(screen.getByText('同率首位は2件です。')).toBeVisible()
      expect(screen.getByText(/違いが見つかりません.*手動で選ぶ.*空欄で保留/)).toBeVisible()
      expect(screen.getByLabelText('種族')).toHaveValue('')
      await user.click(screen.getByRole('button', { name: 'ピカチュウ（ハロウィン・パープル）を選択' }))
      expect(screen.getByLabelText('フォルム')).toHaveValue('ハロウィン・パープル')
      await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
      expect(screen.getByLabelText('種族')).toHaveValue('')
    })
  })

  describe('species suggestion purpose', () => {
    function scan(mainSkill: string, food: string, inventory?: number) {
      const extraction = detailExtraction({
        mainSkill: { raw: mainSkill, value: mainSkill, status: 'ok', score: 1 },
        level: { raw: '5', value: 5, status: 'ok', score: 1 },
      })
      if (inventory) extraction.observedInventory = { raw: String(inventory), value: inventory, status: 'ok', score: 1 }
      extraction.ingredients.forEach((slot, i) => {
        slot.image = ranked(food)
        slot.count.value = [1, 2, 4][i]
      })
      recognizeScreenshot.mockResolvedValueOnce(detailResult(extraction))
    }

    function choices() {
      const group = screen.getByRole('group', { name: '種族・すがたの候補（推定）' })
      return within(group).getAllByRole('button', { name: /を選択/ }).map((button) => button.textContent)
    }

    it('reorders a tie within the matching inventories without picking the first species or changing a manual choice', async () => {
      const user = userEvent.setup()
      scan('エナジーチャージS', 'リラックスカカオ', 30)
      renderImport()
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
      await user.click(await screen.findByRole('link', { name: '種族の候補を確認' }))
      const purpose = screen.getByLabelText('用途（同順位の表示順）')
      expect(purpose).toHaveDisplayValue('指定なし')
      const original = choices()
      expect(original.slice(0, 2)).toEqual(['ベイリーフ（通常）を選択', 'メガニウム（通常）を選択'])
      await user.selectOptions(purpose, '育成済み')
      expect(choices().slice(0, 2)).toEqual([original[1], original[0]])
      expect(screen.getByText(/育成済みのため最終進化を優先/)).toBeInTheDocument()
      expect(screen.getByText('メガニウムまで育成した場合')).toBeVisible()
      expect(screen.getByLabelText('種族')).toHaveValue('')
      await user.selectOptions(purpose, '指定なし')
      expect(choices()).toEqual(original)
      await user.click(screen.getByRole('button', { name: 'メガニウム（通常）を選択' }))
      await user.selectOptions(purpose, '育成候補')
      expect(choices().slice(0, 2)).toEqual(['ベイリーフ（通常）を選択', 'メガニウム（通常）を選択中'])
      expect(screen.getByText(/育成候補のため進化前を優先/)).toBeInTheDocument()
      expect(recognizeScreenshot).toHaveBeenCalledTimes(1)
      await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
      await screen.findByText('個体を保存しました。')
      const [saved] = await createIndexedDbRepository().listIndividuals()
      expect(saved).toMatchObject({ species: 'メガニウム', form: null, nickname: 'すず' })
      expect(saved).not.toHaveProperty('suggestionPurpose')
    })

    it('sorts all forms before limiting the list, keeps a deferred selection and resets for the next scan', async () => {
      const user = userEvent.setup()
      scan('エナジーチャージS', 'とくせんリンゴ')
      scan('ゆびをふる', 'とくせんエッグ')
      renderImport()
      const upload = (label: string) =>
        user.upload(screen.getByLabelText(label), new File(['test'], 'detail.png', { type: 'image/png' }))
      await upload('PNG / JPEG を選ぶ')
      const purpose = await screen.findByLabelText('用途（同順位の表示順）')
      expect(choices()).toHaveLength(3)
      await user.selectOptions(purpose, '育成済み')
      expect(choices()).toEqual([
        'ピカチュウ（ハロウィン・オレンジ）を選択', 'ピカチュウ（ハロウィン・パープル）を選択',
        'ライチュウ（通常）を選択',
      ])
      await user.click(screen.getByRole('button', { name: 'ライチュウ（通常）を選択' }))
      await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
      await user.selectOptions(purpose, '育成候補')
      expect(screen.getByLabelText('種族')).toHaveValue('')
      expect(choices()[2]).toBe('ピチュー（通常）を選択')
      await user.click(screen.getByRole('button', { name: /ほかの候補を表示/ }))
      expect(choices()).toContain('ライチュウ（通常）を選択')
      await upload('画像を変更')
      const next = await screen.findByLabelText('用途（同順位の表示順）')
      expect(next).toHaveDisplayValue('指定なし')
      // 進化表に欠落がある同順位群は、段階が分かる候補も含めて動かさない。
      const original = choices()
      expect(screen.getByText(/進化表に欠落/)).toBeVisible()
      expect(original).toEqual(['トゲピー（通常）を選択', 'トゲチック（通常）を選択', 'トゲキッス（通常）を選択'])
      await user.selectOptions(next, '育成済み')
      expect(choices()).toEqual(original)
      expect(recognizeScreenshot).toHaveBeenCalledTimes(2)
    })
  })

  it('updates inventory ties after edits while preserving a different nickname and manual selection', async () => {
    const user = userEvent.setup()
    const extraction = detailExtraction({
      nickname: { raw: 'ピカチュウ', value: 'ピカチュウ', status: 'ok', score: 1 },
      mainSkill: { raw: 'げんきチャージS', value: 'げんきチャージS', status: 'ok', score: 1 },
      level: { raw: '25', value: 25, status: 'ok', score: 1 },
      observedInventory: { raw: '25個', value: 25, status: 'ok', score: 1 },
    })
    extraction.ingredients.forEach((slot, i) => {
      slot.image = ranked('とくせんエッグ')
      slot.count.value = [1, 2, 4][i]
    })
    extraction.subskills[0] = { raw: 'きのみの数S', value: 'きのみの数S', status: 'ok', score: 1 }
    extraction.subskills[1] = { raw: '最大所持数アップS', value: '最大所持数アップS', status: 'corrected', score: 0.4 }
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const species = await screen.findByLabelText('種族')
    const observed = screen.getByLabelText('最大所持数（表示値）')
    const level = screen.getByLabelText('Lv')
    expect(observed).toHaveValue('25')
    expect(species).toHaveValue('')
    expect(screen.getByText('チルタリスまで育成した場合')).toBeVisible()
    expect(screen.getByText(/照合を保留中/)).toBeInTheDocument()
    const skill = screen.getByLabelText('Lv.25')
    await user.clear(skill)
    await user.type(skill, '最大所持数アップS{Enter}')
    expect(species).toHaveValue('チルタリス')
    expect(screen.getByText(/所持数アップ分を除くと19個/)).toBeInTheDocument()
    expect(screen.getByText('最大所持数が一致（基準19個）')).toBeInTheDocument()
    expect(screen.getByText('最大所持数が不一致（基準12個）')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('おやすみリボンの累計加算'), '0')
    await user.clear(level)
    await user.type(level, '24{Enter}')
    expect(species).toHaveValue('')
    await user.clear(level)
    await user.type(level, '25{Enter}')
    expect(species).toHaveValue('チルタリス')
    await user.clear(observed)
    await user.type(observed, '18')
    expect(species).toHaveValue('チルット')
    await user.click(screen.getByRole('button', { name: 'チルタリス（通常）を選択' }))
    await user.clear(observed)
    expect(species).toHaveValue('チルタリス')
    expect(screen.getByLabelText('表示名')).toHaveValue('ピカチュウ')
    expect(screen.getAllByText('進化系列の第2段階').length).toBeGreaterThan(0)
  })

  it('uses the ribbon once per image and reranks ties after manual changes including unknown and zero', async () => {
    const user = userEvent.setup()
    const extraction = detailExtraction({
      mainSkill: { raw: 'げんきチャージS', value: 'げんきチャージS', status: 'ok', score: 1 },
      level: { raw: '5', value: 5, status: 'ok', score: 1 },
      observedInventory: { raw: '20個', value: 20, status: 'ok', score: 1 },
      ribbon: { bonus: 8, reason: 'matched' },
    })
    extraction.ingredients.forEach((slot, i) => {
      slot.image = ranked('とくせんエッグ')
      slot.count.value = [1, 2, 4][i]
    })
    recognizeScreenshot.mockResolvedValueOnce(detailResult(extraction))
      .mockResolvedValueOnce(detailResult({ ...extraction, ribbon: { bonus: null, reason: 'header' } }))
      .mockResolvedValueOnce(detailResult({ ...extraction, ribbon: {
        bonus: null, reason: 'partial',
        candidate: { edge: 'bottom', fraction: 0.5, hours: 2000, bonus: 8, distance: 0.05, gap: 0.13 },
      } }))
    renderImport()
    const input = screen.getByLabelText('PNG / JPEG を選ぶ')
    await user.upload(input, new File(['test'], 'first.png', { type: 'image/png' }))
    const species = await screen.findByLabelText('種族')
    const label = 'おやすみリボンの累計加算'
    const ribbon = screen.getByLabelText(label)
    expect(ribbon).toHaveValue('8')
    expect(screen.getByText(/画像からの推定は\+8個/)).toBeInTheDocument()
    expect(species).toHaveValue('チルット')
    await user.selectOptions(ribbon, '1')
    expect(species).toHaveValue('チルタリス')
    await user.selectOptions(ribbon, '')
    expect(species).toHaveValue('')
    expect(screen.getByText('最大所持数が一致（基準12個）')).toBeInTheDocument()
    expect(screen.getByText('最大所持数が一致（基準19個）')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('表示名'))
    expect(ribbon).toHaveValue('')
    await user.selectOptions(ribbon, '0')
    expect(screen.getByText('最大所持数が不一致（基準12個）')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'チルタリス（通常）を選択' }))
    await user.selectOptions(ribbon, '8')
    expect(species).toHaveValue('チルタリス')
    await user.upload(input, new File(['test'], 'second.png', { type: 'image/png' }))
    expect(await screen.findByText(/リボン欄を確認できませんでした/)).toBeInTheDocument()
    expect(screen.getByLabelText(label)).toHaveValue('')
    expect(screen.getByLabelText('種族')).toHaveValue('')
    await user.upload(input, new File(['test'], 'third.png', { type: 'image/png' }))
    const hint = await screen.findByText(/下側50%が部分一致/)
    expect(hint).toHaveTextContent('候補は2,000時間（+8個）')
    expect(hint).toHaveTextContent('距離 0.0500、次点との差 0.1300')
    expect(screen.getByLabelText(label)).toHaveValue('')
    expect(screen.getByLabelText('種族')).toHaveValue('')
    await user.selectOptions(screen.getByLabelText(label), '1')
    expect(screen.getByLabelText('種族')).toHaveValue('チルタリス')
  })

  it('breaks an inventory tie using locked slots without filling or saving a guessed level', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const extraction = detailExtraction({
      level: { raw: null, value: null, status: 'unread', score: null },
      observedInventory: { raw: '36個', value: 36, status: 'ok', score: 1 },
      mainSkill: { raw: '料理パワーアップS', value: '料理パワーアップS', status: 'ok', score: 1 },
      subskillLocks: [false, false, false, true, true],
    })
    const skills = ['睡眠EXPボーナス', '食材確率アップS', 'きのみの数S', null, '最大所持数アップL']
    skills.forEach((name, i) => {
      if (name) extraction.subskills[i] = { raw: name, value: name, status: 'ok', score: 1 }
    })
    const names = ['ほっこりポテト', 'モーモーミルク', 'あったかジンジャー']
    extraction.ingredients.forEach((slot, i) => {
      slot.count.value = [2, 6, 8][i]
      slot.image = { ...ranked(names[i]), clipped: true, state: 'unknown', accepted: false }
    })
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport(repository)
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const species = await screen.findByLabelText('種族')
    expect(species).toHaveValue('マスカーニャ')
    expect(screen.getByLabelText('Lv')).toHaveValue('')
    expect(screen.getByText(/ロック表示.*36個/)).toBeInTheDocument()
    expect(screen.getByText('最大所持数が一致（基準28個）')).toBeInTheDocument()
    const ribbon = screen.getByLabelText('おやすみリボンの累計加算')
    await user.selectOptions(ribbon, '0')
    expect(species).toHaveValue('')
    await user.selectOptions(ribbon, '')
    expect(species).toHaveValue('マスカーニャ')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    expect((await repository.listIndividuals())[0]).toMatchObject({ species: 'マスカーニャ', level: null })
  })

  it('prefills and saves the first regional candidate without changing the nickname', async () => {
    const user = userEvent.setup()
    const extraction = wooperExtraction()
    extraction.nickname = { raw: 'すず', value: 'すず', score: 1, status: 'ok' }
    extraction.ingredients[0].image = ranked('リラックスカカオ')
    extraction.ingredients[2].image = ranked('めざましコーヒー')
    extraction.level = { raw: '5', value: 5, status: 'ok', score: 1 }
    extraction.observedInventory = { raw: '9', value: 9, status: 'ok', score: 1 }
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('ウパー')
    expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
    expect(screen.getByLabelText('タイプ')).toHaveValue('どく')
    expect(screen.getByLabelText('得意')).toHaveValue('食材')
    expect(screen.queryByText(/タイプが一致|得意が一致/)).not.toBeInTheDocument()
    expect(screen.getByText(/第一候補「ウパー（パルデア）」を自動入力/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ウパー（パルデア）を選択中' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await createIndexedDbRepository().listIndividuals()
    expect(saved).toMatchObject({ species: 'ウパー', form: 'パルデア', nickname: 'すず', type: 'どく', specialty: '食材' })
  })

  it('restores the OCR pair on return to creation and drops the suggested form on manual species change', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({ species: 'イーブイ' })
    const extraction = wooperExtraction()
    extraction.ingredients[0].image = ranked('リラックスカカオ')
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const saveMode = await screen.findByLabelText('保存方法')
    await user.selectOptions(saveMode, 'link')
    await user.selectOptions(screen.getByLabelText('既存個体'), existing.id)
    expect(screen.getByLabelText('種族')).toHaveValue('イーブイ')
    expect(screen.getByLabelText('タイプ')).toHaveValue('ノーマル')
    expect(screen.getByLabelText('得意')).toHaveValue('スキル')
    await user.selectOptions(saveMode, 'create')
    expect(screen.getByLabelText('種族')).toHaveValue('ウパー')
    expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
    await user.click(screen.getByText('基本情報を編集'))
    await user.clear(screen.getByLabelText('種族'))
    await user.type(screen.getByLabelText('種族'), 'リザードン{Enter}')
    expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
    expect(screen.getByLabelText('タイプ')).toHaveValue('ほのお')
    expect(screen.getByLabelText('得意')).toHaveValue('食材')
    expect(screen.queryByText(/第一候補.*自動入力/)).not.toBeInTheDocument()
  })

  it('keeps manual traits and clears only automatic ones when the form is unknown', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(detailResult(regularWooperExtraction()))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const type = await screen.findByLabelText('タイプ')
    const specialty = screen.getByLabelText('得意')
    expect(type).toHaveValue('みず')
    await user.click(screen.getByText('基本情報を編集'))
    await user.clear(specialty)
    await user.type(specialty, 'きのみ{Enter}')
    expect(screen.getAllByText(/得意が不一致/).length).toBeGreaterThan(0)
    await user.type(screen.getByLabelText('種族'), 'バケッチャ{Enter}')
    expect(type).toHaveValue('')
    expect(specialty).toHaveValue('きのみ')
    await user.click(screen.getByRole('button', { name: 'ウパー（パルデア）を選択' }))
    expect(type).toHaveValue('どく')
    expect(specialty).toHaveValue('きのみ')
    await user.clear(type)
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await createIndexedDbRepository().listIndividuals()
    expect(saved).toMatchObject({ species: 'ウパー', form: 'パルデア', type: null, specialty: 'きのみ' })
  })

  it('explains missing species evidence and refreshes the guidance when a type is entered and cleared', async () => {
    const user = userEvent.setup()
    const detail = detailExtraction({
      nickname: { raw: null, value: null, status: 'unread', score: null },
      level: { raw: '5', value: 5, status: 'ok', score: 1 },
    })
    for (const slot of detail.ingredients) {
      slot.count = { raw: null, value: null, status: 'unread', score: null }
    }
    recognizeScreenshot.mockResolvedValue(detailResult(detail))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    await user.click(await screen.findByText('基本情報を編集'))
    await user.click(screen.getByRole('link', { name: '種族の候補を確認' }))
    const group = within(screen.getByRole('group', { name: '種族・すがたの候補（推定）' }))
    const species = screen.getByLabelText('種族')
    const missing = /種族の推定に必要な情報が不足/
    const guidance = group.getByText(missing)
    expect(guidance).toBeVisible()
    expect(guidance).toHaveTextContent(/タイプ.*メインスキル.*食材.*入力/)
    expect(guidance).toHaveTextContent(/種族.*直接選ぶ.*空欄で保留/)
    expect(group.queryByText(/該当する候補がありません/)).not.toBeInTheDocument()
    expect(group.queryByRole('button', { name: /を選択/ })).not.toBeInTheDocument()
    expect(species).toHaveValue('')

    await user.type(screen.getByLabelText('最大所持数（表示値）'), '10')
    expect(group.getByText(missing)).toHaveTextContent(/最大所持数.*同順位/)
    expect(group.queryByRole('button', { name: /を選択/ })).not.toBeInTheDocument()
    expect(species).toHaveValue('')

    const type = screen.getByLabelText('タイプ')
    await user.type(type, 'みず{Enter}')
    expect(group.queryByText(missing)).not.toBeInTheDocument()
    expect(group.getAllByRole('button', { name: /を選択/ }).length).toBeGreaterThan(0)
    await user.clear(type)
    expect(group.getByText(missing)).toBeVisible()
    expect(group.queryByRole('button', { name: /を選択/ })).not.toBeInTheDocument()
    expect(species).toHaveValue('')

    const specialty = screen.getByLabelText('得意')
    await user.type(specialty, 'スキル{Enter}')
    expect(group.getByText(/選択した得意を優先/)).toBeVisible()
    await user.clear(specialty)
    expect(group.queryByText(/選択した得意を優先/)).not.toBeInTheDocument()
    expect(group.getByText(missing)).toBeVisible()
  })

  it('hides the form field until a species is entered when no species matches', async () => {
    const user = userEvent.setup()
    const extraction = detailExtraction()
    extraction.ingredients.forEach((slot) => { slot.count.value = null })
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('')
    expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
    expect(screen.getByText(/該当する候補がありません/)).toBeInTheDocument()
    expect(screen.queryByText(/種族の推定に必要な情報が不足/)).not.toBeInTheDocument()
    await user.click(screen.getByText('基本情報を編集'))
    await user.type(screen.getByLabelText('種族'), '未登録')
    await user.tab()
    expect(screen.getByLabelText('種族')).toHaveValue('')
    expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('種族'), 'ピカチュウ{Enter}')
    expect(screen.getByLabelText('フォルム')).toHaveValue('')
  })

  it('keeps tied forms blank until the user selects one and allows deferral', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({ nickname: 'ウパー', species: 'ピカチュウ' })
    recognizeScreenshot.mockResolvedValue(detailResult(wooperExtraction()))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('種族')).toHaveValue('')
    expect(screen.getByLabelText('食材1')).toHaveValue('')
    expect(screen.getByLabelText('タイプ')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'ウパー（通常）を選択' }))
    expect(screen.getByLabelText('種族')).toHaveValue('ウパー')
    expect(screen.getByLabelText('フォルム')).toHaveValue('')
    expect(screen.getByLabelText('タイプ')).toHaveValue('みず')
    expect(screen.getByLabelText('得意')).toHaveValue('食材')
    expect(screen.getByLabelText('保存方法')).toHaveValue('create')
    expect(screen.getByLabelText('食材1')).toHaveValue('あじわいキノコ')
    expect(screen.getByLabelText('食材2')).toHaveValue('あじわいキノコ')
    expect(screen.getByLabelText('食材3')).toHaveValue('あじわいキノコ')
    expect(screen.queryByText(/食材と個数が一致/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ウパー（パルデア）を選択' }))
    expect(screen.getByLabelText('表示名')).toHaveValue('ウパー')
    expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
    expect(screen.getByLabelText('タイプ')).toHaveValue('どく')
    expect(screen.getByText(/Lv.60候補.*リラックスカカオ ×7.*めざましコーヒー ×7/)).toBeInTheDocument()
    expect(screen.getByLabelText('食材1')).toHaveValue('リラックスカカオ')
    expect(screen.getByLabelText('食材2')).toHaveValue('リラックスカカオ')
    expect(screen.getByLabelText('食材3')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: '種族候補から「めざましコーヒー」を使う' }))
    expect(screen.getByLabelText('食材3')).toHaveValue('めざましコーヒー')
    expect(screen.queryByText(/Lv.60の食材と個数が一致/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
    expect(screen.getByLabelText('種族')).toHaveValue('')
    expect(screen.getByLabelText('食材1')).toHaveValue('')
    expect(screen.getByLabelText('食材3')).toHaveValue('めざましコーヒー')
    expect(screen.getByLabelText('タイプ')).toHaveValue('')
    expect(screen.getByLabelText('得意')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'ウパー（パルデア）を選択' }))
    await user.type(screen.getByLabelText('表示名'), '2')
    expect(screen.getByText(/表示名の読取原文.*ウパー$/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const records = await createIndexedDbRepository().listIndividuals()
    expect(records).toHaveLength(2)
    expect(records.find((item) => item.id !== existing.id)).toMatchObject({
      species: 'ウパー', form: 'パルデア', nickname: 'ウパー2',
    })
    expect(rememberIngredientFeatureMock).not.toHaveBeenCalled()
  })

  it('preserves a stored trait and fills the other when linking an individual without a species', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({ type: 'どく' })
    recognizeScreenshot.mockResolvedValue(detailResult(regularWooperExtraction()))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    expect(await screen.findByLabelText('タイプ')).toHaveValue('みず')
    await user.selectOptions(screen.getByLabelText('保存方法'), 'link')
    await user.selectOptions(screen.getByLabelText('既存個体'), existing.id)
    expect(screen.getByLabelText('タイプ')).toHaveValue('どく')
    expect(screen.getByLabelText('得意')).toHaveValue('食材')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await screen.findByText('個体を保存しました。')
    expect(await createIndexedDbRepository().getIndividual(existing.id)).toMatchObject({ type: 'どく', specialty: '食材' })
  })

  it('retains a selected regular form when explicitly updating a regional individual', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({ species: 'ウパー', form: 'パルデア', nickname: '同名', type: 'どく' })
    recognizeScreenshot.mockResolvedValue(detailResult(wooperExtraction()))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    await user.click(await screen.findByRole('button', { name: 'ウパー（通常）を選択' }))
    await user.selectOptions(screen.getByLabelText('保存方法'), 'link')
    await user.selectOptions(await screen.findByLabelText('既存個体'), existing.id)
    expect(screen.getByLabelText('フォルム')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await screen.findByText('個体を保存しました。')
    expect(await createIndexedDbRepository().getIndividual(existing.id)).toMatchObject({
      species: 'ウパー', form: null, type: 'みず', specialty: '食材',
    })
  })

  it('offers a species matching just the nickname without filling it until selection', async () => {
    const user = userEvent.setup()
    const extraction = detailExtraction({
      nickname: { raw: 'ウパー', value: 'ウパー', score: 1, status: 'ok' },
    })
    extraction.ingredients.forEach((slot) => { slot.count.value = null })
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const nickname = await screen.findByLabelText('表示名')
    expect(screen.getByLabelText('種族')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'ウパー（通常）を選択' })).toBeInTheDocument()
    await user.clear(nickname)
    expect(screen.getByLabelText('種族')).toHaveValue('')
    expect(screen.getByLabelText('タイプ')).toHaveValue('')
    await user.type(nickname, 'リザードン')
    expect(screen.getByLabelText('種族')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'リザードン（通常）を選択' }))
    expect(screen.getByLabelText('タイプ')).toHaveValue('ほのお')
    expect(screen.getByLabelText('メインスキル')).toHaveValue('食材ゲットS')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
    await screen.findByText('個体を保存しました。')
    const [saved] = await createIndexedDbRepository().listIndividuals()
    expect(saved).toMatchObject({ species: 'リザードン', form: null, type: 'ほのお', mainSkill: '食材ゲットS' })
  })

  it.each([
    ['タイプ', 'どく', 'ウパー（パルデア）'],
    ['食材1', 'リラックスカカオ', 'ウパー（パルデア）'],
    ['個数', '4', 'ウパー（パルデア）'],
    ['メインスキル', '食材ゲットS', 'フシギダネ（通常）'],
    ['得意', 'スキル', 'ヤドン（通常）'],
  ])('only fills a unique leader after correcting %s', async (label, value, expected) => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(detailResult(label === '得意' ? detailExtraction() : wooperExtraction()))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const species = await screen.findByLabelText('種族')
    expect(species).toHaveValue('')
    const input = label === '個数' ? screen.getAllByLabelText(label)[1] : screen.getByLabelText(label)
    await user.clear(input)
    await user.type(input, value + '{Enter}')
    if (label === '得意' || label === 'メインスキル') {
      expect(species).toHaveValue('')
      expect(screen.getByRole('button', { name: expected + 'を選択' })).toBeInTheDocument()
    } else {
      expect(screen.getByRole('button', { name: expected + 'を選択中' })).toBeInTheDocument()
      expect(screen.getByText(new RegExp('第一候補「' + expected + '」'))).toBeInTheDocument()
    }
    expect(input).toHaveValue(value)
  })

  it('keeps the linked species and explicit deferral when the evidence changes', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({ species: 'イーブイ' })
    recognizeScreenshot.mockResolvedValue(detailResult(wooperExtraction()))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    const mode = await screen.findByLabelText('保存方法')
    await user.selectOptions(mode, 'link')
    await user.selectOptions(screen.getByLabelText('既存個体'), existing.id)
    const type = screen.getByLabelText('タイプ')
    await user.clear(type)
    await user.type(type, 'どく{Enter}')
    expect(screen.getByLabelText('種族')).toHaveValue('イーブイ')
    await user.selectOptions(mode, 'create')
    expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
    await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
    await user.clear(type)
    expect(screen.getByLabelText('種族')).toHaveValue('')
  })

  it('uses edits for new suggestions and keeps the original OCR skill visible', async () => {
    const user = userEvent.setup()
    const extraction = detailExtraction({
      mainSkill: { raw: '料理パワーアップSS', value: '料理パワーアップS', score: 0.84, status: 'corrected' },
    })
    extraction.ingredients[0].image = ranked('マメミート')
    recognizeScreenshot.mockResolvedValue(detailResult(extraction))
    renderImport()
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
    await user.clear(await screen.findByLabelText('種族'))
    await user.type(screen.getByLabelText('種族'), 'リザードン{Enter}')
    expect(screen.getByText(/と矛盾するため/)).toBeInTheDocument()
    expect(screen.getByText(/画像候補「マメミート」を自動入力/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText('メインスキル'))
    await user.type(screen.getByLabelText('メインスキル'), '食材ゲットS{Enter}')
    expect(screen.queryByText(/と矛盾するため/)).not.toBeInTheDocument()
    expect(screen.getByText(/読取原文.*料理パワーアップSS/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText('食材1'))
    await user.type(screen.getByLabelText('食材1'), 'あじわいキノコ{Enter}')
    expect(screen.getAllByText(/初期の食材と個数が不一致/).length).toBeGreaterThan(0)
    expect(screen.getByText(/確認済み.*画像候補/)).toBeInTheDocument()
    expect(screen.getByLabelText('食材1')).toHaveValue('あじわいキノコ')
  })

  it.each([false, true])('refreshes the first form on dictionary retry unless deferred (deferred: %s)', async (deferred) => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue({ ...detailResult(wooperExtraction()), dictionaryError: '辞書の読み込み失敗' })
    const retry = vi.spyOn(dictionary, 'suggestIngredients').mockResolvedValue({
      matches: [ranked('リラックスカカオ'), null, null], error: null,
    })
    try {
      renderImport()
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
      expect(await screen.findByLabelText('種族')).toHaveValue('')
      if (deferred) {
        await user.click(screen.getByRole('button', { name: 'ウパー（通常）を選択' }))
        await user.click(screen.getByRole('button', { name: '種族・すがたを保留' }))
      }
      await user.click(screen.getByRole('button', { name: '食材辞書を再試行' }))
      expect(screen.getByLabelText('食材1')).toHaveValue('')
      expect(screen.getByText('画像候補「リラックスカカオ」・要確認')).toBeInTheDocument()
      expect(screen.getByLabelText('食材2')).toHaveValue(deferred ? '' : 'リラックスカカオ')
      expect(screen.getByLabelText('種族')).toHaveValue(deferred ? '' : 'ウパー')
      if (deferred) expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
      else expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
      expect(screen.getByLabelText('タイプ')).toHaveValue(deferred ? '' : 'どく')
      expect(screen.getByLabelText('得意')).toHaveValue(deferred ? '' : '食材')
      await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
      await screen.findByText('個体を保存しました。')
      const [saved] = await createIndexedDbRepository().listIndividuals()
      expect(saved).toMatchObject({ species: deferred ? null : 'ウパー', form: deferred ? null : 'パルデア' })
    } finally {
      retry.mockRestore()
    }
  })

  it('fills untouched slots on dictionary retry and preserves manual edits and deletions', async () => {
    const user = userEvent.setup()
    const extraction = detailExtraction()
    extraction.ingredients[1].count = { raw: null, value: null, status: 'unread', score: null }
    extraction.ingredients[2].image = ranked('あまいミツ')
    extraction.ingredients[2].count.value = 7
    recognizeScreenshot.mockResolvedValue({ ...detailResult(extraction), dictionaryError: '配信された食材辞書が空です。' })
    const retry = vi.spyOn(dictionary, 'suggestIngredients').mockResolvedValue({
      matches: [
        ranked('あまいミツ'),
        ranked('あんみんトマト', 'あまいミツ', 'マメミート'),
        ranked('とくせんリンゴ', 'ほっこりポテト', 'あんみんトマト'),
      ],
      error: null,
    })
    try {
      renderImport()
      await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), new File(['test'], 'detail.png', { type: 'image/png' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('空')
      await user.clear(screen.getByLabelText('種族'))
      await user.type(screen.getByLabelText('種族'), 'フシギダネ{Enter}')
      await user.clear(screen.getByLabelText('食材1'))
      await user.type(screen.getByLabelText('食材1'), 'モーモーミルク{Enter}')
      await user.type(screen.getAllByLabelText('個数')[1], '4{Enter}')
      expect(screen.getByLabelText('食材3')).toHaveValue('あまいミツ')
      await user.clear(screen.getByLabelText('食材3'))
      await user.click(screen.getByRole('button', { name: '食材辞書を再試行' }))
      expect(await screen.findByText(/画像候補「あまいミツ」/)).toBeInTheDocument()
      expect(screen.getByLabelText('食材1')).toHaveValue('モーモーミルク')
      expect(screen.getByLabelText('食材2')).toHaveValue('あんみんトマト')
      expect(screen.getAllByLabelText('個数')[1]).toHaveValue('4')
      expect(screen.queryByText(/候補「マメミート」/)).not.toBeInTheDocument()
      expect(screen.getByLabelText('食材3')).toHaveValue('')
      expect(screen.getByRole('button', { name: '候補「ほっこりポテト」を使う' })).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: '候補「あんみんトマト」を使う' })).toHaveLength(2)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(recognizeScreenshot).toHaveBeenCalledOnce()
      expect(retry).toHaveBeenCalledWith(detailResult().features, { retry: true, allowLocalFeatures: true })
      await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
      await screen.findByText('個体を保存しました。')
      const [saved] = await createIndexedDbRepository().listIndividuals()
      expect(saved.ingredients.map((slot) => slot.name)).toEqual(['モーモーミルク', 'あんみんトマト', null])
      expect(rememberIngredientFeatureMock).toHaveBeenCalledExactlyOnceWith('モーモーミルク', detailResult().features[0])
    } finally {
      retry.mockRestore()
    }
  })
})
