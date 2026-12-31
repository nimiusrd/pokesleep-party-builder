import { identifyMainSkill, parseMewSkill } from '../ocr/mainSkill.ts'
import {
  evaluateIndividual,
  formatAssumedState,
  INGREDIENT_UNLOCK_LEVELS,
  type EvaluatedIndividual,
} from './evaluation.ts'
import type { EvaluationSettings } from './evaluationSettings.ts'
import { HELPING_BONUS_NAME } from './partySummary.ts'
import {
  compareRanks,
  HELPING_BONUS_POINTS,
  INGREDIENT_SLOT_MATCH_POINTS,
  NATURE_EFFECTS,
  NATURE_POINTS,
  NATURE_STAT_LABELS,
  RANK_EMPHASIS_LABELS,
  RANK_ROLE_LABELS,
  RANK_TABLE_VERSION,
  RANK_VALUE_LABELS,
  rankFromScore,
  specialtyToRole,
  SUBSKILL_POINTS,
  type RankEmphasis,
  type RankLetter,
  type RankRole,
  type RankValue,
} from './rankTable.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual } from './types.ts'

const NEXT_UNLOCK_LEVELS = [...SUBSKILL_UNLOCK_LEVELS, ...INGREDIENT_UNLOCK_LEVELS.slice(1)]
  .sort((a, b) => a - b)

export type RankReason = {
  kind: 'plus' | 'minus' | 'note'
  text: string
}

export type RankedMainSkill = {
  display: string | null
  classified: string | null
  source: 'master' | 'individual' | 'missing'
}

export type RankResult = {
  score: number | null
  provisionalRank: RankValue
  rank: RankValue
}

type RankCap = { limit: RankLetter; reason: string }
type ModeResults = Record<RankEmphasis, RankResult>

export type NextUnlockChange = {
  level: number
  summary: string
  rankWouldChange: boolean
  nextRank: RankValue
  results: ModeResults
  targetIngredient: string | null
}

export type RankedIndividual = RankResult & {
  individualId: string
  tableVersion: string
  results: ModeResults
  caps: RankCap[]
  rankLabel: string
  role: RankRole | null
  roleLabel: string
  emphasis: RankEmphasis
  emphasisLabel: string
  assumedState: string
  targetIngredient: string | null
  targetIngredientAssumed: boolean
  premises: string[]
  reasons: RankReason[]
  needsEvolutionChoice: boolean
  missing: string[]
  unreleased: string[]
  unconfirmed: string[]
  nextUnlock: NextUnlockChange | null
  helpingBonusCount: number
  helpingBonusNote: string
  mainSkill: RankedMainSkill
  evaluated: EvaluatedIndividual
}

export function resolveRankedMainSkill(evaluated: EvaluatedIndividual): RankedMainSkill {
  const display = evaluated.mainSkill ?? evaluated.recordedMainSkill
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

// Map の挿入順で同点なら最初の枠を優先する。
function bestIngredient(evaluated: EvaluatedIndividual): string | null {
  const points = new Map<string, number>()
  for (const slot of evaluated.ingredients) {
    if (!slot.unlocked) continue
    if (!slot.name) return null
    points.set(slot.name, (points.get(slot.name) ?? 0) + INGREDIENT_SLOT_MATCH_POINTS[slot.slot])
  }
  let best: string | null = null
  let max = 0
  for (const [name, score] of points) {
    if (score > max) {
      best = name
      max = score
    }
  }
  return best
}

function rankCaps(
  role: RankRole,
  skills: Set<string>,
  match: number,
  chance: number,
): RankCap[] {
  const caps: RankCap[] = []
  if (role === 'berry' && !skills.has('きのみの数S')) {
    caps.push({ limit: 'B', reason: 'きのみの数Sなし' })
  }
  if (role === 'ingredient') {
    if (match <= 1) {
      caps.push({ limit: match === 0 ? 'C' : 'B', reason: `目的食材の一致が${match}点` })
    }
    if (chance <= 0) {
      caps.push({ limit: 'A', reason: `食材確率補正が${chance}点（0点以下）` })
    }
  }
  if (role === 'skill' && chance < 4) {
    caps.push({
      limit: chance <= 0 ? 'B' : 'A',
      reason: `スキル確率補正が${chance}点（${chance <= 0 ? '0点以下' : '1〜3点'}）`,
    })
  }
  return caps
}

function decideRank(score: number, caps: RankCap[]): RankResult {
  const provisionalRank = rankFromScore(score)
  const rank = caps.reduce(
    (current, { limit }) => compareRanks(current, limit) < 0 ? limit : current,
    provisionalRank,
  )
  return { score, provisionalRank, rank }
}

function scoreRole(
  evaluated: EvaluatedIndividual,
  role: RankRole,
  skills: Set<string>,
  target: string | null,
  reasons: RankReason[],
) {
  let score = 0
  let chance = 0
  let match = 0
  function add(label: string, points: number) {
    score += points
    reasons.push({
      kind: points > 0 ? 'plus' : points < 0 ? 'minus' : 'note',
      text: `${label}（${points > 0 ? '+' : ''}${points}点）`,
    })
  }

  if (role === 'ingredient') {
    for (const slot of evaluated.ingredients) {
      if (!slot.unlocked) continue
      const points = slot.name === target ? INGREDIENT_SLOT_MATCH_POINTS[slot.slot] : 0
      match += points
      const level = slot.slot === 1 ? '初期' : `Lv${slot.unlockLevel}`
      const count = slot.count == null ? '（個数不明）' : `×${slot.count}`
      const note = slot.correspondence === 'unknown' ? '（進化後の対応不明）' : ''
      add(`${level}枠　${slot.name}${count}${note}・${points ? '一致' : '不一致'}`, points)
    }
  }

  for (const row of SUBSKILL_POINTS) {
    if (!skills.has(row.name) || !row[role]) continue
    add(row.name, row[role])
    if (row.chance) chance += row[role]
  }
  for (const name of skills) {
    if (name === 'スキルレベルアップM' || name === 'スキルレベルアップS') {
      reasons.push({ kind: 'note', text: `${name}は育成コスト面の利点（0点）` })
    }
  }

  const effect = NATURE_EFFECTS[evaluated.nature!]
  for (const direction of ['up', 'down'] as const) {
    const stat = effect[direction]
    if (!stat) continue
    const sign = direction === 'up' ? 1 : -1
    const points = sign * (NATURE_POINTS[role][stat] ?? 0)
    if (stat === role) chance += points
    add(`性格「${evaluated.nature}」で${NATURE_STAT_LABELS[stat]}が${sign > 0 ? '上がる' : '下がる'}`, points)
  }
  if (role === 'ingredient' || role === 'skill') {
    const label = role === 'ingredient' ? '食材' : 'スキル'
    reasons.push({ kind: 'note', text: `${label}確率補正の小計は${chance}点` })
  }

  if (reasons.length === 0) {
    reasons.push({ kind: 'note', text: '役割特化の加点・減点に該当する効果なし（0点）' })
  }

  const caps = rankCaps(role, skills, match, chance)
  const bonus = skills.has(HELPING_BONUS_NAME) ? HELPING_BONUS_POINTS[role] : 0
  return {
    caps,
    results: {
      role: decideRank(score, caps),
      helpingBonus: decideRank(score + bonus, caps),
    },
  }
}

function checkInputs(
  evaluated: EvaluatedIndividual,
  settings: EvaluationSettings,
  role: RankRole | null,
  target: string | null,
) {
  const missing: string[] = []
  const unreleased: string[] = []
  const unconfirmed: string[] = []
  const unlocked: string[] = []
  const level = evaluated.assumedLevel
  if (level == null) missing.push('仮定するLv')
  const needsEvolutionChoice =
    settings.mode === 'trained' &&
    evaluated.evolution.needsChoice &&
    evaluated.assumedMasterId !== settings.evolutionByIndividualId[evaluated.individualId]
  if (needsEvolutionChoice) missing.push('進化先')
  if (!evaluated.nature) {
    missing.push('性格')
  } else if (!Object.hasOwn(NATURE_EFFECTS, evaluated.nature)) {
    missing.push('性格の対応')
  }
  if (!role) missing.push('想定する役割')
  for (const slot of evaluated.ingredients) {
    if (slot.unlocked === false) {
      const future = slot.name && slot.name === target ? `（目的の${target}）` : ''
      unreleased.push(`食材${slot.slot}枠${future}はLv${slot.unlockLevel}で解放`)
    } else if (slot.unlocked && !slot.name) {
      const label = `食材${slot.slot}枠の名前`
      if (role === 'ingredient') missing.push(label)
      unconfirmed.push(label)
    }
  }
  let unknownSkills = level == null
  for (const unlockLevel of SUBSKILL_UNLOCK_LEVELS) {
    if (level == null) break
    const name = evaluated.subskills.find((slot) => slot.unlockLevel === unlockLevel)?.name
    if (level < unlockLevel) {
      unreleased.push(`サブスキル「${name ?? '未確認'}」はLv${unlockLevel}で解放`)
    } else if (!name) {
      unknownSkills = true
      const label = `サブスキルLv${unlockLevel}の名前`
      missing.push(label)
      unconfirmed.push(label)
    } else {
      unlocked.push(name)
    }
  }
  if (role === 'skill' && !evaluated.mainSkill) {
    unconfirmed.push('仮定した姿のメインスキル（発動適性のみ評価）')
  }
  if (evaluated.mainSkill && parseMewSkill(evaluated.mainSkill)?.effect === null) {
    unconfirmed.push('オールマイティーの設定中のスキル')
  }
  return { missing, unreleased, unconfirmed, unlocked, unknownSkills, needsEvolutionChoice }
}

function rankWithoutNextUnlock(
  individual: Individual,
  settings: EvaluationSettings,
  sharedIngredient?: string | null,
): Omit<RankedIndividual, 'nextUnlock'> {
  const evaluated = evaluateIndividual(individual, settings)
  const role = settings.rankRole === 'auto' ? specialtyToRole(evaluated.specialty) : settings.rankRole
  const roleLabel = role ? RANK_ROLE_LABELS[role] : '役割未確定'
  const mainSkill = resolveRankedMainSkill(evaluated)
  const targetIngredient = role === 'ingredient'
    ? settings.targetIngredient ?? sharedIngredient ?? bestIngredient(evaluated)
    : null
  const targetIngredientAssumed = Boolean(targetIngredient && !settings.targetIngredient)
  const { missing, unreleased, unconfirmed, unlocked, unknownSkills, needsEvolutionChoice } =
    checkInputs(evaluated, settings, role, targetIngredient)
  const helpingBonusCount = unlocked.filter((name) => name === HELPING_BONUS_NAME).length
  const reasons: RankReason[] = []
  const pending: RankResult = { rank: 'pending', provisionalRank: 'pending', score: null }
  const { results, caps } = role && missing.length === 0
    ? scoreRole(evaluated, role, new Set(unlocked), targetIngredient, reasons)
    : { results: { role: pending, helpingBonus: pending }, caps: [] }

  const bonusRule = role ? `重視時のみ1回加点（+${HELPING_BONUS_POINTS[role]}点）` : '役割を選んでください'
  const helpingBonusNote = helpingBonusCount
    ? `解放済みおてつだいボーナス: ${helpingBonusCount}枠。${bonusRule}。`
    : unknownSkills
      ? '解放済みおてつだいボーナスは未確認です。'
      : '解放済みおてつだいボーナスなし（加点なし）'
  const premises = [
    formatAssumedState(evaluated),
    `仮定した姿の得意: ${evaluated.specialty ?? '未確認'} / ${role ? roleLabel : '役割を選んでください'}`,
  ]
  if (role === 'ingredient') {
    premises.push(`目的の食材: ${targetIngredient ?? '未確定'}${targetIngredientAssumed ? '（仮選択）' : ''}`)
  }
  if (mainSkill.display) {
    const classified = mainSkill.classified && mainSkill.classified !== mainSkill.display
      ? `（分類: ${mainSkill.classified}）` : ''
    const source = mainSkill.source === 'individual' ? '個体の記録' : '仮定した姿'
    premises.push(`メインスキル: ${mainSkill.display}${classified} / ${source}`)
  }

  const selected = results[settings.rankEmphasis]
  return {
    individualId: individual.id,
    tableVersion: RANK_TABLE_VERSION,
    ...selected,
    results,
    caps,
    rankLabel: RANK_VALUE_LABELS[selected.rank],
    role,
    roleLabel,
    emphasis: settings.rankEmphasis,
    emphasisLabel: RANK_EMPHASIS_LABELS[settings.rankEmphasis],
    assumedState: formatAssumedState(evaluated),
    targetIngredient,
    targetIngredientAssumed,
    premises,
    reasons,
    needsEvolutionChoice,
    missing,
    unreleased,
    unconfirmed,
    helpingBonusCount,
    helpingBonusNote,
    mainSkill,
    evaluated,
  }
}

export function formatResult(result: RankResult): string {
  if (result.score == null) return RANK_VALUE_LABELS.pending
  const provisional = result.provisionalRank === result.rank ? '' : `仮${result.provisionalRank} → `
  return `${result.score}点・${provisional}${result.rank}`
}

export function rankIndividual(
  individual: Individual,
  settings: EvaluationSettings,
  sharedTarget?: { current: string; next: string | null },
): RankedIndividual {
  const current = rankWithoutNextUnlock(individual, settings, sharedTarget?.current)
  const level = current.evaluated.assumedLevel
  const nextLevel = level == null ? null : NEXT_UNLOCK_LEVELS.find((value) => value > level)
  if (nextLevel == null) {
    return { ...current, nextUnlock: null }
  }

  // 「現在」では記録した姿を保ち、解放状態だけを進める。
  const next = settings.mode === 'current'
    ? rankWithoutNextUnlock({ ...individual, level: nextLevel }, settings, sharedTarget?.next)
    : rankWithoutNextUnlock(individual, { ...settings, targetLevel: nextLevel }, sharedTarget?.next)
  const ingredient = next.evaluated.ingredients.find((slot) => slot.unlockLevel === nextLevel)
  const subskill = next.evaluated.subskills.find((slot) => slot.unlockLevel === nextLevel)
  const change = ingredient
    ? `食材${ingredient.slot}枠「${ingredient.name ?? '未確認'}」`
    : `サブスキル「${subskill?.name ?? '未確認'}」`
  const targetChange = next.targetIngredient && next.targetIngredient !== current.targetIngredient
    ? `（目的食材を${next.targetIngredient}に仮選択）` : ''
  const summary = [
    `Lv${nextLevel}で${change}を解放${targetChange}`,
    `役割特化 ${formatResult(next.results.role)}`,
    `おてつだいボーナス重視 ${formatResult(next.results.helpingBonus)}`,
  ].join(' / ')

  return {
    ...current,
    nextUnlock: {
      level: nextLevel,
      summary,
      rankWouldChange: next.rank !== current.rank,
      nextRank: next.rank,
      results: next.results,
      targetIngredient: next.targetIngredient,
    },
  }
}

export function rankRoster(
  individuals: Individual[],
  settings: EvaluationSettings,
): Map<string, RankedIndividual> {
  return new Map(individuals.map((individual) => [individual.id, rankIndividual(individual, settings)]))
}

export function compareRanked(left: RankedIndividual, right: RankedIndividual): number {
  return compareRanks(left.rank, right.rank) || (right.score ?? 0) - (left.score ?? 0)
}
