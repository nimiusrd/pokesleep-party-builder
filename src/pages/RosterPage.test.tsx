import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'
import { createEmptyDraft } from '../domain/individual.ts'
import { createParty } from '../domain/party.ts'
import { StorageError } from '../storage/errors.ts'
import { createIndexedDbRepository, type AppRepository } from '../storage/repository.ts'

function renderApp(repository?: AppRepository) {
  return render(
    <MemoryRouter initialEntries={['/roster']}>
      <App repository={repository} />
    </MemoryRouter>,
  )
}

async function addAndReturnToRoster(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '手持ちに追加' }))
  await user.click(await screen.findByRole('link', { name: '手持ちに戻る' }))
}

describe('Roster page', () => {
  it('updates the rank gap in the unsaved preview when adding and editing by hand', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    renderApp(repository)
    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    await user.type(screen.getByLabelText('ニックネーム'), 'ひかり')
    await user.type(screen.getByLabelText('種族'), 'ピカチュウ{Enter}')
    await user.type(screen.getByLabelText('Lv10'), 'おてつだいボーナス{Enter}')
    await user.type(screen.getByLabelText('Lv25'), 'おてつだいスピードM{Enter}')
    await user.type(screen.getByLabelText('Lv50'), 'おてつだいスピードS{Enter}')
    await user.type(screen.getByLabelText('Lv70'), 'きのみの数S{Enter}')
    await user.type(screen.getByLabelText('Lv80'), '最大所持数アップL{Enter}')
    const preview = screen.getByRole('region', { name: '評価結果' })
    expect(preview).toHaveTextContent('判定保留')
    expect(preview).not.toHaveTextContent('段階差')

    const nature = screen.getByLabelText('性格')
    await user.type(nature, 'まじめ{Enter}')
    expect(preview).toHaveTextContent('完成 SS 10点')
    expect(preview).toHaveTextContent('実用9点・仮SS → S')
    expect(preview).not.toHaveTextContent('段階差')
    await user.clear(nature)
    await user.type(nature, 'ゆうかん{Enter}')
    expect(within(preview).getByText('完成 SSS 12点')).toBeVisible()
    expect(within(preview).getByText('実用 S（2段階差）')).toBeVisible()
    const mint = screen.getByLabelText('まっしろミント使用済み')
    await user.click(mint)
    expect(preview).not.toHaveTextContent('段階差')
    await user.click(mint)
    expect(within(preview).getByText('実用 S（2段階差）')).toBeVisible()
    await addAndReturnToRoster(user)

    await user.click(await screen.findByText('ひかり'))
    await user.click(screen.getByRole('button', { name: '編集' }))
    const editing = screen.getByRole('region', { name: '保存前の評価' })
    expect(screen.queryByRole('button', { name: '保存せず次へ' })).not.toBeInTheDocument()
    expect(within(editing).getByText('実用 S（2段階差）')).toBeVisible()
    await user.click(screen.getByRole('button', { name: '評価設定' }))
    await user.click(screen.getByRole('radio', { name: '実用' }))
    expect(within(editing).getByText('実用 S 11点')).toBeVisible()
    expect(within(editing).getByText('完成 SSS（2段階差）')).toBeVisible()
    await user.type(screen.getByLabelText('Lv'), '70{Enter}')
    expect(editing).toHaveTextContent('実用 SSS 12点')
    expect(editing).not.toHaveTextContent('段階差')
    expect((await repository.listIndividuals())[0].level).toBeNull()
  })

  it('shows saved ingredient patterns in collapsed records and updates them after editing', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const draft = {
      ...createEmptyDraft(), species: 'ウパー', nickname: 'みず', level: 10,
    }
    draft.ingredients = [
      { name: 'あじわいキノコ', count: 2 },
      { name: 'あじわいキノコ', count: 5 },
      { name: 'ほっこりポテト', count: 10 },
    ]
    await repository.createIndividual(draft)
    await repository.createIndividual({
      ...draft, nickname: 'どく', form: 'パルデア',
      ingredients: [
        { name: 'リラックスカカオ', count: 2 },
        { name: null, count: 4 },
        { name: 'ほっこりポテト', count: 9 },
      ],
    })
    renderApp(repository)

    const regular = (await screen.findByText('みず')).closest('summary')!
    const paldea = screen.getByText('どく').closest('summary')!
    expect(within(regular).getByText('AAB')).toBeVisible()
    expect(within(paldea).getByText('A?C')).toBeVisible()
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument()

    await user.click(regular)
    await user.click(await screen.findByRole('button', { name: '編集' }))
    await user.clear(screen.getByLabelText('食材3'))
    await user.type(screen.getByLabelText('食材3'), 'あじわいキノコ{Enter}')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    expect(await screen.findByText('AAA')).toBeVisible()
    expect(screen.queryByText('AAB')).not.toBeInTheDocument()
    expect(screen.getByText('A?C')).toBeVisible()
  })

  it('follows the detail screen through empty slots in the editor and the saved record', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    const fields = [
      'SP', 'タイプ', '得意', 'Lv', 'ニックネーム', '種族',
      '食材1', '食材1の個数', '食材2', '食材2の個数', '食材3', '食材3の個数',
      'メインスキル', 'メインスキルLv', 'Lv10', 'Lv25', 'Lv50', 'Lv70', 'Lv80', '性格',
    ].map((label) => screen.getByLabelText(label))
    for (let i = 1; i < fields.length; i++) expect(fields[i - 1]).toAppearBefore(fields[i])

    await user.type(screen.getByLabelText('SP'), '1234')
    await user.type(screen.getByLabelText('タイプ'), 'でんき{Enter}')
    await user.type(screen.getByLabelText('得意'), 'スキル{Enter}')
    await user.type(screen.getByLabelText('Lv'), '30{Enter}')
    expect(screen.getByText('ウブのみ')).toBeVisible()
    await user.type(screen.getByLabelText('食材3'), 'マメミート{Enter}')
    await user.type(screen.getByLabelText('食材3の個数'), '3{Enter}')
    await user.type(screen.getByLabelText('Lv80'), 'きのみの数S{Enter}')
    await user.type(screen.getByLabelText('性格'), 'ずぶとい{Enter}')
    expect(screen.getByText('げんき回復量')).toHaveTextContent('上昇')
    expect(screen.getByText('おてつだいスピード')).toHaveTextContent('下降')
    await addAndReturnToRoster(user)
    expect(await screen.findByText('SP 1234')).toAppearBefore(screen.getByText('でんき'))
    expect(screen.getByText('でんき')).toAppearBefore(screen.getByText('スキル'))
    expect(screen.getByText('スキル')).toAppearBefore(screen.getByText('Lv.30', { selector: 'strong' }))
    await user.click(await screen.findByText('記録を確認'))

    expect(await screen.findByText('ウブのみ')).toBeVisible()
    expect(screen.getByText('マメミート ×3')).toBeVisible()
    expect(screen.getByText('マメミート ×3')).toAppearBefore(screen.getByText('メインスキル・サブスキル'))
    expect(screen.getByText('きのみの数S')).toAppearBefore(screen.getByText('ずぶとい'))
    expect(screen.getByText('ずぶとい')).toAppearBefore(screen.getByText('げんき回復量'))
    expect(screen.getByText('げんき回復量')).toAppearBefore(screen.getByText('おてつだいスピード'))
    expect(screen.getByText('きのみの数S').parentElement).toHaveTextContent('未解放Lv.80')
  })

  it('shows edit and delete only inside the expanded individual record, independently of its rating', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    await repository.createIndividual({ ...createEmptyDraft(), species: 'ピカチュウ', nickname: 'ひかり' })
    renderApp(repository)

    const name = await screen.findByText('ひかり')
    expect(screen.getByRole('link', { name: 'ひかりの同種を比較' })).toBeVisible()
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ひかりの評価の詳細' }))
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument()
    await user.click(name)
    expect(await screen.findByRole('button', { name: '編集' })).toBeVisible()
    expect(screen.getByRole('button', { name: '削除' })).toBeVisible()
    await user.click(name)
    await waitFor(() => expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument()
  })

  it('distinguishes a neutral nature from an empty selection', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    const nature = screen.getByLabelText('性格')
    await user.type(nature, 'まじめ{Enter}')
    expect(screen.getByText('性格による補正なし')).toBeVisible()
    await user.clear(nature)
    expect(screen.queryByText('性格による補正なし')).not.toBeInTheDocument()
  })

  it('only saves confirmed options and limits the form list to the selected species', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    renderApp(repository)
    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    await user.type(screen.getByRole('combobox', { name: '種族' }), 'うぱ')
    expect(screen.getByLabelText('タイプ')).toHaveValue('')
    await user.click(screen.getByRole('option', { name: 'ウパー' }))
    await user.click(screen.getByRole('combobox', { name: 'フォルム' }))
    expect(screen.queryByRole('option', { name: 'ホリデー' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'パルデア' }))
    expect(screen.getByLabelText('タイプ')).toHaveValue('どく')
    await user.type(screen.getByLabelText('種族'), 'ぴか')
    await user.tab()
    expect(screen.getByLabelText('フォルム')).toHaveValue('パルデア')
    await user.type(screen.getByLabelText('性格'), 'イジッ{Enter}')
    await user.type(screen.getByLabelText('Lv'), '３０{Enter}')
    await user.type(screen.getByLabelText('メインスキルLv'), '9{Enter}')
    expect(screen.getByText('一致する候補がありません')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Lv10'), '候補外')
    await addAndReturnToRoster(user)
    await screen.findByText('記録を確認')
    const [saved] = await repository.listIndividuals()
    expect(saved).toMatchObject({
      species: 'ウパー', form: 'パルデア', type: 'どく', nature: 'いじっぱり', level: 30, mainSkillLevel: null,
    })
    expect(saved.subskills[0].name).toBeNull()
  })

  it('keeps legacy values when editing another field without offering them as new choices', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const prior = await repository.createIndividual({
      ...createEmptyDraft(), species: 'ピカチュウ', form: 'ハロウィン', nature: '旧表記',
    })
    renderApp(repository)
    await user.click(await screen.findByText('記録を確認'))
    await user.click(await screen.findByRole('button', { name: '編集' }))
    expect(screen.getByLabelText('フォルム')).toHaveValue('ハロウィン')
    await user.click(screen.getByLabelText('性格'))
    expect(screen.queryByRole('option', { name: '旧表記' })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('ニックネーム'), 'ぴか')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await screen.findByText('記録を確認')
    expect(await repository.getIndividual(prior.id)).toMatchObject({
      nickname: 'ぴか', form: 'ハロウィン', nature: '旧表記',
    })
  })

  it('fills a sole ingredient and count together, respecting explicit edits and clears', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    renderApp(repository)
    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    const species = screen.getByLabelText('種族')
    const name = screen.getByLabelText('食材1')
    const count = screen.getAllByLabelText('個数')[0]
    await user.type(species, 'ピカチュウ{Enter}')
    expect(name).toHaveValue('とくせんリンゴ')
    expect(count).toHaveValue('1')
    await user.clear(species)
    await user.type(species, 'ダークライ{Enter}')
    expect(name).toHaveValue('')
    expect(count).toHaveValue('')
    await user.clear(species)
    await user.type(species, 'ウパー{Enter}')
    expect(name).toHaveValue('あじわいキノコ')
    expect(count).toHaveValue('2')
    await user.clear(name)
    await user.type(screen.getByLabelText('フォルム'), 'パルデア{Enter}')
    expect(name).toHaveValue('')
    expect(count).toHaveValue('')
    await user.type(name, 'リラックスカカオ{Enter}')
    expect(count).toHaveValue('2')
    await user.clear(count)
    await addAndReturnToRoster(user)
    await screen.findByText('記録を確認')
    const [saved] = await repository.listIndividuals()
    expect(saved.ingredients[0]).toEqual({ name: 'リラックスカカオ', count: null })
  })

  it('fills only unique names in the matching slot and respects manual edits and deletions', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    renderApp(repository)
    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    const counts = screen.getAllByLabelText('個数')
    await user.type(counts[0], '2{Enter}')
    await user.type(counts[2], '7{Enter}')
    const species = screen.getByLabelText('種族')
    await user.type(species, 'バケッチャ{Enter}')
    expect(screen.getByLabelText('食材1')).toHaveValue('')
    await user.type(screen.getByLabelText('フォルム'), 'こだましゅ{Enter}')
    expect(screen.getByLabelText('食材1')).toHaveValue('ずっしりカボチャ')
    await user.clear(species)
    await user.type(species, 'リザードン{Enter}')
    expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
    expect(screen.getByLabelText('食材1')).toHaveValue('マメミート')
    expect(screen.getByLabelText('食材2')).toHaveValue('')
    expect(screen.getByLabelText('食材3')).toHaveValue('')
    await user.clear(screen.getByLabelText('食材1'))
    await user.type(counts[1], '4{Enter}')
    expect(screen.getByLabelText('食材2')).toHaveValue('あったかジンジャー')
    await user.clear(screen.getByLabelText('食材2'))
    await user.type(screen.getByLabelText('食材2'), 'マメミート{Enter}')
    await user.clear(counts[1])
    await user.type(counts[1], '5{Enter}')
    await user.clear(counts[2])
    await user.type(counts[2], '6{Enter}')
    expect(screen.getByLabelText('食材3')).toHaveValue('げきからハーブ')
    await addAndReturnToRoster(user)
    await screen.findByText('記録を確認')
    const [saved] = await repository.listIndividuals()
    expect(saved.form).toBeNull()
    expect(saved.ingredients).toEqual([
      { name: null, count: 2 },
      { name: 'マメミート', count: 5 },
      { name: 'げきからハーブ', count: 6 },
    ])
  })

  it('fills a missing name from a saved count and refreshes it as the count changes', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const draft = createEmptyDraft()
    draft.ingredients[1].count = 5
    await repository.createIndividual({ ...draft, species: 'ウパー' })
    renderApp(repository)
    await user.click(await screen.findByText('記録を確認'))
    await user.click(await screen.findByRole('button', { name: '編集' }))
    const name = screen.getByLabelText('食材2')
    const count = screen.getAllByLabelText('個数')[1]
    expect(name).toHaveValue('あじわいキノコ')
    await user.clear(count)
    expect(name).toHaveValue('')
    await user.type(count, '9{Enter}')
    expect(name).toHaveValue('')
    await user.clear(count)
    await user.type(count, '6{Enter}')
    expect(name).toHaveValue('ほっこりポテト')
  })

  it('resolves counts for the exact ingredient slot and refreshes them when editing a saved form', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    renderApp(repository)
    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    await user.type(screen.getByLabelText('食材1'), 'リラックスカカオ{Enter}')
    await user.type(screen.getByLabelText('食材2'), 'リラックスカカオ{Enter}')
    await user.type(screen.getByLabelText('種族'), 'イーブイ{Enter}')
    await user.type(screen.getByLabelText('食材3'), 'リラックスカカオ{Enter}')
    const counts = screen.getAllByLabelText('個数')
    expect(counts[0]).toHaveValue('')
    expect(counts[1]).toHaveValue('1')
    expect(counts[2]).toHaveValue('2')
    await addAndReturnToRoster(user)
    await user.click(await screen.findByText('記録を確認'))
    await user.click(await screen.findByRole('button', { name: '編集' }))
    await user.type(screen.getByLabelText('フォルム'), 'ハロウィン・オレンジ{Enter}')
    const updated = screen.getAllByLabelText('個数')
    expect(updated[1]).toHaveValue('4')
    expect(updated[2]).toHaveValue('6')
    await user.clear(screen.getByLabelText('食材3'))
    expect(updated[2]).toHaveValue('')
    await user.type(screen.getByLabelText('食材3'), 'モーモーミルク{Enter}')
    expect(updated[2]).toHaveValue('9')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await screen.findByText('記録を確認')
    const [saved] = await repository.listIndividuals()
    expect(saved.ingredients.map((slot) => slot.count)).toEqual([null, 4, 9])
  })

  it('fills type, specialty and main skill for the exact form and updates them on edit', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    renderApp(repository)
    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    await user.type(screen.getByLabelText('種族'), 'ピカチュウ{Enter}')
    expect(screen.getByLabelText('タイプ')).toHaveValue('でんき')
    expect(screen.getByLabelText('得意')).toHaveValue('きのみ')
    expect(screen.getByLabelText('メインスキル')).toHaveValue('エナジーチャージS')
    expect(screen.getByLabelText('メインスキルLv')).toHaveValue('')
    await user.type(screen.getByLabelText('フォルム'), 'ホリデー{Enter}')
    expect(screen.getByLabelText('得意')).toHaveValue('スキル')
    expect(screen.getByLabelText('メインスキル')).toHaveValue('ゆめのかけらゲットS')
    await addAndReturnToRoster(user)
    await user.click(await screen.findByText('記録を確認'))
    await user.click(await screen.findByRole('button', { name: '編集' }))
    const [saved] = await repository.listIndividuals()
    expect(saved).toMatchObject({ form: 'ホリデー', type: 'でんき', specialty: 'スキル', mainSkill: 'ゆめのかけらゲットS' })
    await user.clear(screen.getByLabelText('フォルム'))
    expect(screen.getByLabelText('得意')).toHaveValue('きのみ')
    expect(screen.getByLabelText('メインスキル')).toHaveValue('エナジーチャージS')
    await user.clear(screen.getByLabelText('メインスキル'))
    await user.clear(screen.getByLabelText('タイプ'))
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await screen.findByText('記録を確認')
    expect(await repository.getIndividual(saved.id)).toMatchObject({ form: null, type: null, specialty: 'きのみ', mainSkill: null })
  })

  it('does not assume a configurable skill or accept an unknown form', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    const species = screen.getByLabelText('種族')
    const skill = screen.getByLabelText('メインスキル')
    await user.type(species, 'ミュウ{Enter}')
    expect(skill).toHaveValue('')
    await user.type(screen.getByLabelText('食材1'), 'とくせんエッグ{Enter}')
    expect(screen.getAllByLabelText('個数')[0]).toHaveValue('')
    await user.clear(species)
    await user.type(species, 'クチート{Enter}')
    expect(skill).toHaveValue('かいりきバサミ(食材セレクトS)')
    expect(screen.queryByLabelText('フォルム')).not.toBeInTheDocument()
    await user.clear(species)
    await user.type(species, 'ピカチュウ{Enter}')
    expect(skill).toHaveValue('エナジーチャージS')
    await user.type(screen.getByLabelText('フォルム'), '未登録')
    expect(screen.getByText('一致する候補がありません')).toBeInTheDocument()
    await user.tab()
    expect(screen.getByLabelText('フォルム')).toHaveValue('')
    expect(skill).toHaveValue('エナジーチャージS')
  })

  it('offers Mew’s initial skill without filling it in for an existing individual', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const mew = await repository.createIndividual({
      ...createEmptyDraft(), species: 'ミュウ', mainSkill: 'オールマイティー',
    })
    renderApp(repository)
    await user.click(await screen.findByText('記録を確認'))
    await user.click(await screen.findByRole('button', { name: '編集' }))
    const input = screen.getByLabelText<HTMLInputElement>('メインスキル')
    expect(input).toHaveValue('オールマイティー')
    await user.click(input)
    expect(screen.getAllByRole('option', { name: /^オールマイティー\(/ })).toHaveLength(12)
    expect(screen.getByRole('option', { name: 'オールマイティー(ゆびをふる)' })).toBeInTheDocument()
    await user.clear(input)
    await user.type(input, 'オールマイティー(きのみバースト){Enter}')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await waitFor(async () => {
      expect((await repository.getIndividual(mew.id))?.mainSkill).toBe('オールマイティー(きのみバースト)')
    })
  })

  it('saves, lists, edits, and keeps two same-species individuals', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    await user.type(screen.getByLabelText('種族'), 'ピカチュウ{Enter}')
    await user.type(screen.getByLabelText('ニックネーム'), 'いち')
    await addAndReturnToRoster(user)

    expect(await screen.findByText('いち')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '個体を評価' }))
    await user.type(screen.getByLabelText('種族'), 'ピカチュウ{Enter}')
    await user.type(screen.getByLabelText('ニックネーム'), 'に')
    await addAndReturnToRoster(user)

    expect(await screen.findByText('に')).toBeInTheDocument()
    expect(screen.getAllByText(/ピカチュウ/)).toHaveLength(2)

    await user.click(screen.getByText('いち'))
    await user.click(await screen.findByRole('button', { name: '編集' }))
    const nickname = screen.getByLabelText('ニックネーム')
    await user.clear(nickname)
    await user.type(nickname, 'いちかい')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))

    expect(await screen.findByText('いちかい')).toBeInTheDocument()
  })

  it('shows subskill slots at Lv10, Lv25, Lv50, Lv70, and Lv80', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    expect(screen.getByLabelText('Lv10')).toBeInTheDocument()
    expect(screen.getByLabelText('Lv25')).toBeInTheDocument()
    expect(screen.getByLabelText('Lv50')).toBeInTheDocument()
    expect(screen.getByLabelText('Lv70')).toBeInTheDocument()
    expect(screen.getByLabelText('Lv80')).toBeInTheDocument()
    expect(screen.queryByLabelText('Lv75')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Lv100')).not.toBeInTheDocument()
  })

  it('keeps form input and allows retry after a save failure', async () => {
    const user = userEvent.setup()
    const base = createIndexedDbRepository()
    let shouldFail = true
    const repository: AppRepository = {
      ...base,
      async createIndividual(draft) {
        if (shouldFail) {
          shouldFail = false
          throw new StorageError('個体を保存できませんでした。')
        }
        return base.createIndividual(draft)
      },
    }

    renderApp(repository)

    await user.click(await screen.findByRole('button', { name: '個体を評価' }))
    await user.type(screen.getByLabelText('種族'), 'ヒトカゲ{Enter}')
    await user.type(screen.getByLabelText('ニックネーム'), 'ひとかげ')
    await user.click(screen.getByRole('button', { name: '手持ちに追加' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('個体を保存できませんでした。')
    expect(screen.getByLabelText('種族')).toHaveValue('ヒトカゲ')
    expect(screen.getByLabelText('ニックネーム')).toHaveValue('ひとかげ')

    await user.click(screen.getByRole('button', { name: '再試行' }))
    await user.click(await screen.findByRole('link', { name: '手持ちに戻る' }))
    expect(await screen.findByText('ひとかげ')).toBeInTheDocument()
  })

  it('shows party impact before deleting a referenced individual', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const individual = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'イーブイ',
      nickname: 'ぶい',
    })
    await repository.saveParty(createParty('きのみ編成', [individual.id, null, null, null, null]))

    renderApp(repository)

    await user.click(await screen.findByText('ぶい'))
    await user.click(await screen.findByRole('button', { name: '削除' }))

    expect(await screen.findByRole('dialog')).toHaveTextContent('きのみ編成')
    expect(screen.getByRole('dialog')).toHaveTextContent('1枠')
    await user.click(screen.getByRole('button', { name: '削除する' }))

    await waitFor(() => {
      expect(screen.queryByText('ぶい')).not.toBeInTheDocument()
    })

    const parties = await repository.listParties()
    expect(parties[0]?.slots[0]).toBeNull()
  })

  it('closes the editor when the edited individual is deleted', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const individual = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ピッピ',
      nickname: 'ぴっぴ',
    })

    renderApp(repository)

    await user.click(await screen.findByText('ぴっぴ'))
    await user.click(await screen.findByRole('button', { name: '編集' }))
    expect(screen.getByRole('button', { name: '変更を保存' })).toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: '削除' }))
    await user.click(await screen.findByRole('button', { name: '削除する' }))

    await waitFor(() => {
      expect(screen.queryByText('ぴっぴ')).not.toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: '変更を保存' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('ニックネーム')).not.toBeInTheDocument()
    expect(await repository.getIndividual(individual.id)).toBeUndefined()
  })
})
