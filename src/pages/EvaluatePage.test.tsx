import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'
import { createBackupDocument, parseBackupText, serializeBackup } from '../domain/backup.ts'
import { createEmptyDraft } from '../domain/individual.ts'
import { createParty } from '../domain/party.ts'
import { EVALUATION_SETTINGS_KEY } from '../domain/evaluationSettings.ts'
import { SUBSKILL_UNLOCK_LEVELS } from '../domain/types.ts'
import { createIndexedDbRepository } from '../storage/repository.ts'

function renderEvaluate(repository = createIndexedDbRepository()) {
  return render(
    <MemoryRouter initialEntries={['/roster']}>
      <App repository={repository} />
    </MemoryRouter>,
  )
}

describe('Roster evaluation', () => {
  it('shows all three gains when combining full seed upgrades and mint beats either alone', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const soy = { name: 'ワカクサ大豆', count: null }
    const names = ['おてつだいスピードS', '食材確率アップS', 'おてつだいボーナス', 'げんき回復ボーナス', '睡眠EXPボーナス']
    const member = await repository.createIndividual({
      ...createEmptyDraft(), species: 'クワッス', level: 25, nature: 'ずぶとい', ingredients: [soy, soy, soy],
      subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] })),
    })
    renderEvaluate(repository)
    const toggle = await screen.findByRole('button', { name: 'クワッスの評価の詳細' })
    expect(toggle.querySelectorAll('.item-gain')).toHaveLength(3)
    expect(within(toggle).getByText('たね2個でSSへ（+3点）')).toHaveAttribute('data-item', 'seed')
    expect(within(toggle).getByText('ミントでSSへ（+1点）')).toHaveAttribute('data-item', 'mint')
    expect(within(toggle).getByText('タネ＋ミントでSSSへ（+4点）')).toHaveAttribute('data-item', 'both')
    expect(toggle.querySelectorAll('[data-gain="rank"]')).toHaveLength(3)
    expect(toggle).toHaveAccessibleDescription(/たね2個でSSへ（\+3点） ミントでSSへ（\+1点） タネ＋ミントでSSSへ（\+4点）/)
    expect(toggle).not.toHaveTextContent(/抽選|最良|最大/)
    await user.click(toggle)
    await user.click(screen.getByText('サブスキルのたね'))
    const effect = await screen.findByRole('table', { name: 'Lv.25〜70の完成評価の変化' })
    expect(effect).toHaveTextContent('たねのみS → SS12点+3点 SSへ')
    expect(effect).toHaveTextContent('ミントのみS → SS10点+1点 SSへ')
    expect(effect).toHaveTextContent('併用S → SSS13点+4点 SSSへ')
    expect(within(effect).getByText('+3点 SSへ')).toHaveAttribute('data-item', 'seed')
    expect(within(effect).getByText('+1点 SSへ')).toHaveAttribute('data-item', 'mint')
    expect(within(effect).getByText('+4点 SSSへ')).toHaveAttribute('data-item', 'both')
    expect(screen.queryByRole('group', { name: 'たねの抽選結果' })).not.toBeInTheDocument()
    expect(await repository.getIndividual(member.id)).toEqual(member)
  })

  it('shows only the combined badge when both items are needed to reach SS', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const soy = { name: 'ワカクサ大豆', count: null }
    const names = ['おてつだいスピードS', '食材確率アップS', '最大所持数アップS', 'げんき回復ボーナス', '睡眠EXPボーナス']
    await repository.createIndividual({
      ...createEmptyDraft(), species: 'クワッス', level: 50, nature: 'ずぶとい', ingredients: [soy, soy, soy],
      subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] })),
    })
    renderEvaluate(repository)
    const toggle = await screen.findByRole('button', { name: 'クワッスの評価の詳細' })
    expect(within(toggle).getByText('タネ＋ミントでSSへ（+4点）')).toBeVisible()
    expect(toggle.querySelectorAll('.item-gain')).toHaveLength(1)
    expect(toggle).toHaveAccessibleDescription(/タネ＋ミントでSSへ（\+4点）/)
    expect(toggle.getAttribute('aria-description')).not.toMatch(/たね| ミントで/)
    await user.click(toggle)
    await user.click(screen.getByText('サブスキルのたね'))
    const effect = await screen.findByRole('table', { name: 'Lv.50〜70の完成評価の変化' })
    expect(screen.getByText('すべて強化（たね4個）')).toBeVisible()
    expect(effect).toHaveTextContent('たねのみA → S9点+3点')
    expect(effect).toHaveTextContent('ミントのみA → A7点+1点')
    expect(effect.querySelectorAll('.item-gain')).toHaveLength(1)
    expect(within(effect).getByText('+4点 SSへ')).toHaveAttribute('data-item', 'both')
  })

  it('shows the mint comparison and common cap without a seed target, but holds unknown natures', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const skills = ['おてつだいスピードM', 'おてつだいボーナス', 'げんき回復ボーナス', '最大所持数アップL', '睡眠EXPボーナス']
    const draft = {
      ...createEmptyDraft(), species: 'ヒコザル', level: 25,
      subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: skills[i] })),
    }
    await repository.createIndividual({ ...draft, nature: 'ひかえめ' })
    await repository.createIndividual({ ...draft, nickname: '未確認' })
    renderEvaluate(repository)
    const toggle = await screen.findByRole('button', { name: 'ヒコザルの評価の詳細' })
    expect(toggle.querySelector('.item-gain')).toBeNull()
    expect(toggle.getAttribute('aria-description')).not.toContain('ミントで')
    expect(screen.getByRole('button', { name: '未確認の評価の詳細' }).querySelector('.item-gain')).toBeNull()
    await user.click(toggle)
    await user.click(screen.getByText('まっしろミント'))
    const effect = await screen.findByRole('table', { name: 'Lv.25〜70の完成評価の変化' })
    expect(effect).toBeVisible()
    expect(effect).toHaveTextContent('ミントのみB → B5点+1点')
    expect(effect.querySelector('.item-gain')).toBeNull()
    expect(effect).not.toHaveTextContent(/たね|併用/)
    await user.click(screen.getByText('実用・完成の詳しい比較'))
    const period = await screen.findByRole('region', { name: 'Lv.25〜70' })
    expect(period).toBeVisible()
    expect(period).toHaveTextContent('たねは使用不可')
    expect(period).toHaveTextContent('全条件共通 上限B スキル確率補正が0点')
    expect(period).toHaveTextContent('ミントのみB 5点+1点')
    expect(period).not.toHaveTextContent('併用')
    await user.click(screen.getByRole('button', { name: '未確認の評価の詳細' }))
    const unknown = within(screen.getByRole('region', { name: '未確認の役割ランク' }))
    await user.click(unknown.getByText('まっしろミント'))
    expect(await unknown.findByText(/評価と差分は判定保留.*性格/)).toBeVisible()
    expect(unknown.queryByRole('table')).not.toBeInTheDocument()
  })

  it('keeps the original nature when recording mint use and only offers seeds afterwards', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const skills = ['食材確率アップS', 'おてつだいボーナス', 'げんき回復ボーナス', 'おてつだいスピードS', '睡眠EXPボーナス']
    const nuts = { name: 'ひとくちナッツ', count: null }
    const member = await repository.createIndividual({
      ...createEmptyDraft(), species: 'エルフーン', level: 51, nature: 'ひかえめ', ingredients: [nuts, nuts, nuts],
      subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: skills[i] })),
    })
    renderEvaluate(repository)
    await user.click(await screen.findByRole('button', { name: '評価設定' }))
    await user.click(screen.getByRole('radio', { name: '実用' }))
    await user.click(screen.getByRole('button', { name: 'エルフーンの評価の詳細' }))
    await user.click(screen.getByText('まっしろミント'))
    const effect = await screen.findByRole('table', { name: 'Lv.51〜69の実用評価の変化' })
    expect(effect).toBeVisible()
    expect(within(effect).getByRole('row', { name: '未使用 SS 11.3点 —' })).toBeVisible()
    expect(within(effect).getByRole('row', { name: 'たねのみ SS → SSS 13.3点 +2点 SSSへ' })).toBeVisible()
    expect(within(effect).getByRole('row', { name: 'ミントのみ SS → S 9.8点 -1.5点' })).toBeVisible()
    expect(within(effect).getByRole('row', { name: '併用 SS → SS 11.8点 +0.5点 SSのまま' })).toBeVisible()
    const comparison = screen.getByText('たね1個の実用・完成比較と必要個数')
    expect(comparison.closest('details')).not.toHaveAttribute('open')
    await user.click(comparison)
    const table = screen.getByRole('table', { name: 'Lv.51〜69の評価比較' })
    expect(table).toBeVisible()
    expect(table).toHaveTextContent('未使用SS 11.3点')
    expect(table).toHaveTextContent('ミントのみS 9.8点-1.5点')
    expect(table).toHaveTextContent('たねのみSSS 13.3点+2点')
    expect(table).toHaveTextContent('併用SS 11.8点+0.5点')
    expect(await repository.getIndividual(member.id)).toEqual(member)

    await user.click(screen.getByText('記録を確認'))
    await user.click(await screen.findByRole('button', { name: '編集' }))
    await user.click(screen.getByLabelText('まっしろミント使用済み'))
    expect(screen.getByLabelText('性格')).toHaveValue('ひかえめ')
    expect(screen.getByRole('region', { name: '保存前の評価' })).toHaveTextContent('S 9.8点')
    const preview = screen.getByRole('region', { name: '保存前の評価' })
    expect(within(preview).getByText('Lv.70 たね2個でSSSへ（+3点）')).toBeVisible()
    expect(preview.querySelectorAll('.item-gain')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await waitFor(() => expect(screen.getByRole('region', { name: 'エルフーンの評価' })).toHaveTextContent('S 9.8点'))
    await user.click(screen.getByRole('button', { name: 'エルフーンの評価の詳細' }))
    expect(screen.queryByText('まっしろミント')).not.toBeInTheDocument()
    const detail = screen.getByRole('region', { name: 'エルフーンの役割ランク' })
    expect(detail).toHaveTextContent('性格「ひかえめ」食材おてつだい確率↑（2.5点 → 0点）')
    expect(detail).toHaveTextContent('性格「ひかえめ」おてつだいスピード↓（-1点 → 0点）')
    await user.click(within(detail).getByText('サブスキルのたね'))
    const seedOnly = await within(detail).findByRole('table', { name: 'Lv.51〜69の実用評価の変化' })
    expect(seedOnly).toHaveTextContent('たね1個S → SS11.8点+2点')
    expect(seedOnly).not.toHaveTextContent(/ミントのみ|併用/)
    await user.click(within(detail).getByText('たね1個の実用・完成比較と必要個数'))
    const used = await within(detail).findByRole('table', { name: 'Lv.51〜69の評価比較' })
    expect(used).toHaveTextContent('たね未使用S 9.8点')
    expect(used).toHaveTextContent('たね1個SS 11.8点')
    expect(used).not.toHaveTextContent(/ミントのみ|併用/)
    const restored = parseBackupText(serializeBackup(await repository.exportBackup()))
    expect(restored.individuals[0]).toMatchObject({ nature: 'ひかえめ', mintUsed: true })
  })

  it('distinguishes a future first seed from a multi-seed goal after mint use', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const names = ['きのみの数S', '最大所持数アップS', '睡眠EXPボーナス', 'おてつだいボーナス', 'げんき回復ボーナス']
    await repository.createIndividual({
      ...createEmptyDraft(), species: 'カヌチャン', level: 14, mintUsed: true,
      subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] })),
    })
    renderEvaluate(repository)
    await user.click(await screen.findByRole('button', { name: 'カヌチャンの評価の詳細' }))
    await user.click(screen.getByText('サブスキルのたね'))
    expect(await screen.findByText(/たねはLv.25から使えます/)).toBeVisible()
    const effect = screen.getByRole('table', { name: 'Lv.25〜69の完成評価の変化' })
    expect(screen.getByText('Lv.25枠 最大所持数アップS → M → L')).toBeVisible()
    expect(effect).toHaveTextContent('たね2個')
    expect(effect).toHaveTextContent('±0点')
    expect(effect).not.toHaveTextContent(/ミントのみ|併用/)
    expect(screen.getByRole('list', { name: '個体の評価一覧' }).querySelector('.item-gain')).toBeNull()
    await user.click(screen.getByText('たね1個の実用・完成比較と必要個数'))
    await user.selectOptions(screen.getByLabelText('狙う強化'), screen.getByRole('option', { name: /最大所持数アップS → L/ }))
    expect(screen.getByText(/たねの使用時期.*2個で確定/)).toBeVisible()
    expect(screen.getByText(/比較表は1個目/)).toBeVisible()
    expect(effect).toHaveTextContent('±0点')
  })

  it('shows seed competition by level and keeps the preview local to the open detail', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const names = ['きのみの数S', 'おてつだいスピードS', 'スキルレベルアップS', '睡眠EXPボーナス', 'げんき回復ボーナス']
    const member = await repository.createIndividual({
      ...createEmptyDraft(), species: 'カヌチャン', level: 14, nature: 'まじめ',
      subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] })),
    })
    const party = createParty('元の編成', [member.id, null, null, null, null])
    await repository.saveParty(party)
    const config = JSON.stringify({ partyTargetLevel: 80, rankMode: 'practical' })
    localStorage.setItem(EVALUATION_SETTINGS_KEY, config)
    renderEvaluate(repository)
    const rating = await screen.findByRole('button', { name: 'カヌチャンの評価の詳細' })
    expect(rating.querySelector('.item-gain')).toBeNull()
    await user.click(rating)
    const detail = screen.getByRole('region', { name: 'カヌチャンの役割ランク' })
    const before = detail.textContent
    const toggle = within(detail).getByText('サブスキルのたね')
    await user.click(toggle)
    const levels = within(await within(detail).findByRole('group', { name: '使用するLv' }))
    expect(levels.getByRole('button', { name: /Lv.14〜24/, pressed: true })).toBeVisible()
    expect(within(detail).getByText('たねはLv.25から使えます。')).toBeVisible()
    await user.click(levels.getByRole('button', { name: /Lv.25〜49.*たね1個/ }))
    expect(within(detail).getByRole('table', { name: 'Lv.25〜49の実用評価の変化' })).toHaveTextContent('たねのみA → S8.5点+1点')
    await user.click(levels.getByRole('button', { name: /Lv.50〜70.*たね2個/ }))
    const effect = within(detail).getByRole('table', { name: 'Lv.50〜70の実用評価の変化' })
    expect(within(detail).getByText('すべて強化（たね2個）')).toBeVisible()
    expect(effect).toHaveTextContent('たねのみA → S8.5点+1点')
    expect(effect.querySelector('.item-gain')).toBeNull()
    expect(within(effect).getAllByText('+1点')).toHaveLength(2)
    await user.click(within(detail).getByText('たね1個の実用・完成比較と必要個数'))
    const target = await within(detail).findByRole('combobox', { name: '狙う強化' })
    expect(target).toHaveDisplayValue(/おてつだいスピードS/)
    expect(detail).toHaveTextContent('推奨 Lv.25〜49 1個で確定')
    expect(detail).toHaveTextContent('Lv.50からスキルレベルアップSも抽選対象')
    const period = within(detail).getByRole('region', { name: 'Lv.50〜70' })
    expect(period).toHaveTextContent('最少1個・最大2個で確定')
    const table = within(period).getByRole('table')
    expect(table).toHaveTextContent('条件実用完成未使用A 7.5点A 7.5点')
    expect(table).toHaveTextContent('たねのみ最良S 8.5点+1点S 8.5点+1点')
    expect(table).toHaveTextContent('併用最良S 8.5点+1点S 8.5点+1点')
    expect(table).toHaveTextContent('ミントを節約できます')
    expect(table).toHaveTextContent('たねのみ最悪A 7.5点点数不変')
    expect(table).toHaveTextContent('併用最悪A 7.5点点数不変')
    await user.selectOptions(target, within(target).getByRole('option', { name: /スキルレベルアップS/ }))
    expect(effect).toHaveTextContent('たねのみA → S8.5点+1点')
    expect(detail).toHaveTextContent('1個で狙った強化が確定する期間はありません')
    expect(detail).not.toHaveTextContent('推奨')
    await user.click(toggle)
    await waitFor(() => expect(detail.textContent).toBe(before))
    expect(await repository.listIndividuals()).toEqual([member])
    expect(await repository.listParties()).toEqual([party])
    expect(localStorage.getItem(EVALUATION_SETTINGS_KEY)).toBe(config)
  })

  it('switches seed comparisons between practical and complete without unlocking more slots', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const names = ['きのみの数S', '睡眠EXPボーナス', 'おてつだいスピードS', 'スキル確率アップM', '最大所持数アップM']
    await repository.createIndividual({
      ...createEmptyDraft(), species: 'ヒコザル', level: 15, nature: 'なまいき',
      subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] })),
    })
    renderEvaluate(repository)
    await user.click(await screen.findByRole('button', { name: 'ヒコザルの評価の詳細' }))
    expect(screen.getByText('Lv.50〜70 たねで+1点（SSのまま）')).toBeVisible()
    await user.click(screen.getByText('サブスキルのたね'))
    await user.click(await screen.findByRole('button', { name: /Lv.50〜69/ }))
    expect(screen.getByRole('table', { name: 'Lv.50〜69の完成評価の変化' })).toHaveTextContent('たねのみSS → SS12点+1点')
    await user.click(screen.getByText('たね1個の実用・完成比較と必要個数'))
    const period = await screen.findByRole('region', { name: 'Lv.50〜69' })
    expect(period).toHaveTextContent('条件実用完成未使用SS 10点SS 11点')
    expect(period).toHaveTextContent('ミントのみS 7点-3点S 8点-3点')
    expect(period).toHaveTextContent('たねのみSS 11点+1点SS 12点+1点')
    expect(period).toHaveTextContent('併用S 8点-2点S 9点-2点')
    expect(period).toHaveTextContent('たねのみが完成で最高評価')
    expect(screen.getByText(/推奨.*Lv.50〜69/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: '評価設定' }))
    await user.click(screen.getByRole('radio', { name: '実用' }))
    expect(screen.getByText('Lv.50〜69 たねで+1点（SSのまま）')).toBeVisible()
    expect(period).toHaveTextContent('たねのみが実用で最高評価')
    expect(screen.getByText(/推奨.*Lv.70/)).toBeVisible()
    expect(screen.getByRole('table', { name: 'Lv.50〜69の実用評価の変化' })).toHaveTextContent('たねのみSS → SS11点+1点')
    await user.click(screen.getByRole('button', { name: /Lv.70/ }))
    const later = screen.getByRole('table', { name: 'Lv.70の実用評価の変化' })
    expect(later).toHaveTextContent('未使用SS11点')
    expect(later).toHaveTextContent('たねのみSS → SS12点+1点')
    expect(screen.queryByRole('combobox', { name: '狙う強化' })).not.toBeInTheDocument()
  })

  it('searches comparison choices by display name and keeps the selected form distinct', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    await repository.createIndividual({ ...createEmptyDraft(), species: 'ウパー' })
    const regional = await repository.createIndividual({ ...createEmptyDraft(), species: 'ウパー', form: 'パルデア' })
    renderEvaluate(repository)
    await user.click(await screen.findByRole('button', { name: '同種比較' }))
    const select = await screen.findByRole('combobox', { name: '比較する種族' })
    await user.type(select, 'ぱるであ')
    const options = within(screen.getByRole('listbox', { name: '比較する種族の候補' }))
    await user.click(options.getByRole('option', { name: 'ウパー（パルデア）' }))
    expect(select).toHaveValue('ウパー（パルデア）')
    expect(screen.getByRole('link', { name: 'ウパー（パルデア）の同種を比較' }))
      .toHaveAttribute('href', `/compare?from=${regional.id}`)
  })

  it('keeps a migrated party level separate from the selected ranking mode', async () => {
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
    localStorage.setItem(EVALUATION_SETTINGS_KEY, JSON.stringify({
      mode: 'trained', targetLevel: 77, rankEmphasis: 'helpingBonus',
    }))
    renderEvaluate(repository)
    await user.click(await screen.findByRole('button', { name: '評価設定' }))
    await user.click(screen.getByRole('button', { name: 'くわの評価の詳細' }))
    expect(screen.getByRole('radio', { name: '完成' })).toBeChecked()
    expect(screen.queryByLabelText('目標Lv')).not.toBeInTheDocument()
    expect(screen.queryByText('おてつだいボーナス重視')).not.toBeInTheDocument()
    expect(screen.getByText('ウェーニバル / 現在Lv18', { selector: '.status' })).toBeVisible()
    expect(screen.getByText(/タイプ: かくとう/)).toBeVisible()
    await user.click(screen.getByRole('radio', { name: '実用' }))
    await user.click(screen.getByRole('button', { name: '仮の編成' }))
    const target = screen.getByLabelText('目標Lv')
    expect(target).toHaveValue('77')
    await user.clear(target)
    await user.type(target, '30{Enter}')
    await user.tab()
    await user.click(screen.getByRole('radio', { name: '現在' }))
    expect(screen.getByText('ウェーニバル / 現在Lv18', { selector: '.status' })).toBeVisible()
    const stored = JSON.parse(localStorage.getItem(EVALUATION_SETTINGS_KEY) ?? '{}')
    expect(stored).toMatchObject({ rankMode: 'practical', partyMode: 'current', partyTargetLevel: 30 })
    expect(stored).not.toHaveProperty('rankEmphasis')
  })

  it('shows large weighted rank gaps on collapsed roster rows and swaps the badge with the selected mode', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    for (const [nickname, level, berryLevel] of [
      ['ひかり', null, 70],
      ['こむぎ', 75, 80],
      ['すず', 70, 70],
    ] as const) {
      await repository.createIndividual({
        ...createEmptyDraft(), species: 'ピカチュウ', nickname, level, nature: 'まじめ',
        subskills: [
          { unlockLevel: 10, name: 'おてつだいボーナス' },
          { unlockLevel: 25, name: '睡眠EXPボーナス' },
          { unlockLevel: 50, name: '最大所持数アップS' },
          { unlockLevel: 70, name: berryLevel === 70 ? 'きのみの数S' : '最大所持数アップL' },
          { unlockLevel: 80, name: berryLevel === 80 ? 'きのみの数S' : '最大所持数アップL' },
        ],
      })
    }
    renderEvaluate(repository)
    const first = await screen.findByRole('button', { name: 'ひかりの評価の詳細' })
    const second = screen.getByRole('button', { name: 'こむぎの評価の詳細' })
    const same = screen.getByRole('button', { name: 'すずの評価の詳細' })
    expect(first).toHaveAttribute('aria-expanded', 'false')
    expect(within(first).getByText('SS 9点')).toBeVisible()
    expect(within(first).getByText('実用 A（2段階差）')).toBeVisible()
    expect(first.getAttribute('aria-description')).toContain('実用 A（2段階差）')
    expect(within(second).getByText('実用 B（3段階差）')).toBeVisible()
    expect(same).not.toHaveTextContent('段階差')

    await user.click(screen.getByRole('button', { name: '評価設定' }))
    await user.click(screen.getByRole('radio', { name: '実用' }))
    expect(within(first).getByText('A 7.8点')).toBeVisible()
    expect(within(first).getByText('完成 SS（2段階差）')).toBeVisible()
    expect(within(second).getByText('完成 SS（3段階差）')).toBeVisible()
    expect(same).not.toHaveTextContent('段階差')
  })

  it('shows both results, pending reasons, and the selected mode breakdown', async () => {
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
        { unlockLevel: 70, name: 'おてつだいスピードM' },
        { unlockLevel: 80, name: 'おてつだいボーナス' },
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

    expect(await screen.findByText('ライチュウ / 現在Lv12', { selector: '.status' })).toBeInTheDocument()
    const rating = screen.getByRole('region', { name: 'きのみの評価' })
    expect(within(rating).getByText('SSS 15.5点')).toBeVisible()
    expect(rating).not.toHaveTextContent('段階差')
    expect(within(rating).getByText('きのみ役')).toBeVisible()
    const pending = screen.getByRole('region', { name: 'ほけつの評価' })
    expect(within(pending).getByText('判定保留')).toBeVisible()
    expect(pending).not.toHaveTextContent('段階差')
    expect(within(pending).getByText(/不足項目.*性格/)).toBeVisible()
    expect(screen.queryByRole('region', { name: 'きのみの役割ランク' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'きのみの評価の詳細' }))
    await user.click(screen.getByRole('button', { name: 'ほけつの評価の詳細' }))
    await user.click(screen.getByRole('button', { name: '評価設定' }))
    expect(screen.getByRole('region', { name: 'きのみの役割ランク' })).toHaveTextContent('ランク:')
    expect(screen.getByRole('region', { name: 'きのみの役割ランク' })).toHaveTextContent('きのみ役')
    expect(screen.getByRole('region', { name: 'ほけつの役割ランク' })).toHaveTextContent('判定保留')
    expect(screen.getByRole('region', { name: 'ほけつの役割ランク' })).toHaveTextContent('不足項目: 性格')
    expect(screen.getAllByText(/アプリ独自の判断/).length).toBeGreaterThan(0)
    expect(screen.getByText(/おてつだいボーナスは全役割で基礎点を3点/)).toBeVisible()
    expect(screen.getByText(/性格による食材確率の補正は上昇で\+2\.5点、下降で-3点/)).toBeVisible()

    const detail = screen.getByRole('region', { name: 'きのみの役割ランク' })
    expect(detail).toHaveTextContent('実用12.9点・SSS')
    expect(detail).toHaveTextContent('完成15.5点・SSS')
    await user.click(within(detail).getByText('評価の前提と点数の内訳'))
    expect(detail).toHaveTextContent('Lv70 おてつだいスピードM 2.5点 × 100% ＝ 2.5点')
    await user.click(screen.getByRole('radio', { name: '実用' }))
    expect(within(rating).getByText('SSS 12.9点')).toBeVisible()
    expect(detail).toHaveTextContent('Lv70 おてつだいスピードM 2.5点 × 80% ＝ 2点')
    expect(detail).toHaveTextContent('Lv80 おてつだいボーナス 3点 × 30% ＝ 0.9点')
  })

  it('recalculates a restored roster and keeps the backup intact across a settings migration and reload', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const member = await repository.createIndividual({
      ...createEmptyDraft(), species: 'イーブイ', level: 16, nature: 'なまいき',
      subskills: [
        { unlockLevel: 10, name: '最大所持数アップM' },
        { unlockLevel: 25, name: 'おてつだいボーナス' },
        { unlockLevel: 50, name: 'きのみの数S' },
        { unlockLevel: 70, name: 'スキル確率アップM' },
        { unlockLevel: 80, name: 'スキル確率アップS' },
      ],
    })
    const party = createParty('仮', [member.id, null, null, null, null])
    const backup = createBackupDocument([member], [party])
    await repository.replaceAll(parseBackupText(serializeBackup(backup)))
    localStorage.setItem(EVALUATION_SETTINGS_KEY, JSON.stringify({
      mode: 'current', targetLevel: 80, rankEmphasis: 'role',
      evolutionByIndividualId: { [member.id]: '0134' }, targetIngredient: 'とくせんリンゴ',
    }))
    const view = renderEvaluate(repository)
    // シャワーズはきのみの数Sが0点、基準所持数18個で最大所持数アップMが1点。
    expect(await screen.findByText('SSS 14点')).toBeVisible()
    await user.click(screen.getByRole('button', { name: '仮の編成' }))
    await user.click(screen.getByRole('button', { name: '仮の1枠に追加' }))
    await user.click(screen.getByRole('button', { name: 'イーブイを仮の1枠に入れる' }))
    const summary = screen.getByRole('region', { name: '仮の編成の確認' })
    expect(summary).toHaveTextContent('解放済みおてつだいボーナス: 0')
    await user.click(screen.getByRole('radio', { name: '育成後' }))
    expect(summary).toHaveTextContent('解放済みおてつだいボーナス: 1')
    expect(screen.getByText('SSS 14点')).toBeVisible()
    await user.click(screen.getByRole('button', { name: '評価設定' }))
    await user.click(screen.getByRole('radio', { name: '実用' }))
    view.unmount()
    renderEvaluate(repository)
    expect(await screen.findByText('SS 11.6点')).toBeVisible()
    expect(screen.getByText('シャワーズ / 現在Lv16', { selector: '.status' })).toBeVisible()
    expect(await repository.listIndividuals()).toEqual(backup.individuals)
    expect(await repository.listParties()).toEqual(backup.parties)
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
      ingredients: [
        { name: 'モーモーミルク', count: 1 },
        { name: 'リラックスカカオ', count: 1 },
        { name: 'マメミート', count: 3 },
      ],
    })
    await repository.saveParty(createParty('元の編成', [eevee.id, null, null, null, null]))
    renderEvaluate(repository)

    expect(await screen.findByText('イーブイ / 現在Lv22', { selector: '.status' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ぶいの評価の詳細' }))
    expect(screen.getByText(/分岐があるので選んでください/)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('ぶいの仮定する姿'), 'シャワーズ')
    expect(await screen.findByText('シャワーズ / 現在Lv22', { selector: '.status' })).toBeInTheDocument()
    expect(screen.getByText(/タイプ: みず/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '仮の編成' }))
    await user.click(screen.getByRole('button', { name: '仮の1枠に追加' }))
    expect(screen.getByText('ぶい / イーブイ')).toHaveTextContent('ABC')
    await user.click(screen.getByRole('button', { name: 'ぶいを仮の1枠に入れる' }))
    expect(screen.getByText(/1枠: ぶい \/ イーブイ/)).toHaveTextContent('ABC')
    expect(within(screen.getByRole('region', { name: '仮の編成の確認' })).getByText('ABC')).toBeVisible()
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

describe('v3 evaluation list', () => {
  it('displays the cap and sorts on final rank even when a lower rank scores more', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    for (const [nickname, species, nature, skills] of [
      ['上限あり', 'ヒコザル', 'ゆうかん', ['おてつだいスピードM', 'おてつだいボーナス', 'おてつだいスピードS']],
      ['上限なし', 'ピカチュウ', 'まじめ', ['きのみの数S', 'げんき回復ボーナス', '睡眠EXPボーナス']],
      ['理想', 'ピカチュウ', 'ゆうかん', ['きのみの数S', 'おてつだいスピードM', 'おてつだいボーナス']],
    ] as const) {
      await repository.createIndividual({
        ...createEmptyDraft(),
        species,
        nickname,
        nature,
        level: 12,
        subskills: [...skills, '最大所持数アップM', '最大所持数アップL']
          .map((name, index) => ({ unlockLevel: [10, 25, 50, 70, 80][index], name })),
      })
    }
    renderEvaluate(repository)
    for (const name of ['上限あり', '上限なし', '理想']) {
      await user.click(await screen.findByRole('button', { name: name + 'の評価の詳細' }))
    }
    const capped = await screen.findByRole('region', { name: '上限ありの役割ランク' })
    expect(capped).toHaveTextContent('評価表 v3')
    expect(capped).toHaveTextContent('7点・仮S → B')
    expect(capped).toHaveTextContent('上限B スキル確率補正が0点')
    await user.click(screen.getByRole('checkbox', { name: 'ランク順' }))
    await user.click(screen.getByRole('button', { name: '評価設定' }))
    await user.click(screen.getByRole('radio', { name: '完成' }))
    const list = screen.getByRole('list', { name: '個体の評価一覧' })
    const cards = within(list).getAllByRole('region', { name: /の評価$/ })
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual(['理想の評価', '上限なしの評価', '上限ありの評価'])
    expect(within(cards[0]).getByText('SSS 13.5点')).toBeVisible()
    expect(within(cards[2]).getByText('B 7点')).toBeVisible()
    const [ideal, good, limited] = screen.getAllByRole('region', { name: /の役割ランク$/ })
    expect(ideal).toHaveTextContent('完成のランク: SSS')
    expect(ideal).toHaveTextContent('実用13.5点・SSS')
    expect(ideal).toHaveTextContent('完成13.5点・SSS')
    expect(good).toHaveTextContent('6点・A')
    expect(limited).toBe(capped)
  })
})
