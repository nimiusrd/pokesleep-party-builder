import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import {
  DEFAULT_EVALUATION_SETTINGS,
  loadEvaluationSettings,
  saveEvaluationSettings,
  type EvaluationMode,
  type EvaluationSettings,
} from '../domain/evaluationSettings.ts'
import type { RankEmphasis, RankRoleMode } from '../domain/rankTable.ts'

type EvaluationContextValue = {
  settings: EvaluationSettings
  setMode: (mode: EvaluationMode) => void
  setTargetLevel: (level: number) => void
  setEvolution: (individualId: string, masterId: string | null) => void
  setEvolutionForMany: (individualIds: string[], masterId: string | null) => void
  setRankRole: (role: RankRoleMode) => void
  setRankEmphasis: (emphasis: RankEmphasis) => void
  setTargetIngredient: (ingredient: string | null) => void
}

const EvaluationContext = createContext<EvaluationContextValue | null>(null)

export function EvaluationProvider({
  initialSettings,
  temporary = false,
  children,
}: {
  initialSettings?: EvaluationSettings
  temporary?: boolean
  children: ReactNode
}) {
  const [settings, setSettings] = useState<EvaluationSettings>(
    () => initialSettings ?? (temporary ? DEFAULT_EVALUATION_SETTINGS : loadEvaluationSettings()),
  )

  const value = useMemo<EvaluationContextValue>(() => {
    function persist(next: EvaluationSettings) {
      setSettings(next)
      if (!temporary) saveEvaluationSettings(next)
    }

    return {
      settings,
      setMode(mode) {
        persist({ ...settings, mode })
      },
      setTargetLevel(level) {
        persist({ ...settings, targetLevel: level })
      },
      setEvolution(individualId, masterId) {
        const evolutionByIndividualId = { ...settings.evolutionByIndividualId }
        if (masterId) {
          evolutionByIndividualId[individualId] = masterId
        } else {
          delete evolutionByIndividualId[individualId]
        }
        persist({ ...settings, evolutionByIndividualId })
      },
      setEvolutionForMany(individualIds, masterId) {
        const evolutionByIndividualId = { ...settings.evolutionByIndividualId }
        for (const individualId of individualIds) {
          if (masterId) {
            evolutionByIndividualId[individualId] = masterId
          } else {
            delete evolutionByIndividualId[individualId]
          }
        }
        persist({ ...settings, evolutionByIndividualId })
      },
      setRankRole(rankRole) {
        persist({ ...settings, rankRole })
      },
      setRankEmphasis(rankEmphasis) {
        persist({ ...settings, rankEmphasis })
      },
      setTargetIngredient(targetIngredient) {
        persist({ ...settings, targetIngredient })
      },
    }
  }, [settings, temporary])

  return <EvaluationContext.Provider value={value}>{children}</EvaluationContext.Provider>
}

export function useEvaluation(): EvaluationContextValue {
  const value = useContext(EvaluationContext)
  if (!value) {
    return {
      settings: DEFAULT_EVALUATION_SETTINGS,
      setMode: () => undefined,
      setTargetLevel: () => undefined,
      setEvolution: () => undefined,
      setEvolutionForMany: () => undefined,
      setRankRole: () => undefined,
      setRankEmphasis: () => undefined,
      setTargetIngredient: () => undefined,
    }
  }
  return value
}
