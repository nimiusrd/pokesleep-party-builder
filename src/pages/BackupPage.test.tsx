import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  collectForbiddenExportKeys,
  serializeBackup,
} from '../domain/backup.ts'
import { createEmptyDraft } from '../domain/individual.ts'
import { createParty } from '../domain/party.ts'
import { downloadJsonFile } from '../lib/downloadJson.ts'
import { deleteAppDatabase } from '../storage/indexedDb.ts'
import { createIndexedDbRepository, type AppRepository } from '../storage/repository.ts'
import { StorageError } from '../storage/errors.ts'

vi.mock('../lib/downloadJson.ts', () => ({
  downloadJsonFile: vi.fn(),
}))

function renderBackup(repository?: AppRepository) {
  return render(
    <MemoryRouter initialEntries={['/backup']}>
      <App repository={repository} />
    </MemoryRouter>,
  )
}

async function seedSharedRoster(repository: AppRepository) {
  const first = await repository.createIndividual({
    ...createEmptyDraft(),
    species: 'ピカチュウ',
    nickname: 'あさ',
    level: 12,
  })
  const second = await repository.createIndividual({
    ...createEmptyDraft(),
    species: 'ピカチュウ',
    nickname: 'よる',
    level: 18,
  })
  await repository.saveParty(createParty('本編成', [first.id, second.id, null, null, null], 'party-main'))
  await repository.saveParty(createParty('別案', [first.id, null, second.id, null, null], 'party-alt'))
  return { first, second }
}

afterEach(() => {
  vi.mocked(downloadJsonFile).mockReset()
})

describe('Backup page', () => {
  it('shows local-only guidance, site-data deletion, and backup steps', async () => {
    renderBackup()

    expect(await screen.findByRole('heading', { name: 'バックアップ' })).toBeInTheDocument()
    expect(screen.getByText(/別の端末や別のブラウザへ自動では同期しません/)).toBeInTheDocument()
    expect(screen.getByText(/サイトデータを削除すると/)).toBeInTheDocument()
    expect(screen.getByText(/JSON を書き出して保管してください/)).toBeInTheDocument()
    expect(screen.getByText(/画像と読み取り原文は含めません/)).toBeInTheDocument()
    expect(screen.queryByText(/非公式/)).not.toBeInTheDocument()
  })

  it('exports UTF-8 JSON without images or OCR raw text', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    await seedSharedRoster(repository)
    renderBackup(repository)

    expect(await screen.findByText('現在の保存: 個体 2 件、編成 2 件')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'JSONを書き出す' }))

    await waitFor(() => {
      expect(downloadJsonFile).toHaveBeenCalledTimes(1)
    })
    const [, json] = vi.mocked(downloadJsonFile).mock.calls[0] ?? []
    expect(typeof json).toBe('string')
    const parsed = JSON.parse(String(json)) as Record<string, unknown>
    expect(parsed.format).toBe(BACKUP_FORMAT)
    expect(parsed.version).toBe(BACKUP_VERSION)
    expect(typeof parsed.exportedAt).toBe('string')
    expect(parsed.individuals).toHaveLength(2)
    expect(parsed.parties).toHaveLength(2)
    expect(String(json)).toContain('ピカチュウ')
    expect(collectForbiddenExportKeys(parsed).size).toBe(0)
    expect(String(json)).not.toMatch(/ocrRawText|rawText|imageData|screenshot/i)
    expect(await screen.findByText('個体 2 件、編成 2 件を書き出しました。')).toBeInTheDocument()
  })

  it('keeps existing data and shows the reason when JSON is broken', async () => {
    const user = userEvent.setup()
    const repository = createIndexedDbRepository()
    const existing = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'カビゴン',
      nickname: 'のこす',
    })
    renderBackup(repository)

    const file = new File(['{'], 'broken.json', { type: 'application/json' })
    await user.upload(await screen.findByLabelText('JSONファイルを選ぶ'), file)

    expect(await screen.findByRole('alert')).toHaveTextContent('JSONとして読めません。')
    expect(screen.getByRole('alert')).toHaveTextContent('既存のデータは変更していません。')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await repository.getIndividual(existing.id)).toMatchObject({ nickname: 'のこす' })
    expect(await repository.listIndividuals()).toHaveLength(1)
  })

  it('shows counts, restores after confirmation, and keeps data on cancel', async () => {
    const user = userEvent.setup()
    const source = createIndexedDbRepository()
    const seeded = await seedSharedRoster(source)
    const exported = serializeBackup(await source.exportBackup())

    await deleteAppDatabase()
    const target = createIndexedDbRepository()
    const leftover = await target.createIndividual({
      ...createEmptyDraft(),
      species: 'ゼニガメ',
      nickname: 'べつのこ',
    })
    renderBackup(target)

    const file = new File([exported], 'backup.json', { type: 'application/json' })
    await user.upload(await screen.findByLabelText('JSONファイルを選ぶ'), file)

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('ファイルの個体')
    expect(dialog).toHaveTextContent('2 件')
    expect(dialog).toHaveTextContent('置き換える現在の個体')
    expect(dialog).toHaveTextContent('1 件')

    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByText('復元をキャンセルしました。既存のデータは変更していません。')).toBeInTheDocument()
    expect(await target.getIndividual(leftover.id)).toMatchObject({ nickname: 'べつのこ' })
    expect(await target.listIndividuals()).toHaveLength(1)

    await user.upload(screen.getByLabelText('JSONファイルを選ぶ'), file)
    await user.click(await screen.findByRole('button', { name: '復元する' }))

    expect(await screen.findByText('個体 2 件、編成 2 件を復元しました。')).toBeInTheDocument()
    const restored = await target.listIndividuals()
    expect(restored.map((individual) => individual.nickname).sort()).toEqual(['あさ', 'よる'])
    expect(await target.getIndividual(leftover.id)).toBeUndefined()
    const parties = await target.listParties()
    expect(parties.find((party) => party.id === 'party-main')?.slots).toEqual([
      seeded.first.id,
      seeded.second.id,
      null,
      null,
      null,
    ])
    expect(parties.find((party) => party.id === 'party-alt')?.slots[0]).toBe(seeded.first.id)
  })

  it('keeps existing data when restore fails after confirmation', async () => {
    const user = userEvent.setup()
    const base = createIndexedDbRepository()
    const existing = await base.createIndividual({
      ...createEmptyDraft(),
      species: 'イーブイ',
      nickname: 'のこす',
    })
    const incoming = await base.exportBackup()
    const repository: AppRepository = {
      ...base,
      async replaceAll() {
        throw new StorageError('バックアップを復元できませんでした。')
      },
    }
    renderBackup(repository)

    const file = new File([serializeBackup(incoming)], 'backup.json', { type: 'application/json' })
    await user.upload(await screen.findByLabelText('JSONファイルを選ぶ'), file)
    await user.click(await screen.findByRole('button', { name: '復元する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('バックアップを復元できませんでした。')
    expect(screen.getByRole('alert')).toHaveTextContent('既存のデータは変更していません。')
    expect(await base.getIndividual(existing.id)).toMatchObject({ nickname: 'のこす' })
  })
})
