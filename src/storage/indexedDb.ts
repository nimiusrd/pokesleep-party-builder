import { SCHEMA_VERSION } from '../domain/types.ts'
import { StorageError, toStorageError } from './errors.ts'
import {
  DB_NAME,
  DB_VERSION,
  META_STORE,
  SCHEMA_META_KEY,
  migrateDatabase,
  type SchemaMeta,
} from './schema.ts'

let dbPromise: Promise<IDBDatabase> | null = null

export function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB の操作に失敗しました。'))
  })
}

export function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('IndexedDB の保存に失敗しました。'))
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB の保存が中断されました。'))
  })
}

export function openAppDatabase(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)

      request.onupgradeneeded = (event) => {
        try {
          migrateDatabase(request.result, event.oldVersion, request.transaction)
        } catch (error) {
          request.transaction?.abort()
          reject(toStorageError(error, 'スキーマの更新に失敗しました。'))
        }
      }

      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          dbPromise = null
        }
        resolve(db)
      }

      request.onerror = () => {
        dbPromise = null
        reject(toStorageError(request.error, '保存領域を開けませんでした。'))
      }
    })
  }

  return dbPromise
}

export async function readSchemaVersion(): Promise<number> {
  const db = await openAppDatabase()
  const transaction = db.transaction(META_STORE, 'readonly')
  const meta = (await requestToPromise(
    transaction.objectStore(META_STORE).get(SCHEMA_META_KEY),
  )) as SchemaMeta | undefined
  await transactionDone(transaction)

  if (!meta) {
    throw new StorageError('スキーマバージョンが見つかりません。')
  }

  if (meta.version > SCHEMA_VERSION) {
    throw new StorageError(
      `このアプリより新しい保存形式です（保存: ${meta.version} / 対応: ${SCHEMA_VERSION}）。`,
    )
  }

  return meta.version
}

export async function closeAppDatabase(): Promise<void> {
  if (!dbPromise) {
    return
  }

  const db = await dbPromise
  db.close()
  dbPromise = null
}

export async function deleteAppDatabase(): Promise<void> {
  await closeAppDatabase()

  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error ?? new Error('保存領域を削除できませんでした。'))
    request.onblocked = () => resolve()
  })
}
