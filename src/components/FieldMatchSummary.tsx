import {
  formatFieldConditionsSummary,
  matchPartyFieldConditions,
  type PartyFieldMatch,
} from '../domain/fieldConditions.ts'
import type { Individual, Party } from '../domain/types.ts'

export function FieldMatchSummary({
  party,
  individualsById,
  title = 'フィールド条件との照合',
}: {
  party: Party
  individualsById: Map<string, Individual>
  title?: string
}) {
  const match: PartyFieldMatch = matchPartyFieldConditions(party, individualsById)

  return (
    <section className="field-match" aria-label={title}>
      <h4>{title}</h4>
      <p>{formatFieldConditionsSummary(party)}</p>
      {match.summaryLines.map((line, index) => (
        <p key={`${party.id}-summary-${index}`}>{line}</p>
      ))}
      {match.configured
        ? match.slots.map((slot) => <p key={`${party.id}-match-${slot.slotIndex}`}>{slot.text}</p>)
        : null}
      {match.warnings.map((warning) => (
        <p key={warning.text} className="hint">
          {warning.text}
        </p>
      ))}
    </section>
  )
}
