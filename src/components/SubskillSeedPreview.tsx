import { useMemo, useState } from 'react'
import { compareRanked, type RankedIndividual, type RankResult } from '../domain/rankEvaluation.ts'
import { formatPoints, formatSignedPoints, RANK_MODES, RANK_MODE_LABELS, type RankMode } from '../domain/rankTable.ts'
import {
  compareItemChoices,
  seedTargetKey,
  simulateSubskillSeed,
  type SeedOutcome,
  type SeedPeriod,
  type SeedPlan,
  type SeedTarget,
  type Upgrade,
} from '../domain/subskillSeed.ts'
import { capLabel, ChoiceNote, ItemEffect, rangeLabel, targetLabel } from './ItemEffect.tsx'

function costLabel({ minimum, guaranteed }: SeedTarget) {
  if (guaranteed === minimum) return `${minimum}個で確定`
  return `最少${minimum}個・${guaranteed == null ? '保証なし' : `最大${guaranteed}個で確定`}`
}

export function resultLabel(result: RankResult) {
  return `${result.rank} ${formatPoints(result.score!)}`
}

export function deltaLabel(delta: number) {
  return delta === 0 ? '点数不変' : formatSignedPoints(delta)
}

function commonCap({ before, mint, outcomes }: SeedPeriod) {
  const label = capLabel(before.practical)
  const rows = [before, mint, ...outcomes.flatMap(({ after, both }) => [after, both])]
  return label && rows.every((row) => !row || RANK_MODES.every((key) => capLabel(row[key]) === label)) ? label : ''
}

function PlanSummary({ plan, mode }: { plan: SeedPlan; mode: RankMode }) {
  const { certain, period, outcome, target, nextCompetition } = plan
  const improves = certain && outcome && compareItemChoices(period, outcome, mode).preferred.includes('seed')
  return (
    <div className="seed-plan" aria-live="polite">
      <strong>たねの使用時期　{improves ? '推奨　' : ''}{rangeLabel(period)}　{costLabel(target)}</strong>
      {certain && (certain.start !== period.start || certain.end !== period.end) && (
        <p>{rangeLabel(certain)}はいつでも1個で強化先が確定します。</p>
      )}
      {!outcome && <p>この強化には複数のたねが必要です。比較表は1個目を使ったときの評価です。</p>}
      {outcome && !certain && <p>1個で狙った強化が確定する期間はありません。</p>}
      {outcome && (
        <p>
          {RANK_MODE_LABELS[mode]}{!certain && '（1個で狙いどおりの場合）'}　{resultLabel(period.before[mode])} → {resultLabel(outcome.after[mode])}
          （{deltaLabel(outcome.delta[mode])}）
        </p>
      )}
      {nextCompetition && <p>Lv.{nextCompetition.level}から{nextCompetition.names.join('、')}も抽選対象です。</p>}
    </div>
  )
}

function outcomeLabel(period: SeedPeriod, outcome: SeedOutcome, mode: RankMode, key: 'after' | 'both') {
  const draw = key === 'after' ? period : period.combined
  const result = outcome[key]?.[mode]
  const best = draw?.best?.[key]?.[mode]
  const worst = draw?.worst?.[key]?.[mode]
  if (!result || !best || !worst || draw?.sameResult) return ''
  if (compareRanked(best, result) === 0) return '最良'
  if (compareRanked(worst, result) === 0) return '最悪'
  return ''
}

function ChoiceRow({ period, outcome, mode }: { period: SeedPeriod; outcome: SeedOutcome | null; mode: RankMode }) {
  const choices = compareItemChoices(period, outcome, mode)
  return <tr><td colSpan={3} className="item-note"><ChoiceNote period={period} mode={mode} choices={choices} /></td></tr>
}

function ResultRow({ label, results, before, mode, sharedCap, draw }: {
  label: string
  results: RankedIndividual['results']
  before?: RankedIndividual['results']
  mode: RankMode
  sharedCap: string
  draw?: string
}) {
  return (
    <tr>
      <th scope="row">{label}{draw && <span className="item-draw">{draw}</span>}</th>
      {RANK_MODES.map((key) => {
        const result = results[key]
        const base = before?.[key]
        const cap = capLabel(result) || (base?.caps.length ? '上限解除' : '')
        return (
          <td key={key} className={key === mode ? 'is-selected' : undefined}>
            {resultLabel(result)}
            {base && <span>{deltaLabel(result.score! - base.score!)}</span>}
            {!sharedCap && cap && <span className="rank-cap">{cap}</span>}
          </td>
        )
      })}
    </tr>
  )
}

function PeriodResults({ period, target, mode }: { period: SeedPeriod; target?: Upgrade; mode: RankMode }) {
  const cost = target && period.targets.find((item) => seedTargetKey(item) === seedTargetKey(target))
  const { before, mint, outcomes, sameResult, guaranteedRankUp, combined } = period
  const status = !outcomes.length ? 'たねは使用不可' : outcomes.length === 1 ? '強化先確定' : '強化先は抽選'
  const fixed = sameResult && (!combined || combined.sameResult)
  const sharedCap = commonCap(period)
  const comparison = { before, mode, sharedCap }
  return (
    <section className="seed-period" aria-label={rangeLabel(period)}>
      <div className="seed-heading">
        <strong>{rangeLabel(period)}</strong>
        <span>{status}{outcomes.length > 1 && fixed && '・評価は確定'}</span>
      </div>
      {target && outcomes.length > 0 && (
        <p>{cost ? `狙った強化は${costLabel(cost)}` : '狙った強化はまだできません。'}</p>
      )}
      {!fixed && (sameResult || combined?.sameResult) && (
        <p>{sameResult ? 'たねのみ' : '併用'}はどの強化先でも同じ評価です。</p>
      )}
      {guaranteedRankUp && <p>たね1個でランク上昇確定</p>}
      {combined?.guaranteedRankUp && <p>タネ＋ミントでランク上昇確定</p>}
      {sharedCap && <p className="rank-cap">全条件共通　{sharedCap}</p>}
      <table className="item-comparison" aria-label={`${rangeLabel(period)}の評価比較`}>
        <thead>
          <tr>
            <th scope="col">条件</th>
            {RANK_MODES.map((key) => (
              <th key={key} scope="col" className={mode === key ? 'is-selected' : undefined}>{RANK_MODE_LABELS[key]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <ResultRow label={mint ? '未使用' : 'たね未使用'} results={before} mode={mode} sharedCap={sharedCap} />
          {mint && <ResultRow label="ミントのみ" results={mint} {...comparison} />}
          {!outcomes.length && <ChoiceRow period={period} outcome={null} mode={mode} />}
        </tbody>
        {outcomes.map((outcome) => (
          <tbody key={seedTargetKey(outcome)}>
            <tr><th colSpan={3} scope="rowgroup">{targetLabel(outcome)}</th></tr>
            <ResultRow label={mint ? 'たねのみ' : 'たね1個'} results={outcome.after} {...comparison}
              draw={outcomeLabel(period, outcome, mode, 'after')} />
            {outcome.both && (
              <ResultRow label="併用" results={outcome.both} {...comparison}
                draw={outcomeLabel(period, outcome, mode, 'both')} />
            )}
            {mint && <ChoiceRow period={period} outcome={outcome} mode={mode} />}
          </tbody>
        ))}
      </table>
    </section>
  )
}

export function ItemPreview({ ranked, periods, plans = [], target, singleSeed = false }: {
  ranked: RankedIndividual
  periods: SeedPeriod[]
  plans?: SeedPlan[]
  target?: Upgrade
  singleSeed?: boolean
}) {
  const [selected, setSelected] = useState('')
  const plan = plans.find((item) => seedTargetKey(item.target) === selected) ?? plans[0]
  const goal = plan?.target ?? target
  const available = periods.filter((period) => period.mint || period.outcomes.length)
  const targetKey = selected || (goal ? seedTargetKey(goal) : '')
  if (!available.length) return <p>まっしろミント使用済みで、Lv.70までにたねで強化できる枠もありません。</p>
  return (
    <div className="seed-preview">
      {ranked.evaluated.mintUsed && (
        <p>まっしろミント使用済みのため、性格補正なしでたねの効果を比べます。
          {!periods[0].outcomes.length && `たねはLv.${available[0].start}から使えます。`}
        </p>
      )}
      <ItemEffect ranked={ranked} periods={available}
        draw={singleSeed ? { targetKey, onTargetChange: setSelected } : undefined} />
      <details>
        <summary>{plan ? 'たね1個の実用・完成比較と必要個数' : '実用・完成の詳しい比較'}</summary>
        {target && <p>候補で狙う強化　{targetLabel(target)}</p>}
        {available[0].mint && <ul className="rank-list">{ranked.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
        {plan && (
          <>
            {plans.length > 1 ? (
              <label className="stack-label">
                狙う強化
                <select value={seedTargetKey(plan.target)} onChange={(event) => setSelected(event.target.value)}>
                  {plans.map(({ target }) => (
                    <option key={seedTargetKey(target)} value={seedTargetKey(target)}>{targetLabel(target)}</option>
                  ))}
                </select>
              </label>
            ) : <strong>{targetLabel(plan.target)}</strong>}
            <PlanSummary plan={plan} mode={ranked.mode} />
            <p className="hint">必要個数は同じLv帯で続けて使う場合です。抽選確率は仮定していません。</p>
          </>
        )}
        <p className="hint">同じLvの未使用時との点差を示し、確定ランクが同じなら点数で比べます。</p>
        {available.map((period) => (
          <PeriodResults key={period.start} period={period} mode={ranked.mode} target={goal} />
        ))}
      </details>
    </div>
  )
}

function SeedResults({ ranked }: { ranked: RankedIndividual }) {
  const { missing, periods, plans } = useMemo(() => simulateSubskillSeed(ranked), [ranked])
  if (missing.length) return <p className="rating-missing">評価と差分は判定保留です。不足項目は{missing.join('、')}です。</p>
  if (!periods.length) return <p>試算範囲はLv.70までです。</p>
  return <ItemPreview ranked={ranked} periods={periods} plans={plans} />
}

export function SubskillSeedPreview({ ranked }: { ranked: RankedIndividual }) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <span>サブスキルのたね</span>{!ranked.evaluated.mintUsed && <>・<span>まっしろミント</span></>}を試す
      </summary>
      {open && <SeedResults ranked={ranked} />}
    </details>
  )
}
