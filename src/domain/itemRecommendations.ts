import type { EvaluationSettings } from './evaluationSettings.ts'
import { compareRanked, rankIndividual, type RankedIndividual, type RankResult } from './rankEvaluation.ts'
import { compareRanks, type RankMode } from './rankTable.ts'
import {
  fullItemPeriods, LAST_USE_LEVEL, sameItemResult, seedTargetKey, simulateSubskillSeed,
  type LevelRange, type SeedPeriod, type Upgrade,
} from './subskillSeed.ts'
import type { Individual } from './types.ts'

const costs = {
  seed: { seed: 1, mint: 0 },
  mint: { seed: 0, mint: 1 },
  both: { seed: 1, mint: 1 },
} as const

export type Item = keyof typeof costs

export type ItemOutcome = {
  target: Upgrade | null
  after: RankResult
  rankGain: number
  delta: number
}

export type ItemPlan = LevelRange & {
  item: Item
  cost: typeof costs[Item]
  before: RankResult
  outcomes: ItemOutcome[]
  best: ItemOutcome
  worst: ItemOutcome
  guaranteedRankUp: boolean
  // この案の強化先が1個で確定する全期間。評価差の有効期間（start〜end）とは別。
  certain: LevelRange | null
  currentLevel: number
  periods: SeedPeriod[]
}

export type ItemCandidate = {
  individual: Individual
  ranked: RankedIndividual
  plans: ItemPlan[]
}

export type ItemFilters = {
  item: Item | 'all'
  timing: 'now' | 'future'
  certainOnly: boolean
  includePoints: boolean
  sort: 'gain' | 'timing'
}

export const DEFAULT_ITEM_FILTERS: ItemFilters = {
  item: 'all', timing: 'future', certainOnly: false, includePoints: false, sort: 'gain',
}

function sameDraw(a: ItemPlan, b: ItemPlan) {
  return sameItemResult(a.before, b.before) && a.outcomes.length === b.outcomes.length &&
    a.outcomes.every(({ target, after }, index) => {
      const other = b.outcomes[index]
      const sameTarget = target && other.target
        ? seedTargetKey(target) === seedTargetKey(other.target) : target === other.target
      return sameTarget && sameItemResult(after, other.after)
    })
}

function beatsBothSingles(both: RankResult, seed: RankResult, mint: RankResult) {
  return compareRanked(both, seed) < 0 && compareRanked(both, mint) < 0
}

// 個体詳細と同じ順序で、併用とたね単独の最良・最悪を別々に取る。
function itemOutcomes(period: SeedPeriod, item: Item, mode: RankMode): ItemOutcome[] {
  const before = period.before[mode]
  const outcome = (target: Upgrade | null, after: RankResult) => ({
    target, after, rankGain: compareRanks(before.rank, after.rank), delta: after.score! - before.score!,
  })
  if (item === 'mint') return period.mint ? [outcome(null, period.mint[mode])] : []
  if (item === 'seed') return period.outcomes.map((draw) => outcome(draw, draw.after[mode]))

  const { combined, mint, best } = period
  const both = combined?.best?.both?.[mode]
  if (!combined || !both || !best || !mint) return []
  if (!beatsBothSingles(both, best.after[mode], mint[mode])) return []
  return combined.outcomes.map((draw) => outcome(draw, draw.both![mode]))
}

function improvedPlans(ranked: RankedIndividual, simulation: ReturnType<typeof simulateSubskillSeed>) {
  const { periods, plans } = simulation
  const { mode } = ranked
  const currentLevel = periods[0].start
  const improvements: ItemPlan[] = []
  for (const item of ['seed', 'mint', 'both'] as const) {
    let previous: ItemPlan | undefined
    for (const period of periods) {
      const before = period.before[mode]
      const outcomes = itemOutcomes(period, item, mode)
      const best = outcomes[0]
      if (!best || compareRanked(best.after, before) >= 0) continue
      const worst = outcomes.at(-1)!
      const target = best.target
      let certain: LevelRange | null = null
      if (!target) certain = { start: currentLevel, end: LAST_USE_LEVEL }
      else if (outcomes.length === 1) {
        certain = plans.find((plan) => seedTargetKey(plan.target) === seedTargetKey(target))?.certain ?? null
      }
      const plan: ItemPlan = {
        item, cost: costs[item], currentLevel, start: period.start, end: period.end,
        before, outcomes, best, worst, certain, guaranteedRankUp: worst.rankGain > 0, periods: [period],
      }
      // 一覧では選択中の方式・アイテムだけを比較し、詳細用に元の区間も残す。
      if (previous && previous.end + 1 === plan.start && sameDraw(previous, plan)) {
        previous.end = plan.end
        previous.periods.push(period)
      } else {
        improvements.push(plan)
        previous = plan
      }
    }
  }
  return improvements
}

export function itemRecommendations(individuals: Individual[], settings: EvaluationSettings) {
  const candidates: ItemCandidate[] = []
  const pending: { individual: Individual; missing: string[] }[] = []
  for (const individual of new Map(individuals.map((record) => [record.id, record])).values()) {
    const ranked = rankIndividual(individual, settings)
    const simulation = simulateSubskillSeed(ranked)
    if (simulation.missing.length) {
      pending.push({ individual, missing: simulation.missing })
    } else if (simulation.periods.length) {
      const plans = improvedPlans(ranked, simulation)
      if (plans.length) candidates.push({ individual, ranked, plans })
    }
  }
  return { candidates, pending }
}

function compareGain(a: ItemPlan, b: ItemPlan) {
  const guaranteed = (plan: ItemPlan) => compareRanked(plan.best.after, plan.worst.after) === 0
  return b.best.rankGain - a.best.rankGain || b.best.delta - a.best.delta ||
    Number(guaranteed(b)) - Number(guaranteed(a)) ||
    (a.start - a.currentLevel) - (b.start - b.currentLevel)
}

type ItemGain = LevelRange & {
  before: RankResult
  after: RankResult
  count: number
  rankGain: number
  delta: number
}

export function qualifiesForItemBadge(before: RankResult, after: RankResult) {
  return compareRanks(after.rank, 'SS') <= 0 && compareRanked(after, before) < 0
}

// 併用の効果は同じLvの単独使用と比較してから、各バッジの表示時期を選ぶ。
export function bestItemGains(ranked: RankedIndividual) {
  const periods = fullItemPeriods(ranked)
  const { mode } = ranked
  return (['seed', 'mint', 'both'] as const).flatMap((item) => {
    const gains: ItemGain[] = []
    for (const { start, end, before, full, mint } of periods) {
      const base = before[mode]
      const after = { seed: full?.after, mint, both: full?.both }[item]?.[mode]
      if (!after || !qualifiesForItemBadge(base, after)) continue
      if (item === 'both' && (!full || !mint || !beatsBothSingles(after, full.after[mode], mint[mode]))) continue
      const count = item !== 'mint' && full ? full.steps.length + costs[item].mint : 1
      const previous = gains.at(-1)
      if (previous && previous.end + 1 === start && previous.count === count &&
        sameItemResult(previous.before, base) && sameItemResult(previous.after, after)) {
        previous.end = end
      } else {
        gains.push({
          start, end, before: base, after, count,
          rankGain: compareRanks(base.rank, after.rank), delta: after.score! - base.score!,
        })
      }
    }
    const best = gains.sort((a, b) => b.rankGain - a.rankGain || b.delta - a.delta || a.start - b.start)[0]
    return best ? [{ item, ...best }] : []
  })
}

function compareTiming(a: ItemPlan, b: ItemPlan) {
  if (!a.certain || !b.certain) return Number(!!b.certain) - Number(!!a.certain) || compareGain(a, b)
  return (a.start - a.currentLevel) - (b.start - b.currentLevel) ||
    (a.certain.end - a.currentLevel) - (b.certain.end - b.currentLevel) || compareGain(a, b)
}

// 絞り込み後に代表案を決める。同順位では案の列挙順と手持ちの順を保つ。
export function selectItemCandidates(candidates: ItemCandidate[], filters: ItemFilters) {
  const compare = filters.sort === 'gain' ? compareGain : compareTiming
  return candidates.flatMap((candidate) => {
    const plans = candidate.plans.filter((plan) =>
      (filters.item === 'all' || filters.item === plan.item) &&
      (filters.timing === 'future' || plan.start === plan.currentLevel) &&
      (!filters.certainOnly || plan.certain) &&
      (filters.includePoints || plan.best.rankGain > 0),
    ).sort(compare)
    return plans.length ? [{ ...candidate, plans }] : []
  }).sort((a, b) => compare(a.plans[0], b.plans[0]))
}
