import { rankIndividual, type RankedIndividual } from '../domain/rankEvaluation.ts'
import type { Individual } from '../domain/types.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { Icon } from './Icon.tsx'
import { RankDetail } from './RankDetail.tsx'

export function RankBadge({ ranked }: { ranked: RankedIndividual }) {
  const pending = ranked.rank === 'pending'
  return (
    <span className={pending ? 'rating-pending' : 'rating-score'} data-rank={ranked.rank}>
      {pending ? ranked.rankLabel : `${ranked.rank} ${ranked.score}点`}
    </span>
  )
}

export function IndividualRating({ individual, saved = false }: { individual: Individual; saved?: boolean }) {
  const { settings } = useEvaluation()
  const ranked = rankIndividual(individual, settings)
  const pending = ranked.rank === 'pending'
  const heading = saved ? '保存した個体の評価' : '保存前の評価'

  return (
    <section className="individual-rating" aria-label={heading}>
      <div aria-live="polite" aria-atomic="true">
        <div className="rating-heading">
          <Icon name="evaluate" size={18} />
          <strong>{heading}</strong>
          <RankBadge ranked={ranked} />
        </div>
        <p>{ranked.assumedState}</p>
        <p>{ranked.roleLabel} ・ {ranked.emphasisLabel}</p>
        {pending && <p className="rating-missing">不足項目　{ranked.missing.join('、')}</p>}
      </div>
      <details>
        <summary>評価の詳細</summary>
        <RankDetail ranked={ranked} heading="役割別の評価" />
      </details>
    </section>
  )
}
