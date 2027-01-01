import { useEffect, useId, useRef, useState } from 'react'
import { formatAssumedState, formatEvaluatedIngredients, formatEvaluatedSubskills } from '../domain/evaluation.ts'
import { displayName } from '../domain/individual.ts'
import { formatRankGap, type RankedIndividual } from '../domain/rankEvaluation.ts'
import { formatPoints } from '../domain/rankTable.ts'
import type { Individual } from '../domain/types.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { Icon } from './Icon.tsx'
import { RankBadges } from './IndividualRating.tsx'
import { ItemGainBadges, useItemGains } from './ItemEffect.tsx'
import { RankDetail } from './RankDetail.tsx'

type Props = {
  individual: Individual
  ranked: RankedIndividual
  focused: boolean
}

export function RosterRating({ individual, ranked, focused }: Props) {
  const { setEvolution } = useEvaluation()
  const [expanded, setExpanded] = useState(focused)
  const toggle = useRef<HTMLButtonElement>(null)
  const detailsId = useId()
  const name = displayName(individual)
  const { evaluated, missing, needsEvolutionChoice } = ranked
  const gapLabel = formatRankGap(ranked)
  const gains = useItemGains(ranked)
  const description = [
    ranked.modeLabel, ranked.rankLabel, ranked.score == null ? null : formatPoints(ranked.score),
    gapLabel, ...gains.map((gain) => gain.label), ranked.roleLabel, ranked.assumedState,
  ].filter(Boolean).join(' ')

  useEffect(() => {
    if (focused) {
      setExpanded(true)
      toggle.current?.focus({ preventScroll: true })
      toggle.current?.scrollIntoView?.({ block: 'center' })
    }
  }, [focused])

  return (
    <>
      <section className="roster-rating" aria-label={`${name}の評価`}>
        <button
          ref={toggle}
          className="rating-overview"
          type="button"
          title="評価の詳細"
          aria-label={`${name}の評価の詳細`}
          aria-description={description}
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded(!expanded)}
        >
          <RankBadges ranked={ranked} gapLabel={gapLabel} />
          <strong>{ranked.roleLabel}</strong>
          <span className="status">{formatAssumedState(evaluated, 'compact')}</span>
          <Icon name="down" size={17} />
          <ItemGainBadges gains={gains} />
        </button>
        {!expanded && missing.length > 0 && (
          <p className="rating-missing">
            不足項目　{missing[0]}{missing.length > 1 && ` ほか${missing.length - 1}件`}
          </p>
        )}
      </section>
      <div id={detailsId} className="roster-rating rating-details" hidden={!expanded}>
        {expanded && (
          <>
            {evaluated.evolution.options.length > 1 && (
              <label className="stack-label">
                {name}の仮定する姿
                <select
                  value={needsEvolutionChoice ? '' : evaluated.assumedMasterId ?? ''}
                  onChange={(event) => setEvolution(individual.id, event.target.value || null)}
                >
                  {needsEvolutionChoice && <option value="">分岐があるので選んでください</option>}
                  {evaluated.evolution.options.map((option) => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </select>
              </label>
            )}
            <RankDetail ranked={ranked} heading={`${name}の役割ランク`} />
            <h4>評価に使った能力</h4>
            <p>タイプ: {evaluated.type ?? '未入力'} / 得意: {evaluated.specialty ?? '未入力'}</p>
            <p>食材: {formatEvaluatedIngredients(evaluated)}</p>
            <p>メインスキル: {evaluated.mainSkill ?? '未確認'}
              {evaluated.mainSkillLevel != null && ` Lv${evaluated.mainSkillLevel}`}
            </p>
            <p>サブスキル: {formatEvaluatedSubskills(evaluated)}</p>
            <p>性格: {evaluated.nature ?? '未入力'}{evaluated.mintUsed && '（ミント使用済み）'}</p>
            {evaluated.notes.map((note) => <p key={note} className="hint">{note}</p>)}
          </>
        )}
      </div>
    </>
  )
}
