import type { ReactNode } from 'react'
import { formatAssumedState } from '../domain/evaluation.ts'
import { formatRankGap, rankIndividual, type RankedIndividual } from '../domain/rankEvaluation.ts'
import { formatPoints } from '../domain/rankTable.ts'
import type { Individual } from '../domain/types.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { Icon } from './Icon.tsx'
import { ItemGainBadges, useItemGains, type ItemGain } from './ItemEffect.tsx'
import { RankDetail } from './RankDetail.tsx'

type RankBadgesProps = {
  ranked: RankedIndividual
  showMode?: boolean
  gapLabel: string | null
  gains?: ItemGain[]
}

export function RankBadges({ ranked, showMode = false, gapLabel, gains = [] }: RankBadgesProps) {
  const score = (
    <span className={ranked.rank === 'pending' ? 'rating-pending' : 'rating-score'} data-rank={ranked.rank}>
      {showMode && `${ranked.modeLabel} `}
      {ranked.score == null ? ranked.rankLabel : `${ranked.rank} ${formatPoints(ranked.score)}`}
    </span>
  )
  if (!gapLabel && !gains.length) return score
  return (
    <span className="rating-ranks">
      {score}
      {gapLabel && <span className="rating-gap">{gapLabel}</span>}
      <ItemGainBadges gains={gains} />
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
  const heading = saved ? '保存した個体の評価' : individual.id ? '保存前の評価' : '評価結果'
  const gains = useItemGains(ranked)
  const badges = <RankBadges ranked={ranked} showMode gapLabel={formatRankGap(ranked)} gains={gains} />
  const missing = pending && <p className="rating-missing">不足項目　{ranked.missing.join('、')}</p>

  if (compact) {
    return (
      <section className="individual-rating compact-rating" aria-label={heading} aria-live="polite">
        <details>
          <summary>
            <span className="scan-summary">
              <strong><Icon name="evaluate" size={18} />{heading}</strong>
              {badges}
              <span className="rating-context">{formatAssumedState(ranked.evaluated, 'compact')} ・ {ranked.roleLabel}</span>
            </span>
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
          <strong><Icon name="evaluate" size={18} />{heading}</strong>
          {badges}
        </div>
        <p>{ranked.assumedState}</p>
        <p>{ranked.roleLabel}</p>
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
