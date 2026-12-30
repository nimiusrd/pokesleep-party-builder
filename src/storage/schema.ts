import { SCHEMA_VERSION } from '../domain/types.ts'

export const DB_NAME = 'pokesleep-party-builder'
export const DB_VERSION = 1
export const META_STORE = 'meta'
export const INDIVIDUAL_STORE = 'individuals'
export const PARTY_STORE = 'parties'
export const SCHEMA_META_KEY = 'schemaVersion'

export type SchemaMeta = {
  key: typeof SCHEMA_META_KEY
  version: number
}

export function migrateDatabase(
  db: IDBDatabase,
  oldVersion: number,
  transaction: IDBTransaction | null,
): void {
  if (oldVersion < 1) {
    if (!db.objectStoreNames.contains(META_STORE)) {
      db.createObjectStore(META_STORE, { keyPath: 'key' })
    }
    if (!db.objectStoreNames.contains(INDIVIDUAL_STORE)) {
      db.createObjectStore(INDIVIDUAL_STORE, { keyPath: 'id' })
    }
    if (!db.objectStoreNames.contains(PARTY_STORE)) {
      db.createObjectStore(PARTY_STORE, { keyPath: 'id' })
    }
  }

  if (!transaction) {
    throw new Error('スキーマ更新用のトランザクションがありません。')
  }

  const meta: SchemaMeta = { key: SCHEMA_META_KEY, version: SCHEMA_VERSION }
  transaction.objectStore(META_STORE).put(meta)
}
