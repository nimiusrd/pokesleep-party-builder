import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'
import { createEmptyDraft } from '../domain/individual.ts'
import type { IndividualDraft } from '../domain/types.ts'
import { createIndexedDbRepository } from '../storage/repository.ts'

// 未確認とは区別して、全5枠に0点の枠を記録する。
const neutralSkills = [
  { unlockLevel: 10, name: '最大所持数アップS' },
  { unlockLevel: 25, name: '睡眠EXPボーナス' },
  { unlockLevel: 50, name: 'げんき回復ボーナス' },
  { unlockLevel: 70, name: '最大所持数アップM' },
  { unlockLevel: 80, name: '最大所持数アップL' },
]

function quaxlyDraft(
  nickname: string,
  overrides: Partial<IndividualDraft> = {},
): IndividualDraft {
  return {
    ...createEmptyDraft(),
    species: 'クワッス',
    subskills: neutralSkills,
    nickname,
    specialty: '食材',
    type: 'みず',
    ingredients: [
      { name: 'ワカクサ大豆', count: 2 },
      { name: 'ふといながねぎ', count: 2 },
      { name: 'ピュアなオイル', count: 6 },
    ],
    ...overrides,
  }
}

describe('Compare page', () => {
  it('compares six Quaxly from individual detail and keeps stored data unchanged', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const created = []
    for (const [index, nickname] of ['いち', 'に', 'さん', 'よん', 'ご', 'ろく'].entries()) {
      created.push(
        await repository.createIndividual(
          quaxlyDraft(nickname, {
            level: 12,
            nature: index === 4 ? null : 'れいせい',
            ingredients: (index === 5
              ? [
                  { name: 'ワカクサ大豆', count: 2 },
                  { name: 'ワカクサ大豆', count: 2 },
                  { name: 'ワカクサ大豆', count: 6 },
                ]
              : [
                  { name: 'ワカクサ大豆', count: 2 },
                  { name: 'ふといながねぎ', count: 2 },
                  { name: 'ピュアなオイル', count: 6 },
                ]) as IndividualDraft['ingredients'],
            subskills:
              index === 5
                ? [
                    { unlockLevel: 10, name: '食材確率アップM' },
                    { unlockLevel: 25, name: 'おてつだいスピードM' },
                    { unlockLevel: 50, name: 'おてつだいボーナス' },
                    neutralSkills[3],
                    neutralSkills[4],
                  ]
                : neutralSkills,
          }),
        ),
      )
    }

    render(
      <MemoryRouter initialEntries={[`/compare?from=${created[0]!.id}`]}>
        <App repository={repository} />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: '同種比較' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '個体詳細' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '完成' })).toBeChecked()
    expect(await screen.findByText('共通の進化先: ウェーニバル')).toBeInTheDocument()
    expect(screen.getByLabelText('比較中の個体')).toHaveTextContent('いち')
    expect(screen.getByLabelText('比較中の個体')).toHaveTextContent('ろく')
    expect(screen.getByRole('checkbox', { name: /^いち .*ABC$/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /^ろく .*AAA$/ })).toBeChecked()
    expect(within(screen.getByLabelText('比較中の個体')).getByText('AAA')).toBeVisible()
    expect(screen.getByRole('heading', { name: /判定保留 .*ご .*ABC$/ })).toBeVisible()
    expect(screen.getAllByText(/記録Lv12/).length).toBeGreaterThan(1)
    expect(screen.getByRole('heading', { name: '判定保留' })).toBeInTheDocument()
    expect(screen.getByText('判定保留は順位を付けず、最下位としても扱いません。')).toBeInTheDocument()
    expect(screen.getAllByText(/食材配列と個数/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/現在のおてつだいボーナス/).length).toBeGreaterThan(0)

    await user.click(screen.getByLabelText('差がある項目だけ見る'))
    expect(screen.queryByText('評価する姿と現在Lv')).not.toBeInTheDocument()
    expect(screen.getAllByText('食材配列と個数').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('radio', { name: '表示名' }))
    await user.click(screen.getByRole('button', { name: 'ろくを編成案で試す' }))
    expect(screen.getByRole('heading', { name: '編成案での試し' })).toBeInTheDocument()
    expect(screen.getByText('ろく / ウェーニバル')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '編成案での試し' })).getByText('AAA')).toBeVisible()

    await user.click(screen.getByRole('radio', { name: '現在' }))
    expect(await screen.findByText(/現在の姿とLvで見ています/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /ろく .*AAA$/ })).toBeVisible()
    expect(screen.getByRole('heading', { name: /いち .*ABC$/ })).toBeVisible()

    const saved = await repository.listIndividuals()
    expect(saved).toHaveLength(6)
    expect(saved.map((individual) => individual.nickname).sort()).toEqual(
      ['いち', 'さん', 'に', 'ろく', 'よん', 'ご'].sort(),
    )
    expect(saved.every((individual) => individual.species === 'クワッス')).toBe(true)
    expect(saved.every((individual) => individual.level === 12)).toBe(true)
  })

  it('opens comparison from roster detail and shows form differences', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ウパー',
      subskills: neutralSkills,
      nickname: '通常',
      level: 14,
      specialty: '食材',
      nature: 'れいせい',
      ingredients: [
        { name: 'あじわいキノコ', count: 2 },
        { name: 'あじわいキノコ', count: 5 },
        { name: 'あじわいキノコ', count: 7 },
      ],
    })
    await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ウパー',
      subskills: neutralSkills,
      form: 'パルデア',
      nickname: 'パルデア',
      level: 14,
      specialty: '食材',
      nature: 'れいせい',
      ingredients: [
        { name: 'リラックスカカオ', count: 2 },
        { name: 'リラックスカカオ', count: 5 },
        { name: 'リラックスカカオ', count: 7 },
      ],
    })

    render(
      <MemoryRouter initialEntries={['/roster']}>
        <App repository={repository} />
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole('link', { name: '通常の同種を比較' }))
    expect(await screen.findByRole('heading', { name: '同種比較' })).toBeInTheDocument()
    expect(screen.getAllByText(/ウパー（パルデア）/).length).toBeGreaterThan(0)
    expect(await screen.findByRole('heading', { name: '条件が揃わない個体' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /条件差 .*パルデア .*AAA$/ })).toBeVisible()
    expect(screen.getByText('すがたがウパー（パルデア）で、比較の起点ウパーと違います。')).toBeInTheDocument()
    expect(screen.getByText('同条件で順位を付けられる個体はまだありません。')).toBeInTheDocument()
  })

  it('matches single evaluation ranks after changing shared conditions', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const first = await repository.createIndividual(
      quaxlyDraft('ひだり', { level: 16, nature: 'れいせい' }),
    )
    await repository.createIndividual(quaxlyDraft('みぎ', { level: 16, nature: 'れいせい' }))

    render(
      <MemoryRouter initialEntries={[`/evaluate?individual=${first.id}`]}>
        <App repository={repository} />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('button', { name: 'ひだりの評価の詳細' })).toHaveAttribute('aria-expanded', 'true')
    const singleRank = await screen.findByRole('region', { name: 'ひだりの役割ランク' })
    const rankText = within(singleRank).getByText(/ランク:/).textContent

    await user.click(screen.getByRole('link', { name: 'ひだりの同種を比較' }))
    expect(await screen.findByRole('heading', { name: '同種比較' })).toBeInTheDocument()
    const compareRank = await screen.findByRole('region', { name: /ひだり \/ クワッス \/ 記録Lv16 .*の役割ランク/ })
    expect(compareRank).toHaveTextContent(rankText ?? '')
    expect(screen.getAllByText(/1位/).length).toBeGreaterThan(0)

    expect(screen.queryByLabelText('目標Lv')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: '実用' }))
    expect(compareRank).toHaveTextContent('実用のランク')
    expect(compareRank).toHaveTextContent('ウェーニバル / 現在Lv16')
  })

  it('reuses the evolution chosen on the single evaluation screen', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const eevee = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'イーブイ',
      subskills: neutralSkills,
      nickname: 'ブイ',
      level: 20,
      specialty: 'スキル',
      nature: 'なまいき',
      ingredients: [
        { name: 'モーモーミルク', count: 1 },
        { name: 'リラックスカカオ', count: 1 },
        { name: 'マメミート', count: 3 },
      ],
    })

    render(
      <MemoryRouter initialEntries={[`/evaluate?individual=${eevee.id}`]}>
        <App repository={repository} />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('button', { name: 'ブイの評価の詳細' })).toHaveAttribute('aria-expanded', 'true')
    await user.selectOptions(screen.getByLabelText('ブイの仮定する姿'), '0134')
    expect(
      await screen.findByText('シャワーズ / 現在Lv20', { selector: '.status' }),
    ).toBeInTheDocument()
    const singleRank = await screen.findByRole('region', { name: 'ブイの役割ランク' })
    const rankText = within(singleRank).getByText(/ランク:/).textContent

    await user.click(screen.getByRole('link', { name: 'ブイの同種を比較' }))
    expect(await screen.findByRole('heading', { name: '同種比較' })).toBeInTheDocument()
    expect(await screen.findByText('共通の進化先: シャワーズ')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '判定保留' })).not.toBeInTheDocument()
    const compareRank = await screen.findByRole('region', {
      name: /ブイ \/ イーブイ \/ 記録Lv20 .*の役割ランク/,
    })
    expect(compareRank).toHaveTextContent(rankText ?? '')
    expect(screen.getByText('評価する姿と現在Lv').closest('div')).toHaveTextContent('シャワーズ / 現在Lv20')
  })

  it('ranks remaining Paldean Wooper after the origin form is deselected', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const origin = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ウパー',
      subskills: neutralSkills,
      nickname: 'ウパ',
      level: 20,
      specialty: '食材',
      nature: 'れいせい',
      ingredients: [
        { name: 'あじわいキノコ', count: 2 },
        { name: 'あじわいキノコ', count: 5 },
        { name: 'あじわいキノコ', count: 7 },
      ],
    })
    await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ウパー',
      subskills: neutralSkills,
      form: 'パルデア',
      nickname: 'ぱるぱる',
      level: 20,
      specialty: '食材',
      nature: 'れいせい',
      ingredients: [
        { name: 'リラックスカカオ', count: 2 },
        { name: 'リラックスカカオ', count: 5 },
        { name: 'リラックスカカオ', count: 7 },
      ],
    })
    await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ウパー',
      subskills: neutralSkills,
      form: 'パルデア',
      nickname: 'ぱるぱる',
      level: 20,
      specialty: '食材',
      nature: 'ようき',
      ingredients: [
        { name: 'リラックスカカオ', count: 2 },
        { name: 'めざましコーヒー', count: 4 },
        { name: 'ほっこりポテト', count: 9 },
      ],
    })

    render(
      <MemoryRouter initialEntries={[`/compare?from=${origin.id}`]}>
        <App repository={repository} />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: '同種比較' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '条件が揃わない個体' })).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /ウパ \/ ウパー \/ 記録Lv20/ }))
    expect(await screen.findByText('共通の進化先: ドオー')).toBeInTheDocument()
    expect(screen.queryByText('同条件で順位を付けられる個体はまだありません。')).not.toBeInTheDocument()
    expect(screen.queryByText(/比較の起点ウパーと違います/)).not.toBeInTheDocument()
    expect(screen.getAllByText(/1位|2位/).length).toBeGreaterThan(0)
  })

  it('shows IDs in the sticky comparison list for duplicate nicknames', async () => {
    const repository = createIndexedDbRepository()
    const first = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ウパー',
      subskills: neutralSkills,
      form: 'パルデア',
      nickname: 'ぱるぱる',
      level: 20,
      specialty: '食材',
      nature: 'れいせい',
    })
    const second = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ウパー',
      subskills: neutralSkills,
      form: 'パルデア',
      nickname: 'ぱるぱる',
      level: 20,
      specialty: '食材',
      nature: 'ようき',
    })

    render(
      <MemoryRouter initialEntries={[`/compare?from=${first.id}`]}>
        <App repository={repository} />
      </MemoryRouter>,
    )

    const sticky = await screen.findByLabelText('比較中の個体')
    expect(sticky).not.toHaveTextContent('食材の構成')
    expect(sticky).toHaveTextContent(`ID:${first.id.slice(0, 8)}`)
    expect(sticky).toHaveTextContent(`ID:${second.id.slice(0, 8)}`)
    expect(first.id.slice(0, 8)).not.toBe(second.id.slice(0, 8))
  })
})

describe('v3 comparison screen', () => {
  it('keeps ordinary places while previewing an improvement beyond the leading score', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const first = await repository.createIndividual(quaxlyDraft('先頭', { level: 25, nature: 'さみしがり' }))
    const next = await repository.createIndividual(quaxlyDraft('試算', {
      level: 25, nature: 'ようき', subskills: [{ unlockLevel: 10, name: '食材確率アップS' }, ...neutralSkills.slice(1)],
    }))
    render(
      <MemoryRouter initialEntries={[`/compare?from=${first.id}`]}>
        <App repository={repository} />
      </MemoryRouter>,
    )
    const detail = await screen.findByRole('region', { name: /^試算 .*の役割ランク/ })
    expect(detail.querySelector('.item-gain')).toBeNull()
    const toggle = within(detail).getByText('まっしろミント')
    const places = () => screen.getAllByRole('heading', { name: /^[12]位/ }).map((item) => item.textContent)
    const original = places()
    expect(original).toEqual([expect.stringMatching(/^1位 \/ 先頭/), expect.stringMatching(/^2位 \/ 試算/)])
    await user.click(toggle)
    const effect = await within(detail).findByRole('table', { name: 'Lv.25〜70の完成評価の変化' })
    expect(effect).toBeVisible()
    expect(effect).toHaveTextContent('未使用C-3点')
    expect(effect).toHaveTextContent('併用C → C2点+5点')
    expect(effect.querySelector('.item-gain')).toBeNull()
    await user.click(within(detail).getByText('たね1個の実用・完成比較と必要個数'))
    const table = within(detail).getByRole('table', { name: 'Lv.25〜70の評価比較' })
    expect(table).toBeVisible()
    expect(table).toHaveTextContent('未使用C -3点')
    expect(table).toHaveTextContent('ミントのみC 0点+3点')
    expect(table).toHaveTextContent('併用C 2点+5点')
    expect(detail).not.toHaveTextContent('上限')
    expect(places()).toEqual(original)
    await user.click(toggle)
    expect(places()).toEqual(original)
    expect(await repository.getIndividual(next.id)).toEqual(next)
  })

  it('shows the other weighted rank on the matching comparison card as the mode and selection change', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const draft = {
      ...createEmptyDraft(), species: 'ピカチュウ', nature: 'まじめ',
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: '睡眠EXPボーナス' },
        { unlockLevel: 50, name: '最大所持数アップS' },
        { unlockLevel: 70, name: 'きのみの数S' },
        { unlockLevel: 80, name: '最大所持数アップL' },
      ],
    }
    const first = await repository.createIndividual({ ...draft, nickname: 'ひかり', level: null })
    await repository.createIndividual({ ...draft, nickname: 'こむぎ', level: 70 })
    await repository.createIndividual({ ...draft, nickname: 'すず', nature: null })
    render(
      <MemoryRouter initialEntries={[`/compare?from=${first.id}`]}>
        <App repository={repository} />
      </MemoryRouter>,
    )

    const rating = await screen.findByRole('region', { name: /^ひかり .*の役割ランク$/ })
    expect(within(rating).getByText('実用 A（2段階差）')).toBeVisible()
    expect(screen.getByRole('region', { name: /^こむぎ .*の比較$/ })).not.toHaveTextContent('段階差')
    expect(screen.getByRole('region', { name: /^すず .*の比較$/ })).not.toHaveTextContent('段階差')

    await user.click(screen.getByRole('radio', { name: '実用' }))
    await user.click(screen.getByLabelText('差がある項目だけ見る'))
    expect(screen.getByRole('heading', { name: /^2位 \/ ひかり/ })).toBeVisible()
    expect(within(rating).getByText('完成 SS（2段階差）')).toBeVisible()
    await user.click(screen.getByRole('checkbox', { name: /^ひかり / }))
    expect(screen.queryByText(/段階差/)).not.toBeInTheDocument()
  })

  it('shows both results, switches the ranking mode and applies an ingredient override to all candidates', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const first = await repository.createIndividual(quaxlyDraft('食材特化', {
      level: 12,
      nature: 'まじめ',
      subskills: [
        { unlockLevel: 10, name: '食材確率アップM' },
        { unlockLevel: 25, name: '食材確率アップS' },
        { unlockLevel: 50, name: 'おてつだいスピードM' },
        ...neutralSkills.slice(3),
      ],
    }))
    await repository.createIndividual(quaxlyDraft('チーム', {
      level: 12,
      nature: 'まじめ',
      subskills: [
        { unlockLevel: 10, name: '食材確率アップM' },
        { unlockLevel: 25, name: 'おてつだいボーナス' },
        neutralSkills[2],
        neutralSkills[3],
        { unlockLevel: 80, name: 'おてつだいスピードM' },
      ],
    }))
    render(
      <MemoryRouter initialEntries={[`/compare?from=${first.id}`]}>
        <App repository={repository} />
      </MemoryRouter>,
    )

    expect(await screen.findByText('共通の目的食材: ピュアなオイル（食材特化から仮選択）')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^1位 \/ チーム/ })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: '実用' }))
    expect(screen.getByRole('heading', { name: /^1位 \/ 食材特化/ })).toBeInTheDocument()
    const team = screen.getByRole('region', { name: /^チーム .*の役割ランク/ })
    expect(team).toHaveTextContent('実用5.6点・B')
    expect(team).toHaveTextContent('完成7点・A')
    expect(team).not.toHaveTextContent('段階差')
    await user.click(within(team).getByText('評価の前提と点数の内訳'))
    expect(within(team).getByText('食材構成 ABC（-2点）')).toBeVisible()
    expect(team).toHaveTextContent('ピュアなオイル（一致）')
    await user.click(screen.getByRole('radio', { name: '完成' }))
    expect(screen.getByText(/順位は完成の確定ランク順/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^1位 \/ チーム/ })).toBeInTheDocument()
    await user.type(screen.getByLabelText('目的の食材'), 'ワカクサ大豆{Enter}')
    await user.tab()
    expect(screen.getByText('共通の目的食材: ワカクサ大豆')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^1位 \/ チーム/ })).toBeInTheDocument()
    expect(team).toHaveTextContent('実用5.6点・B')
    expect(team).toHaveTextContent('完成7点・A')
    for (const region of screen.getAllByRole('region', { name: /の役割ランク$/ })) {
      expect(region).toHaveTextContent('目的の食材: ワカクサ大豆')
      expect(region).toHaveTextContent('ワカクサ大豆（一致）')
      expect(region).toHaveTextContent('ピュアなオイル（不一致）')
      expect(region).not.toHaveTextContent('上限')
      expect(region).not.toHaveTextContent('仮選択')
    }
  })
})
