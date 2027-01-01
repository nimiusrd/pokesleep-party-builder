import { SUBSKILLS } from '../ocr/dictionaries.ts'
import { identifyMainSkill, parseMewSkill } from '../ocr/mainSkill.ts'
import {
  evaluateIndividual,
  formatAssumedState,
  type EvaluatedIndividual,
  type RankInput,
} from './evaluation.ts'
import type { EvaluationSettings } from './evaluationSettings.ts'
import { HELPING_BONUS_NAME } from './partySummary.ts'
import {
  chanceLimit,
  compareRanks,
  DEFERRED_SLOTS,
  formatPoints,
  FULL_WEIGHT,
  INGREDIENT_PATTERN_POINTS,
  natureEffect,
  NATURE_POINTS,
  NATURE_STAT_LABELS,
  RANK_MODE_LABELS,
  RANK_ROLE_LABELS,
  RANK_TABLE_VERSION,
  RANK_VALUE_LABELS,
  rankFromScore,
  specialtyToRole,
  SUBSKILL_POINTS,
  TARGET_INGREDIENT_WEIGHTS,
  type RankMode,
  type RankLetter,
  type RankRole,
  type RankValue,
} from './rankTable.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual, type SubskillSlot } from './types.ts'

export type RankedMainSkill = {
  display: string | null
  classified: string | null
  source: 'master' | 'individual' | 'missing'
}

type ScoredSlot = {
  unlockLevel: number
  name: string
  base: number
  weight: number
  score: number
  duplicate: boolean
}

export type RankResult = {
  // 0.1点単位。表示する時だけ formatPoints を使う。
  slots: ScoredSlot[]
  chance: number | null
  composition: { pattern: string; score: number } | null
  caps: { limit: RankLetter; reason: string }[]
  missing: string[]
  score: number | null
  provisionalRank: RankValue
  rank: RankValue
}

export type RankedIndividual = RankResult & {
  individualId: string
  tableVersion: string
  results: Record<RankMode, RankResult>
  rankLabel: string
  role: RankRole | null
  roleLabel: string
  mode: RankMode
  modeLabel: string
  assumedState: string
  targetIngredient: string | null
  targetIngredientAssumed: boolean
  premises: string[]
  reasons: string[]
  needsEvolutionChoice: boolean
  unconfirmed: string[]
  helpingBonusNote: string
  mainSkill: RankedMainSkill
  evaluated: RankInput
}

export function resolveRankedMainSkill(evaluated: EvaluatedIndividual): RankedMainSkill {
  const display = evaluated.mainSkill ?? (evaluated.currentSpecies ? evaluated.recordedMainSkill : null)
  if (!display) {
    return { display: null, classified: null, source: 'missing' }
  }
  const mew = parseMewSkill(display)
  return {
    display,
    classified: mew ? mew.effect : identifyMainSkill(display),
    source: evaluated.assumedMasterId !== evaluated.evolution.currentMasterId && evaluated.mainSkill
      ? 'master'
      : 'individual',
  }
}

// Map の挿入順で同じ重みなら最初の枠を優先する。
function bestIngredient(ingredients: RankInput['ingredients']): string | null {
  const weights = new Map<string, number>()
  for (const slot of ingredients) {
    if (!slot.name) return null
    weights.set(slot.name, (weights.get(slot.name) ?? 0) + TARGET_INGREDIENT_WEIGHTS[slot.slot])
  }
  let best: string | null = null
  let max = 0
  for (const [name, weight] of weights) {
    if (weight > max) {
      best = name
      max = weight
    }
  }
  return best
}

// 確認済みの全3枠を解放順で比較する。AABとAACの区別は表示だけに使う。
function scoreIngredientPattern(evaluated: RankInput) {
  const [first, second, third] = evaluated.ingredients
  let group: keyof typeof INGREDIENT_PATTERN_POINTS
  if (first.name === second.name) group = second.name === third.name ? 'AAA' : 'AAB・AAC'
  else if (second.name === third.name) group = 'ABB'
  else group = first.name === third.name ? 'ABA' : 'ABC'
  return { pattern: evaluated.ingredientPattern ?? group, score: INGREDIENT_PATTERN_POINTS[group] }
}

export type Skill = { unlockLevel: number; name: string }

export function readSubskills(subskills: readonly SubskillSlot[]) {
  const skills: Skill[] = []
  const missing: string[] = []
  for (const unlockLevel of SUBSKILL_UNLOCK_LEVELS) {
    const name = subskills.find((slot) => slot.unlockLevel === unlockLevel)?.name
    if (!name || !SUBSKILLS.some((skill) => skill === name)) {
      missing.push(`サブスキルLv${unlockLevel}の名前`)
    } else {
      skills.push({ unlockLevel, name })
    }
  }
  return { skills, missing }
}

function checkInputs(evaluated: RankInput, role: RankRole | null) {
  const missing: string[] = []
  if (!evaluated.currentSpecies && !evaluated.assumedMasterId) missing.push('種族')
  if (evaluated.needsEvolutionChoice) missing.push('進化先')
  if (!evaluated.mintUsed && !natureEffect(evaluated.nature)) {
    missing.push(evaluated.nature ? '性格の対応' : '性格')
  }
  if (!role) missing.push('想定する役割')

  const missingIngredients: string[] = []
  for (const slot of evaluated.ingredients) {
    if (!slot.name) {
      missingIngredients.push(`食材${slot.slot}枠の名前`)
    } else if (role === 'ingredient' &&
      (slot.correspondence === 'unknown' || evaluated.ingredientPattern?.[slot.slot - 1] === '?')) {
      missingIngredients.push(`食材${slot.slot}枠「${slot.name}」の対応`)
    }
  }
  if (role === 'ingredient') missing.push(...missingIngredients)
  const { skills, missing: missingSkills } = readSubskills(evaluated.subskills)
  missing.push(...missingSkills)
  const unconfirmed = [...missingIngredients, ...missingSkills]
  if (role === 'skill' && !evaluated.mainSkill) {
    unconfirmed.push('仮定した姿のメインスキル（発動適性のみ評価）')
  }
  if (evaluated.mainSkill && parseMewSkill(evaluated.mainSkill)?.effect === null) {
    unconfirmed.push('オールマイティーの設定中のスキル')
  }
  return { missing, unconfirmed, skills, ingredientsReady: missingIngredients.length === 0 }
}

function fixedPoints(evaluated: RankInput, role: RankRole) {
  const reasons: string[] = []
  const composition = role === 'ingredient' ? scoreIngredientPattern(evaluated) : null
  let nature = 0
  let chance = 0
  const effect = natureEffect(evaluated.nature)
  for (const direction of ['up', 'down'] as const) {
    const stat = effect?.[direction]
    if (!stat) continue
    const sign = direction === 'up' ? 1 : -1
    const original = sign * (NATURE_POINTS[role][stat] ?? 0) * FULL_WEIGHT
    const points = evaluated.mintUsed ? 0 : original
    nature += points
    if (stat === role) chance += points
    const change = evaluated.mintUsed ? ' → 0点' : ''
    reasons.push(`性格「${evaluated.nature}」${NATURE_STAT_LABELS[stat]}${sign > 0 ? '↑' : '↓'}（${formatPoints(original)}${change}）`)
  }
  if (!effect) reasons.push('元の性格は未確認')
  else if (!effect.up && !effect.down) reasons.push(`性格「${evaluated.nature}」は補正なし`)
  return { composition, nature, chance, reasons }
}

function scoreMode(
  mode: RankMode,
  role: RankRole | null,
  currentLevel: number | null,
  skills: Skill[],
  fixed: ReturnType<typeof fixedPoints> | null,
  missing: string[],
): RankResult {
  if (!role || !fixed || missing.length) {
    return {
      rank: 'pending', provisionalRank: 'pending', score: null, missing,
      slots: [], composition: null, chance: null, caps: [],
    }
  }

  const caps: RankResult['caps'] = []
  const seen = new Set<string>()
  let score = (fixed.composition?.score ?? 0) + fixed.nature
  let chance = fixed.chance
  const slots = skills.map(({ unlockLevel, name }) => {
    // 現在Lvが空欄なら、実用の採点に限ってLv.70・80枠を未解放とみなす。
    const deferred = mode === 'practical' && (currentLevel == null || currentLevel < unlockLevel)
      ? DEFERRED_SLOTS[unlockLevel] : undefined
    const weight = deferred?.weight ?? FULL_WEIGHT
    const row = SUBSKILL_POINTS.find((item) => item.name === name)
    const base = row?.[role] ?? 0
    const duplicate = seen.has(name)
    seen.add(name)
    const points = duplicate ? 0 : base * weight
    score += points
    if (row?.chance) chance += points
    if (role === 'berry' && name === 'きのみの数S' && deferred && !duplicate) {
      caps.push({ limit: deferred.berryLimit, reason: `きのみの数SがLv${unlockLevel}で未解放` })
    }
    return { unlockLevel, name, base, weight, score: points, duplicate }
  })

  if (role === 'berry' && !seen.has('きのみの数S')) {
    caps.push({ limit: 'B', reason: 'きのみの数Sなし' })
  }
  const limit = chanceLimit(role, chance)
  if (limit) {
    const label = role === 'ingredient' ? '食材' : 'スキル'
    caps.push({
      limit,
      reason: `${label}確率補正が${formatPoints(chance)}（${chance <= 0 ? '0点以下' : '0点超4点未満'}）`,
    })
  }
  const provisionalRank = rankFromScore(role, score)
  const rank = caps.reduce(
    (current, { limit }) => compareRanks(current, limit) < 0 ? limit : current,
    provisionalRank,
  )
  return { score, rank, provisionalRank, slots, composition: fixed.composition, chance, caps, missing }
}

// 進化先と記録Lvを解決して両方式を一緒に採点する。編成や保存データには依存しない。
export function rankIndividual(
  individual: Individual,
  settings: EvaluationSettings,
): RankedIndividual {
  return rankEvaluated(evaluateIndividual(individual, settings), settings)
}

export function rankEvaluated(
  evaluated: RankInput,
  settings: Pick<EvaluationSettings, 'rankRole' | 'rankMode' | 'targetIngredient'>,
): RankedIndividual {
  const role = evaluated.specialty === 'オール' && settings.rankRole !== 'auto'
    ? settings.rankRole : specialtyToRole(evaluated.specialty)
  const roleLabel = role ? RANK_ROLE_LABELS[role] : '役割未確定'
  const mainSkill = resolveRankedMainSkill(evaluated)
  const { missing, unconfirmed, skills, ingredientsReady } = checkInputs(evaluated, role)
  const targetIngredient = role === 'ingredient'
    ? settings.targetIngredient ?? (ingredientsReady ? bestIngredient(evaluated.ingredients) : null)
    : null
  const targetIngredientAssumed = Boolean(targetIngredient && !settings.targetIngredient)
  const fixed = role && !missing.length ? fixedPoints(evaluated, role) : null
  const score = (mode: RankMode) => scoreMode(mode, role, evaluated.currentLevel, skills, fixed, missing)
  const results = { practical: score('practical'), complete: score('complete') }

  const bonus = skills.find(({ name }) => name === HELPING_BONUS_NAME)
  const helpingBonusNote = bonus
    ? `おてつだいボーナス　Lv${bonus.unlockLevel}・${evaluated.currentLevel == null
      ? '解放不明' : evaluated.currentLevel >= bonus.unlockLevel ? '現在解放済み' : '現在未解放'}`
    : skills.length === SUBSKILL_UNLOCK_LEVELS.length ? 'おてつだいボーナスなし' : 'おてつだいボーナス未確認'
  const premises = [
    formatAssumedState(evaluated),
    `得意: ${evaluated.specialty ?? '未確認'} / ${role ? roleLabel : '役割を選んでください'}`,
  ]
  if (evaluated.mintUsed) premises.push('まっしろミント使用済みのため性格補正なし')
  if (mainSkill.display) {
    const classified = mainSkill.classified && mainSkill.classified !== mainSkill.display
      ? `（分類: ${mainSkill.classified}）` : ''
    const source = mainSkill.source === 'individual' ? '個体の記録' : '仮定した姿'
    premises.push(`メインスキル: ${mainSkill.display}${classified} / ${source}`)
  }

  const selected = results[settings.rankMode]
  return {
    individualId: evaluated.individualId,
    tableVersion: RANK_TABLE_VERSION,
    ...selected,
    results,
    rankLabel: RANK_VALUE_LABELS[selected.rank],
    role,
    roleLabel,
    mode: settings.rankMode,
    modeLabel: RANK_MODE_LABELS[settings.rankMode],
    assumedState: formatAssumedState(evaluated),
    targetIngredient,
    targetIngredientAssumed,
    premises,
    reasons: fixed?.reasons ?? [],
    needsEvolutionChoice: evaluated.needsEvolutionChoice,
    unconfirmed,
    helpingBonusNote,
    mainSkill,
    evaluated,
  }
}

export function formatResult(result: RankResult): string {
  if (result.score == null) return RANK_VALUE_LABELS.pending
  const provisional = result.provisionalRank === result.rank ? '' : `仮${result.provisionalRank} → `
  return `${formatPoints(result.score)}・${provisional}${result.rank}`
}

export function formatRankGap(ranked: RankedIndividual): string | null {
  const otherMode = ranked.mode === 'complete' ? 'practical' : 'complete'
  const otherRank = ranked.results[otherMode].rank
  if (ranked.rank === 'pending' || otherRank === 'pending') return null
  const gap = Math.abs(compareRanks(ranked.rank, otherRank))
  return gap >= 2 ? `${RANK_MODE_LABELS[otherMode]} ${otherRank}（${gap}段階差）` : null
}

export function rankRoster(
  individuals: Individual[],
  settings: EvaluationSettings,
): Map<string, RankedIndividual> {
  return new Map(individuals.map((individual) => [individual.id, rankIndividual(individual, settings)]))
}

export function compareRanked(left: RankResult, right: RankResult): number {
  return compareRanks(left.rank, right.rank) || (right.score ?? 0) - (left.score ?? 0)
}
