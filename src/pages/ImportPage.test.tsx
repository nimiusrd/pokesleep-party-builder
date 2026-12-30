import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import { createEmptyDraft } from '../domain/individual.ts'
import { createIndexedDbRepository, type AppRepository } from '../storage/repository.ts'
import { loadLocalIngredientFeatures } from '../ocr/featureStore.ts'
import type { RecognitionOutput } from '../ocr/pipeline.ts'
import type { DetailExtraction } from '../ocr/types.ts'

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

function partyResult(): RecognitionOutput {
  return {
    kind: 'party',
    backend: 'wasm',
    elapsedMs: 12,
    width: 1000,
    height: 2000,
    features: [],
    party: {
      kind: 'party',
      slots: [
        {
          index: 0,
          occupancy: 'filled',
          displayName: { raw: 'ピカチュウ', value: 'ピカチュウ', status: 'ok', score: 0.9 },
          level: { raw: 'Lv25', value: 25, status: 'ok', score: 0.9 },
        },
        {
          index: 1,
          occupancy: 'empty',
          displayName: { raw: null, value: null, status: 'empty', score: null },
          level: { raw: null, value: null, status: 'empty', score: null },
        },
        {
          index: 2,
          occupancy: 'unread',
          displayName: { raw: null, value: null, status: 'unread', score: null },
          level: { raw: null, value: null, status: 'unread', score: null },
        },
        {
          index: 3,
          occupancy: 'filled',
          displayName: { raw: 'イーブイ', value: 'イーブイ', status: 'ok', score: 0.9 },
          level: { raw: 'Lv10', value: 10, status: 'ok', score: 0.9 },
        },
        {
          index: 4,
          occupancy: 'filled',
          displayName: { raw: 'カビゴン', value: 'カビゴン', status: 'ok', score: 0.9 },
          level: { raw: 'Lv30', value: 30, status: 'ok', score: 0.9 },
        },
      ],
    },
  }
}

function detailExtraction(overrides: Partial<DetailExtraction> = {}): DetailExtraction {
  return {
    kind: 'detail',
    nickname: { raw: 'すず', value: 'すず', status: 'ok', score: 0.9 },
    speciesHint: { raw: null, value: null, status: 'unread', score: null },
    level: { raw: '32', value: 32, status: 'ok', score: 0.9 },
    sp: { raw: '10', value: 10, status: 'ok', score: 0.9 },
    nature: { raw: 'ずぶとい', value: 'ずぶとい', status: 'ok', score: 0.9 },
    mainSkill: { raw: null, value: null, status: 'unread', score: null },
    mainSkillLevel: { raw: null, value: null, status: 'unread', score: null },
    ingredients: [
      {
        name: { raw: null, value: null, status: 'needs-review', score: null },
        count: { raw: 'x2', value: 2, status: 'ok', score: 0.9 },
        candidate: null,
        candidateScore: null,
      },
      {
        name: { raw: null, value: null, status: 'needs-review', score: null },
        count: { raw: 'x1', value: 1, status: 'ok', score: 0.9 },
        candidate: null,
        candidateScore: null,
      },
      {
        name: { raw: null, value: null, status: 'needs-review', score: null },
        count: { raw: 'x4', value: 4, status: 'ok', score: 0.9 },
        candidate: null,
        candidateScore: null,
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

function detailResult(
  detail: DetailExtraction = detailExtraction(),
  features: RecognitionOutput['features'] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
): RecognitionOutput {
  return {
    kind: 'detail',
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

  it('shows processing, review, and cancel without writing on cancel', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(partyResult())
    const repository = createIndexedDbRepository()
    renderImport()

    const file = new File(['synthetic'], 'party.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), file)

    expect(await screen.findByDisplayValue('ピカチュウ')).toBeInTheDocument()
    expect(screen.getByText(/2枠（空き）/)).toBeInTheDocument()
    expect(screen.getByText(/3枠（読み取り失敗）/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(await screen.findByText('取り込みをキャンセルしました。保存データは変更していません。')).toBeInTheDocument()
    expect(await repository.listIndividuals()).toHaveLength(0)
    expect(await repository.listParties()).toHaveLength(0)
  })

  it('lets the user continue with manual input after a recognition failure', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockRejectedValue(new Error('初期化に失敗しました。'))
    renderImport()

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    const file = new File(['synthetic'], 'detail.jpg', { type: 'image/jpeg' })
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), file)

    expect(await screen.findByRole('button', { name: '再試行' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手入力で続ける' }))
    await user.type(screen.getByLabelText('ニックネーム'), 'て入力')
    await user.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(async () => {
      const repository = createIndexedDbRepository()
      const individuals = await repository.listIndividuals()
      expect(individuals).toHaveLength(1)
      expect(individuals[0]?.nickname).toBe('て入力')
    })
  })

  it('does not leave created individuals when a later party slot fails validation', async () => {
    const user = userEvent.setup()
    recognizeScreenshot.mockResolvedValue(partyResult())
    const repository = createIndexedDbRepository()
    renderImport()

    const file = new File(['synthetic'], 'party.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), file)
    expect(await screen.findByDisplayValue('ピカチュウ')).toBeInTheDocument()

    const saveMethods = screen.getAllByLabelText('保存方法')
    await user.selectOptions(saveMethods[2], 'link')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('3枠で紐付ける個体を選んでください。')
    expect(await repository.listIndividuals()).toHaveLength(0)
    expect(await repository.listParties()).toHaveLength(0)
  })

  it('does not learn leftover ingredient features after a later detail read fails', async () => {
    const user = userEvent.setup()
    recognizeScreenshot
      .mockResolvedValueOnce(detailResult())
      .mockRejectedValueOnce(new Error('読み取りに失敗しました。'))

    renderImport()
    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['first'], 'detail-ok.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['second'], 'detail-fail.png', { type: 'image/png' }),
    )
    expect(await screen.findByRole('button', { name: '手入力で続ける' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '手入力で続ける' }))
    await user.type(screen.getByLabelText('食材1'), 'とくせんリンゴ')
    await user.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(async () => {
      expect(await loadLocalIngredientFeatures()).toEqual({})
    })
  })

  it('keeps a saved individual when ingredient feature learning fails', async () => {
    const user = userEvent.setup()
    rememberIngredientFeatureMock.mockRejectedValue(new Error('食材候補を保存できませんでした。'))
    recognizeScreenshot.mockResolvedValue(detailResult())
    const repository = createIndexedDbRepository()
    renderImport()

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
    await user.type(screen.getByLabelText('食材1'), 'とくせんリンゴ')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()
    expect(rememberIngredientFeatureMock).toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '保存' })).not.toBeInTheDocument()
    expect(await repository.listIndividuals()).toHaveLength(1)
  })

  it('preserves unread fields when updating an existing individual', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({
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

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
    expect(screen.getByLabelText('種族')).toHaveValue('')

    await user.selectOptions(screen.getByLabelText('保存方法'), 'link')
    const select = await screen.findByLabelText('既存個体')
    await waitFor(() => {
      expect(within(select).getByRole('option', { name: /すず/ })).toBeInTheDocument()
    })
    await user.selectOptions(select, existing.id)

    expect(screen.getByLabelText('種族')).toHaveValue('ピカチュウ')
    expect(screen.getByLabelText('フォルム')).toHaveValue('通常')
    expect(screen.getByLabelText('タイプ')).toHaveValue('でんき')
    expect(screen.getByLabelText('得意')).toHaveValue('きのみ')
    expect(screen.getByLabelText('食材1')).toHaveValue('とくせんリンゴ')
    expect(screen.getByLabelText('食材2')).toHaveValue('とくせんエッグ')
    expect(screen.getByLabelText('食材3')).toHaveValue('リラックスカカオ')

    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()

    const repository = createIndexedDbRepository()
    const saved = await repository.getIndividual(existing.id)
    expect(saved).toMatchObject({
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
        { name: null, count: null },
      ],
    })
    recognizeScreenshot.mockResolvedValue(detailResult())
    renderImport()

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('保存方法'), 'link')
    const select = await screen.findByLabelText('既存個体')
    await waitFor(() => {
      expect(within(select).getByRole('option', { name: /いち/ })).toBeInTheDocument()
    })
    await user.selectOptions(select, first.id)
    expect(screen.getByLabelText('種族')).toHaveValue('ピカチュウ')
    expect(screen.getByLabelText('食材1')).toHaveValue('とくせんリンゴ')

    await user.selectOptions(select, '')
    expect(screen.getByLabelText('種族')).toHaveValue('')
    expect(screen.getByLabelText('タイプ')).toHaveValue('')
    expect(screen.getByLabelText('食材1')).toHaveValue('')

    await user.selectOptions(select, second.id)
    expect(screen.getByLabelText('種族')).toHaveValue('イーブイ')
    expect(screen.getByLabelText('タイプ')).toHaveValue('ノーマル')
    expect(screen.getByLabelText('得意')).toHaveValue('スキル')
    expect(screen.getByLabelText('食材1')).toHaveValue('モーモーミルク')
    expect(screen.getByLabelText('食材2')).toHaveValue('あじわいキノコ')

    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()

    const repository = createIndexedDbRepository()
    expect(await repository.getIndividual(first.id)).toMatchObject({
      species: 'ピカチュウ',
      type: 'でんき',
    })
    expect(await repository.getIndividual(second.id)).toMatchObject({
      species: 'イーブイ',
      nickname: 'すず',
      type: 'ノーマル',
      specialty: 'スキル',
      level: 32,
    })
    expect((await repository.getIndividual(second.id))?.ingredients.map((slot) => slot.name)).toEqual([
      'モーモーミルク',
      'あじわいキノコ',
      null,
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

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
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
    await user.click(screen.getByRole('button', { name: '保存' }))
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

  it('lets a party slot link to an individual outside the similar candidates', async () => {
    const user = userEvent.setup()
    const similar = await seedIndividual({
      nickname: 'ピカチュウ',
      level: 25,
    })
    const other = await seedIndividual({
      nickname: '別個体',
      species: 'イーブイ',
      level: 8,
    })
    recognizeScreenshot.mockResolvedValue(partyResult())
    renderImport()

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'party.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('ピカチュウ')).toBeInTheDocument()

    const saveMethods = screen.getAllByLabelText('保存方法')
    await user.selectOptions(saveMethods[0], 'link')
    const slotSelect = (await screen.findAllByLabelText('既存個体'))[0]
    await waitFor(() => {
      expect(within(slotSelect).getByRole('option', { name: /ピカチュウ/ })).toBeInTheDocument()
    })
    expect(within(slotSelect).getByRole('option', { name: /別個体/ })).toBeInTheDocument()
    expect(within(slotSelect).getByRole('group', { name: '候補' })).toBeInTheDocument()
    expect(within(slotSelect).getByRole('group', { name: 'すべての個体' })).toBeInTheDocument()

    await user.selectOptions(slotSelect, other.id)
    await user.selectOptions(saveMethods[2], 'empty')
    await user.selectOptions(saveMethods[3], 'empty')
    await user.selectOptions(saveMethods[4], 'empty')
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByText('編成を保存しました。')).toBeInTheDocument()

    const repository = createIndexedDbRepository()
    const parties = await repository.listParties()
    expect(parties).toHaveLength(1)
    expect(parties[0]?.slots[0]).toBe(other.id)
    expect(await repository.getIndividual(similar.id)).toBeDefined()
    expect(await repository.listIndividuals()).toHaveLength(2)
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

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['first'], 'detail-a.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('button', { name: '保存しています…' })).toBeInTheDocument()
    expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeDisabled()

    releaseSave?.()
    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()
    expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeEnabled()
    expect(await base.listIndividuals()).toHaveLength(1)
  })

  it('blocks a new party import until the current save finishes', async () => {
    const user = userEvent.setup()
    const base = createIndexedDbRepository()
    let releaseSave: (() => void) | undefined
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve
    })
    const repository: AppRepository = {
      ...base,
      async saveImportedParty(input) {
        await saveGate
        return base.saveImportedParty(input)
      },
      async listIndividuals() {
        await new Promise((resolve) => setTimeout(resolve, 80))
        return base.listIndividuals()
      },
    }
    recognizeScreenshot.mockResolvedValue(partyResult())
    renderImport(repository)

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['party'], 'party.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('ピカチュウ')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('button', { name: '保存しています…' })).toBeInTheDocument()
    expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeDisabled()

    releaseSave?.()
    expect(await screen.findByText('編成を保存しました。')).toBeInTheDocument()
    expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeEnabled()
    expect(await base.listParties()).toHaveLength(1)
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

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['detail'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('すず')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('個体を保存しました。')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '保存' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeEnabled()
    expect(await base.listIndividuals()).toHaveLength(1)
  })

  it('finalizes a saved party even if reloading the roster fails', async () => {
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
    recognizeScreenshot.mockResolvedValue(partyResult())
    renderImport(repository)

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['party'], 'party.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('ピカチュウ')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('編成を保存しました。')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '保存' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeEnabled()
    expect(await base.listParties()).toHaveLength(1)
    expect(await base.listIndividuals()).toHaveLength(4)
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
    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['first'], 'detail-a.png', { type: 'image/png' }),
    )
    expect(await screen.findByText('端末内で読み取っています…')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '中止' }))
    expect(await screen.findByText('取り込みをキャンセルしました。保存データは変更していません。')).toBeInTheDocument()

    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['second'], 'detail-b.png', { type: 'image/png' }),
    )
    expect(await screen.findByRole('button', { name: '再試行' })).toBeInTheDocument()
    expect(screen.getByText('選択中: detail-b.png')).toBeInTheDocument()

    resolveFirst?.(detailResult())
    await waitFor(() => {
      expect(screen.getByText('選択中: detail-b.png')).toBeInTheDocument()
    })
    expect(screen.queryByDisplayValue('すず')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '再試行' }))
    expect(await screen.findByDisplayValue('あと')).toBeInTheDocument()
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

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('睡眠EXPボーナス')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '保存' }))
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

  it('narrows a confirmed main skill after species is entered and keeps the OCR text until manual use', async () => {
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

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('食材ゲットS')).toBeInTheDocument()
    expect(screen.getByText(/ニックネームのため/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('種族'), 'リザードン')
    expect(screen.getByText(/確認済みスキル「食材ゲットS」で候補を絞り込みました/)).toBeInTheDocument()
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

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(
      screen.getByLabelText('PNG / JPEG を選ぶ'),
      new File(['synthetic'], 'detail.png', { type: 'image/png' }),
    )
    expect(await screen.findByDisplayValue('料理パワーアップS')).toBeInTheDocument()
    await user.type(screen.getByLabelText('種族'), 'リザードン')
    expect(screen.getByText(/確認済みスキル「食材ゲットS」と矛盾するため/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '候補「料理パワーアップSS」を使う' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '候補「料理パワーアップS」を使う' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('メインスキル')).toHaveValue('料理パワーアップS')
  })

  it('reads multiple screenshots, shows queue progress, and saves only confirmed items', async () => {
    const user = userEvent.setup()
    let badAttempts = 0
    recognizeScreenshot.mockImplementation(async (file: File) => {
      if (file.name === 'bad.png') {
        badAttempts += 1
        if (badAttempts === 1) {
          throw new Error('画像を展開できませんでした。')
        }
      }
      return detailResult(
        detailExtraction({
          nickname: { raw: file.name, value: file.name, status: 'ok', score: 0.9 },
        }),
      )
    })
    const repository = createIndexedDbRepository()
    renderImport()

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), [
      new File(['ok-a'], 'ok-a.png', { type: 'image/png' }),
      new File(['bad'], 'bad.png', { type: 'image/png' }),
      new File(['ok-b'], 'ok-b.png', { type: 'image/png' }),
    ])

    expect(await screen.findByText('進捗 3 / 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1. ok-a.png' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '2. bad.png' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '3. ok-b.png' })).toBeInTheDocument()
    expect(screen.getByText((_, node) => node?.textContent === '順番 1 / 個体詳細 / 確認待ち')).toBeInTheDocument()
    expect(screen.getByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 失敗')).toBeInTheDocument()
    expect(screen.getByLabelText('画面種別 1')).toHaveValue('detail')

    await user.click(screen.getByRole('button', { name: '1. ok-a.png' }))
    expect(await screen.findByDisplayValue('ok-a.png')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: '確認済みにする' })[0]!)

    await user.click(screen.getByRole('button', { name: '選択した確認済みを保存' }))
    expect(await screen.findByText('選択した内容を保存しました。残りの画像を確認できます。')).toBeInTheDocument()
    expect(await repository.listIndividuals()).toHaveLength(1)
    expect((await repository.listIndividuals())[0]?.nickname).toBe('ok-a.png')

    await user.click(screen.getByRole('button', { name: '失敗した画像だけ再試行' }))
    expect(
      await screen.findByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 確認待ち'),
    ).toBeInTheDocument()
    expect(recognizeScreenshot.mock.calls.filter((call) => (call[0] as File).name === 'ok-a.png')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(await screen.findByText('取り込みをキャンセルしました。保存データは変更していません。')).toBeInTheDocument()
    expect(await repository.listIndividuals()).toHaveLength(1)
  })

  it('keeps confirmed edits when multi-image reading is canceled mid-run', async () => {
    const user = userEvent.setup()
    let releaseSecond: (() => void) | undefined
    let twoAttempts = 0
    recognizeScreenshot.mockImplementation(async (file: File) => {
      if (file.name === 'two.png') {
        twoAttempts += 1
        if (twoAttempts === 1) {
          await new Promise<void>((resolve) => {
            releaseSecond = resolve
          })
        }
      }
      return detailResult(
        detailExtraction({
          nickname: { raw: file.name, value: file.name, status: 'ok', score: 0.9 },
        }),
      )
    })
    const repository = createIndexedDbRepository()
    renderImport()

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), [
      new File(['one'], 'one.png', { type: 'image/png' }),
      new File(['two'], 'two.png', { type: 'image/png' }),
    ])

    expect(await screen.findByText((_, node) => node?.textContent === '順番 1 / 個体詳細 / 確認待ち')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '1. one.png' }))
    expect(await screen.findByDisplayValue('one.png')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: '確認済みにする' })[0]!)
    await user.clear(screen.getByLabelText('ニックネーム'))
    await user.type(screen.getByLabelText('ニックネーム'), '保持')
    await user.click(screen.getAllByRole('button', { name: '確認済みにする' })[0]!)

    await user.click(screen.getByRole('button', { name: '中止' }))
    releaseSecond?.()
    expect(await screen.findByText('読み取りを中止しました。確認済みの編集は保持しています。保存データは変更していません。')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '1. one.png' }))
    expect(screen.getByDisplayValue('保持')).toBeInTheDocument()
    expect(await repository.listIndividuals()).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: '残りの画像を読み取る' }))
    expect(await screen.findByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 確認待ち')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '1. one.png' }))
    expect(screen.getByDisplayValue('保持')).toBeInTheDocument()
  })

  it('warns before saving conflicting updates to the same individual', async () => {
    const user = userEvent.setup()
    const existing = await seedIndividual({ nickname: '共有', species: 'ピカチュウ' })
    recognizeScreenshot.mockImplementation(async (file: File) =>
      detailResult(
        detailExtraction({
          nickname: { raw: file.name, value: file.name, status: 'ok', score: 0.9 },
        }),
      ),
    )
    renderImport()

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), [
      new File(['a'], 'a.png', { type: 'image/png' }),
      new File(['b'], 'b.png', { type: 'image/png' }),
    ])
    expect(await screen.findByText('進捗 2 / 2')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '1. a.png' }))
    await user.selectOptions(screen.getByLabelText('保存方法'), 'link')
    const firstSelect = await screen.findByLabelText('既存個体')
    await waitFor(() => {
      expect(within(firstSelect).getByRole('option', { name: /共有/ })).toBeInTheDocument()
    })
    await user.selectOptions(firstSelect, existing.id)
    await user.click(screen.getAllByRole('button', { name: '確認済みにする' })[0]!)

    await user.click(screen.getByRole('button', { name: '2. b.png' }))
    await user.selectOptions(screen.getByLabelText('保存方法'), 'link')
    const secondSelect = await screen.findByLabelText('既存個体')
    await user.selectOptions(secondSelect, existing.id)
    const confirmButtons = screen.getAllByRole('button', { name: '確認済みにする' })
    await user.click(confirmButtons[confirmButtons.length - 1]!)

    expect(await screen.findByText(/同じ個体への更新が競合しています/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '選択した確認済みを保存' }))
    expect(await screen.findByText('同じ個体への更新が複数あります。内容を確認してから保存してください。')).toBeInTheDocument()
    expect(await createIndexedDbRepository().getIndividual(existing.id)).toMatchObject({ nickname: '共有' })
  })

  it('keeps edits, confirmations, and saves made while later images are still processing', async () => {
    const user = userEvent.setup()
    let releaseSecond: (() => void) | undefined
    recognizeScreenshot.mockImplementation(async (file: File) => {
      if (file.name === 'two.png') {
        await new Promise<void>((resolve) => {
          releaseSecond = resolve
        })
      }
      return detailResult(
        detailExtraction({
          nickname: { raw: file.name, value: file.name, status: 'ok', score: 0.9 },
        }),
      )
    })
    const repository = createIndexedDbRepository()
    renderImport()

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), [
      new File(['one'], 'one.png', { type: 'image/png' }),
      new File(['two'], 'two.png', { type: 'image/png' }),
    ])

    expect(await screen.findByText((_, node) => node?.textContent === '順番 1 / 個体詳細 / 確認待ち')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '1. one.png' }))
    expect(await screen.findByDisplayValue('one.png')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('ニックネーム'))
    await user.type(screen.getByLabelText('ニックネーム'), '保持編集')
    await user.click(screen.getAllByRole('button', { name: '確認済みにする' })[0]!)
    await user.click(screen.getByRole('button', { name: '選択した確認済みを保存' }))
    expect(await screen.findByText('選択した内容を保存しました。残りの画像は端末内で読み取り中です。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '中止' })).toBeInTheDocument()
    expect(await repository.listIndividuals()).toHaveLength(1)

    releaseSecond?.()
    expect(await screen.findByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 確認待ち')).toBeInTheDocument()
    expect(screen.getByText((_, node) => node?.textContent === '順番 1 / 個体詳細 / 保存済み / 確認済み')).toBeInTheDocument()
    expect(await repository.listIndividuals()).toHaveLength(1)
    expect((await repository.listIndividuals())[0]?.nickname).toBe('保持編集')
  })

  it('retries only the selected failed image and keeps batch retry for every failure', async () => {
    const user = userEvent.setup()
    const attempts = new Map<string, number>()
    recognizeScreenshot.mockImplementation(async (file: File) => {
      const count = (attempts.get(file.name) ?? 0) + 1
      attempts.set(file.name, count)
      if (count === 1) {
        throw new Error('画像を展開できませんでした。')
      }
      return detailResult(
        detailExtraction({
          nickname: { raw: file.name, value: file.name, status: 'ok', score: 0.9 },
        }),
      )
    })
    renderImport()

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), [
      new File(['bad-a'], 'bad-a.png', { type: 'image/png' }),
      new File(['bad-b'], 'bad-b.png', { type: 'image/png' }),
    ])

    expect(await screen.findByText((_, node) => node?.textContent === '順番 1 / 個体詳細 / 失敗')).toBeInTheDocument()
    expect(screen.getByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 失敗')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'この画像を再試行' })[0]!)
    expect(await screen.findByText((_, node) => node?.textContent === '順番 1 / 個体詳細 / 確認待ち')).toBeInTheDocument()
    expect(screen.getByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 失敗')).toBeInTheDocument()
    expect(attempts.get('bad-a.png')).toBe(2)
    expect(attempts.get('bad-b.png')).toBe(1)

    await user.click(screen.getByRole('button', { name: '失敗した画像だけ再試行' }))
    expect(await screen.findByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 確認待ち')).toBeInTheDocument()
    expect(attempts.get('bad-a.png')).toBe(2)
    expect(attempts.get('bad-b.png')).toBe(2)
  })

  it('keeps later OCR results when an earlier image is saved during recognition', async () => {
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
    }
    let releaseSecond: (() => void) | undefined
    recognizeScreenshot.mockImplementation(async (file: File) => {
      if (file.name === 'two.png') {
        await new Promise<void>((resolve) => {
          releaseSecond = resolve
        })
      }
      return detailResult(
        detailExtraction({
          nickname: { raw: file.name, value: file.name, status: 'ok', score: 0.9 },
        }),
      )
    })
    renderImport(repository)

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), [
      new File(['one'], 'one.png', { type: 'image/png' }),
      new File(['two'], 'two.png', { type: 'image/png' }),
    ])

    expect(await screen.findByText((_, node) => node?.textContent === '順番 1 / 個体詳細 / 確認待ち')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '1. one.png' }))
    await user.click(screen.getAllByRole('button', { name: '確認済みにする' })[0]!)
    await user.click(screen.getByRole('button', { name: '選択した確認済みを保存' }))
    expect(await screen.findByRole('button', { name: '保存しています…' })).toBeInTheDocument()

    releaseSecond?.()
    expect(await screen.findByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 確認待ち')).toBeInTheDocument()

    releaseSave?.()
    expect(await screen.findByText('選択した内容を保存しました。残りの画像を確認できます。')).toBeInTheDocument()
    expect(screen.getByText((_, node) => node?.textContent === '順番 1 / 個体詳細 / 保存済み / 確認済み')).toBeInTheDocument()
    expect(screen.getByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 確認待ち')).toBeInTheDocument()
    expect(screen.queryByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 処理中')).not.toBeInTheDocument()
    expect(await base.listIndividuals()).toHaveLength(1)
  })

  it('keeps the running state and cancel button when opening manual review during processing', async () => {
    const user = userEvent.setup()
    let releaseSecond: (() => void) | undefined
    recognizeScreenshot.mockImplementation(async (file: File) => {
      if (file.name === 'bad.png') {
        throw new Error('画像を展開できませんでした。')
      }
      if (file.name === 'two.png') {
        await new Promise<void>((resolve) => {
          releaseSecond = resolve
        })
      }
      return detailResult(
        detailExtraction({
          nickname: { raw: file.name, value: file.name, status: 'ok', score: 0.9 },
        }),
      )
    })
    renderImport()

    await user.click(screen.getByRole('radio', { name: '個体詳細' }))
    await user.upload(screen.getByLabelText('PNG / JPEG を選ぶ'), [
      new File(['bad'], 'bad.png', { type: 'image/png' }),
      new File(['two'], 'two.png', { type: 'image/png' }),
      new File(['three'], 'three.png', { type: 'image/png' }),
    ])

    expect(await screen.findByText((_, node) => node?.textContent === '順番 1 / 個体詳細 / 失敗')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: '手入力で続ける' })[0]!)
    expect(screen.getByRole('button', { name: '中止' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '残りの画像を読み取る' })).not.toBeInTheDocument()
    expect(screen.getByText('手入力で項目を埋められます。残りの画像は端末内で読み取り中です。')).toBeInTheDocument()

    releaseSecond?.()
    expect(await screen.findByText((_, node) => node?.textContent === '順番 2 / 個体詳細 / 確認待ち')).toBeInTheDocument()
    expect(await screen.findByText((_, node) => node?.textContent === '順番 3 / 個体詳細 / 確認待ち')).toBeInTheDocument()
  })
})
