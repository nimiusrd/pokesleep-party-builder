import type { ReactNode } from 'react'
import { formatAssumedState } from '../domain/evaluation.ts'
import { rankIndividual, type RankedIndividual } from '../domain/rankEvaluation.ts'
import { formatPoints } from '../domain/rankTable.ts'
import type { Individual } from '../domain/types.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { Icon } from './Icon.tsx'
import { RankDetail } from './RankDetail.tsx'

export function RankBadge({ ranked }: { ranked: RankedIndividual }) {
  return (
    <span className={ranked.rank === 'pending' ? 'rating-pending' : 'rating-score'} data-rank={ranked.rank}>
      {ranked.score == null ? ranked.rankLabel : `${ranked.rank} ${formatPoints(ranked.score)}`}
    </span>
  )
}

type RatingProps = {
  individual: Individual
  saved?: boolean
  compact?: boolean
  preview?: RankedIndividual
  children?: ReactNode
}

export function IndividualRating({ individual, saved = false, compact = false, preview, children }: RatingProps) {
  const { settings } = useEvaluation()
  const ranked = preview ?? rankIndividual(individual, settings)
  const pending = ranked.rank === 'pending'
  const heading = saved ? '保存した個体の評価' : '保存前の評価'
  const missing = pending && <p className="rating-missing">不足項目　{ranked.missing.join('、')}</p>

  if (compact) {
    return (
      <section className="individual-rating compact-rating" aria-label={heading} aria-live="polite">
        <details>
          <summary>
            <strong><Icon name="evaluate" size={18} />{heading}</strong>
            <RankBadge ranked={ranked} />
            <span>{formatAssumedState(ranked.evaluated, 'compact')} ・ {ranked.roleLabel} ・ {ranked.modeLabel}</span>
            <Icon name="down" size={18} />
          </summary>
          <RankDetail ranked={ranked} heading="役割別の評価" />
        </details>
        {missing}
        {children}
      </section>
    )
  }

  return (
    <section className="individual-rating" aria-label={heading}>
      <div aria-live="polite" aria-atomic="true">
        <div className="rating-heading">
          <Icon name="evaluate" size={18} />
          <strong>{heading}</strong>
          <RankBadge ranked={ranked} />
        </div>
        <p>{ranked.assumedState}</p>
        <p>{ranked.roleLabel} ・ {ranked.modeLabel}</p>
        {missing}
      </div>
      {children}
      <details>
        <summary>評価の詳細</summary>
        <RankDetail ranked={ranked} heading="役割別の評価" />
      </details>
    </section>
  )
}
