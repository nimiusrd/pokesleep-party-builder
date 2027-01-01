import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import {
  DEFAULT_EVALUATION_SETTINGS,
  loadEvaluationSettings,
  saveEvaluationSettings,
  type PartyMode,
  type EvaluationSettings,
} from '../domain/evaluationSettings.ts'
import type { RankMode, RankRoleMode } from '../domain/rankTable.ts'

type EvaluationContextValue = {
  settings: EvaluationSettings
  setPartyMode: (mode: PartyMode) => void
  setPartyTargetLevel: (level: number) => void
  setEvolution: (individualId: string, masterId: string | null) => void
  setEvolutionForMany: (individualIds: string[], masterId: string | null) => void
  setRankRole: (role: RankRoleMode) => void
  setRankMode: (mode: RankMode) => void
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
      setPartyMode(mode) {
        persist({ ...settings, partyMode: mode })
      },
      setPartyTargetLevel(level) {
        persist({ ...settings, partyTargetLevel: level })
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
      setRankMode(rankMode) {
        persist({ ...settings, rankMode })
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
      setPartyMode: () => undefined,
      setPartyTargetLevel: () => undefined,
      setEvolution: () => undefined,
      setEvolutionForMany: () => undefined,
      setRankRole: () => undefined,
      setRankMode: () => undefined,
      setTargetIngredient: () => undefined,
    }
  }
  return value
}
