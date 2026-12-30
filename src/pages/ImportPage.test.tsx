import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import { createIndexedDbRepository } from '../storage/repository.ts'
import { loadLocalIngredientFeatures } from '../ocr/featureStore.ts'
import type { RecognitionOutput } from '../ocr/pipeline.ts'
import type { DetailExtraction } from '../ocr/types.ts'

const recognizeScreenshot = vi.fn()

vi.mock('../ocr/pipeline.ts', () => ({
  recognizeScreenshot: (...args: unknown[]) => recognizeScreenshot(...args),
}))

function renderImport() {
  return render(
    <MemoryRouter initialEntries={['/import']}>
      <App />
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

describe('Import page', () => {
  beforeEach(() => {
    recognizeScreenshot.mockReset()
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
    const detail: DetailExtraction = {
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
    }

    recognizeScreenshot
      .mockResolvedValueOnce({
        kind: 'detail',
        backend: 'wasm',
        elapsedMs: 10,
        width: 1206,
        height: 2622,
        features: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
        detail,
      } satisfies RecognitionOutput)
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
})
