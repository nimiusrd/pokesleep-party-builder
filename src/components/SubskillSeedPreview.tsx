import { useMemo, useState } from 'react'
import { compareRanked, type RankedIndividual, type RankResult } from '../domain/rankEvaluation.ts'
import { formatPoints, RANK_MODES, RANK_MODE_LABELS, type RankMode } from '../domain/rankTable.ts'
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

export function rangeLabel({ start, end }: { start: number; end: number }) {
  return start === end ? `Lv.${start}` : `Lv.${start}〜${end}`
}

export function targetLabel(target: Upgrade) {
  return `Lv.${target.unlockLevel}枠　${target.from} → ${target.to.at(-1)}`
}

function costLabel({ minimum, guaranteed }: SeedTarget) {
  if (guaranteed === minimum) return `${minimum}個で確定`
  return `最少${minimum}個・${guaranteed == null ? '保証なし' : `最大${guaranteed}個で確定`}`
}

export function resultLabel(result: RankResult) {
  return `${result.rank} ${formatPoints(result.score!)}`
}

export function deltaLabel(delta: number) {
  return delta === 0 ? '点数不変' : `${delta > 0 ? '+' : ''}${formatPoints(delta)}`
}

function capLabel(result: RankResult) {
  return result.caps.map(({ limit, reason }) => `上限${limit}　${reason}`).join('、')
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

const choiceLabels = { before: '未使用', seed: 'たねのみ', mint: 'ミントのみ', both: '併用' }

function ChoiceNote({ period, outcome, mode }: {
  period: SeedPeriod
  outcome: SeedOutcome | null
  mode: RankMode
}) {
  const { preferred, savesMint, savesSeed } = compareItemChoices(period, outcome, mode)
  return (
    <tr>
      <td colSpan={3} className="item-note">
        {period.outcomes.length > 1 && 'この強化なら、'}
        {preferred[0] === 'before'
          ? '未使用で同等以上です。'
          : <><strong>{preferred.map((key) => choiceLabels[key]).join('・')}</strong>が{RANK_MODE_LABELS[mode]}で最高評価です。</>}
        {savesMint && savesSeed ? 'どちらか一方でも併用と同じ評価です。'
          : savesMint ? 'たねのみと併用は同じ評価で、ミントを節約できます。'
          : savesSeed ? 'ミントのみと併用は同じ評価で、たねを節約できます。' : null}
      </td>
    </tr>
  )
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

export function PeriodResults({ period, target, mode }: { period: SeedPeriod; target?: Upgrade; mode: RankMode }) {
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
      {combined?.guaranteedRankUp && <p>併用でランク上昇確定</p>}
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
          {!outcomes.length && <ChoiceNote period={period} outcome={null} mode={mode} />}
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
            {mint && <ChoiceNote period={period} outcome={outcome} mode={mode} />}
          </tbody>
        ))}
      </table>
    </section>
  )
}

function SeedResults({ ranked }: { ranked: RankedIndividual }) {
  const { missing, periods, plans } = useMemo(() => simulateSubskillSeed(ranked), [ranked])
  const [selected, setSelected] = useState('')
  if (missing.length) return <p className="rating-missing">評価と差分は判定保留です。不足項目は{missing.join('、')}です。</p>
  if (!periods.length) return <p>試算範囲はLv.70までです。</p>
  const plan = plans.find((item) => seedTargetKey(item.target) === selected) ?? plans[0]
  const current = periods[0]
  return (
    <div className="seed-preview">
      {ranked.evaluated.mintUsed ? (
        <p>まっしろミント使用済みのため、性格補正なしでたねの効果を比べます。</p>
      ) : (
        <>
          <p>ミントを使うと性格の上昇・下降補正がどちらも0点になります。</p>
          <ul className="rank-list">{ranked.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </>
      )}
      <p>たね　現在Lv.{current.start}　{current.outcomes.length ? '使用可能' : '使用不可'}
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
      ) : plan ? <strong>{targetLabel(plan.target)}</strong> : <p>Lv.70までに強化できる枠がありません。</p>}
      {plan && <PlanSummary plan={plan} mode={ranked.mode} />}
      {(current.mint || plan) && (
        <>
          <h4>同じLvでの比較（{ranked.modeLabel}）</h4>
          <p className="hint">未使用時との点差を示し、確定ランクが同じなら点数で比べます。{current.mint && plan && '併用は各1個です。'}</p>
          {plan && <p className="hint">必要個数は同じLv帯で続けて使う場合です。抽選確率は仮定していません。</p>}
        </>
      )}
      {periods.filter((period) => period.mint || period.outcomes.length).map((period) => (
        <PeriodResults key={period.start} period={period} mode={ranked.mode} target={plan?.target} />
      ))}
    </div>
  )
}

export function SubskillSeedPreview({ ranked }: { ranked: RankedIndividual }) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <span>サブスキルのたね</span>{!ranked.evaluated.mintUsed && <>・<span>まっしろミント</span></>}
      </summary>
      {open && <SeedResults ranked={ranked} />}
    </details>
  )
}
