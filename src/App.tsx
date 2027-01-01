import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppLayout } from './components/AppLayout.tsx'
import { EvaluationProvider } from './evaluation/EvaluationContext.tsx'
import { BackupPage } from './pages/BackupPage.tsx'
import { ComparePage } from './pages/ComparePage.tsx'
import { ImportPage } from './pages/ImportPage.tsx'
import { PartyPage } from './pages/PartyPage.tsx'
import { RosterPage } from './pages/RosterPage.tsx'
import { StorageProvider } from './storage/StorageContext.tsx'
import type { EvaluationSettings } from './domain/evaluationSettings.ts'
import type { AppRepository } from './storage/repository.ts'

function LegacyEvaluationRoute() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/roster', search }} replace />
}

export default function App({
  repository,
  evaluationSettings,
  demo = false,
}: {
  repository?: AppRepository
  evaluationSettings?: EvaluationSettings
  demo?: boolean
}) {
  return (
    <StorageProvider repository={repository}>
      <EvaluationProvider initialSettings={evaluationSettings} temporary={demo}>
        <Routes>
          <Route element={<AppLayout demo={demo} />}>
            <Route index element={<Navigate to="/roster" replace />} />
            <Route path="roster" element={<RosterPage />} />
            <Route path="evaluate" element={<LegacyEvaluationRoute />} />
            <Route path="compare" element={<ComparePage />} />
            <Route path="party" element={<PartyPage />} />
            <Route path="roster/add" element={<ImportPage allowLocalFeatures={!demo} />} />
            <Route path="import" element={<Navigate to="/roster/add" replace />} />
            <Route path="backup" element={<BackupPage />} />
            <Route path="*" element={<Navigate to="/roster" replace />} />
          </Route>
        </Routes>
      </EvaluationProvider>
    </StorageProvider>
  )
}
