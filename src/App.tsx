import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/AppLayout.tsx'
import { BackupPage } from './pages/BackupPage.tsx'
import { ImportPage } from './pages/ImportPage.tsx'
import { PartyPage } from './pages/PartyPage.tsx'
import { RosterPage } from './pages/RosterPage.tsx'
import { StorageProvider } from './storage/StorageContext.tsx'
import type { AppRepository } from './storage/repository.ts'

export default function App({ repository }: { repository?: AppRepository }) {
  return (
    <StorageProvider repository={repository}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/roster" replace />} />
          <Route path="roster" element={<RosterPage />} />
          <Route path="party" element={<PartyPage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="backup" element={<BackupPage />} />
          <Route path="*" element={<Navigate to="/roster" replace />} />
        </Route>
      </Routes>
    </StorageProvider>
  )
}
