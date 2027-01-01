import type { ReactNode } from 'react'
import { formatMemberLine } from '../domain/partySummary.ts'
import { savedIngredientPattern } from '../domain/speciesTraits.ts'
import type { Individual, PartySlots } from '../domain/types.ts'
import { IngredientPatternBadge } from './DetailRows.tsx'

export function PartyMemberLabel({ individual, children }: {
  individual: Individual | undefined
  children: ReactNode
}) {
  return (
    <span className="record-identity">
      {children}
      {individual && <IngredientPatternBadge pattern={savedIngredientPattern(individual)} />}
    </span>
  )
}

// 評価時点で未解放の食材も、構成の表示には記録した3枠を使う。
export function PartyMemberList({ slots, recordedById, viewsById }: {
  slots: PartySlots
  recordedById: ReadonlyMap<string, Individual>
  viewsById: ReadonlyMap<string, Individual>
}) {
  return (
    <ol className="slot-list compact-slots">
      {slots.map((slot, index) => (
        <li key={index}>
          <span>{index + 1}枠</span>
          <PartyMemberLabel individual={slot ? recordedById.get(slot) : undefined}>
            {formatMemberLine(slot ? viewsById.get(slot) : undefined, slot)}
          </PartyMemberLabel>
        </li>
      ))}
    </ol>
  )
}
