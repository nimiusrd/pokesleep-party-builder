import { createContext, useContext, type ReactNode } from 'react'
import { indexedDbRepository, type AppRepository } from './repository.ts'

const StorageContext = createContext<AppRepository>(indexedDbRepository)

export function StorageProvider({
  repository = indexedDbRepository,
  children,
}: {
  repository?: AppRepository
  children: ReactNode
}) {
  return <StorageContext.Provider value={repository}>{children}</StorageContext.Provider>
}

export function useStorage(): AppRepository {
  return useContext(StorageContext)
}
