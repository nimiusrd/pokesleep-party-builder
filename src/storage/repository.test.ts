import { beforeEach, describe, expect, it } from 'vitest'
import { parseBackupText, serializeBackup } from '../domain/backup.ts'
import { createEmptyDraft } from '../domain/individual.ts'
import { createParty } from '../domain/party.ts'
import { SCHEMA_VERSION } from '../domain/types.ts'
import { closeAppDatabase, deleteAppDatabase } from './indexedDb.ts'
import { createIndexedDbRepository } from './repository.ts'

describe('IndexedDB repository', () => {
  beforeEach(async () => {
    await deleteAppDatabase()
  })

  it('stores schema version 1 on first open', async () => {
    const repository = createIndexedDbRepository()
    await expect(repository.getSchemaVersion()).resolves.toBe(SCHEMA_VERSION)
  })

  it('saves two individuals of the same species as distinct records', async () => {
    const repository = createIndexedDbRepository()
    const first = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ピカチュウ',
      nickname: 'ぴか',
      level: 12,
    })
    const second = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ピカチュウ',
      nickname: 'ぴか',
      level: 20,
    })

    expect(first.id).not.toBe(second.id)

    const listed = await repository.listIndividuals()
    expect(listed).toHaveLength(2)
    expect(listed.map((individual) => individual.species)).toEqual(['ピカチュウ', 'ピカチュウ'])
    expect(new Set(listed.map((individual) => individual.id)).size).toBe(2)
    expect(listed.find((individual) => individual.id === first.id)?.level).toBe(12)
    expect(listed.find((individual) => individual.id === second.id)?.level).toBe(20)
  })

  it('keeps unread fields blank and survives a reconnect', async () => {
    const repository = createIndexedDbRepository()
    const saved = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'フシギダネ',
    })

    expect(saved.nickname).toBeNull()
    expect(saved.level).toBeNull()
    expect(saved.ingredients[0]).toEqual({ name: null, count: null })
    expect(saved.subskills.every((slot) => slot.name == null)).toBe(true)

    await closeAppDatabase()

    const reopened = createIndexedDbRepository()
    const loaded = await reopened.getIndividual(saved.id)
    expect(loaded?.species).toBe('フシギダネ')
    expect(loaded?.nickname).toBeNull()
    expect(await reopened.getSchemaVersion()).toBe(SCHEMA_VERSION)
  })

  it('clears party slots when deleting a referenced individual', async () => {
    const repository = createIndexedDbRepository()
    const individual = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ゼニガメ',
      nickname: 'ぜに',
    })
    const other = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ゼニガメ',
      nickname: 'べつ',
    })
    const party = await repository.saveParty(
      createParty('朝の編成', [individual.id, other.id, null, null, null]),
    )

    await expect(
      repository.saveParty(createParty('重複', [individual.id, null, null, null, individual.id])),
    ).rejects.toThrow('同じ個体は複数の枠に置けません。')

    const references = await repository.findIndividualReferences(individual.id)
    expect(references).toEqual([
      {
        partyId: party.id,
        partyName: '朝の編成',
        slotIndexes: [0],
      },
    ])

    await repository.deleteIndividual(individual.id)

    expect(await repository.getIndividual(individual.id)).toBeUndefined()
    const updated = await repository.getParty(party.id)
    expect(updated?.slots).toEqual([null, other.id, null, null, null])
  })

  it('does not recreate a deleted individual when saving the same ID', async () => {
    const repository = createIndexedDbRepository()
    const individual = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'カビゴン',
      nickname: 'かび',
    })

    await repository.deleteIndividual(individual.id)

    await expect(
      repository.saveIndividual({
        ...individual,
        nickname: 'もどす',
      }),
    ).rejects.toThrow('保存する個体が見つかりません。')
    expect(await repository.getIndividual(individual.id)).toBeUndefined()
    expect(await repository.listIndividuals()).toEqual([])
  })

  it('keeps party references valid when saveParty overlaps deleteIndividual', async () => {
    const repository = createIndexedDbRepository()
    const individual = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ラプラス',
      nickname: 'らぷ',
    })
    const party = createParty('並走の編成', [individual.id, null, null, null, null])

    const results = await Promise.allSettled([
      repository.saveParty(party),
      repository.deleteIndividual(individual.id),
    ])

    const savedParty = await repository.getParty(party.id)
    const remaining = await repository.getIndividual(individual.id)
    const referencedIds = (savedParty?.slots ?? []).flatMap((slot) => (slot == null ? [] : [slot]))

    for (const id of referencedIds) {
      expect(await repository.getIndividual(id)).toBeDefined()
    }

    if (!remaining) {
      expect(referencedIds).not.toContain(individual.id)
    }

    expect(results.some((result) => result.status === 'fulfilled')).toBe(true)
  })

  it('does not persist imported individuals when a later party slot is invalid', async () => {
    const repository = createIndexedDbRepository()

    await expect(
      repository.saveImportedParty({
        id: 'party-import',
        name: '取り込み',
        slots: [
          {
            type: 'create',
            draft: { ...createEmptyDraft(), nickname: 'さき', level: 10 },
          },
          { type: 'link', id: 'missing-id' },
          { type: 'empty' },
          { type: 'empty' },
          { type: 'empty' },
        ],
      }),
    ).rejects.toThrow('紐付ける個体が見つかりません。')

    expect(await repository.listIndividuals()).toEqual([])
    expect(await repository.listParties()).toEqual([])
  })

  it('rejects imported parties that place the same individual twice', async () => {
    const repository = createIndexedDbRepository()
    const individual = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'イーブイ',
      nickname: 'ぶい',
    })

    await expect(
      repository.saveImportedParty({
        id: 'dup-import',
        name: '重複取り込み',
        slots: [
          { type: 'link', id: individual.id },
          { type: 'link', id: individual.id },
          { type: 'empty' },
          { type: 'empty' },
          { type: 'empty' },
        ],
      }),
    ).rejects.toThrow('同じ個体は複数の枠に置けません。')

    expect(await repository.listParties()).toEqual([])
  })

  it('exports and restores Japanese names, same-species individuals, empty slots, and shared references', async () => {
    const source = createIndexedDbRepository()
    const first = await source.createIndividual({
      ...createEmptyDraft(),
      species: 'ピカチュウ',
      nickname: 'あさ',
      level: 12,
    })
    const second = await source.createIndividual({
      ...createEmptyDraft(),
      species: 'ピカチュウ',
      nickname: 'よる',
      level: 18,
    })
    await source.saveParty(createParty('本編成', [first.id, second.id, null, null, null], 'party-main'))
    await source.saveParty(createParty('別案', [first.id, null, second.id, null, null], 'party-alt'))

    const exported = serializeBackup(await source.exportBackup())
    expect(exported).toContain('ピカチュウ')
    expect(exported).not.toMatch(/ocrRawText|rawText|imageData|screenshot/i)

    await deleteAppDatabase()
    const target = createIndexedDbRepository()
    await target.replaceAll(parseBackupText(exported))

    const individuals = await target.listIndividuals()
    expect(individuals).toHaveLength(2)
    expect(individuals.map((individual) => individual.nickname).sort()).toEqual(['あさ', 'よる'])
    expect(individuals.every((individual) => individual.species === 'ピカチュウ')).toBe(true)
    expect(new Set(individuals.map((individual) => individual.id)).size).toBe(2)

    const parties = await target.listParties()
    expect(parties.find((party) => party.id === 'party-main')?.slots).toEqual([
      first.id,
      second.id,
      null,
      null,
      null,
    ])
    expect(parties.find((party) => party.id === 'party-alt')?.slots).toEqual([
      first.id,
      null,
      second.id,
      null,
      null,
    ])
  })

  it('keeps existing data when replaceAll receives invalid backup data', async () => {
    const repository = createIndexedDbRepository()
    const existing = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'カビゴン',
      nickname: 'のこす',
    })
    const exported = await repository.exportBackup()

    await expect(
      repository.replaceAll({
        ...exported,
        individuals: [
          ...exported.individuals,
          { ...exported.individuals[0]!, id: exported.individuals[0]!.id },
        ],
      }),
    ).rejects.toThrow('個体IDが重複しています。')

    expect(await repository.getIndividual(existing.id)).toMatchObject({ nickname: 'のこす' })
    expect(await repository.listIndividuals()).toHaveLength(1)
  })

  it('rolls back replaceAll when a write fails mid-transaction', async () => {
    const repository = createIndexedDbRepository()
    const existing = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ゼニガメ',
      nickname: 'のこす',
    })
    await repository.saveParty(createParty('残す編成', [existing.id, null, null, null, null], 'keep-party'))
    const incoming = await repository.exportBackup()
    const replacement = {
      ...incoming,
      individuals: incoming.individuals.map((individual) => ({
        ...individual,
        nickname: 'おきかえ',
      })),
    }

    const originalPut = IDBObjectStore.prototype.put
    let puts = 0
    IDBObjectStore.prototype.put = function putWithFailure(...args) {
      puts += 1
      if (puts > 1) {
        throw new Error('disk full')
      }
      return originalPut.apply(this, args)
    }

    try {
      await expect(repository.replaceAll(replacement)).rejects.toThrow(
        'バックアップを復元できませんでした。',
      )
    } finally {
      IDBObjectStore.prototype.put = originalPut
    }

    expect(await repository.getIndividual(existing.id)).toMatchObject({ nickname: 'のこす' })
    expect((await repository.getParty('keep-party'))?.name).toBe('残す編成')
  })
})
