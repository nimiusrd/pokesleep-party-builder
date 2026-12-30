import { identifyMainSkill } from '../ocr/mainSkill.ts'
import {
  evaluateIndividual,
  formatAssumedState,
  isEvaluatedSubskillUnlocked,
  type EvaluatedIndividual,
} from './evaluation.ts'
import type { EvaluationSettings } from './evaluationSettings.ts'
import { HELPING_BONUS_NAME } from './partySummary.ts'
import {
  INGREDIENT_SEQUENCE_POINTS,
  INGREDIENT_SLOT_MATCH_POINTS,
  INGREDIENT_SLOT_MISS_POINTS,
  NATURE_EFFECTS,
  NATURE_POINTS,
  NATURE_STAT_LABELS,
  RANK_EMPHASIS_LABELS,
  RANK_ROLE_LABELS,
  RANK_BOUNDARIES,
  RANK_TABLE_VERSION,
  RANK_VALUE_LABELS,
  rankFromScore,
  specialtyToRole,
  SUBSKILL_POINTS,
  type NatureStat,
  type RankEmphasis,
  type RankRole,
  type RankValue,
} from './rankTable.ts'
import type { Individual, SubskillSlot } from './types.ts'

const NEXT_UNLOCK_LEVELS = [10, 25, 30, 50, 60, 70, 80] as const

export type RankReason = {
  kind: 'plus' | 'minus' | 'note'
  text: string
}

export type RankedMainSkill = {
  display: string | null
  classified: string | null
  source: 'master' | 'individual' | 'missing'
}

export type NextUnlockChange = {
  level: number
  summary: string
  rankWouldChange: boolean
  nextRank: RankValue | null
}

export type RankedIndividual = {
  individualId: string
  tableVersion: string
  rank: RankValue
  rankLabel: string
  score: number | null
  role: RankRole | null
  roleLabel: string
  emphasis: RankEmphasis
  emphasisLabel: string
  assumedState: string
  targetIngredient: string | null
  targetIngredientAssumed: boolean
  premises: string[]
  reasons: RankReason[]
  missing: string[]
  unreleased: string[]
  unconfirmed: string[]
  nextUnlock: NextUnlockChange | null
  helpingBonusCount: number
  helpingBonusNote: string
  mainSkill: RankedMainSkill
  evaluated: EvaluatedIndividual
}

function unique(values: string[]): string[] {
  return [...new Set(values)]
}

function resolveRole(
  evaluated: EvaluatedIndividual,
  settings: EvaluationSettings,
): { role: RankRole | null; missing: string[] } {
  if (settings.rankRole !== 'auto') {
    return { role: settings.rankRole, missing: [] }
  }
  const fromSpecialty = specialtyToRole(evaluated.specialty)
  if (fromSpecialty) {
    return { role: fromSpecialty, missing: [] }
  }
  return { role: null, missing: ['得意'] }
}

export function resolveRankedMainSkill(evaluated: EvaluatedIndividual): RankedMainSkill {
  if (evaluated.mainSkill) {
    return {
      display: evaluated.mainSkill,
      classified: identifyMainSkill(evaluated.mainSkill),
      source: 'master',
    }
  }
  if (evaluated.recordedMainSkill) {
    return {
      display: evaluated.recordedMainSkill,
      classified: identifyMainSkill(evaluated.recordedMainSkill),
      source: 'individual',
    }
  }
  return { display: null, classified: null, source: 'missing' }
}

function unlockedNamedSubskills(evaluated: EvaluatedIndividual): SubskillSlot[] {
  return evaluated.subskills.filter((slot) => isEvaluatedSubskillUnlocked(evaluated, slot))
}

function lockedNamedSubskills(evaluated: EvaluatedIndividual): SubskillSlot[] {
  if (evaluated.assumedLevel == null) {
    return evaluated.subskills.filter((slot) => slot.name)
  }
  return evaluated.subskills.filter(
    (slot) => slot.name && evaluated.assumedLevel != null && evaluated.assumedLevel < slot.unlockLevel,
  )
}

function hasUnlockedSubskill(evaluated: EvaluatedIndividual, names: string[]): boolean {
  return unlockedNamedSubskills(evaluated).some((slot) => slot.name != null && names.includes(slot.name))
}

function countUnlockedSubskill(evaluated: EvaluatedIndividual, name: string): number {
  return unlockedNamedSubskills(evaluated).filter((slot) => slot.name === name).length
}

function sequenceCode(names: string[]): string {
  const letters = new Map<string, string>()
  let next = 0
  return names
    .map((name) => {
      const existing = letters.get(name)
      if (existing) {
        return existing
      }
      const letter = String.fromCharCode(65 + next)
      next += 1
      letters.set(name, letter)
      return letter
    })
    .join('')
}

function unlockedIngredientNames(evaluated: EvaluatedIndividual): Array<string | null> {
  return evaluated.ingredients.map((slot) => {
    if (slot.unlocked === false) {
      return null
    }
    return slot.name
  })
}

function resolveTargetIngredient(
  evaluated: EvaluatedIndividual,
  settings: EvaluationSettings,
): { name: string | null; assumed: boolean } {
  if (settings.targetIngredient) {
    return { name: settings.targetIngredient, assumed: false }
  }
  const first = evaluated.ingredients.find((slot) => slot.unlocked !== false && slot.name)
  return { name: first?.name ?? null, assumed: Boolean(first?.name) }
}

function natureEffect(nature: string | null) {
  if (!nature) {
    return null
  }
  return NATURE_EFFECTS[nature] ?? null
}

function applyNature(
  evaluated: EvaluatedIndividual,
  role: RankRole,
  reasons: RankReason[],
): number {
  const effect = natureEffect(evaluated.nature)
  if (!evaluated.nature || !effect) {
    return 0
  }

  let score = 0
  const apply = (stat: NatureStat, direction: 'up' | 'down', points: number) => {
    const cancelled =
      direction === 'down' &&
      ((stat === 'ingredient' && hasUnlockedSubskill(evaluated, ['食材確率アップS', '食材確率アップM'])) ||
        (stat === 'skill' && hasUnlockedSubskill(evaluated, ['スキル確率アップS', 'スキル確率アップM'])) ||
        (stat === 'speed' && hasUnlockedSubskill(evaluated, ['おてつだいスピードS', 'おてつだいスピードM'])))
    if (cancelled) {
      reasons.push({
        kind: 'note',
        text: `性格「${evaluated.nature}」の${NATURE_STAT_LABELS[stat]}下降は、対応する解放済みサブスキルで相殺しています。`,
      })
      return
    }
    score += direction === 'up' ? points : -points
    reasons.push({
      kind: direction === 'up' ? 'plus' : 'minus',
      text:
        direction === 'up'
          ? `性格「${evaluated.nature}」で${NATURE_STAT_LABELS[stat]}が上がる（+${points}）`
          : `性格「${evaluated.nature}」で${NATURE_STAT_LABELS[stat]}が下がる（-${points}）`,
    })
  }

  if (role === 'ingredient') {
    if (effect.up === 'ingredient') {
      apply('ingredient', 'up', NATURE_POINTS.ingredientChance)
    }
    if (effect.down === 'ingredient') {
      apply('ingredient', 'down', NATURE_POINTS.ingredientChance)
    }
    if (effect.up === 'speed') {
      apply('speed', 'up', NATURE_POINTS.speedForOther)
    }
    if (effect.down === 'speed') {
      apply('speed', 'down', NATURE_POINTS.speedForOther)
    }
  }

  if (role === 'berry') {
    if (effect.up === 'speed') {
      apply('speed', 'up', NATURE_POINTS.speedForBerry)
    }
    if (effect.down === 'speed') {
      apply('speed', 'down', NATURE_POINTS.speedForBerry)
    }
    if (effect.down === 'ingredient') {
      score += NATURE_POINTS.berryIngredientDown
      reasons.push({
        kind: 'plus',
        text: `性格「${evaluated.nature}」で食材おてつだい確率が下がるため、きのみ役では加点する（+${NATURE_POINTS.berryIngredientDown}）`,
      })
    }
  }

  if (role === 'skill') {
    if (effect.up === 'skill') {
      apply('skill', 'up', NATURE_POINTS.skillChance)
    }
    if (effect.down === 'skill') {
      apply('skill', 'down', NATURE_POINTS.skillChance)
    }
    if (effect.up === 'speed') {
      apply('speed', 'up', NATURE_POINTS.speedForOther)
    }
    if (effect.down === 'speed') {
      apply('speed', 'down', NATURE_POINTS.speedForOther)
    }
  }

  if (effect.up === 'energy' || effect.down === 'energy' || effect.up === 'exp' || effect.down === 'exp') {
    reasons.push({
      kind: 'note',
      text: `性格「${evaluated.nature}」のげんき回復量・EXP獲得量は、この役割ランクの主判定に使っていません。`,
    })
  }

  return score
}

function applySubskills(
  evaluated: EvaluatedIndividual,
  role: RankRole,
  emphasis: RankEmphasis,
  reasons: RankReason[],
): number {
  let score = 0
  const add = (name: string, points: number) => {
    const count = countUnlockedSubskill(evaluated, name)
    if (count === 0) {
      return
    }
    const total = points * count
    score += total
    reasons.push({
      kind: 'plus',
      text: `解放済み「${name}」が${count}枠ある（+${total}）`,
    })
  }

  if (role === 'ingredient') {
    add('食材確率アップM', SUBSKILL_POINTS.ingredientChanceM)
    add('食材確率アップS', SUBSKILL_POINTS.ingredientChanceS)
    add('おてつだいスピードM', SUBSKILL_POINTS.speedMForOther)
    add('おてつだいスピードS', SUBSKILL_POINTS.speedSForOther)
  }
  if (role === 'berry') {
    add('きのみの数S', SUBSKILL_POINTS.berryCountS)
    add('おてつだいスピードM', SUBSKILL_POINTS.speedMForBerry)
    add('おてつだいスピードS', SUBSKILL_POINTS.speedSForBerry)
  }
  if (role === 'skill') {
    add('スキル確率アップM', SUBSKILL_POINTS.skillChanceM)
    add('スキル確率アップS', SUBSKILL_POINTS.skillChanceS)
    add('スキルレベルアップM', SUBSKILL_POINTS.skillLevelM)
    add('スキルレベルアップS', SUBSKILL_POINTS.skillLevelS)
    add('おてつだいスピードM', SUBSKILL_POINTS.speedMForOther)
    add('おてつだいスピードS', SUBSKILL_POINTS.speedSForOther)
  }

  if (emphasis === 'helpingBonus') {
    add(HELPING_BONUS_NAME, SUBSKILL_POINTS.helpingBonus)
  }

  return score
}

function applyIngredients(
  evaluated: EvaluatedIndividual,
  targetIngredient: string | null,
  reasons: RankReason[],
): number {
  let score = 0
  const unlocked = evaluated.ingredients.filter((slot) => slot.unlocked !== false)
  for (const slot of unlocked) {
    if (!slot.name) {
      continue
    }
    if (targetIngredient && slot.name === targetIngredient) {
      score += INGREDIENT_SLOT_MATCH_POINTS
      reasons.push({
        kind: 'plus',
        text: `食材${slot.slot}枠が目的の「${targetIngredient}」（+${INGREDIENT_SLOT_MATCH_POINTS}）`,
      })
    } else if (targetIngredient) {
      score += INGREDIENT_SLOT_MISS_POINTS
      reasons.push({
        kind: 'minus',
        text: `食材${slot.slot}枠「${slot.name}」は目的の「${targetIngredient}」と違う（${INGREDIENT_SLOT_MISS_POINTS}）`,
      })
    }
  }

  const names = unlocked.map((slot) => slot.name).filter((name): name is string => Boolean(name))
  if (names.length >= 2) {
    const code = sequenceCode(names)
    const points = INGREDIENT_SEQUENCE_POINTS[code] ?? 0
    score += points
    reasons.push({
      kind: points > 0 ? 'plus' : 'note',
      text:
        points > 0
          ? `解放済み食材の配列は${code}（+${points}）。AAAは必須ではない。`
          : `解放済み食材の配列は${code}。AAAでなくても食材役の評価は続けます。`,
    })
  }

  return score
}

function collectMissing(
  evaluated: EvaluatedIndividual,
  role: RankRole | null,
  settings: EvaluationSettings,
): string[] {
  const missing: string[] = []
  if (evaluated.assumedLevel == null) {
    missing.push('仮定するLv')
  }
  if (settings.mode === 'trained' && evaluated.evolution.needsChoice && !settings.evolutionByIndividualId[evaluated.individualId]) {
    missing.push('進化先')
  }
  if (!evaluated.nature) {
    missing.push('性格')
  } else if (!NATURE_EFFECTS[evaluated.nature]) {
    missing.push('性格の対応')
  }
  if (!role) {
    missing.push('想定する役割')
  }
  if (role === 'ingredient') {
    const named = evaluated.ingredients.some((slot) => slot.unlocked !== false && slot.name)
    if (!named) {
      missing.push('解放済み食材')
    }
  }
  return unique(missing)
}

function collectUnreleased(evaluated: EvaluatedIndividual): string[] {
  const items: string[] = []
  for (const slot of evaluated.ingredients) {
    if (slot.unlocked === false) {
      items.push(`食材${slot.slot}枠はLv${slot.unlockLevel}で解放`)
    }
  }
  if (evaluated.assumedLevel == null) {
    for (const slot of evaluated.subskills) {
      if (slot.name) {
        items.push(`サブスキル「${slot.name}」はLv未入力のため解放不明`)
      }
    }
    return items
  }
  for (const slot of lockedNamedSubskills(evaluated)) {
    items.push(`サブスキル「${slot.name}」はLv${slot.unlockLevel}で解放`)
  }
  return items
}

function collectUnconfirmed(evaluated: EvaluatedIndividual, role: RankRole | null): string[] {
  const items: string[] = []
  if (!evaluated.nature) {
    items.push('性格が未確認')
  }
  for (const slot of evaluated.ingredients) {
    if (slot.unlocked !== false && !slot.name) {
      items.push(`食材${slot.slot}枠が未確認`)
    }
  }
  if (evaluated.assumedLevel != null) {
    for (const slot of evaluated.subskills) {
      if (!slot.name && evaluated.assumedLevel >= slot.unlockLevel) {
        items.push(`サブスキルLv${slot.unlockLevel}が未確認`)
      }
    }
  }
  if (role === 'skill' && !evaluated.mainSkill && !evaluated.recordedMainSkill) {
    items.push('メインスキルが未確認')
  }
  return items
}

function nextUnlockLevel(assumedLevel: number | null): number | null {
  if (assumedLevel == null) {
    return null
  }
  return NEXT_UNLOCK_LEVELS.find((level) => level > assumedLevel) ?? null
}

function nextUnlockSettings(
  individual: Individual,
  settings: EvaluationSettings,
  evaluated: EvaluatedIndividual,
  nextLevel: number,
): EvaluationSettings {
  const evolutionByIndividualId = { ...settings.evolutionByIndividualId }
  if (settings.mode === 'current') {
    const assumedId = evaluated.assumedMasterId ?? evaluated.evolution.currentMasterId
    if (assumedId) {
      evolutionByIndividualId[individual.id] = assumedId
    }
  }
  return {
    ...settings,
    mode: 'trained',
    targetLevel: nextLevel,
    evolutionByIndividualId,
  }
}

function helpingBonusNote(count: number, emphasis: RankEmphasis): string {
  if (count === 0) {
    return '解放済みおてつだいボーナス: 0。チーム貢献としては別枠で見ます。'
  }
  if (emphasis === 'helpingBonus') {
    return `解放済みおてつだいボーナス: ${count}。おてつだいボーナス重視のためランク点にも入れています。`
  }
  return `解放済みおてつだいボーナス: ${count}。チーム貢献として別に示し、役割特化のランク点には入れていません。`
}

function buildPremises(
  evaluated: EvaluatedIndividual,
  role: RankRole | null,
  settings: EvaluationSettings,
  targetIngredient: string | null,
  targetIngredientAssumed: boolean,
  mainSkill: RankedMainSkill,
): string[] {
  const premises = [
    formatAssumedState(evaluated),
    `想定する役割: ${role ? RANK_ROLE_LABELS[role] : '未確定'}`,
    `評価の重点: ${RANK_EMPHASIS_LABELS[settings.rankEmphasis]}`,
    `評価表の版: ${RANK_TABLE_VERSION}`,
    'このランクはアプリ独自の判断で、種族の絶対的な強さではありません。',
    '現在LvやSPの高さは、育成後ランクの前提に使いません。',
  ]
  if (role === 'ingredient') {
    if (targetIngredient) {
      premises.push(
        targetIngredientAssumed
          ? `目的の食材: ${targetIngredient}（1枠から仮定）`
          : `目的の食材: ${targetIngredient}`,
      )
    } else {
      premises.push('目的の食材: 未設定')
    }
  }
  if (evaluated.specialty) {
    premises.push(`仮定した姿の得意: ${evaluated.specialty}`)
  }
  if (mainSkill.display) {
    const classified =
      mainSkill.classified && mainSkill.classified !== mainSkill.display
        ? `（分類: ${mainSkill.classified}）`
        : ''
    const source = mainSkill.source === 'individual' ? '個体の確認済み入力' : '仮定した姿'
    premises.push(`メインスキル: ${mainSkill.display}${classified} / ${source}`)
  }
  return premises
}

function rankWithoutNextUnlock(
  individual: Individual,
  settings: EvaluationSettings,
): Omit<RankedIndividual, 'nextUnlock'> {
  const evaluated = evaluateIndividual(individual, settings)
  const { role, missing: roleMissing } = resolveRole(evaluated, settings)
  const mainSkill = resolveRankedMainSkill(evaluated)
  const target = resolveTargetIngredient(evaluated, settings)
  const missing = unique([...collectMissing(evaluated, role, settings), ...roleMissing])
  const reasons: RankReason[] = []
  const helpingBonusCount = countUnlockedSubskill(evaluated, HELPING_BONUS_NAME)

  if (evaluated.specialty && role && specialtyToRole(evaluated.specialty) !== role) {
    reasons.push({
      kind: 'note',
      text: `種族の得意は${evaluated.specialty}ですが、${RANK_ROLE_LABELS[role]}としての個体適性を見ています。`,
    })
  }
  if (mainSkill.source === 'individual' && mainSkill.display) {
    reasons.push({
      kind: 'note',
      text: `進化後メインスキルはマスター未登録のため、個体の確認済み入力「${mainSkill.display}」を使っています。`,
    })
  }
  if (mainSkill.display && mainSkill.classified && mainSkill.classified !== mainSkill.display) {
    reasons.push({
      kind: 'note',
      text: `メインスキル「${mainSkill.display}」は括弧内の分類「${mainSkill.classified}」を参照しています。半角括弧は変換していません。`,
    })
  }

  let score: number | null = null
  let rank: RankValue = 'pending'
  if (missing.length === 0 && role) {
    score = 0
    if (role === 'ingredient') {
      score += applyIngredients(evaluated, target.name, reasons)
    }
    score += applySubskills(evaluated, role, settings.rankEmphasis, reasons)
    score += applyNature(evaluated, role, reasons)
    rank = rankFromScore(score)
    reasons.push({
      kind: 'note',
      text: `合計点 ${score} を評価表の版${RANK_TABLE_VERSION}の境界（S≥${RANK_BOUNDARIES.S} / A≥${RANK_BOUNDARIES.A} / B≥${RANK_BOUNDARIES.B}）に当てはめました。`,
    })
  } else {
    reasons.push({
      kind: 'note',
      text: `役割に必要な情報が足りないため判定保留です。不足: ${missing.join('、')}`,
    })
  }

  if (role === 'ingredient' && !hasUnlockedSubskill(evaluated, ['きのみの数S'])) {
    reasons.push({
      kind: 'note',
      text: '食材役ではきのみの数Sを必須にしていません。',
    })
  }
  if (role !== 'ingredient') {
    const names = unlockedIngredientNames(evaluated).filter((name): name is string => Boolean(name))
    if (names.length === 3 && sequenceCode(names) !== 'AAA') {
      reasons.push({
        kind: 'note',
        text: 'この役割ではAAA配列を必須にしていません。',
      })
    }
  }

  return {
    individualId: individual.id,
    tableVersion: RANK_TABLE_VERSION,
    rank,
    rankLabel: RANK_VALUE_LABELS[rank],
    score,
    role,
    roleLabel: role ? RANK_ROLE_LABELS[role] : '役割未確定',
    emphasis: settings.rankEmphasis,
    emphasisLabel: RANK_EMPHASIS_LABELS[settings.rankEmphasis],
    assumedState: formatAssumedState(evaluated),
    targetIngredient: target.name,
    targetIngredientAssumed: target.assumed,
    premises: buildPremises(evaluated, role, settings, target.name, target.assumed, mainSkill),
    reasons,
    missing,
    unreleased: collectUnreleased(evaluated),
    unconfirmed: collectUnconfirmed(evaluated, role),
    helpingBonusCount,
    helpingBonusNote: helpingBonusNote(helpingBonusCount, settings.rankEmphasis),
    mainSkill,
    evaluated,
  }
}

export function rankIndividual(
  individual: Individual,
  settings: EvaluationSettings,
): RankedIndividual {
  const current = rankWithoutNextUnlock(individual, settings)
  const nextLevel = nextUnlockLevel(current.evaluated.assumedLevel)
  if (nextLevel == null) {
    return { ...current, nextUnlock: null }
  }

  const nextSettings = nextUnlockSettings(individual, settings, current.evaluated, nextLevel)
  const next = rankWithoutNextUnlock(individual, nextSettings)
  const rankWouldChange = next.rank !== current.rank
  const unlockedNow = [
    ...current.evaluated.ingredients
      .filter((slot) => slot.unlocked === false && slot.unlockLevel === nextLevel)
      .map((slot) => `食材${slot.slot}枠`),
    ...current.evaluated.subskills
      .filter((slot) => slot.name && slot.unlockLevel === nextLevel)
      .map((slot) => `サブスキル「${slot.name}」`),
  ]
  const changeLabel = unlockedNow.length > 0 ? unlockedNow.join('、') : '解放枠'
  const summary = rankWouldChange
    ? `Lv${nextLevel}で${changeLabel}が開くと、ランクが${current.rankLabel}から${next.rankLabel}に変わる見込みです。`
    : `Lv${nextLevel}で${changeLabel}が開いても、現在の前提ではランクは${current.rankLabel}のままです。`

  return {
    ...current,
    nextUnlock: {
      level: nextLevel,
      summary,
      rankWouldChange,
      nextRank: next.rank,
    },
  }
}

export function rankRoster(
  individuals: Individual[],
  settings: EvaluationSettings,
): Map<string, RankedIndividual> {
  return new Map(individuals.map((individual) => [individual.id, rankIndividual(individual, settings)]))
}

export function formatRankLine(ranked: RankedIndividual): string {
  return `${ranked.rankLabel} / ${ranked.roleLabel} / ${ranked.emphasisLabel}`
}
