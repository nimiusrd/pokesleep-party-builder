import { render, screen, waitFor, within } from '@testing-library/react'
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
  it('searches comparison choices by display name and keeps the selected form distinct', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    await repository.createIndividual({ ...createEmptyDraft(), species: 'ウパー' })
    const regional = await repository.createIndividual({ ...createEmptyDraft(), species: 'ウパー', form: 'パルデア' })
    renderEvaluate(repository)
    const select = await screen.findByRole('combobox', { name: '比較する種族' })
    await user.type(select, 'ぱるであ')
    const options = within(screen.getByRole('listbox', { name: '比較する種族の候補' }))
    await user.click(options.getByRole('option', { name: 'ウパー（パルデア）' }))
    expect(select).toHaveValue('ウパー（パルデア）')
    expect(screen.getByRole('link', { name: 'ウパー（パルデア）の同種を比較' }))
      .toHaveAttribute('href', `/compare?from=${regional.id}`)
  })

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
    expect(screen.getByLabelText('目標Lv')).toHaveValue('60')
    expect(await screen.findByText('育成後の仮定: ウェーニバル / Lv60', { selector: '.status' })).toBeInTheDocument()
    expect(screen.getByText(/タイプ: かくとう/)).toBeInTheDocument()

    const target = screen.getByLabelText('目標Lv')
    await user.clear(target)
    await user.type(target, '30{Enter}')
    await user.tab()
    expect(await screen.findByText('育成後の仮定: ウェーニバル / Lv30', { selector: '.status' })).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: '現在' }))
    expect(await screen.findByText('現在の仮定: クワッス / Lv18', { selector: '.status' })).toBeInTheDocument()
    expect(screen.getByText(/タイプ: みず/)).toBeInTheDocument()

    const stored = JSON.parse(localStorage.getItem(EVALUATION_SETTINGS_KEY) ?? '{}') as {
      mode: string
      targetLevel: number
    }
    expect(stored.mode).toBe('current')
    expect(stored.targetLevel).toBe(30)
  })

  it('shows role rank details, pending judgment, and rank changes from role or target', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ピカチュウ',
      nickname: 'きのみ',
      level: 12,
      specialty: 'きのみ',
      nature: 'いじっぱり',
      ingredients: [
        { name: 'とくせんリンゴ', count: 1 },
        { name: 'あったかジンジャー', count: 2 },
        { name: 'マメミート', count: 3 },
      ],
      subskills: [
        { unlockLevel: 10, name: 'おてつだいスピードS' },
        { unlockLevel: 25, name: '最大所持数アップS' },
        { unlockLevel: 50, name: 'きのみの数S' },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: null },
      ],
    })
    await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'クワッス',
      nickname: 'ほけつ',
      level: 10,
      specialty: '食材',
      nature: null,
      ingredients: [
        { name: 'ワカクサ大豆', count: 2 },
        { name: 'ふといながねぎ', count: 2 },
        { name: 'ピュアなオイル', count: 6 },
      ],
    })
    renderEvaluate(repository)

    expect(await screen.findByText('育成後の仮定: ライチュウ / Lv60', { selector: '.status' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'きのみの役割ランク' })).toHaveTextContent('ランク:')
    expect(screen.getByRole('region', { name: 'きのみの役割ランク' })).toHaveTextContent('きのみ役')
    expect(screen.getByRole('region', { name: 'ほけつの役割ランク' })).toHaveTextContent('判定保留')
    expect(screen.getByRole('region', { name: 'ほけつの役割ランク' })).toHaveTextContent('不足項目: 性格')
    expect(screen.getAllByText(/アプリ独自の判断/).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('radio', { name: '食材役' }))
    expect(await screen.findByRole('region', { name: 'きのみの役割ランク' })).toHaveTextContent('食材役')

    const target = screen.getByLabelText('目標Lv')
    await user.clear(target)
    await user.type(target, '49{Enter}')
    await user.tab()
    expect(await screen.findByText('育成後の仮定: ライチュウ / Lv49', { selector: '.status' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'きのみの役割ランク' })).toHaveTextContent('未解放')
    expect(screen.getByRole('region', { name: 'きのみの役割ランク' })).toHaveTextContent('きのみの数S')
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

    expect(await screen.findByText('育成後の仮定: イーブイ / Lv60', { selector: '.status' })).toBeInTheDocument()
    expect(screen.getByText(/分岐があるので選んでください/)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('ぶいの仮定する姿'), 'シャワーズ')
    expect(await screen.findByText('育成後の仮定: シャワーズ / Lv60', { selector: '.status' })).toBeInTheDocument()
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

describe('v2 evaluation list', () => {
  it('displays the cap and sorts on final rank even when a lower rank scores more', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    for (const [nickname, nature, skills] of [
      ['上限あり', 'ゆうかん', ['おてつだいスピードM', 'おてつだいボーナス', '睡眠EXPボーナス']],
      ['上限なし', 'まじめ', ['きのみの数S', 'おてつだいスピードM', '睡眠EXPボーナス']],
      ['理想', 'ゆうかん', ['きのみの数S', 'おてつだいスピードM', 'おてつだいボーナス']],
    ] as const) {
      await repository.createIndividual({
        ...createEmptyDraft(),
        species: 'ピカチュウ',
        nickname,
        nature,
        level: 12,
        subskills: skills.map((name, index) => ({ unlockLevel: [10, 25, 50][index], name })),
      })
    }
    renderEvaluate(repository)
    const capped = await screen.findByRole('region', { name: '上限ありの役割ランク' })
    expect(capped).toHaveTextContent('評価表 v2')
    expect(capped).toHaveTextContent('9点・仮S → B')
    expect(capped).toHaveTextContent('上限B きのみの数Sなし')
    await user.click(screen.getByRole('checkbox', { name: /役割特化の確定ランク順/ }))
    await user.click(screen.getByRole('radio', { name: 'おてつだいボーナス重視' }))
    const [ideal, good, limited] = screen.getAllByRole('region', { name: /の役割ランク$/ })
    expect(ideal).toHaveTextContent('おてつだいボーナス重視のランク: SSS')
    expect(ideal).toHaveTextContent('役割特化9点・S')
    expect(ideal).toHaveTextContent('おてつだいボーナス重視13点・SSS')
    expect(good).toHaveTextContent('7点・A')
    expect(limited).toBe(capped)
  })
})
