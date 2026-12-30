import type { IngredientFeatureVector } from './types.ts'

const DB_NAME = 'pokesleep-party-builder-ocr'
const STORE = 'ingredientFeatures'
const DB_VERSION = 1

type FeatureRecord = {
  name: string
  vectors: IngredientFeatureVector[]
}

function openFeatureDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'name' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('食材候補の保存領域を開けませんでした。'))
  })
}

export async function loadLocalIngredientFeatures(): Promise<Record<string, IngredientFeatureVector[]>> {
  const db = await openFeatureDatabase()
  try {
    const records = await new Promise<FeatureRecord[]>((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
      request.onsuccess = () => resolve(request.result as FeatureRecord[])
      request.onerror = () => reject(request.error ?? new Error('食材候補を読めませんでした。'))
    })
    return Object.fromEntries(records.map((record) => [record.name, record.vectors.slice(0, 2)]))
  } finally {
    db.close()
  }
}

export async function rememberIngredientFeature(
  name: string,
  vector: IngredientFeatureVector,
): Promise<void> {
  const trimmed = name.trim()
  if (trimmed === '') {
    return
  }

  const db = await openFeatureDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite')
      const store = transaction.objectStore(STORE)
      const request = store.get(trimmed)
      request.onsuccess = () => {
        const current = (request.result as FeatureRecord | undefined)?.vectors ?? []
        const next = [...current, vector].slice(-2)
        store.put({ name: trimmed, vectors: next } satisfies FeatureRecord)
      }
      request.onerror = () => reject(request.error ?? new Error('食材候補を保存できませんでした。'))
      transaction.oncomplete = () => resolve()
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('食材候補を保存できませんでした。'))
    })
  } finally {
    db.close()
  }
}

export async function deleteFeatureDatabase(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error ?? new Error('食材候補を削除できませんでした。'))
    request.onblocked = () => resolve()
  })
}
