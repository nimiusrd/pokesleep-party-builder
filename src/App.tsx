import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/AppLayout.tsx'
import { EvaluationProvider } from './evaluation/EvaluationContext.tsx'
import { BackupPage } from './pages/BackupPage.tsx'
import { ComparePage } from './pages/ComparePage.tsx'
import { EvaluatePage } from './pages/EvaluatePage.tsx'
import { ImportPage } from './pages/ImportPage.tsx'
import { PartyPage } from './pages/PartyPage.tsx'
import { RosterPage } from './pages/RosterPage.tsx'
import { StorageProvider } from './storage/StorageContext.tsx'
import type { EvaluationSettings } from './domain/evaluationSettings.ts'
import type { AppRepository } from './storage/repository.ts'

export default function App({
  repository,
  evaluationSettings,
}: {
  repository?: AppRepository
  evaluationSettings?: EvaluationSettings
}) {
  return (
    <StorageProvider repository={repository}>
      <EvaluationProvider initialSettings={evaluationSettings}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<Navigate to="/roster" replace />} />
            <Route path="roster" element={<RosterPage />} />
            <Route path="evaluate" element={<EvaluatePage />} />
            <Route path="compare" element={<ComparePage />} />
            <Route path="party" element={<PartyPage />} />
            <Route path="import" element={<ImportPage />} />
            <Route path="backup" element={<BackupPage />} />
            <Route path="*" element={<Navigate to="/roster" replace />} />
          </Route>
        </Routes>
      </EvaluationProvider>
    </StorageProvider>
  )
}
