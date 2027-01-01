import { compareRanked, rankEvaluated, readSubskills, type RankedIndividual, type Skill } from './rankEvaluation.ts'
import { compareRanks, RANK_MODES, type RankMode } from './rankTable.ts'
import { SUBSKILL_UNLOCK_LEVELS, type SubskillSlot } from './types.ts'

export const LAST_USE_LEVEL = 70
const upgrades = new Map([
  ['おてつだいスピードS', 'おてつだいスピードM'],
  ['食材確率アップS', '食材確率アップM'],
  ['スキル確率アップS', 'スキル確率アップM'],
  ['スキルレベルアップS', 'スキルレベルアップM'],
  ['最大所持数アップS', '最大所持数アップM'],
  ['最大所持数アップM', '最大所持数アップL'],
])

export type Upgrade = { unlockLevel: number; from: string; to: string }
export type LevelRange = { start: number; end: number }
type Results = RankedIndividual['results']
type SeedCost = { minimum: number; guaranteed: number | null }

export type SeedTarget = Upgrade & SeedCost
type SeedEffect = {
  after: Results
  both: Results | null
}
export type SeedOutcome = Upgrade & SeedEffect & {
  delta: Record<RankMode, number>
}

type DrawSummary = {
  outcomes: SeedOutcome[]
  best: SeedOutcome | null
  worst: SeedOutcome | null
  sameResult: boolean
  guaranteedRankUp: boolean
}

export type SeedPeriod = LevelRange & DrawSummary & {
  before: Results
  mint: Results | null
  full: (SeedEffect & { steps: Upgrade[] }) | null
  combined: DrawSummary | null
  targets: SeedTarget[]
}

type SeedOption = {
  period: SeedPeriod
  target: SeedTarget
  outcome: SeedOutcome | null
}

export type SeedPlan = SeedOption & {
  certain: LevelRange | null
  nextCompetition: { level: number; names: string[] } | null
}

export function seedLevelRanges(currentLevel: number): LevelRange[] {
  if (currentLevel > LAST_USE_LEVEL) return []
  const starts = [currentLevel, ...SUBSKILL_UNLOCK_LEVELS.filter(
    (level) => level > currentLevel && level <= LAST_USE_LEVEL,
  )]
  return starts.map((start, i) => ({ start, end: (starts[i + 1] ?? LAST_USE_LEVEL + 1) - 1 }))
}

// 未解放枠も強化先の重複判定に含む。
function availableUpgrades(slots: Skill[], level: number): Upgrade[] {
  return slots.flatMap(({ unlockLevel, name }) => {
    const to = upgrades.get(name)
    if (unlockLevel > level || !to || slots.some((slot) => slot.name === to)) return []
    return [{ unlockLevel, from: name, to }]
  })
}

export function seedCandidates(subskills: readonly SubskillSlot[], level: number) {
  const { skills, missing } = readSubskills(subskills)
  return { missing, candidates: missing.length ? [] : availableUpgrades(skills, level) }
}

function applySeed(slots: Skill[], upgrade: Upgrade) {
  return slots.map((slot) => slot.unlockLevel === upgrade.unlockLevel
    ? { ...slot, name: upgrade.to } : slot)
}

// 使い切る場合、強化順によらず同じ枠が上限に達する。所持数M→LでS→Mが
// 可能になる場合や、同じ枠のS→M→Lもあるので、1個ごとに候補を取り直す。
function applyAllSeeds(slots: Skill[], level: number) {
  const steps: Upgrade[] = []
  let next = availableUpgrades(slots, level)[0]
  while (next) {
    steps.push(next)
    slots = applySeed(slots, next)
    next = availableUpgrades(slots, level)[0]
  }
  return { slots, steps }
}

// 目標は「どの枠が何になるか」。別の枠のM→Lで、重複していたS→Mが可能になる。
function seedCost(initial: Skill[], level: number, goal: Upgrade): SeedCost | null {
  const memo = new Map<string, SeedCost | null>()
  function visit(slots: Skill[]): SeedCost | null {
    if (slots.some((slot) => slot.unlockLevel === goal.unlockLevel && slot.name === goal.to)) {
      return { minimum: 0, guaranteed: 0 }
    }
    const key = slots.map((slot) => slot.name).join('|')
    const cached = memo.get(key)
    if (cached !== undefined) return cached
    let minimum = Infinity
    let guaranteed: number | null = 0
    for (const candidate of availableUpgrades(slots, level)) {
      const cost = visit(applySeed(slots, candidate))
      if (cost) minimum = Math.min(minimum, 1 + cost.minimum)
      if (cost?.guaranteed == null) guaranteed = null
      else if (guaranteed != null) guaranteed = Math.max(guaranteed, 1 + cost.guaranteed)
    }
    const result = minimum === Infinity ? null : { minimum, guaranteed }
    memo.set(key, result)
    return result
  }
  return visit(initial)
}

function reachableTargets(slots: Skill[], level: number): SeedTarget[] {
  const targets: SeedTarget[] = []
  for (const { unlockLevel, name } of slots) {
    if (unlockLevel > level) continue
    for (let to = upgrades.get(name); to; to = upgrades.get(to)) {
      const goal = { unlockLevel, from: name, to }
      const cost = seedCost(slots, level, goal)
      if (cost) targets.push({ ...goal, ...cost })
    }
  }
  return targets
}

function summarizeDraw(candidates: SeedOutcome[], mode: RankMode, before: Results, key: 'after' | 'both'): DrawSummary {
  const score = (item: SeedOutcome) => item[key]![mode]
  const outcomes = [...candidates].sort((a, b) => compareRanked(score(a), score(b)))
  const best = outcomes[0] ?? null
  const worst = outcomes.at(-1) ?? null
  return {
    outcomes, best, worst,
    sameResult: !!best && !!worst && compareRanked(score(best), score(worst)) === 0,
    guaranteedRankUp: !!worst && compareRanks(score(worst).rank, before[mode].rank) < 0,
  }
}

function evaluateItems(ranked: RankedIndividual, slots: Skill[], range: LevelRange) {
  const { evaluated, role, mode, targetIngredient } = ranked
  // rankIndividual と共通の採点処理に、進化先・役割・比較時の共通食材を解決済みの入力を渡す。
  const atLevel = { ...evaluated, currentLevel: range.start, assumedLevel: range.start }
  const score = (subskills: Skill[], mintUsed = evaluated.mintUsed) => rankEvaluated(
    { ...atLevel, subskills, mintUsed }, { rankRole: role ?? 'auto', rankMode: mode, targetIngredient },
  ).results
  const before = score(slots)
  const mint = evaluated.mintUsed ? null : score(slots, true)
  const effect = (upgraded: Skill[]) => ({
    after: score(upgraded), both: mint ? score(upgraded, true) : null,
  })
  const { slots: finalSlots, steps } = applyAllSeeds(slots, range.start)
  const full = steps.length ? { steps, ...effect(finalSlots) } : null
  return { before, mint, full, effect }
}

function evaluatePeriod(ranked: RankedIndividual, slots: Skill[], range: LevelRange): SeedPeriod {
  const { mode } = ranked
  const { before, mint, full, effect } = evaluateItems(ranked, slots, range)
  const outcomes = availableUpgrades(slots, range.start).map((upgrade) => {
    const { after, both } = full?.steps.length === 1 ? full : effect(applySeed(slots, upgrade))
    const difference = (key: RankMode) => after[key].score! - before[key].score!
    return { ...upgrade, after, both, delta: { practical: difference('practical'), complete: difference('complete') } }
  })
  // 確率の上限が変わるので、併用時の最良・最悪はたね単独の順を流用しない。
  const combined = mint && outcomes.length ? summarizeDraw(outcomes, mode, before, 'both') : null
  return {
    ...range, ...summarizeDraw(outcomes, mode, before, 'after'), before, mint, full, combined,
    targets: reachableTargets(slots, range.start),
  }
}

// 同じ強化結果で比較し、同評価なら使用個数が少ない案を優先する。
export function compareItemChoices(period: SeedPeriod, outcome: SeedOutcome | SeedPeriod['full'], mode: RankMode) {
  const before = period.before[mode]
  const mint = period.mint?.[mode]
  const seed = outcome?.after[mode]
  const both = outcome?.both?.[mode]
  const seedCount = outcome ? ('steps' in outcome ? outcome.steps.length : 1) : 0
  const choices = [
    { key: 'before', result: before, count: 0 },
    { key: 'seed', result: seed, count: seedCount },
    { key: 'mint', result: mint, count: 1 },
    { key: 'both', result: both, count: seedCount + 1 },
  ] as const
  const available = choices.flatMap(({ key, result, count }) => result ? [{ key, result, count }] : [])
  const compare = (a: typeof available[number], b: typeof available[number]) =>
    compareRanked(a.result, b.result) || a.count - b.count
  const best = available.reduce((a, b) => compare(a, b) <= 0 ? a : b)
  return {
    seedCount,
    preferred: available.filter((item) => compare(item, best) === 0).map(({ key }) => key),
    savesMint: !!both && !!seed && compareRanked(seed, both) === 0,
    savesSeed: !!both && !!mint && compareRanked(mint, both) === 0,
  }
}

export function seedTargetKey(target: Upgrade) {
  return `${target.unlockLevel}-${target.to}`
}

// 解放で抽選、必要個数、または評価が変わる境界は残す。
export function sameItemResult(left: Results[RankMode], right: Results[RankMode]) {
  return compareRanked(left, right) === 0 && left.chance === right.chance &&
    left.caps.length === right.caps.length && left.caps.every((cap, i) => cap.reason === right.caps[i].reason)
}

function sameResults(a: Results | null, b: Results | null) {
  if (!a || !b) return a === b
  return RANK_MODES.every((mode) => sameItemResult(a[mode], b[mode]))
}

function samePeriod(a: SeedPeriod, b: SeedPeriod) {
  return sameResults(a.before, b.before) && sameResults(a.mint, b.mint) &&
    sameResults(a.full?.after ?? null, b.full?.after ?? null) &&
    sameResults(a.full?.both ?? null, b.full?.both ?? null) &&
    a.targets.length === b.targets.length && a.targets.every((target, i) => {
      const other = b.targets[i]
      return seedTargetKey(target) === seedTargetKey(other) &&
        target.minimum === other.minimum && target.guaranteed === other.guaranteed
    }) && a.outcomes.length === b.outcomes.length && a.outcomes.every((item, i) => {
      const other = b.outcomes[i]
      return seedTargetKey(item) === seedTargetKey(other) &&
        sameResults(item.after, other.after) && sameResults(item.both, other.both)
    })
}

function comparePlans(a: SeedOption, b: SeedOption, mode: RankMode) {
  const result = (plan: SeedOption) => (plan.outcome?.after ?? plan.period.before)[mode]
  return compareRanked(result(a), result(b)) ||
    (a.target.guaranteed ?? Infinity) - (b.target.guaranteed ?? Infinity) ||
    a.period.start - b.period.start
}

function choosePlan(options: SeedOption[], mode: RankMode): SeedPlan {
  // 未使用のままLvが上がると候補は増えるだけ。単独の期間は連続する。
  const sole = options.filter((option) => option.target.guaranteed === 1)
  const certain = sole.length ? { start: sole[0].period.start, end: sole.at(-1)!.period.end } : null
  const eligible = sole.length ? sole : options
  const best = eligible.reduce((a, b) => comparePlans(a, b, mode) <= 0 ? a : b)
  const next = options.find(({ period }) =>
    period.start > best.period.end && period.outcomes.length > best.period.outcomes.length)
  const nextCompetition = next ? {
    level: next.period.start,
    names: next.period.outcomes.filter((item) => item.unlockLevel > best.period.end).map((item) => item.from),
  } : null
  return { ...best, certain, nextCompetition }
}

function seedPlans(periods: SeedPeriod[], mode: RankMode): SeedPlan[] {
  const byTarget = new Map<string, SeedOption[]>()
  for (const period of periods) {
    for (const target of period.targets) {
      const key = seedTargetKey(target)
      const options = byTarget.get(key) ?? []
      const outcome = period.outcomes.find((item) => seedTargetKey(item) === key) ?? null
      options.push({ period, target, outcome })
      byTarget.set(key, options)
    }
  }
  const plans = Array.from(byTarget.values(), (options) => choosePlan(options, mode))
  // 0点の強化も選択できるが、得点が増える強化があるならそちらを初期選択する。
  const improves = (plan: SeedPlan) => (plan.outcome?.delta[mode] ?? 0) > 0
  return plans.sort((a, b) => Number(improves(b)) - Number(improves(a)) || comparePlans(a, b, mode))
}

function seedInputs(ranked: RankedIndividual) {
  const { currentLevel } = ranked.evaluated
  // たねの対象には使用時点の解放判定が必要。実用評価の仮定は使わない。
  const { missing, slots } = ranked.results.practical
  const skills = slots.map(({ unlockLevel, name }) => ({ unlockLevel, name }))
  if (currentLevel == null || !Number.isInteger(currentLevel) || currentLevel < 1) {
    return { missing: [...missing, '現在Lv'], skills, ranges: [] }
  }
  return { missing, skills, ranges: missing.length ? [] : seedLevelRanges(currentLevel) }
}

// 一覧では1個ごとの抽選結果や目標ごとの必要個数を列挙しない。
export function fullItemPeriods(ranked: RankedIndividual) {
  const { skills, ranges } = seedInputs(ranked)
  return ranges.map((range) => {
    const { before, mint, full } = evaluateItems(ranked, skills, range)
    return { ...range, before, mint, full }
  })
}

export function simulateSubskillSeed(ranked: RankedIndividual) {
  const { missing, skills, ranges } = seedInputs(ranked)
  const periods: SeedPeriod[] = []
  for (const range of ranges) {
    const period = evaluatePeriod(ranked, skills, range)
    const previous = periods.at(-1)
    if (previous && samePeriod(previous, period)) previous.end = range.end
    else periods.push(period)
  }
  return { missing, periods, plans: seedPlans(periods, ranked.mode) }
}
