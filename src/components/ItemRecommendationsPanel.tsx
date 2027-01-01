import { useMemo, useRef, useState } from 'react'
import { displaySpecies, shortId } from '../domain/individual.ts'
import {
  DEFAULT_ITEM_FILTERS, itemRecommendations, selectItemCandidates,
  type ItemCandidate, type ItemFilters, type ItemOutcome, type ItemPlan,
} from '../domain/itemRecommendations.ts'
import { RANK_MODE_LABELS, RANK_MODES, type RankMode } from '../domain/rankTable.ts'
import { LAST_USE_LEVEL } from '../domain/subskillSeed.ts'
import type { Individual } from '../domain/types.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { deltaLabel, PeriodResults, rangeLabel, resultLabel, targetLabel } from './SubskillSeedPreview.tsx'

function itemLabel({ item, cost }: ItemPlan) {
  if (item === 'both') return `併用（たね${cost.seed}個・ミント${cost.mint}個）`
  return item === 'seed' ? `サブスキルのたね ${cost.seed}個` : `まっしろミント ${cost.mint}個`
}

function Identity({ individual }: { individual: Individual }) {
  return (
    <div className="item-identity">
      <strong>{individual.nickname ? `${individual.nickname}（${displaySpecies(individual)}）` : displaySpecies(individual)}</strong>
      <span>{individual.level == null ? 'Lv未入力' : `現在Lv.${individual.level}`}</span>
      {individual.sp != null && <span>SP {individual.sp}</span>}
      <span title={individual.id}>ID {shortId(individual.id)}</span>
    </div>
  )
}

function certaintyLabel({ certain, currentLevel, outcomes, item, guaranteedRankUp, start, end }: ItemPlan) {
  if (item === 'mint') return '確定・性格補正なし'
  if (!certain) {
    const count = outcomes.filter((result) => result.rankGain > 0).length
    return '抽選・' + (guaranteedRankUp ? 'ランク上昇確定'
      : count ? `${outcomes.length}通り中${count}通りでランク上昇` : `${outcomes.length}通り`)
  }
  const range = certain.start === currentLevel ? `今〜Lv.${certain.end}` : rangeLabel(certain)
  const when = certain.end === currentLevel ? '今なら' : `${range}で`
  const subject = start === certain.start && end === certain.end ? '' : '強化先は'
  return `${subject}${when}確定` + (certain.end < LAST_USE_LEVEL ? `。Lv.${certain.end + 1}から抽選` : '')
}

function Change({ plan, result, label }: { plan: ItemPlan; result: ItemOutcome; label?: string }) {
  return (
    <div className="item-change">
      <div>
        {label && <span>{label}　</span>}
        {resultLabel(plan.before)} → <strong>{resultLabel(result.after)}</strong>（{deltaLabel(result.delta)}）
      </div>
      {result.target && <span>{targetLabel(result.target)}</span>}
    </div>
  )
}

function Recommendation({ plan, onOpen }: { plan: ItemPlan; onOpen: (plan: ItemPlan) => void }) {
  const { best, worst, currentLevel, start } = plan
  const draw = !plan.certain
  return (
    <div className="item-recommendation">
      <div>
        <strong>{itemLabel(plan)}</strong>
        <div>{rangeLabel(plan)}（{start === currentLevel ? '今すぐ' : `あと${start - currentLevel}Lv`}）</div>
        <span className={draw ? 'item-lottery' : 'item-certain'}>{certaintyLabel(plan)}</span>
      </div>
      <div>
        <Change plan={plan} result={best} label={draw ? '最良' : undefined} />
        {draw && <Change plan={plan} result={worst} label="最悪" />}
      </div>
      <button type="button" className="secondary-button" aria-haspopup="dialog"
        onClick={() => onOpen(plan)}>個体の試算</button>
    </div>
  )
}

type Selection = { candidate: ItemCandidate; plan: ItemPlan }

function Comparison({ candidate, plan }: Selection) {
  const { ranked, individual } = candidate
  return (
    <div className="seed-preview">
      <Identity individual={individual} />
      <p>{ranked.assumedState} ・ {ranked.roleLabel}{ranked.targetIngredient && ` ・ ${ranked.targetIngredient}`}</p>
      <strong>{ranked.modeLabel}　{itemLabel(plan)}　{rangeLabel(plan)}</strong>
      {plan.best.target && <p>狙う強化　{targetLabel(plan.best.target)}</p>}
      {ranked.evaluated.mintUsed && <p>まっしろミント使用済み</p>}
      {plan.periods.map((period) => (
        <PeriodResults key={period.start} period={period} mode={ranked.mode} target={plan.best.target ?? undefined} />
      ))}
    </div>
  )
}

export function ItemRecommendationsPanel({ individuals }: { individuals: Individual[] }) {
  const { settings } = useEvaluation()
  const [mode, setMode] = useState(settings.rankMode)
  const [filters, setFilters] = useState(DEFAULT_ITEM_FILTERS)
  const [selection, setSelection] = useState<Selection | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const { candidates, pending } = useMemo(() =>
    itemRecommendations(individuals, { ...settings, rankMode: mode }), [individuals, settings, mode])
  const rows = selectItemCandidates(candidates, filters)

  return (
    <section className="item-panel" aria-labelledby="item-panel-title">
      <h3 id="item-panel-title">育成アイテム候補</h3>
      <p className="hint">現在からLv.70まで、同じLvで使用前後を比べます。抽選確率は仮定せず、試算は保存しません。</p>
      <div className="item-filters">
        <label className="stack-label">アイテム
          <select value={filters.item} onChange={(e) => setFilters({ ...filters, item: e.target.value as ItemFilters['item'] })}>
            <option value="all">すべて</option>
            <option value="seed">たねのみ</option>
            <option value="mint">ミントのみ</option>
            <option value="both">併用</option>
          </select>
        </label>
        <label className="stack-label">使用時期
          <select value={filters.timing} onChange={(e) => setFilters({ ...filters, timing: e.target.value as ItemFilters['timing'] })}>
            <option value="future">将来を含む</option>
            <option value="now">今すぐ</option>
          </select>
        </label>
        <label className="stack-label">評価方式
          <select value={mode} onChange={(e) => setMode(e.target.value as RankMode)}>
            {RANK_MODES.map((key) => <option key={key} value={key}>{RANK_MODE_LABELS[key]}</option>)}
          </select>
        </label>
        <label className="stack-label">並べ替え
          <select value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value as ItemFilters['sort'] })}>
            <option value="gain">上昇幅順</option>
            <option value="timing">確定時期順</option>
          </select>
        </label>
      </div>
      <div className="item-toggles">
        <label className="checkbox-label">
          <input type="checkbox" checked={filters.certainOnly}
            onChange={(e) => setFilters({ ...filters, certainOnly: e.target.checked })} />
          強化先確定のみ
        </label>
        <label className="checkbox-label">
          <input type="checkbox" checked={filters.includePoints}
            onChange={(e) => setFilters({ ...filters, includePoints: e.target.checked })} />
          同ランクで点数のみ上昇も含む
        </label>
      </div>
      {filters.item === 'both' && <p className="hint">併用は、最良の評価がたねのみ・ミントのみの両方を上回る場合に表示します。</p>}
      <p role="status">候補 {rows.length}匹 / 手持ち {individuals.length}匹</p>
      {pending.length > 0 && (
        <details>
          <summary>判定保留 {pending.length}匹の不足項目</summary>
          <ul className="roster-list">
            {pending.map(({ individual, missing }) => (
              <li key={individual.id}>
                <Identity individual={individual} />
                <span>{missing.join('、')}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!rows.length && <p className="hint">この条件に合う候補はいません。</p>}
      <ol className="roster-list" aria-label="育成アイテムの候補一覧">
        {rows.map((candidate) => {
          const { individual, plans } = candidate
          const open = (plan: ItemPlan) => {
            setSelection({ candidate, plan })
            dialog.current?.showModal()
          }
          return (
            <li key={individual.id}>
              <Identity individual={individual} />
              <Recommendation plan={plans[0]} onOpen={open} />
              {plans.length > 1 && (
                <details>
                  <summary>ほかの時期・アイテム（{plans.length - 1}件）</summary>
                  {plans.slice(1).map((plan) => (
                    <Recommendation key={`${plan.item}-${plan.start}`} plan={plan} onOpen={open} />
                  ))}
                </details>
              )}
            </li>
          )
        })}
      </ol>
      <dialog className="dialog item-dialog" ref={dialog} aria-label="個体の試算" onClose={() => setSelection(null)}>
        <div className="seed-heading">
          <h3>個体の試算</h3>
          <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>閉じる</button>
        </div>
        {selection && <Comparison {...selection} />}
      </dialog>
    </section>
  )
}
