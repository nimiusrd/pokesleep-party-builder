import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'
import { createEmptyDraft } from '../domain/individual.ts'
import { createParty } from '../domain/party.ts'
import { StorageError } from '../storage/errors.ts'
import { createIndexedDbRepository, type AppRepository } from '../storage/repository.ts'

function renderParty(
  repository?: AppRepository,
  evaluationSettings?: Parameters<typeof App>[0]['evaluationSettings'],
) {
  return render(
    <MemoryRouter initialEntries={['/party']}>
      <App repository={repository} evaluationSettings={evaluationSettings} />
    </MemoryRouter>,
  )
}

async function showCurrentEvaluation(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('radio', { name: '現在' }))
}

async function seedRoster(repository: AppRepository) {
  const first = await repository.createIndividual({
    ...createEmptyDraft(),
    species: 'ピカチュウ',
    nickname: 'いち',
    type: 'でんき',
    specialty: 'きのみ',
    level: 25,
    ingredients: [
      { name: 'とくせんリンゴ', count: 2 },
      { name: 'あったかジンジャー', count: 4 },
      { name: null, count: null },
    ],
    subskills: [
      { unlockLevel: 10, name: 'おてつだいボーナス' },
      { unlockLevel: 25, name: 'きのみの数S' },
      { unlockLevel: 50, name: null },
      { unlockLevel: 70, name: null },
      { unlockLevel: 80, name: null },
    ],
  })
  const second = await repository.createIndividual({
    ...createEmptyDraft(),
    species: 'ピカチュウ',
    nickname: 'に',
    type: 'でんき',
    specialty: '食材',
    level: 12,
    ingredients: [
      { name: 'とくせんリンゴ', count: 1 },
      { name: null, count: null },
      { name: null, count: null },
    ],
  })
  const third = await repository.createIndividual({
    ...createEmptyDraft(),
    species: 'フシギダネ',
    nickname: 'たね',
    type: 'くさ',
    specialty: 'きのみ',
    level: 10,
    ingredients: [
      { name: 'あじわいキノコ', count: 2 },
      { name: null, count: null },
      { name: null, count: null },
    ],
    subskills: [
      { unlockLevel: 10, name: 'おてつだいボーナス' },
      { unlockLevel: 25, name: null },
      { unlockLevel: 50, name: null },
      { unlockLevel: 70, name: null },
      { unlockLevel: 80, name: null },
    ],
  })
  const extras = []
  for (const nickname of ['よん', 'ご', 'ろく']) {
    extras.push(
      await repository.createIndividual({
        ...createEmptyDraft(),
        species: 'ゼニガメ',
        nickname,
        type: 'みず',
        specialty: 'スキル',
        level: 20,
      }),
    )
  }
  return { first, second, third, extras }
}

describe('Party page', () => {
  it('keeps the recorded pattern through swaps and comparisons while totals use unlocked slots', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const base = { ...createEmptyDraft(), species: 'ピカチュウ', level: 12 }
    const first = { name: 'とくせんリンゴ', count: 1 }
    const second = { name: 'とくせんリンゴ', count: 2 }
    const original = await repository.createIndividual({
      ...base, nickname: 'りんご',
      ingredients: [first, second, { name: 'とくせんリンゴ', count: 4 }],
    })
    await repository.createIndividual({
      ...base, nickname: 'しょうが',
      ingredients: [first, second, { name: 'あったかジンジャー', count: 3 }],
    })
    const saved = await repository.saveParty(createParty('朝', [original.id, null, null, null, null]))
    renderParty(repository)

    const card = await screen.findByRole('article')
    expect(within(card).getByText('AAA')).toBeVisible()
    expect(within(card).getAllByText('食材の構成')).toHaveLength(1)
    await showCurrentEvaluation(user)
    await user.click(within(card).getByRole('button', { name: '編集' }))
    await user.click(screen.getByRole('button', { name: '1枠を交代' }))
    const picker = screen.getByRole('region', { name: '1枠の候補' })
    expect(within(picker).getByText('しょうが / ピカチュウ')).toHaveTextContent('AAB')
    await user.click(within(picker).getByRole('button', { name: 'しょうがを1枠に入れる' }))
    expect(screen.getByText('1枠: しょうが / ピカチュウ')).toHaveTextContent('AAB')
    const summary = screen.getByRole('region', { name: '編集中の編成の確認' })
    expect(within(summary).getByText('AAB')).toBeVisible()
    expect(within(summary).getByText('食材: とくせんリンゴ 1')).toBeVisible()

    await user.selectOptions(screen.getByLabelText('比較する編成1'), saved.id)
    await user.click(screen.getByLabelText('編集中の編成を比較に含める'))
    expect(within(screen.getByRole('region', { name: '朝' })).getByText('AAA')).toBeVisible()
    expect(within(screen.getByRole('region', { name: '編集中: 朝' })).getByText('AAB')).toBeVisible()
  })

  it('filters candidates and shows level, ingredients, unlocked subskills, and IDs', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    await seedRoster(repository)
    renderParty(repository)
    await showCurrentEvaluation(user)

    await user.click(await screen.findByRole('button', { name: '新しい編成' }))
    await user.click(screen.getByRole('button', { name: '1枠に追加' }))

    expect(screen.getByText(/Lv25/)).toBeInTheDocument()
    expect(screen.getByText(/とくせんリンゴ×2/)).toBeInTheDocument()
    expect(screen.getByText('いち / ピカチュウ')).toHaveTextContent('AB?')
    expect(screen.getByText('に / ピカチュウ')).toHaveTextContent('A??')
    expect(screen.getByText(/解放済み: おてつだいボーナス、きのみの数S/)).toBeInTheDocument()
    expect(screen.getAllByText(/ピカチュウ/).length).toBeGreaterThan(1)

    await user.type(screen.getByLabelText('名前で絞り込み'), 'いち')
    expect(screen.getByRole('button', { name: 'いちを1枠に入れる' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'にを1枠に入れる' })).not.toBeInTheDocument()

    await user.clear(screen.getByLabelText('名前で絞り込み'))
    await user.type(screen.getByLabelText('タイプで絞り込み'), 'くさ{Enter}')
    expect(screen.getByRole('button', { name: 'たねを1枠に入れる' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'いちを1枠に入れる' })).not.toBeInTheDocument()

    await user.clear(screen.getByLabelText('タイプで絞り込み'))
    await user.type(screen.getByLabelText('得意で絞り込み'), '食材{Enter}')
    expect(screen.getByRole('button', { name: 'にを1枠に入れる' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'たねを1枠に入れる' })).not.toBeInTheDocument()
  })

  it('adds, replaces, reorders, and clears slots while blocking the same individual twice', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    await seedRoster(repository)
    renderParty(repository)
    await showCurrentEvaluation(user)

    await user.click(await screen.findByRole('button', { name: '新しい編成' }))
    await user.click(screen.getByRole('button', { name: '1枠に追加' }))
    await user.click(screen.getByRole('button', { name: 'いちを1枠に入れる' }))
    expect(screen.getByText(/1枠: いち \/ ピカチュウ/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '2枠に追加' }))
    expect(screen.getByRole('button', { name: 'いちは配置済み' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'にを2枠に入れる' }))
    expect(screen.getByText(/2枠: に \/ ピカチュウ/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '1枠を交代' }))
    await user.click(screen.getByRole('button', { name: 'たねを1枠に入れる' }))
    expect(screen.getByText(/1枠: たね \/ フシギダネ/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '1枠を下へ' }))
    expect(screen.getByText(/1枠: に \/ ピカチュウ/)).toBeInTheDocument()
    expect(screen.getByText(/2枠: たね \/ フシギダネ/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '2枠を解除' }))
    expect(screen.getByText(/2枠: 空き/)).toBeInTheDocument()
  })

  it('saves named parties with empty slots, then re-edits, duplicates, and deletes', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const { first } = await seedRoster(repository)
    renderParty(repository)
    await showCurrentEvaluation(user)

    await user.click(await screen.findByRole('button', { name: '新しい編成' }))
    await user.type(screen.getByLabelText('編成名'), '空きあり')
    await user.click(screen.getByRole('button', { name: '1枠に追加' }))
    await user.click(screen.getByRole('button', { name: 'いちを1枠に入れる' }))
    await user.click(screen.getByRole('button', { name: '編成を保存' }))

    expect(await screen.findByRole('heading', { name: '空きあり' })).toBeInTheDocument()
    const saved = await repository.listParties()
    expect(saved).toHaveLength(1)
    expect(saved[0]?.slots).toEqual([first.id, null, null, null, null])

    await user.click(screen.getByRole('button', { name: '編集' }))
    const nameInput = screen.getByLabelText('編成名')
    await user.clear(nameInput)
    await user.type(nameInput, '空きあり改')
    await user.click(screen.getByRole('button', { name: '編成を保存' }))
    expect(await screen.findByRole('heading', { name: '空きあり改' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '複製' }))
    expect(screen.getByLabelText('編成名')).toHaveValue('空きあり改 の複製')
    await user.click(screen.getByRole('button', { name: '編成を保存' }))
    expect(await screen.findByRole('heading', { name: '空きあり改 の複製' })).toBeInTheDocument()
    expect(await repository.listParties()).toHaveLength(2)

    await user.click(screen.getAllByRole('button', { name: '削除' })[0]!)
    await user.click(screen.getByRole('button', { name: '削除する' }))
    await waitFor(async () => {
      expect(await repository.listParties()).toHaveLength(1)
    })
  })

  it('creates a one-swap alternative, keeps the original order, and compares summaries', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const { first, second, third, extras } = await seedRoster(repository)
    await repository.saveParty(
      createParty('元の編成', [first.id, second.id, third.id, extras[0]!.id, extras[1]!.id]),
    )
    renderParty(repository)
    await showCurrentEvaluation(user)

    expect(await screen.findByRole('heading', { name: '元の編成' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '編集' }))
    await user.click(screen.getByRole('button', { name: '4匹維持の別案を作る' }))
    expect(screen.getByLabelText('編成名')).toHaveValue('元の編成 別案')
    expect(screen.getByText(/1枠: いち \/ ピカチュウ/)).toBeInTheDocument()
    expect(screen.getByText(/5枠: ご \/ ゼニガメ/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '5枠を交代' }))
    await user.click(screen.getByRole('button', { name: 'ろくを5枠に入れる' }))
    await user.click(screen.getByRole('button', { name: '編成を保存' }))

    expect(await screen.findByRole('heading', { name: '元の編成 別案' })).toBeInTheDocument()
    const parties = await repository.listParties()
    const original = parties.find((party) => party.name === '元の編成')
    const alternative = parties.find((party) => party.name === '元の編成 別案')
    expect(original?.slots).toEqual([first.id, second.id, third.id, extras[0]!.id, extras[1]!.id])
    expect(alternative?.slots).toEqual([first.id, second.id, third.id, extras[0]!.id, extras[2]!.id])

    await user.selectOptions(screen.getByLabelText('比較する編成1'), original!.id)
    await user.selectOptions(screen.getByLabelText('比較する編成2'), alternative!.id)

    const originalSummary = screen.getByRole('region', { name: '元の編成' })
    const alternativeSummary = screen.getByRole('region', { name: '元の編成 別案' })
    expect(within(originalSummary).getByText(/タイプ構成:/)).toHaveTextContent('でんき 2')
    expect(within(originalSummary).getByText(/食材:/)).toHaveTextContent('とくせんリンゴ 3')
    expect(within(originalSummary).getByText(/解放済みおてつだいボーナス: 2/)).toBeInTheDocument()
    expect(within(alternativeSummary).getByText(/5枠/)).toBeInTheDocument()
    expect(within(alternativeSummary).getByText(/ろく \/ ゼニガメ/)).toBeInTheDocument()
  })

  it('edits a previously saved party with empty slots', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const { first, second } = await seedRoster(repository)
    const saved = await repository.saveParty(createParty('朝の編成', [first.id, null, null, null, null]))
    renderParty(repository)
    await showCurrentEvaluation(user)

    expect(await screen.findByRole('heading', { name: '朝の編成' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '編集' }))
    await user.click(screen.getByRole('button', { name: '2枠に追加' }))
    await user.click(screen.getByRole('button', { name: 'にを2枠に入れる' }))
    await user.click(screen.getByRole('button', { name: '編成を保存' }))

    await waitFor(async () => {
      const party = await repository.getParty(saved.id)
      expect(party?.slots).toEqual([first.id, second.id, null, null, null])
    })
  })

  it('keeps editor input and allows retry after a save failure', async () => {
    const user = userEvent.setup()
    const base = createIndexedDbRepository()
    await seedRoster(base)
    let shouldFail = true
    const repository: AppRepository = {
      ...base,
      async saveParty(party) {
        if (shouldFail) {
          shouldFail = false
          throw new StorageError('編成を保存できませんでした。')
        }
        return base.saveParty(party)
      },
    }
    renderParty(repository)
    await showCurrentEvaluation(user)

    await user.click(await screen.findByRole('button', { name: '新しい編成' }))
    await user.type(screen.getByLabelText('編成名'), '再試行')
    await user.click(screen.getByRole('button', { name: '1枠に追加' }))
    await user.click(screen.getByRole('button', { name: 'いちを1枠に入れる' }))
    await user.click(screen.getByRole('button', { name: '編成を保存' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('編成を保存できませんでした。')
    expect(screen.getByLabelText('編成名')).toHaveValue('再試行')
    expect(screen.getByText(/1枠: いち \/ ピカチュウ/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '再試行' }))
    expect(await screen.findByRole('heading', { name: '再試行' })).toBeInTheDocument()
  })

  it('shows unknown-level helping bonus separately from the confirmed unlocked count', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const unknown = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'カビゴン',
      nickname: 'かび',
      type: 'ノーマル',
      specialty: 'きのみ',
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: null },
        { unlockLevel: 80, name: 'おてつだいボーナス' },
      ],
    })
    await repository.saveParty(createParty('Lv不明', [unknown.id, null, null, null, null]))
    renderParty(repository)
    await showCurrentEvaluation(user)

    await user.click(await screen.findByRole('button', { name: '編集' }))
    await user.click(screen.getByRole('button', { name: '1枠を交代' }))
    expect(
      screen.getAllByText(/入力済みサブスキル（Lv未入力・解放不明）: おてつだいボーナス、おてつだいボーナス/).length,
    ).toBeGreaterThan(0)

    const summary = screen.getByRole('region', { name: '編集中の編成の確認' })
    expect(within(summary).getByText('解放済みおてつだいボーナス: 0')).toBeInTheDocument()
    expect(within(summary).getByText('解放不明のおてつだいボーナス: 2')).toBeInTheDocument()
  })

  it('shows unknown ingredient quantities separately from confirmed totals', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const known = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ピカチュウ',
      nickname: 'かくてい',
      ingredients: [
        { name: 'とくせんリンゴ', count: 1 },
        { name: null, count: null },
        { name: null, count: null },
      ],
    })
    const unknown = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'フシギダネ',
      nickname: 'ふめい',
      ingredients: [
        { name: 'とくせんリンゴ', count: null },
        { name: null, count: null },
        { name: null, count: null },
      ],
    })
    await repository.saveParty(createParty('数量比較', [known.id, unknown.id, null, null, null]))
    renderParty(repository)
    await showCurrentEvaluation(user)

    await user.click(await screen.findByRole('button', { name: '編集' }))
    const summary = screen.getByRole('region', { name: '編集中の編成の確認' })
    expect(within(summary).getByText('食材: とくせんリンゴ 1')).toBeInTheDocument()
    expect(within(summary).getByText('数量不明の食材: とくせんリンゴ 1枠')).toBeInTheDocument()
    expect(within(summary).queryByText('食材: とくせんリンゴ 2')).not.toBeInTheDocument()
  })

  it('locks editor mutations and party switching while a save is pending', async () => {
    const user = userEvent.setup()
    const base = createIndexedDbRepository()
    const { first, second } = await seedRoster(base)
    await base.saveParty(createParty('既存', [first.id, null, null, null, null]))

    let releaseSave: (() => void) | undefined
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve
    })
    const repository: AppRepository = {
      ...base,
      async saveParty(party) {
        await saveGate
        return base.saveParty(party)
      },
    }
    renderParty(repository)
    await showCurrentEvaluation(user)

    expect(await screen.findByRole('heading', { name: '既存' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '編集' }))
    await user.click(screen.getByRole('button', { name: '編成を保存' }))

    expect(await screen.findByRole('button', { name: '保存しています…' })).toBeDisabled()
    expect(screen.getByLabelText('編成名')).toBeDisabled()
    expect(screen.getByRole('button', { name: '1枠を交代' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '2枠に追加' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '編集' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '複製' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '4匹維持の別案を作る' })).toBeDisabled()

    await user.type(screen.getByLabelText('編成名'), '途中変更')
    await user.click(screen.getByRole('button', { name: '2枠に追加' }))
    expect(screen.getByLabelText('編成名')).toHaveValue('既存')
    expect(screen.queryByRole('button', { name: 'にを2枠に入れる' })).not.toBeInTheDocument()
    expect(screen.getByText(/1枠: いち \/ ピカチュウ/)).toBeInTheDocument()

    releaseSave?.()
    expect(await screen.findByRole('button', { name: '編成を保存' })).toBeEnabled()
    expect(screen.getByLabelText('編成名')).toHaveValue('既存')
    expect(screen.getByText(/1枠: いち \/ ピカチュウ/)).toBeInTheDocument()
    const saved = (await base.listParties()).find((party) => party.name === '既存')
    expect(saved?.slots[0]).toBe(first.id)
    expect(saved?.slots[1]).toBeNull()
    expect(second.id).not.toBe(first.id)
  })

  it('fills the fixed favorites on field selection, uses them for matching, and saves them', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const water = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'シャワーズ',
      nickname: 'みず',
      type: 'みず',
    })
    await repository.saveParty(createParty('砂浜の編成', [water.id, null, null, null, null]))
    renderParty(repository)
    await showCurrentEvaluation(user)
    await user.click(await screen.findByRole('button', { name: '編集' }))
    const field = screen.getByRole('combobox', { name: 'フィールド' })
    await user.type(field, 'しあん')
    expect(screen.getByRole('radio', { name: '未設定' })).toBeChecked()
    await user.click(screen.getByRole('option', { name: 'シアンの砂浜' }))
    expect(screen.getByRole('radio', { name: '通常' })).toBeChecked()
    expect(screen.getByLabelText('好物のきのみ1の名前')).toHaveValue('オレンのみ')
    expect(screen.getByLabelText('好物のきのみ1の対応タイプ')).toHaveValue('みず')
    expect(screen.getByLabelText('好物のきのみ2の名前')).toHaveValue('モモンのみ')
    expect(screen.getByLabelText('好物のきのみ2の対応タイプ')).toHaveValue('フェアリー')
    expect(screen.getByLabelText('好物のきのみ3の名前')).toHaveValue('シーヤのみ')
    expect(screen.getByLabelText('好物のきのみ3の対応タイプ')).toHaveValue('ひこう')
    const summary = screen.getByRole('region', { name: '編集中の編成の確認' })
    expect(summary).toHaveTextContent('1枠: 一致（好物 / みず / オレンのみ）')

    await user.click(screen.getByRole('radio', { name: 'EX' }))
    expect(screen.getByLabelText('メインのきのみの名前')).toHaveValue('')
    expect(screen.getByLabelText('サブのきのみ2の対応タイプ')).toHaveValue('')
    await user.click(screen.getByRole('radio', { name: '通常' }))
    await user.click(screen.getByRole('button', { name: '編成を保存' }))
    await waitFor(async () => {
      const [saved] = await repository.listParties()
      expect(saved.fieldConditions).toEqual({
        fieldName: 'シアンの砂浜',
        mode: 'normal',
        favoriteBerries: [
          { role: 'favorite', berryName: 'オレンのみ', mappedType: 'みず' },
          { role: 'favorite', berryName: 'モモンのみ', mappedType: 'フェアリー' },
          { role: 'favorite', berryName: 'シーヤのみ', mappedType: 'ひこう' },
        ],
        typeBerryMappings: [],
      })
    })
  })

  it('keeps the berry and type in the same row in sync when either selection changes', async () => {
    const user = userEvent.setup()
    renderParty(createIndexedDbRepository())
    await showCurrentEvaluation(user)
    await user.click(await screen.findByRole('button', { name: '新しい編成' }))
    await user.type(screen.getByLabelText('フィールド'), 'しあん{Enter}')

    const berry = screen.getByLabelText('好物のきのみ1の名前')
    const type = screen.getByLabelText('好物のきのみ1の対応タイプ')
    await user.type(berry, 'ひめり')
    expect(type).toHaveValue('みず')
    await user.keyboard('{Enter}')
    expect(type).toHaveValue('ほのお')
    await user.type(type, 'くさ')
    expect(berry).toHaveValue('ヒメリのみ')
    await user.click(screen.getByRole('option', { name: 'くさ' }))
    expect(type).toHaveValue('くさ')
    expect(berry).toHaveValue('ドリのみ')
    await user.clear(type)
    expect(berry).toHaveValue('')
    expect(screen.getByLabelText('好物のきのみ2の名前')).toHaveValue('モモンのみ')
    await user.type(berry, 'うぶ{Enter}')
    expect(type).toHaveValue('でんき')
    await user.click(berry)
    await user.click(screen.getByRole('option', { name: '選択を解除' }))
    expect(type).toHaveValue('')
    expect(screen.getByLabelText('好物のきのみ2の対応タイプ')).toHaveValue('フェアリー')

    await user.click(screen.getByRole('button', { name: 'タイプときのみの対応を追加' }))
    const supplement = screen.getByLabelText('手動補足1のきのみ')
    await user.type(supplement, 'やちぇ{Enter}')
    expect(screen.getByLabelText('手動補足1のタイプ')).toHaveValue('ドラゴン')
    await user.clear(supplement)
    const supplementType = screen.getByLabelText('手動補足1のタイプ')
    expect(supplementType).toHaveValue('')
    await user.type(supplementType, 'いわ{Enter}')
    expect(supplement).toHaveValue('オボンのみ')
    await user.clear(supplementType)
    expect(supplement).toHaveValue('')
  })

  it('saves field conditions, keeps alternatives independent, and compares mission plans', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const mew = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ミュウ',
      nickname: 'みゅう',
      type: 'エスパー',
      specialty: 'スキル',
      level: 30,
    })
    const dark = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ブラッキー',
      nickname: 'あく',
      type: 'あく',
      specialty: 'スキル',
      level: 30,
    })
    const water = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'シャワーズ',
      nickname: 'みず',
      type: 'みず',
      specialty: 'スキル',
      level: 30,
    })
    const otherDark = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ヤミカラス',
      nickname: 'からす',
      type: 'あく',
      specialty: 'スキル',
      level: 20,
    })
    renderParty(repository)
    await showCurrentEvaluation(user)

    await user.click(await screen.findByRole('button', { name: '新しい編成' }))
    await user.type(screen.getByLabelText('編成名'), 'ミッション案')
    await user.selectOptions(screen.getByLabelText('用途'), 'mission')
    const field = screen.getByRole('combobox', { name: 'フィールド' })
    await user.type(field, 'わかくさ')
    await user.click(screen.getByRole('option', { name: 'ワカクサ本島' }))
    await user.click(screen.getByRole('radio', { name: 'EX' }))
    await user.type(screen.getByLabelText('メインのきのみの名前'), 'まご')
    await user.click(screen.getByRole('option', { name: 'マゴのみ' }))
    expect(screen.getByLabelText('メインのきのみの対応タイプ')).toHaveValue('エスパー')
    await user.type(screen.getByLabelText('サブのきのみ1の名前'), 'うい{Enter}')
    expect(screen.getByLabelText('サブのきのみ1の対応タイプ')).toHaveValue('あく')
    await user.type(screen.getByLabelText('サブのきのみ2の対応タイプ'), 'みず{Enter}')
    expect(screen.getByLabelText('サブのきのみ2の名前')).toHaveValue('オレンのみ')

    await user.click(screen.getByRole('button', { name: '1枠に追加' }))
    await user.click(screen.getByRole('button', { name: 'みゅうを1枠に入れる' }))
    await user.click(screen.getByRole('button', { name: '2枠に追加' }))
    await user.click(screen.getByRole('button', { name: 'あくを2枠に入れる' }))
    await user.click(screen.getByRole('button', { name: '3枠に追加' }))
    await user.click(screen.getByRole('button', { name: 'みずを3枠に入れる' }))

    const editorSummary = screen.getByRole('region', { name: '編集中の編成の確認' })
    expect(within(editorSummary).getByText(/1枠: 一致（メイン/)).toBeInTheDocument()
    expect(within(editorSummary).getByText(/メイン該当: 1/)).toBeInTheDocument()
    expect(within(editorSummary).getByText(/サブ該当: 2/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '編成を保存' }))
    expect(await screen.findByRole('heading', { name: 'ミッション案' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '編集' }))
    await user.click(screen.getByRole('button', { name: '4匹維持の別案を作る' }))
    await user.clear(screen.getByLabelText('編成名'))
    await user.type(screen.getByLabelText('編成名'), '達成後案')
    await user.selectOptions(screen.getByLabelText('用途'), 'after-mission')
    await user.click(screen.getByRole('button', { name: '2枠を交代' }))
    await user.click(screen.getByRole('button', { name: 'からすを2枠に入れる' }))
    await user.click(screen.getByRole('button', { name: '編成を保存' }))

    expect(await screen.findByRole('heading', { name: '達成後案' })).toBeInTheDocument()
    const parties = await repository.listParties()
    const mission = parties.find((party) => party.name === 'ミッション案')
    const after = parties.find((party) => party.name === '達成後案')
    expect(mission?.purpose).toBe('mission')
    expect(mission?.slots[1]).toBe(dark.id)
    expect(mission?.fieldConditions.fieldName).toBe('ワカクサ本島')
    expect(mission?.fieldConditions.mode).toBe('ex')
    expect(mission?.fieldConditions.favoriteBerries[2]).toEqual({
      role: 'sub', berryName: 'オレンのみ', mappedType: 'みず',
    })
    expect(after?.purpose).toBe('after-mission')
    expect(after?.slots[0]).toBe(mew.id)
    expect(after?.slots[1]).toBe(otherDark.id)
    expect(after?.fieldConditions.favoriteBerries[0]?.berryName).toBe('マゴのみ')
    expect(after?.fieldConditions.favoriteBerries[0]?.mappedType).toBe('エスパー')

    await user.selectOptions(screen.getByLabelText('比較する編成1'), mission!.id)
    await user.selectOptions(screen.getByLabelText('比較する編成2'), after!.id)
    expect(screen.getByRole('region', { name: 'ミッション案' })).toHaveTextContent('ミッション用')
    expect(screen.getByRole('region', { name: '達成後案' })).toHaveTextContent('達成後')
    expect(water.id).toBeTruthy()
  })

  it('follows evolved types and keeps unknown values usable', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const eevee = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'イーブイ',
      nickname: 'ぶい',
      type: 'ノーマル',
      specialty: 'スキル',
      level: 20,
    })
    await repository.saveParty({
      ...createParty('進化確認', [eevee.id, null, null, null, null], 'party-eevee'),
      purpose: 'mission',
      fieldConditions: {
        fieldName: '未知の島',
        mode: 'normal',
        favoriteBerries: [
          { role: 'favorite', berryName: null, mappedType: 'あく' },
          { role: 'favorite', berryName: null, mappedType: 'みず' },
          { role: 'favorite', berryName: null, mappedType: 'エスパー' },
        ],
        typeBerryMappings: [],
      },
    })
    renderParty(repository, {
      partyMode: 'trained',
      partyTargetLevel: 60,
      evolutionByIndividualId: { [eevee.id]: '0197' },
      rankRole: 'auto',
      rankMode: 'practical',
      targetIngredient: null,
    })

    expect(await screen.findByRole('heading', { name: '進化確認' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '編集' }))
    const field = screen.getByRole('combobox', { name: 'フィールド' })
    expect(field).toHaveValue('未知の島')
    await user.click(field)
    expect(screen.queryByRole('option', { name: '未知の島' })).not.toBeInTheDocument()
    await user.type(field, '候補外{Enter}')
    await user.tab()
    expect(field).toHaveValue('未知の島')
    const editorSummary = screen.getByRole('region', { name: '編集中の編成の確認' })
    expect(within(editorSummary).getByText(/1枠: 一致（好物 \/ あく/)).toBeInTheDocument()
    expect(within(editorSummary).getAllByText(/未知の島/).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('radio', { name: '現在' }))
    expect(within(editorSummary).getByText(/1枠: 不一致（ノーマル/)).toBeInTheDocument()
  })
})
