import { beforeEach, describe, expect, it } from 'vitest'
import { parseBackupText, serializeBackup } from '../domain/backup.ts'
import { createEmptyDraft } from '../domain/individual.ts'
import { createParty } from '../domain/party.ts'
import { SCHEMA_VERSION, type Individual } from '../domain/types.ts'
import {
  closeAppDatabase,
  deleteAppDatabase,
  openAppDatabase,
  requestToPromise,
  transactionDone,
} from './indexedDb.ts'
import { createIndexedDbRepository } from './repository.ts'
import { INDIVIDUAL_STORE, PARTY_STORE } from './schema.ts'

async function putRawIndividual(individual: Individual): Promise<void> {
  const db = await openAppDatabase()
  const transaction = db.transaction(INDIVIDUAL_STORE, 'readwrite')
  await requestToPromise(transaction.objectStore(INDIVIDUAL_STORE).put(individual))
  await transactionDone(transaction)
}

async function putRawParty(party: { id: string; name: string; slots: Array<string | null> }): Promise<void> {
  const db = await openAppDatabase()
  const transaction = db.transaction(PARTY_STORE, 'readwrite')
  await requestToPromise(transaction.objectStore(PARTY_STORE).put(party))
  await transactionDone(transaction)
}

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
    expect(updated?.fieldConditions.mode).toBeNull()
  })

  it('loads old parties without field conditions and keeps saved conditions after reload', async () => {
    await putRawParty({
      id: 'legacy-party',
      name: '旧編成',
      slots: [null, null, null, null, null],
    })
    const repository = createIndexedDbRepository()
    const legacy = await repository.getParty('legacy-party')
    expect(legacy?.name).toBe('旧編成')
    expect(legacy?.purpose).toBeNull()
    expect(legacy?.fieldConditions.favoriteBerries).toEqual([])

    const saved = await repository.saveParty({
      ...createParty('条件付き', [null, null, null, null, null], 'party-fields'),
      purpose: 'mission',
      fieldConditions: {
        fieldName: 'ワカクサ本島',
        mode: 'ex',
        favoriteBerries: [
          { role: 'main', berryName: null, mappedType: 'エスパー' },
          { role: 'sub', berryName: null, mappedType: 'あく' },
          { role: 'sub', berryName: null, mappedType: 'みず' },
        ],
        typeBerryMappings: [],
      },
    })
    expect(saved.fieldConditions.mode).toBe('ex')
    const reloaded = await repository.getParty('party-fields')
    expect(reloaded?.purpose).toBe('mission')
    expect(reloaded?.fieldConditions.favoriteBerries[1]?.mappedType).toBe('あく')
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

  it('reads individuals and parties for export in one readonly transaction', async () => {
    const repository = createIndexedDbRepository()
    const individual = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ピカチュウ',
      nickname: 'あさ',
    })
    await repository.saveParty(createParty('本編成', [individual.id, null, null, null, null], 'party-main'))

    const opened: Array<{ stores: string[]; mode: IDBTransactionMode | undefined }> = []
    const originalTransaction = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function trackTransaction(storeNames, mode, options) {
      const stores = typeof storeNames === 'string' ? [storeNames] : [...storeNames]
      opened.push({ stores, mode })
      return originalTransaction.call(this, storeNames, mode, options)
    }

    try {
      await repository.exportBackup()
    } finally {
      IDBDatabase.prototype.transaction = originalTransaction
    }

    expect(opened).toContainEqual({
      stores: [INDIVIDUAL_STORE, PARTY_STORE],
      mode: 'readonly',
    })

    expect(
      opened.filter(
        (entry) =>
          entry.mode === 'readonly' &&
          entry.stores.length === 1 &&
          (entry.stores[0] === INDIVIDUAL_STORE || entry.stores[0] === PARTY_STORE),
      ),
    ).toEqual([])
  })

  it('keeps export consistent when an individual is deleted during backup', async () => {
    const repository = createIndexedDbRepository()
    const individual = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ピカチュウ',
      nickname: 'あさ',
    })
    await repository.saveParty(createParty('本編成', [individual.id, null, null, null, null], 'party-main'))

    const originalGetAll = IDBObjectStore.prototype.getAll
    let releaseIndividuals: (() => void) | undefined
    const individualsRead = new Promise<void>((resolve) => {
      releaseIndividuals = resolve
    })
    let holdNextIndividualRead = true

    IDBObjectStore.prototype.getAll = function getAllAndHold(...args) {
      const request = originalGetAll.apply(this, args)
      if (this.name !== INDIVIDUAL_STORE || !holdNextIndividualRead) {
        return request
      }
      holdNextIndividualRead = false

      const delayed = {
        result: undefined as unknown,
        error: null as DOMException | null,
        onsuccess: null as ((event: Event) => void) | null,
        onerror: null as ((event: Event) => void) | null,
      }
      request.onsuccess = () => {
        void individualsRead.then(() => {
          delayed.result = request.result
          delayed.onsuccess?.(new Event('success'))
        })
      }
      request.onerror = () => {
        delayed.error = request.error
        delayed.onerror?.(new Event('error'))
      }
      return delayed as unknown as IDBRequest
    }

    try {
      const exportPromise = repository.exportBackup()
      await Promise.resolve()
      const deletePromise = repository.deleteIndividual(individual.id)
      releaseIndividuals?.()

      const exported = await exportPromise
      await deletePromise

      const exportedIndividual = exported.individuals.find((entry) => entry.id === individual.id)
      const exportedParty = exported.parties.find((entry) => entry.id === 'party-main')
      const referenced = exportedParty?.slots.includes(individual.id) ?? false

      if (exportedIndividual) {
        expect(referenced).toBe(true)
      } else {
        expect(referenced).toBe(false)
      }
    } finally {
      IDBObjectStore.prototype.getAll = originalGetAll
    }
  })

  it('reloads legacy 75 and 100 slots as 70 and 80 without dropping names, IDs, or party references', async () => {
    const repository = createIndexedDbRepository()
    await repository.getSchemaVersion()
    const legacy: Individual = {
      id: 'legacy-1',
      species: 'ピカチュウ',
      form: null,
      nickname: 'きゅう',
      level: 80,
      sp: null,
      type: 'でんき',
      specialty: 'きのみ',
      nature: null,
      ingredients: [
        { name: 'とくせんリンゴ', count: 1 },
        { name: null, count: null },
        { name: null, count: null },
      ],
      mainSkill: null,
      mainSkillLevel: null,
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 75, name: '睡眠EXPボーナス' },
        { unlockLevel: 100, name: 'スキルレベルアップM' },
      ],
    }
    await putRawIndividual(legacy)
    await putRawParty({
      id: 'party-legacy',
      name: '旧編成',
      slots: ['legacy-1', null, null, null, null],
    })

    const loaded = await repository.getIndividual('legacy-1')
    expect(loaded?.id).toBe('legacy-1')
    expect(loaded?.nickname).toBe('きゅう')
    expect(loaded?.subskills).toEqual([
      { unlockLevel: 10, name: 'おてつだいボーナス' },
      { unlockLevel: 25, name: null },
      { unlockLevel: 50, name: null },
      { unlockLevel: 70, name: '睡眠EXPボーナス' },
      { unlockLevel: 80, name: 'スキルレベルアップM' },
    ])
    expect((await repository.getParty('party-legacy'))?.slots).toEqual([
      'legacy-1',
      null,
      null,
      null,
      null,
    ])

    const again = await repository.listIndividuals()
    expect(again[0]?.subskills).toEqual(loaded?.subskills)
  })

  it('resaves current 70 and 80 data without changing slot names or unlock levels', async () => {
    const repository = createIndexedDbRepository()
    const created = await repository.createIndividual({
      ...createEmptyDraft(),
      species: 'ピカチュウ',
      nickname: 'げんこう',
      level: 80,
      subskills: [
        { unlockLevel: 10, name: 'おてつだいボーナス' },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 70, name: '睡眠EXPボーナス' },
        { unlockLevel: 80, name: 'スキルレベルアップM' },
      ],
    })

    const saved = await repository.saveIndividual({
      ...created,
      nickname: 'げんこう',
    })
    const reloaded = await repository.getIndividual(created.id)
    expect(saved.subskills).toEqual(created.subskills)
    expect(reloaded?.subskills).toEqual(created.subskills)
    expect(reloaded?.id).toBe(created.id)
  })

  it('does not drop a stored name when legacy and current subskill slots conflict', async () => {
    const repository = createIndexedDbRepository()
    await repository.getSchemaVersion()
    await putRawIndividual({
      id: 'conflict-1',
      species: 'ピカチュウ',
      form: null,
      nickname: 'こん',
      level: 70,
      sp: null,
      type: null,
      specialty: null,
      nature: null,
      ingredients: [
        { name: null, count: null },
        { name: null, count: null },
        { name: null, count: null },
      ],
      mainSkill: null,
      mainSkillLevel: null,
      subskills: [
        { unlockLevel: 10, name: null },
        { unlockLevel: 25, name: null },
        { unlockLevel: 50, name: null },
        { unlockLevel: 75, name: '睡眠EXPボーナス' },
        { unlockLevel: 70, name: 'おてつだいボーナス' },
      ],
    })

    await expect(repository.getIndividual('conflict-1')).rejects.toThrow(
      '旧データと新データの名前が一致しません。',
    )
  })
})
