import { createIndividual, normalizeIndividual } from '../domain/individual.ts'
import {
  clearIndividualFromParties,
  findPartyReferences,
  normalizeParty,
} from '../domain/party.ts'
import type { Individual, IndividualDraft, Party, PartyReference } from '../domain/types.ts'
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
  deleteParty: (id: string) => Promise<void>
}

async function readAllIndividuals(db: IDBDatabase): Promise<Individual[]> {
  const transaction = db.transaction(INDIVIDUAL_STORE, 'readonly')
  const records = (await requestToPromise(
    transaction.objectStore(INDIVIDUAL_STORE).getAll(),
  )) as Individual[]
  await transactionDone(transaction)
  return records.map(normalizeIndividual)
}

async function readAllParties(db: IDBDatabase): Promise<Party[]> {
  const transaction = db.transaction(PARTY_STORE, 'readonly')
  const records = (await requestToPromise(transaction.objectStore(PARTY_STORE).getAll())) as Party[]
  await transactionDone(transaction)
  return records.map(normalizeParty)
}

function assertPartyReferencesExist(party: Party, individuals: Individual[]): void {
  const knownIds = new Set(individuals.map((individual) => individual.id))
  for (const slot of party.slots) {
    if (slot && !knownIds.has(slot)) {
      throw new StorageError('編成が存在しない個体を参照しています。')
    }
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
        return record ? normalizeIndividual(record) : undefined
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
        ).map(normalizeIndividual)
        try {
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
  }
}

export const indexedDbRepository = createIndexedDbRepository()
