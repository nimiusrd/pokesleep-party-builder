import { useMemo, useState } from 'react'
import { bestItemGains, qualifiesForItemBadge, type Item } from '../domain/itemRecommendations.ts'
import type { RankedIndividual, RankResult } from '../domain/rankEvaluation.ts'
import { compareRanks, formatPoints, formatSignedPoints, natureEffect, RANK_MODE_LABELS, type RankMode } from '../domain/rankTable.ts'
import {
  compareItemChoices, seedTargetKey, type LevelRange, type SeedOutcome, type SeedPeriod, type Upgrade,
} from '../domain/subskillSeed.ts'
import { Icon } from './Icon.tsx'
import './itemEffect.css'

export function rangeLabel({ start, end }: LevelRange) {
  return start === end ? `Lv.${start}` : `Lv.${start}〜${end}`
}

export type ItemGain = { item: Item; kind: 'rank' | 'score'; label: string }

export function useItemGains(ranked: RankedIndividual) {
  return useMemo(() => bestItemGains(ranked).map((gain): ItemGain => {
    const when = gain.start === ranked.evaluated.currentLevel ? '' : `${rangeLabel(gain)} `
    const name = {
      seed: gain.count === 1 ? 'たね' : `たね${gain.count}個`,
      mint: 'ミント',
      both: 'タネ＋ミント',
    }[gain.item]
    const rank = gain.after.rank
    const points = formatSignedPoints(gain.delta)
    return gain.rankGain > 0
      ? { item: gain.item, kind: 'rank', label: `${when}${name}で${rank}へ（${points}）` }
      : { item: gain.item, kind: 'score', label: `${when}${name}で${points}（${rank}のまま）` }
  }), [ranked])
}

function ItemGainBadge({ item, kind, label }: ItemGain) {
  return <span className="item-gain" data-item={item} data-gain={kind}>{label}</span>
}

export function ItemGainBadges({ gains }: { gains: ItemGain[] }) {
  if (!gains.length) return null
  return (
    <span className="item-gains">
      {gains.map((gain) => <ItemGainBadge key={gain.item} {...gain} />)}
    </span>
  )
}

export function targetLabel(target: Upgrade) {
  return `Lv.${target.unlockLevel}枠　${target.from} → ${target.to.at(-1)}`
}

export function capLabel(result: RankResult) {
  return result.caps.map(({ limit, reason }) => `上限${limit}　${reason}`).join('、')
}

function choiceLabels(period: SeedPeriod, count: number) {
  return {
    before: period.mint ? '未使用' : 'たね未使用',
    seed: period.mint ? 'たねのみ' : `たね${count}個`,
    mint: 'ミントのみ',
    both: '併用',
  }
}

type Scenario = { period: SeedPeriod; outcome: SeedOutcome | SeedPeriod['full']; mode: RankMode }

export function ChoiceNote({ period, mode, choices }: {
  period: SeedPeriod
  mode: RankMode
  choices: ReturnType<typeof compareItemChoices>
}) {
  const { preferred, savesMint, savesSeed, seedCount } = choices
  const draw = seedCount === 1 && period.outcomes.length > 1
  if (preferred[0] === 'before') {
    return draw ? 'この抽選結果では評価は上がりません。' : 'アイテムを使っても評価は上がりません。'
  }
  const labels = choiceLabels(period, seedCount)
  return (
    <>
      {draw && 'この強化なら、'}
      <strong>{preferred.map((key) => labels[key]).join('・')}</strong>が{RANK_MODE_LABELS[mode]}で最高評価です。
      {savesMint && savesSeed ? '併用しても評価は同じです。'
        : savesMint ? '併用と同じ評価で、ミントを節約できます。'
        : savesSeed ? '併用と同じ評価で、たねを節約できます。' : null}
    </>
  )
}

function EffectTable({ period, outcome, mode }: Scenario) {
  const choices = compareItemChoices(period, outcome, mode)
  const labels = choiceLabels(period, choices.seedCount)
  const before = period.before[mode]
  const rows = [
    { key: 'before', result: before },
    { key: 'seed', result: outcome?.after[mode] },
    { key: 'mint', result: period.mint?.[mode] },
    { key: 'both', result: outcome?.both?.[mode] },
  ] as const
  const cap = capLabel(before)
  const sharedCap = cap && rows.every(({ result }) => !result || capLabel(result) === cap)
  return (
    <div aria-live="polite">
      <table className="item-effects" aria-label={`${rangeLabel(period)}の${RANK_MODE_LABELS[mode]}評価の変化`}>
        <thead>
          <tr>
            <th scope="col">条件</th>
            <th scope="col">ランク</th>
            <th scope="col">点数</th>
            <th scope="col">点差</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, result }) => {
            if (!result) return null
            const delta = result.score! - before.score!
            const change = compareRanks(before.rank, result.rank)
            const gain = qualifiesForItemBadge(before, result) ? (change > 0 ? 'rank' : 'score') : null
            const points = delta === 0 ? '±0点' : formatSignedPoints(delta)
            const limit = !sharedCap && (result.caps.map(({ limit }) => `上限${limit}`).join('・') || (cap && '上限解除'))
            return (
              <tr key={key} className={choices.preferred.includes(key) ? 'is-best' : undefined}>
                <th scope="row">{labels[key]}</th>
                <td>
                  <span className="item-rank" data-change={Math.sign(change)}>
                    {key !== 'before' && <><span>{before.rank} →</span>{' '}</>}
                    <strong>{result.rank}</strong>
                  </span>
                  {limit && <span className="rank-cap">{limit}</span>}
                </td>
                <td>{formatPoints(result.score!)}</td>
                <td data-change={Math.sign(delta)}>
                  {key === 'before' ? '—' : gain ? (
                    <ItemGainBadge item={key} kind={gain} label={`${points} ${result.rank}${gain === 'rank' ? 'へ' : 'のまま'}`} />
                  ) : points}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {sharedCap && <p className="rank-cap">全条件共通　{cap}</p>}
      <p className="item-verdict">
        <Icon name="evaluate" size={18} />
        <span><ChoiceNote period={period} mode={mode} choices={choices} /></span>
      </p>
    </div>
  )
}

function FullTargets({ steps }: { steps: Upgrade[] }) {
  const changes = new Map<number, string>()
  for (const step of steps) {
    const previous = changes.get(step.unlockLevel)
    changes.set(step.unlockLevel, previous ? `${previous} → ${step.to.at(-1)}` : targetLabel(step))
  }
  return (
    <div className="item-target">
      <strong>すべて強化（たね{steps.length}個）</strong>
      {Array.from(changes, ([level, label]) => <span key={level}>{label}</span>)}
    </div>
  )
}

export function ItemEffect({ ranked, periods, draw }: {
  ranked: RankedIndividual
  periods: SeedPeriod[]
  draw?: { targetKey: string; onTargetChange: (key: string) => void }
}) {
  const [level, setLevel] = useState<number>()
  const period = periods.find((item) => item.start === level) ?? periods[0]
  const { outcomes, mint } = period
  const outcome = draw
    ? outcomes.find((item) => seedTargetKey(item) === draw.targetKey) ?? period.best
    : period.full
  const { currentLevel, nature } = ranked.evaluated
  const firstSeed = periods.find((item) => item.outcomes.length)
  return (
    <div className="item-effect">
      <div className="seed-heading">
        <strong>{ranked.modeLabel}評価の変化</strong>
        <span>
          {periods.length > 1 ? `現在Lv.${currentLevel}` : rangeLabel(period)}
          {draw && ` ・ ${mint && outcome ? '各1個' : mint ? 'ミント1個' : 'たね1個'}`}
        </span>
      </div>
      {periods.length > 1 && (
        <div className="item-levels" role="group" aria-label="使用するLv">
          {periods.map((item) => (
            <button key={item.start} type="button" aria-pressed={item === period} onClick={() => setLevel(item.start)}>
              {rangeLabel(item)}
              <span>{!item.full ? 'たね不可' : !draw ? `たね${item.full.steps.length}個`
                : item.outcomes.length === 1 ? '強化先確定' : `抽選${item.outcomes.length}通り`}</span>
            </button>
          ))}
        </div>
      )}
      {!outcome ? (
        <p className="hint">{firstSeed ? `たねはLv.${firstSeed.start}から使えます。` : 'たねで強化できる枠はありません。'}</p>
      ) : 'steps' in outcome ? (
        <FullTargets steps={outcome.steps} />
      ) : outcomes.length === 1 ? (
        <p className="item-target"><strong>たねで確定</strong><span>{targetLabel(outcome)}</span></p>
      ) : draw && (
        <div className="item-draws" role="group" aria-label="たねの抽選結果">
          <p>たねの抽選結果を選んで比較（{outcomes.length}通り）</p>
          {outcomes.map((item) => (
            <button key={seedTargetKey(item)} type="button" aria-pressed={item === outcome} onClick={() => draw.onTargetChange(seedTargetKey(item))}>
              {targetLabel(item)}{item === outcome && <Icon name="check" size={17} />}
            </button>
          ))}
        </div>
      )}
      <EffectTable period={period} outcome={outcome} mode={ranked.mode} />
      {mint && <p className="hint">{natureEffect(nature)?.up
        ? `ミントで「${nature}」の上昇・下降補正がなくなります。`
        : `「${nature}」はもともと性格補正がありません。`}</p>}
    </div>
  )
}
