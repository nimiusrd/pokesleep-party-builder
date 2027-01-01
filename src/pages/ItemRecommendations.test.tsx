import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'
import { EVALUATION_SETTINGS_KEY } from '../domain/evaluationSettings.ts'
import { createEmptyDraft } from '../domain/individual.ts'
import { createParty } from '../domain/party.ts'
import { SUBSKILL_UNLOCK_LEVELS } from '../domain/types.ts'
import { createIndexedDbRepository } from '../storage/repository.ts'

function draft(species: string, level: number, names: string[], nature = 'まじめ') {
  return {
    ...createEmptyDraft(), species, level, nature,
    subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] })),
  }
}

const berry = 'きのみの数S'
const speed = 'おてつだいスピードS'
const sleep = '睡眠EXPボーナス'
const exp = 'リサーチEXPボーナス'
const energy = 'げんき回復ボーナス'
const tink = draft('カヌチャン', 14, [berry, speed, 'スキルレベルアップS', sleep, exp])

async function openPanel(repository: ReturnType<typeof createIndexedDbRepository>) {
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={['/roster']}><App repository={repository} /></MemoryRouter>)
  await user.click(await screen.findByRole('button', { name: '育成アイテム候補' }))
  const panel = within(screen.getByRole('region', { name: '育成アイテム候補' }))
  const list = panel.getByRole('list', { name: '育成アイテムの候補一覧' })
  return { user, panel, list }
}

describe('手持ちの育成アイテム候補', () => {
  it('確定時期やアイテムで絞り込み、不足項目を順位外に表示する', async () => {
    const repository = createIndexedDbRepository()
    await repository.createIndividual({
      ...draft('ヒコザル', 14, [berry, 'スキル確率アップS', 'スキルレベルアップS', 'おてつだいボーナス', exp]),
      nickname: 'はな', sp: 123,
    })
    await repository.createIndividual(draft('ワニノコ', 14, [berry, 'おてつだいボーナス', sleep, exp, energy], 'ひかえめ'))
    await repository.createIndividual({ ...tink, species: 'イーブイ' })
    const { user, panel, list } = await openPanel(repository)
    expect(panel.getByRole('status')).toHaveTextContent('候補 2匹 / 手持ち 3匹')
    expect(list).toHaveTextContent('はな（ヒコザル）現在Lv.14SP 123')
    expect(list).toHaveTextContent('A 7点 → SS 10点')
    expect(list).toHaveTextContent('Lv.25〜49（あと11Lv）')
    expect(list).toHaveTextContent('Lv.25〜49で確定。Lv.50から抽選')
    expect(list).not.toHaveTextContent('イーブイ')
    await user.click(panel.getByText(/判定保留 1匹/))
    expect(panel.getByText('進化先')).toBeVisible()
    const names = () => within(list).getAllByRole('listitem').map(li => li.textContent?.slice(0, 2))
    expect(names()).toEqual(['はな', 'ワニ'])
    await user.selectOptions(panel.getByLabelText('並べ替え'), 'timing')
    expect(names()).toEqual(['ワニ', 'はな'])
    await user.selectOptions(panel.getByLabelText('使用時期'), 'now')
    expect(names()).toEqual(['ワニ'])
    await user.selectOptions(panel.getByLabelText('アイテム'), 'seed')
    expect(panel.getByRole('status')).toHaveTextContent('候補 0匹')
    expect(panel.getByText('この条件に合う候補はいません。')).toBeVisible()
    await user.selectOptions(panel.getByLabelText('使用時期'), 'future')
    await user.click(panel.getByText('強化先確定のみ'))
    expect(list).toHaveTextContent('はな')
    expect(list).not.toHaveTextContent('ほかの時期')
    expect(list).not.toHaveTextContent('ワニノコ')
  })

  it('抽選案から同じ方式・強化先・Lv帯の個体詳細を開き、保存内容を変えない', async () => {
    const repository = createIndexedDbRepository()
    const member = await repository.createIndividual(tink)
    const party = createParty('編成', [member.id, null, null, null, null])
    await repository.saveParty(party)
    const initial = JSON.stringify({ rankMode: 'complete', partyTargetLevel: 80 })
    localStorage.setItem(EVALUATION_SETTINGS_KEY, initial)
    const { user, panel, list } = await openPanel(repository)
    expect(panel.getByLabelText('評価方式')).toHaveValue('complete')
    await user.selectOptions(panel.getByLabelText('評価方式'), 'practical')
    await user.click(within(list).getByText(/ほかの時期・アイテム/))
    expect(list).toHaveTextContent('抽選・2通り中1通りでランク上昇')
    expect(list).toHaveTextContent('最良 A 7.5点 → S 8.5点（+1点）')
    expect(list).toHaveTextContent('最悪 A 7.5点 → A 7.5点（点数不変）')
    // jsdom にはネイティブダイアログの開閉処理がない。
    const dialog = panel.getByRole('dialog', { hidden: true }) as HTMLDialogElement
    dialog.showModal = () => { dialog.open = true }
    dialog.close = () => { dialog.open = false }
    await user.click(within(list).getAllByRole('button', { name: '個体の試算' })[1])
    expect(dialog).toBeVisible()
    expect(dialog).toHaveTextContent('実用 サブスキルのたね 1個 Lv.50〜70')
    expect(within(dialog).getByRole('button', { name: /Lv\.25枠\s+おてつだいスピードS → M/, pressed: true })).toBeVisible()
    const effect = within(dialog).getByRole('table', { name: 'Lv.50〜70の実用評価の変化' })
    expect(effect).toHaveTextContent('たねのみA → S8.5点+1点')
    await user.click(within(dialog).getByRole('button', { name: /スキルレベルアップS/ }))
    expect(effect).toHaveTextContent('たねのみA → A7.5点±0点')
    await user.click(within(dialog).getByText('実用・完成の詳しい比較'))
    expect(within(dialog).getByText('候補で狙う強化 Lv.25枠 おてつだいスピードS → M')).toBeVisible()
    const table = within(dialog).getByRole('table', { name: 'Lv.50〜70の評価比較' })
    expect(table).toBeVisible()
    expect(table).toHaveTextContent('たねのみ最良S 8.5点+1点')
    expect(table).toHaveTextContent('たねのみ最悪A 7.5点点数不変')
    await user.click(within(dialog).getByRole('button', { name: '閉じる' }))
    expect(dialog).not.toBeVisible()
    expect(await repository.listIndividuals()).toEqual([member])
    expect(await repository.listParties()).toEqual([party])
    expect(localStorage.getItem(EVALUATION_SETTINGS_KEY)).toBe(initial)
  })

  it('点差のみを追加し、評価方式で区間をまとめ直す', async () => {
    const repository = createIndexedDbRepository()
    await repository.createIndividual(draft('ヒコザル', 15, [berry, sleep, speed, 'スキル確率アップM', '最大所持数アップM'], 'なまいき'))
    localStorage.setItem(EVALUATION_SETTINGS_KEY, JSON.stringify({ rankMode: 'practical' }))
    const { user, panel, list } = await openPanel(repository)
    expect(list).toBeEmptyDOMElement()
    await user.click(panel.getByText('同ランクで点数のみ上昇も含む'))
    expect(list).toHaveTextContent('Lv.50〜69（あと35Lv）')
    expect(list).toHaveTextContent('Lv.50〜70で確定')
    expect(list).toHaveTextContent('SS 10点 → SS 11点（+1点）')
    await user.selectOptions(panel.getByLabelText('評価方式'), 'complete')
    expect(list).toHaveTextContent('Lv.50〜70（あと35Lv）')
    expect(list).toHaveTextContent('SS 11点 → SS 12点（+1点）')
    expect(list).not.toHaveTextContent('ほかの時期')
  })
})
