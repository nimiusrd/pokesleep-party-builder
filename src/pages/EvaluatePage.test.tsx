import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'
import { createEmptyDraft } from '../domain/individual.ts'
import { createParty } from '../domain/party.ts'
import { EVALUATION_SETTINGS_KEY } from '../domain/evaluationSettings.ts'
import { createIndexedDbRepository } from '../storage/repository.ts'

function renderEvaluate(repository = createIndexedDbRepository()) {
  return render(
    <MemoryRouter initialEntries={['/evaluate']}>
      <App repository={repository} />
    </MemoryRouter>,
  )
}

describe('Evaluate page', () => {
  it('shows trained defaults, lets the user change target level, and switch to current', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'クワッス',
      nickname: 'くわ',
      level: 18,
      type: 'みず',
      specialty: '食材',
      nature: 'ようき',
      ingredients: [
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ふといながねぎ', count: 2 },
        { name: 'ピュアなオイル', count: 6 },
      ],
    })
    renderEvaluate(repository)

    expect(await screen.findByRole('radio', { name: '育成後' })).toBeChecked()
    expect(screen.getByLabelText('目標Lv')).toHaveValue(60)
    expect(await screen.findByText('育成後の仮定: ウェーニバル / Lv60')).toBeInTheDocument()
    expect(screen.getByText(/タイプ: かくとう/)).toBeInTheDocument()

    const target = screen.getByLabelText('目標Lv')
    await user.clear(target)
    await user.type(target, '30')
    await user.tab()
    expect(await screen.findByText('育成後の仮定: ウェーニバル / Lv30')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: '現在' }))
    expect(await screen.findByText('現在の仮定: クワッス / Lv18')).toBeInTheDocument()
    expect(screen.getByText(/タイプ: みず/)).toBeInTheDocument()

    const stored = JSON.parse(localStorage.getItem(EVALUATION_SETTINGS_KEY) ?? '{}') as {
      mode: string
      targetLevel: number
    }
    expect(stored.mode).toBe('current')
    expect(stored.targetLevel).toBe(30)
  })

  it('asks for an Eevee branch and keeps trial placement from rewriting saved data', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const eevee = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'イーブイ',
      nickname: 'ぶい',
      level: 22,
      type: 'ノーマル',
      specialty: 'スキル',
    })
    await repository.saveParty(createParty('元の編成', [eevee.id, null, null, null, null]))
    renderEvaluate(repository)

    expect(await screen.findByText('育成後の仮定: イーブイ / Lv60')).toBeInTheDocument()
    expect(screen.getByText(/分岐があるので選んでください/)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('ぶいの仮定する姿'), 'シャワーズ')
    expect(await screen.findByText('育成後の仮定: シャワーズ / Lv60')).toBeInTheDocument()
    expect(screen.getByText(/タイプ: みず/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '仮の1枠に追加' }))
    await user.click(screen.getByRole('button', { name: 'ぶいを仮の1枠に入れる' }))
    expect(screen.getByText(/1枠: ぶい \/ イーブイ/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '仮の編成の確認' })).toHaveTextContent('みず 1')

    await user.click(screen.getByRole('button', { name: '仮の編成を取り消す' }))
    expect(screen.getByText('1枠: 空き')).toBeInTheDocument()

    const savedIndividual = await repository.getIndividual(eevee.id)
    const savedParty = (await repository.listParties())[0]
    expect(savedIndividual?.species).toBe('イーブイ')
    expect(savedIndividual?.level).toBe(22)
    expect(savedParty?.slots[0]).toBe(eevee.id)
    await waitFor(() => {
      expect(screen.getByText('保存済みの編成は 1 件のまま残っています。')).toBeInTheDocument()
    })
  })
})
