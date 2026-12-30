import {
  BackupError,
  createBackupDocument,
  parseBackupValue,
  type BackupDocument,
} from '../domain/backup.ts'
import { createIndividual, migrateIndividual, normalizeIndividual } from '../domain/individual.ts'
import {
  clearIndividualFromParties,
  findPartyReferences,
  hasDuplicateSlots,
  normalizeParty,
} from '../domain/party.ts'
import type { Individual, IndividualDraft, Party, PartyReference, PartySlots } from '../domain/types.ts'
import { StorageError, toStorageError } from './errors.ts'
import {
  openAppDatabase,
  readSchemaVersion,
  requestToPromise,
  transactionDone,
} from './indexedDb.ts'
import { INDIVIDUAL_STORE, PARTY_STORE } from './schema.ts'

export type AppRepository = {
  getSchemaVersion: () => Promise<number>
  listIndividuals: () => Promise<Individual[]>
  getIndividual: (id: string) => Promise<Individual | undefined>
  saveIndividual: (individual: Individual) => Promise<Individual>
  createIndividual: (draft: IndividualDraft) => Promise<Individual>
  findIndividualReferences: (id: string) => Promise<PartyReference[]>
  deleteIndividual: (id: string) => Promise<PartyReference[]>
  listParties: () => Promise<Party[]>
  getParty: (id: string) => Promise<Party | undefined>
  saveParty: (party: Party) => Promise<Party>
  saveImportedParty: (input: ImportedPartyInput) => Promise<Party>
  deleteParty: (id: string) => Promise<void>
  exportBackup: () => Promise<BackupDocument>
  replaceAll: (document: BackupDocument) => Promise<void>
}

export type ImportedPartySlot =
  | { type: 'empty' }
  | { type: 'link'; id: string }
  | { type: 'create'; draft: IndividualDraft }

export type ImportedPartyInput = {
  id: string
  name: string
  slots: [ImportedPartySlot, ImportedPartySlot, ImportedPartySlot, ImportedPartySlot, ImportedPartySlot]
}

async function readAllIndividuals(db: IDBDatabase): Promise<Individual[]> {
  const transaction = db.transaction(INDIVIDUAL_STORE, 'readonly')
  const records = (await requestToPromise(
    transaction.objectStore(INDIVIDUAL_STORE).getAll(),
  )) as Individual[]
  await transactionDone(transaction)
  return records.map((record) => normalizeIndividual(migrateIndividual(record)))
}

async function readAllParties(db: IDBDatabase): Promise<Party[]> {
  const transaction = db.transaction(PARTY_STORE, 'readonly')
  const records = (await requestToPromise(transaction.objectStore(PARTY_STORE).getAll())) as Party[]
  await transactionDone(transaction)
  return records.map(normalizeParty)
}

async function readBackupSnapshot(
  db: IDBDatabase,
): Promise<{ individuals: Individual[]; parties: Party[] }> {
  const transaction = db.transaction([INDIVIDUAL_STORE, PARTY_STORE], 'readonly')
  const individuals = (
    (await requestToPromise(transaction.objectStore(INDIVIDUAL_STORE).getAll())) as Individual[]
  ).map((record) => normalizeIndividual(migrateIndividual(record)))
  const parties = (
    (await requestToPromise(transaction.objectStore(PARTY_STORE).getAll())) as Party[]
  ).map(normalizeParty)
  await transactionDone(transaction)
  return { individuals, parties }
}

function assertPartyReferencesExist(party: Party, individuals: Individual[]): void {
  const knownIds = new Set(individuals.map((individual) => individual.id))
  for (const slot of party.slots) {
    if (slot && !knownIds.has(slot)) {
      throw new StorageError('編成が存在しない個体を参照しています。')
    }
  }
}

function assertPartySlotsUnique(party: Party): void {
  if (hasDuplicateSlots(party.slots)) {
    throw new StorageError('同じ個体は複数の枠に置けません。')
  }
}

export function createIndexedDbRepository(): AppRepository {
  return {
    async getSchemaVersion() {
      try {
        return await readSchemaVersion()
      } catch (error) {
        throw toStorageError(error, 'スキーマバージョンを読めませんでした。')
      }
    },

    async listIndividuals() {
      try {
        const db = await openAppDatabase()
        const individuals = await readAllIndividuals(db)
        return individuals.sort((left, right) => left.id.localeCompare(right.id))
      } catch (error) {
        throw toStorageError(error, '手持ちを読み込めませんでした。')
      }
    },

    async getIndividual(id) {
      try {
        const db = await openAppDatabase()
        const transaction = db.transaction(INDIVIDUAL_STORE, 'readonly')
        const record = (await requestToPromise(
          transaction.objectStore(INDIVIDUAL_STORE).get(id),
        )) as Individual | undefined
        await transactionDone(transaction)
        return record ? normalizeIndividual(migrateIndividual(record)) : undefined
      } catch (error) {
        throw toStorageError(error, '個体を読み込めませんでした。')
      }
    },

    async saveIndividual(individual) {
      const normalized = normalizeIndividual(individual)
      try {
        const db = await openAppDatabase()
        const transaction = db.transaction(INDIVIDUAL_STORE, 'readwrite')
        const store = transaction.objectStore(INDIVIDUAL_STORE)
        const existing = (await requestToPromise(store.get(normalized.id))) as Individual | undefined

        if (!existing) {
          transaction.abort()
          throw new StorageError('保存する個体が見つかりません。')
        }

        store.put(normalized)
        await transactionDone(transaction)
        return normalized
      } catch (error) {
        throw toStorageError(error, '個体を保存できませんでした。')
      }
    },

    async createIndividual(draft) {
      const created = createIndividual(draft)
      try {
        const db = await openAppDatabase()
        const transaction = db.transaction(INDIVIDUAL_STORE, 'readwrite')
        transaction.objectStore(INDIVIDUAL_STORE).add(created)
        await transactionDone(transaction)
        return created
      } catch (error) {
        throw toStorageError(error, '個体を保存できませんでした。')
      }
    },

    async findIndividualReferences(id) {
      try {
        const db = await openAppDatabase()
        const parties = await readAllParties(db)
        return findPartyReferences(parties, id)
      } catch (error) {
        throw toStorageError(error, '編成からの参照を確認できませんでした。')
      }
    },

    async deleteIndividual(id) {
      try {
        const db = await openAppDatabase()
        const transaction = db.transaction([INDIVIDUAL_STORE, PARTY_STORE], 'readwrite')
        const individualStore = transaction.objectStore(INDIVIDUAL_STORE)
        const partyStore = transaction.objectStore(PARTY_STORE)
        const existing = (await requestToPromise(individualStore.get(id))) as Individual | undefined

        if (!existing) {
          transaction.abort()
          throw new StorageError('削除する個体が見つかりません。')
        }

        const parties = ((await requestToPromise(partyStore.getAll())) as Party[]).map(normalizeParty)
        const references = findPartyReferences(parties, id)
        const updatedParties = clearIndividualFromParties(parties, id)

        for (const party of updatedParties) {
          partyStore.put(party)
        }
        individualStore.delete(id)
        await transactionDone(transaction)
        return references
      } catch (error) {
        throw toStorageError(error, '個体を削除できませんでした。')
      }
    },

    async listParties() {
      try {
        const db = await openAppDatabase()
        const parties = await readAllParties(db)
        return parties.sort((left, right) => left.id.localeCompare(right.id))
      } catch (error) {
        throw toStorageError(error, '編成を読み込めませんでした。')
      }
    },

    async getParty(id) {
      try {
        const db = await openAppDatabase()
        const transaction = db.transaction(PARTY_STORE, 'readonly')
        const record = (await requestToPromise(transaction.objectStore(PARTY_STORE).get(id))) as
          | Party
          | undefined
        await transactionDone(transaction)
        return record ? normalizeParty(record) : undefined
      } catch (error) {
        throw toStorageError(error, '編成を読み込めませんでした。')
      }
    },

    async saveParty(party) {
      const normalized = normalizeParty(party)
      try {
        const db = await openAppDatabase()
        const transaction = db.transaction([INDIVIDUAL_STORE, PARTY_STORE], 'readwrite')
        const individuals = (
          (await requestToPromise(
            transaction.objectStore(INDIVIDUAL_STORE).getAll(),
          )) as Individual[]
        ).map((record) => normalizeIndividual(migrateIndividual(record)))
        try {
          assertPartySlotsUnique(normalized)
          assertPartyReferencesExist(normalized, individuals)
        } catch (error) {
          transaction.abort()
          throw error
        }
        transaction.objectStore(PARTY_STORE).put(normalized)
        await transactionDone(transaction)
        return normalized
      } catch (error) {
        throw toStorageError(error, '編成を保存できませんでした。')
      }
    },

    async saveImportedParty(input) {
      try {
        const db = await openAppDatabase()
        const transaction = db.transaction([INDIVIDUAL_STORE, PARTY_STORE], 'readwrite')
        const individualStore = transaction.objectStore(INDIVIDUAL_STORE)
        const existing = (
          (await requestToPromise(individualStore.getAll())) as Individual[]
        ).map((record) => normalizeIndividual(migrateIndividual(record)))
        const knownIds = new Set(existing.map((individual) => individual.id))
        const created: Individual[] = []
        const slots: PartySlots = [null, null, null, null, null]

        try {
          for (const [index, slot] of input.slots.entries()) {
            if (slot.type === 'empty') {
              slots[index] = null
              continue
            }
            if (slot.type === 'link') {
              if (!knownIds.has(slot.id)) {
                throw new StorageError('紐付ける個体が見つかりません。')
              }
              slots[index] = slot.id
              continue
            }
            const individual = createIndividual(slot.draft)
            created.push(individual)
            knownIds.add(individual.id)
            slots[index] = individual.id
          }
          assertPartySlotsUnique(
            normalizeParty({
              id: input.id,
              name: input.name,
              slots,
            }),
          )
        } catch (error) {
          transaction.abort()
          throw error
        }

        for (const individual of created) {
          individualStore.add(individual)
        }

        const party = normalizeParty({
          id: input.id,
          name: input.name,
          slots,
        })
        transaction.objectStore(PARTY_STORE).put(party)
        await transactionDone(transaction)
        return party
      } catch (error) {
        throw toStorageError(error, '編成を保存できませんでした。')
      }
    },

    async deleteParty(id) {
      try {
        const db = await openAppDatabase()
        const transaction = db.transaction(PARTY_STORE, 'readwrite')
        transaction.objectStore(PARTY_STORE).delete(id)
        await transactionDone(transaction)
      } catch (error) {
        throw toStorageError(error, '編成を削除できませんでした。')
      }
    },

    async exportBackup() {
      try {
        const db = await openAppDatabase()
        const { individuals, parties } = await readBackupSnapshot(db)
        return createBackupDocument(
          individuals.sort((left, right) => left.id.localeCompare(right.id)),
          parties.sort((left, right) => left.id.localeCompare(right.id)),
        )
      } catch (error) {
        if (error instanceof BackupError) {
          throw new StorageError(error.message, error)
        }
        throw toStorageError(error, 'バックアップを書き出せませんでした。')
      }
    },

    async replaceAll(document) {
      let parsed: BackupDocument
      try {
        parsed = parseBackupValue(document)
      } catch (error) {
        if (error instanceof BackupError) {
          throw new StorageError(error.message, error)
        }
        throw toStorageError(error, 'バックアップを復元できませんでした。')
      }

      try {
        const db = await openAppDatabase()
        const transaction = db.transaction([INDIVIDUAL_STORE, PARTY_STORE], 'readwrite')
        const individualStore = transaction.objectStore(INDIVIDUAL_STORE)
        const partyStore = transaction.objectStore(PARTY_STORE)

        try {
          individualStore.clear()
          partyStore.clear()
          for (const individual of parsed.individuals) {
            individualStore.put(individual)
          }
          for (const party of parsed.parties) {
            partyStore.put(party)
          }
        } catch (error) {
          transaction.abort()
          throw error
        }

        await transactionDone(transaction)
      } catch (error) {
        throw toStorageError(error, 'バックアップを復元できませんでした。')
      }
    },
  }
}

export const indexedDbRepository = createIndexedDbRepository()
