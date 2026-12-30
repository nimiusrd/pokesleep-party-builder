import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { deleteAppDatabase } from '../storage/indexedDb.ts'

afterEach(async () => {
  cleanup()
  await deleteAppDatabase()
})
