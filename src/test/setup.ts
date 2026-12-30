import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { deleteFeatureDatabase } from '../ocr/featureStore.ts'
import { deleteAppDatabase } from '../storage/indexedDb.ts'

afterEach(async () => {
  cleanup()
  localStorage.clear()
  await deleteAppDatabase()
  await deleteFeatureDatabase()
})
