import {
  findIngredientCount,
  findMasterPokemon,
  publishedMasterCatalog,
  type MasterCatalog,
  type MasterPokemon,
} from '../data/masterCatalog.ts'
import { displaySpecies } from './individual.ts'
import { resolveIngredientPattern } from './speciesTraits.ts'
import { resolveTrainingTargets, type TrainingTargets } from './trainingTargets.ts'
import {
  DEFAULT_TARGET_LEVEL,
  type PartyMode,
  type EvaluationSettings,
} from './evaluationSettings.ts'
import type { Individual, IngredientSlot, SubskillSlot } from './types.ts'

export const INGREDIENT_UNLOCK_LEVELS = [1, 30, 60] as const

export type EvolutionOption = {
  id: string
  species: string
  form: string | null
  label: string
}

export type EvolutionPlan = {
  currentMasterId: string | null
  options: EvolutionOption[]
  uniqueFinalId: string | null
  needsChoice: boolean
  missingEvolutionInfo: boolean
  missingMaster: boolean
}

export type EvaluatedIngredient = {
  slot: 1 | 2 | 3
  unlockLevel: number
  name: string | null
  recordedCount: number | null
  count: number | null
  unlocked: boolean | null
  correspondence: 'empty' | 'locked' | 'kept' | 'updated' | 'unknown'
}

export type EvaluatedIndividual = {
  individualId: string
  nickname: string | null
  mode: PartyMode | 'rank'
  currentLevel: number | null
  currentSpecies: string | null
  currentForm: string | null
  assumedLevel: number | null
  assumedSpecies: string | null
  assumedForm: string | null
  assumedMasterId: string | null
  keptAboveTarget: boolean
  nature: string | null
  mintUsed: boolean
  type: string | null
  specialty: string | null
  mainSkill: string | null
  mainSkillLevel: number | null
  recordedMainSkill: string | null
  sp: number | null
  ingredients: [EvaluatedIngredient, EvaluatedIngredient, EvaluatedIngredient]
  subskills: SubskillSlot[]
  evolution: EvolutionPlan
  needsEvolutionChoice: boolean
  notes: string[]
}

function optionLabel(pokemon: MasterPokemon): string {
  return pokemon.form ? `${pokemon.species}（${pokemon.form}）` : pokemon.species
}

function uniqueSorted(ids: Iterable<string>): string[] {
  return [...new Set(ids)].sort((left, right) => left.localeCompare(right))
}

function descendantIds(catalog: MasterCatalog, startId: string): string[] {
  const seen = new Set<string>()
  const stack = [startId]
  while (stack.length > 0) {
    const id = stack.pop()
    if (!id || seen.has(id)) {
      continue
    }
    seen.add(id)
    stack.push(...(catalog.evolutionsFrom.get(id) ?? []))
  }
  return uniqueSorted(seen)
}

function uniqueRegisteredFinalId(catalog: MasterCatalog, startId: string): string | null {
  const outgoing = catalog.evolutionsFrom.get(startId) ?? []
  const incoming = catalog.evolutionsTo.get(startId) ?? []
  if (outgoing.length === 0 && incoming.length === 0) {
    return null
  }

  let current = startId
  const seen = new Set<string>()
  while (true) {
    if (seen.has(current)) {
      return null
    }
    seen.add(current)
    const next = catalog.evolutionsFrom.get(current) ?? []
    if (next.length === 0) {
      return current
    }
    if (next.length > 1) {
      return null
    }
    current = next[0]!
  }
}

function hasBranchFrom(catalog: MasterCatalog, startId: string): boolean {
  const stack = [startId]
  const seen = new Set<string>()
  while (stack.length > 0) {
    const id = stack.pop()
    if (!id || seen.has(id)) {
      continue
    }
    seen.add(id)
    const next = catalog.evolutionsFrom.get(id) ?? []
    if (next.length > 1) {
      return true
    }
    stack.push(...next)
  }
  return false
}

export function planEvolution(
  individual: Individual,
  catalog: MasterCatalog = publishedMasterCatalog,
): EvolutionPlan {
  const current = findMasterPokemon(catalog, individual.species, individual.form)
  if (!individual.species) {
    return {
      currentMasterId: null,
      options: [],
      uniqueFinalId: null,
      needsChoice: false,
      missingEvolutionInfo: false,
      missingMaster: true,
    }
  }
  if (!current) {
    return {
      currentMasterId: null,
      options: [],
      uniqueFinalId: null,
      needsChoice: false,
      missingEvolutionInfo: true,
      missingMaster: true,
    }
  }

  const reachable = descendantIds(catalog, current.id)
  const options = reachable.flatMap((id) => {
    const pokemon = catalog.pokemonById.get(id)
    if (!pokemon) {
      return []
    }
    return [
      {
        id: pokemon.id,
        species: pokemon.species,
        form: pokemon.form,
        label: optionLabel(pokemon),
      },
    ]
  })

  const outgoing = catalog.evolutionsFrom.get(current.id) ?? []
  const incoming = catalog.evolutionsTo.get(current.id) ?? []
  const missingEvolutionInfo = outgoing.length === 0 && incoming.length === 0
  const uniqueFinalId = uniqueRegisteredFinalId(catalog, current.id)
  const needsChoice = hasBranchFrom(catalog, current.id)

  return {
    currentMasterId: current.id,
    options,
    uniqueFinalId,
    needsChoice,
    missingEvolutionInfo,
    missingMaster: false,
  }
}

function assumedLevelFor(
  individual: Individual,
  mode: PartyMode | 'rank',
  targetLevel: number,
): { assumedLevel: number | null; keptAboveTarget: boolean } {
  if (mode !== 'trained') {
    return { assumedLevel: individual.level, keptAboveTarget: false }
  }
  if (individual.level != null && individual.level > targetLevel) {
    return { assumedLevel: individual.level, keptAboveTarget: true }
  }
  return { assumedLevel: targetLevel, keptAboveTarget: false }
}

function resolveAssumedPokemon(
  plan: EvolutionPlan,
  chosenId: string | undefined,
  catalog: MasterCatalog,
): MasterPokemon | undefined {
  if (chosenId) {
    const chosen = plan.options.find((option) => option.id === chosenId)
    if (chosen) {
      return catalog.pokemonById.get(chosen.id)
    }
  }
  if (plan.uniqueFinalId) {
    return catalog.pokemonById.get(plan.uniqueFinalId)
  }
  if (plan.currentMasterId) {
    return catalog.pokemonById.get(plan.currentMasterId)
  }
  return undefined
}

function evaluateIngredient(
  recorded: IngredientSlot,
  slotIndex: 0 | 1 | 2,
  assumedLevel: number | null,
  currentPokemon: MasterPokemon | undefined,
  assumedPokemon: MasterPokemon | undefined,
  evolved: boolean,
): EvaluatedIngredient {
  const unlockLevel = INGREDIENT_UNLOCK_LEVELS[slotIndex]
  const unlocked = assumedLevel == null ? null : assumedLevel >= unlockLevel
  const slot = (slotIndex + 1) as 1 | 2 | 3

  if (!recorded.name && recorded.count == null) {
    return {
      slot,
      unlockLevel,
      name: null,
      recordedCount: null,
      count: null,
      unlocked,
      correspondence: unlocked === false ? 'locked' : 'empty',
    }
  }

  if (unlocked === false && !evolved) {
    return {
      slot,
      unlockLevel,
      name: recorded.name,
      recordedCount: recorded.count,
      count: recorded.count,
      unlocked,
      correspondence: 'locked',
    }
  }

  if (!evolved) {
    return {
      slot,
      unlockLevel,
      name: recorded.name,
      recordedCount: recorded.count,
      count: recorded.count,
      unlocked,
      correspondence: recorded.name ? 'kept' : 'empty',
    }
  }

  const evolvedCount = findIngredientCount(assumedPokemon, slotIndex, recorded.name)
  if (recorded.name && evolvedCount != null) {
    return {
      slot,
      unlockLevel,
      name: recorded.name,
      recordedCount: recorded.count,
      count: evolvedCount,
      unlocked,
      correspondence: recorded.count === evolvedCount ? 'kept' : 'updated',
    }
  }

  const currentCount = findIngredientCount(currentPokemon, slotIndex, recorded.name)
  return {
    slot,
    unlockLevel,
    name: recorded.name,
    recordedCount: recorded.count,
    count: recorded.count ?? currentCount,
    unlocked,
    correspondence: recorded.name ? 'unknown' : 'empty',
  }
}

export type RankInput = EvaluatedIndividual & {
  mode: 'rank'
  ingredientPattern: string | null
  baseInventory: number | null
  masterMainSkill: string | null
}

export function evaluateIndividual(
  individual: Individual,
  settings: EvaluationSettings,
  catalog: MasterCatalog = publishedMasterCatalog,
): RankInput {
  return withRankData(projectIndividual(individual, settings, 'rank', catalog), catalog)
}

function withRankData(evaluated: EvaluatedIndividual & { mode: 'rank' }, catalog: MasterCatalog): RankInput {
  const assumed = evaluated.assumedMasterId ? catalog.pokemonById.get(evaluated.assumedMasterId) : undefined
  const names = evaluated.ingredients.map(({ name }) => name)
  return {
    ...evaluated,
    ingredientPattern: resolveIngredientPattern(assumed?.ingredientSlots, names),
    baseInventory: assumed?.baseInventory ?? null,
    masterMainSkill: assumed?.mainSkill ?? null,
  }
}

export function evaluateTrainingPreview(
  individual: Individual,
  settings: EvaluationSettings,
  candidateIds: readonly string[],
  selectedId?: string,
  catalog: MasterCatalog = publishedMasterCatalog,
) {
  const current = findMasterPokemon(catalog, individual.species, individual.form)
  const ids = individual.species ? (current ? [current.id] : []) : candidateIds
  const savedId = current && individual.id ? settings.evolutionByIndividualId[individual.id] : undefined
  const targets = resolveTrainingTargets(ids, selectedId ?? savedId, catalog)
  // 手持ちで進化前・途中の姿を明示している場合も、その個体の指定を優先する。
  if (savedId && selectedId == null && targets.kind !== 'pending' && catalog.evolutionsFrom.has(savedId) &&
    planEvolution(individual, catalog).options.some(({ id }) => id === savedId)) {
    return { targets: null, input: evaluateIndividual(individual, settings, catalog) }
  }
  const evaluated = projectIndividual(individual, settings, 'rank', catalog, targets)
  return { targets, input: withRankData(evaluated, catalog) }
}

export function evaluatePartyMember(
  individual: Individual,
  settings: EvaluationSettings,
  catalog: MasterCatalog = publishedMasterCatalog,
): EvaluatedIndividual {
  return projectIndividual(individual, settings, settings.partyMode, catalog)
}

function projectIndividual<Mode extends EvaluatedIndividual['mode']>(
  individual: Individual,
  settings: EvaluationSettings,
  mode: Mode,
  catalog: MasterCatalog,
  preview?: TrainingTargets,
): EvaluatedIndividual & { mode: Mode } {
  const plan = planEvolution(individual, catalog)
  const chosenId = preview ? preview.target?.id : settings.evolutionByIndividualId[individual.id]
  const currentPokemon = plan.currentMasterId
    ? catalog.pokemonById.get(plan.currentMasterId)
    : undefined
  const assumedPokemon = preview ? preview.target ?? currentPokemon
    : mode === 'current' ? currentPokemon : resolveAssumedPokemon(plan, chosenId, catalog)
  const { assumedLevel, keptAboveTarget } = assumedLevelFor(
    individual,
    mode,
    settings.partyTargetLevel || DEFAULT_TARGET_LEVEL,
  )
  const evolved = Boolean(assumedPokemon && assumedPokemon.id !== currentPokemon?.id)
  const notes: string[] = []

  if (mode === 'trained' && individual.level == null) {
    notes.push('現在Lvが未入力のため、目標Lvで解放状態を見ています。')
  }
  if (keptAboveTarget) {
    notes.push(`現在Lv${individual.level}が目標Lv${settings.partyTargetLevel}を超えているため、現在Lvのまま見ています。`)
  }
  if (plan.missingMaster && !assumedPokemon) {
    notes.push('種族・すがたがマスターに無いため、進化後の値は反映していません。')
  }
  if (plan.missingEvolutionInfo) {
    notes.push('進化関係が未登録です。最終進化とは断定していません。')
  }
  const needsEvolutionChoice = preview ? !preview.target && (preview.kind === 'choice' || !!individual.species)
    : mode !== 'current' && plan.needsChoice && chosenId !== assumedPokemon?.id
  if (needsEvolutionChoice) {
    notes.push(preview?.reason ?? '進化先が分岐しています。仮定する姿を選んでください。')
  }
  if (evolved && assumedPokemon && assumedPokemon.mainSkill == null) {
    notes.push('進化後のメインスキルはマスターに未登録です。')
  }
  notes.push('SPと非公開の確率は推計していません。')

  const assumedSpecies = assumedPokemon?.species ?? individual.species
  const assumedForm = assumedPokemon ? assumedPokemon.form : individual.form
  const type = evolved ? (assumedPokemon?.type ?? individual.type) : individual.type
  const specialty = evolved || mode === 'rank' ? (assumedPokemon?.specialty ?? individual.specialty) : individual.specialty
  const mainSkill = evolved
    ? (assumedPokemon?.mainSkill ?? null)
    : individual.mainSkill

  if (evolved && individual.type && assumedPokemon && individual.type !== assumedPokemon.type) {
    notes.push(`タイプを${assumedPokemon.type}として見ています。`)
  }

  const ingredients = [0, 1, 2].map((slotIndex) =>
    evaluateIngredient(
      individual.ingredients[slotIndex] ?? { name: null, count: null },
      slotIndex as 0 | 1 | 2,
      assumedLevel,
      currentPokemon,
      assumedPokemon,
      evolved,
    ),
  ) as EvaluatedIndividual['ingredients']

  for (const ingredient of ingredients) {
    if (ingredient.correspondence === 'unknown' && ingredient.name) {
      notes.push(`食材${ingredient.slot}枠「${ingredient.name}」は進化後の対応が不明です。`)
    }
  }

  return {
    individualId: individual.id,
    nickname: individual.nickname,
    mode,
    currentLevel: individual.level,
    currentSpecies: individual.species,
    currentForm: individual.form,
    assumedLevel,
    assumedSpecies,
    assumedForm,
    assumedMasterId: assumedPokemon?.id ?? null,
    keptAboveTarget,
    nature: individual.nature,
    mintUsed: individual.mintUsed === true,
    type,
    specialty,
    mainSkill,
    // v3 はメインスキルLvを採点しない。未確定の進化回数から将来のLvを補わない。
    mainSkillLevel: evolved && !currentPokemon ? null : individual.mainSkillLevel,
    recordedMainSkill: individual.mainSkill,
    sp: individual.sp,
    ingredients,
    subskills: individual.subskills.map((slot) => ({ ...slot })),
    evolution: plan,
    needsEvolutionChoice,
    notes,
  }
}

export function evaluatePartyRoster(
  individuals: Individual[],
  settings: EvaluationSettings,
  catalog: MasterCatalog = publishedMasterCatalog,
): Map<string, EvaluatedIndividual> {
  return new Map(individuals.map((individual) => [individual.id, evaluatePartyMember(individual, settings, catalog)]))
}

export function evaluatedAsIndividual(
  original: Individual,
  evaluated: EvaluatedIndividual,
): Individual {
  return {
    ...original,
    species: evaluated.assumedSpecies,
    form: evaluated.assumedForm,
    level: evaluated.assumedLevel,
    type: evaluated.type,
    specialty: evaluated.specialty,
    nature: evaluated.nature,
    mintUsed: evaluated.mintUsed,
    mainSkill: evaluated.mainSkill,
    mainSkillLevel: evaluated.mainSkillLevel,
    sp: evaluated.sp,
    ingredients: evaluated.ingredients.map((slot) => {
      if (slot.unlocked === false) {
        return { name: null, count: null }
      }
      return { name: slot.name, count: slot.count }
    }) as Individual['ingredients'],
    subskills: evaluated.subskills,
  }
}

export function formatAssumedState(evaluated: EvaluatedIndividual, format: 'full' | 'compact' = 'full'): string {
  const species =
    evaluated.assumedSpecies || evaluated.assumedForm
      ? displaySpecies({
          species: evaluated.assumedSpecies,
          form: evaluated.assumedForm,
        } as Individual)
      : '種族未入力'
  const level = evaluated.assumedLevel == null ? 'Lv未入力' : `Lv${evaluated.assumedLevel}`
  if (evaluated.mode === 'rank') {
    return format === 'compact' ? `${species} / 現在${level}` : `評価する姿: ${species} / 現在${level}`
  }
  const modeLabel = evaluated.mode === 'trained' ? '育成後' : '現在'
  if (format === 'compact') return `${modeLabel} ${species} ${level}`
  return `${modeLabel}の仮定: ${species} / ${level}`
}

export function formatEvaluatedIngredients(evaluated: EvaluatedIndividual): string {
  const parts = evaluated.ingredients.flatMap((slot) => {
    if (slot.unlocked === false && evaluated.mode !== 'rank') {
      return [`${slot.slot}枠はLv${slot.unlockLevel}で解放`]
    }
    if (!slot.name && slot.count == null) {
      return []
    }
    const countLabel =
      slot.count != null ? `×${slot.count}` : slot.correspondence === 'unknown' ? '（個数不明）' : ''
    const unknown = slot.correspondence === 'unknown' ? '（対応不明）' : ''
    if (slot.name) {
      return [`${slot.name}${countLabel}${unknown}`]
    }
    return [`個数${slot.count}`]
  })
  return parts.length > 0 ? parts.join('、') : '食材未入力'
}

export function isEvaluatedSubskillUnlocked(
  evaluated: EvaluatedIndividual,
  slot: SubskillSlot,
): boolean {
  if (!slot.name || evaluated.assumedLevel == null) {
    return false
  }
  return evaluated.assumedLevel >= slot.unlockLevel
}

export function formatEvaluatedSubskills(evaluated: EvaluatedIndividual): string {
  const named = evaluated.subskills.filter((slot) => slot.name)
  if (named.length === 0) {
    return evaluated.assumedLevel == null ? '入力済みサブスキルなし（Lv未入力）' : '解放済みサブスキルなし'
  }
  if (evaluated.assumedLevel == null) {
    return `入力済みサブスキル（Lv未入力・解放不明）: ${named.map((slot) => slot.name).join('、')}`
  }
  const unlocked = named.filter((slot) => isEvaluatedSubskillUnlocked(evaluated, slot))
  const locked = named.filter((slot) => !isEvaluatedSubskillUnlocked(evaluated, slot))
  const unlockedLabel =
    unlocked.length > 0 ? `解放済み: ${unlocked.map((slot) => slot.name).join('、')}` : '解放済みサブスキルなし'
  if (locked.length === 0) {
    return unlockedLabel
  }
  return `${unlockedLabel} / 未解放: ${locked
    .map((slot) => `${slot.name}（Lv${slot.unlockLevel}）`)
    .join('、')}`
}

export function evaluatedCandidateSummary(evaluated: EvaluatedIndividual): string {
  return `${formatAssumedState(evaluated)} / ${formatEvaluatedIngredients(evaluated)} / ${formatEvaluatedSubskills(evaluated)}`
}

export function sameSpeciesKey(individual: Individual): string {
  return `${individual.species ?? ''}\u0000${individual.form ?? ''}`
}
