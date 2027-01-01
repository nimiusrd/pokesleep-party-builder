import { useMemo, useState } from 'react'
import { compareRanked, type RankedIndividual, type RankResult } from '../domain/rankEvaluation.ts'
import { formatPoints, RANK_MODES, RANK_MODE_LABELS, type RankMode } from '../domain/rankTable.ts'
import {
  seedTargetKey,
  simulateSubskillSeed,
  type SeedOutcome,
  type SeedPeriod,
  type SeedPlan,
  type SeedTarget,
} from '../domain/subskillSeed.ts'

function rangeLabel({ start, end }: { start: number; end: number }) {
  return start === end ? `Lv.${start}` : `Lv.${start}〜${end}`
}

function targetLabel(target: SeedTarget | SeedOutcome) {
  return `Lv.${target.unlockLevel}枠　${target.from} → ${target.to.at(-1)}`
}

function costLabel({ minimum, guaranteed }: SeedTarget) {
  if (guaranteed === minimum) return `${minimum}個で確定`
  return `最少${minimum}個・${guaranteed == null ? '保証なし' : `最大${guaranteed}個で確定`}`
}

function resultLabel(result: RankResult) {
  return `${result.rank} ${formatPoints(result.score!)}`
}

function deltaLabel(delta: number) {
  return delta === 0 ? '点数不変' : `${delta > 0 ? '+' : ''}${formatPoints(delta)}`
}

function capLabel(result: RankResult) {
  return result.caps.map(({ limit, reason }) => `上限${limit}　${reason}`).join('、')
}

function PlanSummary({ plan, mode }: { plan: SeedPlan; mode: RankMode }) {
  const { certain, period, outcome, target, nextCompetition } = plan
  const improves = outcome && outcome.delta[mode] > 0
  return (
    <div className="seed-plan" aria-live="polite">
      <strong>{improves ? '推奨' : '強化できる時期'}　{rangeLabel(period)}　{costLabel(target)}</strong>
      {certain && (certain.start !== period.start || certain.end !== period.end) && (
        <p>{rangeLabel(certain)}はいつでも1個で強化先が確定します。</p>
      )}
      {!certain && <p>1個で狙った強化が確定する期間はありません。</p>}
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

function outcomeLabel(period: SeedPeriod, outcome: SeedOutcome, mode: RankMode) {
  if (!period.best || !period.worst || period.sameResult) return ''
  if (compareRanked(period.best.after[mode], outcome.after[mode]) === 0) return '最良'
  if (compareRanked(period.worst.after[mode], outcome.after[mode]) === 0) return '最悪'
  return ''
}

function PeriodResults({ period, target, mode }: { period: SeedPeriod; target: SeedTarget; mode: RankMode }) {
  const cost = period.targets.find((item) => seedTargetKey(item) === seedTargetKey(target))
  const { before, outcomes, sameResult, guaranteedRankUp } = period
  const status = outcomes.length === 1 ? '強化先確定' : sameResult ? '強化先は抽選・評価は確定' : '強化先は抽選'
  return (
    <section className="seed-period" aria-label={rangeLabel(period)}>
      <div className="seed-heading">
        <strong>{rangeLabel(period)}</strong>
        <span>{status}{guaranteedRankUp && '・ランク上昇確定'}</span>
      </div>
      <p>{cost ? `狙った強化は${costLabel(cost)}` : '狙った強化はまだできません。'}</p>
      {outcomes.map((outcome) => (
        <div className="seed-outcome" key={seedTargetKey(outcome)}>
          <div className="seed-heading">
            <strong>{targetLabel(outcome)}</strong>
            <strong>{outcomeLabel(period, outcome, mode)}</strong>
          </div>
          <dl>
            {RANK_MODES.map((key) => {
              const after = outcome.after[key]
              const delta = outcome.delta[key]
              const oldCap = capLabel(before[key])
              const newCap = capLabel(after)
              return (
                <div key={key} className={mode === key ? 'is-selected' : ''}>
                  <dt>{RANK_MODE_LABELS[key]}</dt>
                  <dd>
                    {resultLabel(before[key])} → {resultLabel(after)}
                    <span>{deltaLabel(delta)}</span>
                  </dd>
                  {(oldCap || newCap) && (
                    <dd className="rank-cap">
                      {oldCap === newCap ? oldCap : `${oldCap || '上限なし'} → ${newCap || '上限解除'}`}
                    </dd>
                  )}
                </div>
              )
            })}
          </dl>
        </div>
      ))}
    </section>
  )
}

function SeedResults({ ranked }: { ranked: RankedIndividual }) {
  const { missing, periods, plans } = useMemo(() => simulateSubskillSeed(ranked), [ranked])
  const [selected, setSelected] = useState('')
  if (missing.length) return <p className="rating-missing">判定保留　不足項目は{missing.join('、')}です。</p>
  if (!periods.length) return <p>試算範囲はLv.70までです。</p>
  if (!plans.length) return <p>使用不可　Lv.70までに強化できる枠がありません。</p>
  const plan = plans.find((item) => seedTargetKey(item.target) === selected) ?? plans[0]
  const current = periods[0]
  return (
    <div className="seed-preview">
      <p>現在Lv.{current.start}　{current.outcomes.length ? '使用可能' : '使用不可'}
        {current.best?.delta[ranked.mode] === 0 && '（点数不変）'}
      </p>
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
      <h4>未使用 → 1個使用後（{ranked.modeLabel}の評価順）</h4>
      <p className="hint">必要個数は同じLv帯で続けて使う場合です。抽選確率は仮定していません。</p>
      {periods.filter((period) => period.outcomes.length).map((period) => (
        <PeriodResults key={period.start} period={period} mode={ranked.mode} target={plan.target} />
      ))}
    </div>
  )
}

export function SubskillSeedPreview({ ranked }: { ranked: RankedIndividual }) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>サブスキルのたね</summary>
      {open && <SeedResults ranked={ranked} />}
    </details>
  )
}
