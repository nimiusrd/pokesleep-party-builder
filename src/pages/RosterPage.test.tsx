import { render, screen, waitFor } from '@testing-library/react'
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

describe('Roster page', () => {
  it('offers Mew’s initial skill without filling it in for an existing individual', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const mew = await repository.createIndividual({
      ...createEmptyDraft(), species: 'ミュウ', mainSkill: 'オールマイティー',
    })
    renderApp(repository)
    await user.click(await screen.findByRole('button', { name: '編集' }))
    const input = screen.getByLabelText<HTMLInputElement>('メインスキル')
    expect(input).toHaveValue('オールマイティー')
    expect(input.list?.options).toHaveLength(12)
    expect(input.list?.options[0].value).toBe('オールマイティー(ゆびをふる)')
    await user.clear(input)
    await user.type(input, 'オールマイティー(きのみバースト)')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))
    await waitFor(async () => {
      expect((await repository.getIndividual(mew.id))?.mainSkill).toBe('オールマイティー(きのみバースト)')
    })
  })

  it('saves, lists, edits, and keeps two same-species individuals', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(await screen.findByRole('button', { name: '個体を追加' }))
    await user.type(screen.getByLabelText('種族'), 'ピカチュウ')
    await user.type(screen.getByLabelText('ニックネーム'), 'いち')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('いち')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '個体を追加' }))
    await user.type(screen.getByLabelText('種族'), 'ピカチュウ')
    await user.type(screen.getByLabelText('ニックネーム'), 'に')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('に')).toBeInTheDocument()
    expect(screen.getAllByText(/ピカチュウ/)).toHaveLength(2)

    await user.click(screen.getAllByRole('button', { name: '編集' })[0])
    const nickname = screen.getByLabelText('ニックネーム')
    await user.clear(nickname)
    await user.type(nickname, 'いちかい')
    await user.click(screen.getByRole('button', { name: '変更を保存' }))

    expect(await screen.findByText('いちかい')).toBeInTheDocument()
  })

  it('shows subskill slots at Lv10, Lv25, Lv50, Lv70, and Lv80', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(await screen.findByRole('button', { name: '個体を追加' }))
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

    await user.click(await screen.findByRole('button', { name: '個体を追加' }))
    await user.type(screen.getByLabelText('種族'), 'ヒトカゲ')
    await user.type(screen.getByLabelText('ニックネーム'), 'ひとかげ')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('個体を保存できませんでした。')
    expect(screen.getByLabelText('種族')).toHaveValue('ヒトカゲ')
    expect(screen.getByLabelText('ニックネーム')).toHaveValue('ひとかげ')

    await user.click(screen.getByRole('button', { name: '再試行' }))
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

    expect(await screen.findByText('ぶい')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '削除' }))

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

    expect(await screen.findByText('ぴっぴ')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '編集' }))
    expect(screen.getByRole('button', { name: '変更を保存' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '削除' }))
    await user.click(await screen.findByRole('button', { name: '削除する' }))

    await waitFor(() => {
      expect(screen.queryByText('ぴっぴ')).not.toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: '変更を保存' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('ニックネーム')).not.toBeInTheDocument()
    expect(await repository.getIndividual(individual.id)).toBeUndefined()
  })
})
