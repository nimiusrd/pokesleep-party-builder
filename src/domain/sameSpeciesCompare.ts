import {
  publishedMasterCatalog,
  type MasterCatalog,
} from '../data/masterCatalog.ts'
import {
  evaluateIndividual,
  formatAssumedState,
  formatEvaluatedIngredients,
  planEvolution,
  type EvaluatedIndividual,
  type EvolutionOption,
} from './evaluation.ts'
import type { EvaluationSettings } from './evaluationSettings.ts'
import { displayName, displaySpecies, shortId } from './individual.ts'
import { compareRanked, rankEvaluated, type RankedIndividual } from './rankEvaluation.ts'
import { savedIngredientPattern } from './speciesTraits.ts'
import { resolveTrainingTargets } from './trainingTargets.ts'
import type { Individual } from './types.ts'

export type CompareSortKey = 'rank' | 'name' | 'recordedLevel'

export type CompareIdentity = {
  individualId: string
  label: string
  recordedSpeciesLabel: string
  recordedLevel: number | null
  recordedLevelLabel: string
  ingredientPattern: string | null
}

export type CompareField = {
  key: string
  label: string
  value: string
}

export type ComparedIndividual = {
  identity: CompareIdentity
  ranked: RankedIndividual
  aligned: boolean
  mismatchReasons: string[]
  place: number | null
  fields: CompareField[]
}

export type SameSpeciesCompareResult = {
  originId: string
  species: string | null
  sharedEvolutionId: string | null
  sharedEvolutionLabel: string | null
  sharedIngredient: string | null
  ingredientReference: string | null
  sharedEvolutionChoices: EvolutionOption[]
  needsSharedEvolutionChoice: boolean
  cannotShareEvolution: boolean
  aligned: ComparedIndividual[]
  pending: ComparedIndividual[]
  unaligned: ComparedIndividual[]
  differingFieldKeys: string[]
}

export function compareIdentity(individual: Individual): CompareIdentity {
  const recordedLevelLabel =
    individual.level != null ? `記録Lv${individual.level}` : '記録Lv未入力'
  return {
    individualId: individual.id,
    recordedSpeciesLabel: displaySpecies(individual),
    recordedLevel: individual.level,
    recordedLevelLabel,
    ingredientPattern: savedIngredientPattern(individual),
    label: `${displayName(individual)} / ${displaySpecies(individual)} / ${recordedLevelLabel}` +
      (individual.id ? ` / ID:${shortId(individual.id)}` : ''),
  }
}

export function sameSpeciesCandidates(origin: Individual, roster: Individual[]): Individual[] {
  if (!origin.species) {
    return roster.filter((individual) => individual.id === origin.id)
  }
  return roster.filter((individual) => individual.species === origin.species)
}

function uniqueOptions(options: EvolutionOption[]): EvolutionOption[] {
  const seen = new Set<string>()
  const unique: EvolutionOption[] = []
  for (const option of options) {
    if (seen.has(option.id)) {
      continue
    }
    seen.add(option.id)
    unique.push(option)
  }
  return unique.sort((left, right) => left.id.localeCompare(right.id))
}

export function sharedEvolutionChoices(
  individuals: Individual[],
  catalog: MasterCatalog = publishedMasterCatalog,
): EvolutionOption[] {
  if (individuals.length === 0) {
    return []
  }
  const optionSets = individuals.map((individual) => {
    const plan = planEvolution(individual, catalog)
    return new Map(plan.options.map((option) => [option.id, option]))
  })
  const [first, ...rest] = optionSets
  if (!first) {
    return []
  }
  const shared: EvolutionOption[] = []
  for (const [id, option] of first) {
    if (rest.every((set) => set.has(id))) {
      shared.push(option)
    }
  }
  return uniqueOptions(shared)
}

export function defaultSharedEvolutionId(
  individuals: Individual[],
  catalog: MasterCatalog = publishedMasterCatalog,
): string | null {
  const choices = sharedEvolutionChoices(individuals, catalog)
  if (choices.length === 0) {
    return null
  }
  const finals = new Set(
    individuals
      .map((individual) => planEvolution(individual, catalog).uniqueFinalId)
      .filter((id): id is string => Boolean(id)),
  )
  if (finals.size === 1) {
    const only = [...finals][0]!
    if (choices.some((choice) => choice.id === only)) {
      return only
    }
  }
  if (choices.length === 1) {
    return choices[0]!.id
  }
  return null
}

export function initialSharedEvolutionId(
  individuals: Individual[],
  settings: EvaluationSettings,
  catalog: MasterCatalog = publishedMasterCatalog,
): string | null {
  const saved = new Set(
    individuals.map(({ id }) => settings.evolutionByIndividualId[id]).filter(Boolean),
  )
  if (saved.size === 1) {
    const [chosen] = saved
    if (sharedEvolutionChoices(individuals, catalog).some((option) => option.id === chosen)) {
      return chosen
    }
  }
  return defaultSharedEvolutionId(individuals, catalog)
}

export function settingsForSharedCompare(
  individual: Individual,
  settings: EvaluationSettings,
  sharedEvolutionId: string | null,
  catalog: MasterCatalog = publishedMasterCatalog,
): EvaluationSettings {
  if (!sharedEvolutionId) {
    const evolutionByIndividualId = { ...settings.evolutionByIndividualId }
    delete evolutionByIndividualId[individual.id]
    return { ...settings, evolutionByIndividualId }
  }
  const plan = planEvolution(individual, catalog)
  if (!plan.options.some((option) => option.id === sharedEvolutionId)) {
    return settings
  }
  return {
    ...settings,
    evolutionByIndividualId: {
      ...settings.evolutionByIndividualId,
      [individual.id]: sharedEvolutionId,
    },
  }
}

function formLabel(individual: Individual): string {
  return individual.form ? `${individual.species ?? '種族未入力'}（${individual.form}）` : (individual.species ?? '種族未入力')
}

function formKey(individual: Individual): string | null {
  return individual.form ?? null
}

function selectedFormsMatch(selected: Individual[]): boolean {
  if (selected.length === 0) {
    return true
  }
  const first = formKey(selected[0]!)
  return selected.every((individual) => formKey(individual) === first)
}

function formReference(origin: Individual, selected: Individual[]): Individual {
  if (selected.some((individual) => individual.id === origin.id)) {
    return origin
  }
  return selected[0] ?? origin
}

function mismatchReasons(
  individual: Individual,
  origin: Individual,
  selected: Individual[],
  evaluated: EvaluatedIndividual,
  sharedEvolutionId: string | null,
  catalog: MasterCatalog,
): string[] {
  const reasons: string[] = []
  if (!selectedFormsMatch(selected)) {
    const originSelected = selected.some((item) => item.id === origin.id)
    const reference = formReference(origin, selected)
    if (formKey(individual) !== formKey(reference)) {
      reasons.push(
        originSelected
          ? `すがたが${formLabel(individual)}で、比較の起点${formLabel(origin)}と違います。`
          : `すがたが${formLabel(individual)}で、選んだ個体のすがたと揃っていません。`,
      )
    }
  }

  if (sharedEvolutionId && evaluated.assumedMasterId !== sharedEvolutionId) {
    const wanted = catalog.pokemonById.get(sharedEvolutionId)?.species ?? sharedEvolutionId
    reasons.push(`共通の進化先「${wanted}」へは進めないため、同条件の順位に入れていません。`)
  }

  return reasons
}

function formatUnlockedSubskills(evaluated: EvaluatedIndividual): string {
  if (evaluated.assumedLevel == null) {
    const named = evaluated.subskills.filter((slot) => slot.name)
    return named.length > 0
      ? `Lv未入力のため解放不明: ${named.map((slot) => slot.name).join('、')}`
      : '入力済みサブスキルなし（Lv未入力）'
  }
  const level = evaluated.assumedLevel
  const unlocked = evaluated.subskills.filter((slot) => slot.unlockLevel <= level)
  return unlocked.length > 0
    ? unlocked.map((slot) => slot.name ?? `Lv${slot.unlockLevel}未確認`).join('、')
    : '解放済みサブスキルなし'
}

function formatFutureSubskills(evaluated: EvaluatedIndividual): string {
  if (evaluated.assumedLevel == null) {
    return 'Lv未入力のため将来の解放は不明'
  }
  const level = evaluated.assumedLevel
  const locked = evaluated.subskills.filter((slot) => level < slot.unlockLevel)
  if (locked.length === 0) {
    return '将来解放のサブスキルなし'
  }
  return locked.map((slot) => `${slot.name ?? '未確認'}（Lv${slot.unlockLevel}）`).join('、')
}

export function compareFields(ranked: RankedIndividual): CompareField[] {
  const evaluated = ranked.evaluated
  return [
    { key: 'assumed', label: '評価する姿と現在Lv', value: formatAssumedState(evaluated) },
    { key: 'ingredients', label: '食材配列と個数', value: formatEvaluatedIngredients(evaluated) },
    {
      key: 'mainSkill',
      label: 'メインスキル',
      value: ranked.mainSkill.display ?? '未確認',
    },
    { key: 'unlockedSubskills', label: '解放済みサブスキル', value: formatUnlockedSubskills(evaluated) },
    { key: 'futureSubskills', label: '将来のサブスキル', value: formatFutureSubskills(evaluated) },
    { key: 'nature', label: '性格', value: (evaluated.nature ?? '未確認') + (evaluated.mintUsed ? '（ミント使用済み）' : '') },
    { key: 'team', label: '現在のおてつだいボーナス', value: ranked.helpingBonusNote },
    {
      key: 'unconfirmed',
      label: '未確認',
      value: ranked.unconfirmed.length > 0 ? ranked.unconfirmed.join('、') : 'なし',
    },
  ]
}

function assignPlaces(entries: ComparedIndividual[]): ComparedIndividual[] {
  const ranked = entries
    .filter((entry) => entry.ranked.rank !== 'pending')
    .sort((left, right) => compareRanked(left.ranked, right.ranked))

  let place = 1
  return ranked.map((entry, index) => {
    if (index > 0) {
      const previous = ranked[index - 1]!
      const tied = compareRanked(previous.ranked, entry.ranked) === 0
      place = tied ? place : index + 1
    }
    return { ...entry, place }
  })
}

export function sortCompared(
  entries: ComparedIndividual[],
  sortKey: CompareSortKey,
): ComparedIndividual[] {
  const copy = [...entries]
  copy.sort((left, right) => {
    if (sortKey === 'name') {
      return left.identity.label.localeCompare(right.identity.label, 'ja')
    }
    if (sortKey === 'recordedLevel') {
      const leftMissing = left.identity.recordedLevel == null
      const rightMissing = right.identity.recordedLevel == null
      if (leftMissing !== rightMissing) {
        return leftMissing ? 1 : -1
      }
      if (!leftMissing && !rightMissing && left.identity.recordedLevel !== right.identity.recordedLevel) {
        return (left.identity.recordedLevel ?? 0) - (right.identity.recordedLevel ?? 0)
      }
      return left.identity.label.localeCompare(right.identity.label, 'ja')
    }
    const leftPlace = left.place ?? Number.POSITIVE_INFINITY
    const rightPlace = right.place ?? Number.POSITIVE_INFINITY
    if (leftPlace !== rightPlace) {
      return leftPlace - rightPlace
    }
    return left.identity.label.localeCompare(right.identity.label, 'ja')
  })
  return copy
}

export function differingFieldKeys(entries: ComparedIndividual[]): string[] {
  if (entries.length < 2) {
    return []
  }
  const keys = entries[0]?.fields.map((field) => field.key) ?? []
  return keys.filter((key) => {
    const values = new Set(
      entries.map((entry) => entry.fields.find((field) => field.key === key)?.value ?? ''),
    )
    return values.size > 1
  })
}

export function compareSameSpecies(
  origin: Individual,
  selected: Individual[],
  settings: EvaluationSettings,
  sharedEvolutionId: string | null = initialSharedEvolutionId(selected, settings),
  catalog: MasterCatalog = publishedMasterCatalog,
): SameSpeciesCompareResult {
  const choices = sharedEvolutionChoices(selected, catalog)
  const cannotShareEvolution = selected.length > 1 && choices.length === 0
  const needsSharedEvolutionChoice =
    !cannotShareEvolution &&
    sharedEvolutionId == null &&
    selected.some((individual) => planEvolution(individual, catalog).needsChoice)

  const candidates = selected.map((individual) => {
    const localSettings = settingsForSharedCompare(individual, settings, sharedEvolutionId, catalog)
    const evaluated = evaluateIndividual(individual, localSettings, catalog)
    const ranked = rankEvaluated(evaluated, settings)
    const reasons = mismatchReasons(
      individual,
      origin,
      selected,
      evaluated,
      sharedEvolutionId,
      catalog,
    )
    if (cannotShareEvolution && selected.length > 1) {
      reasons.push('選んだ個体で共通の進化先を揃えられないため、同条件の順位に入れていません。')
    }
    return { individual, ranked, reasons }
  })

  const sharedPokemon = sharedEvolutionId ? catalog.pokemonById.get(sharedEvolutionId) : undefined
  return {
    originId: origin.id,
    species: origin.species,
    sharedEvolutionId,
    sharedEvolutionLabel: sharedPokemon ? displaySpecies(sharedPokemon) : null,
    sharedEvolutionChoices: choices,
    needsSharedEvolutionChoice,
    cannotShareEvolution,
    ...compareRankings(origin, candidates, settings),
  }
}

// 取込中の起点は現在種族を仮定し直さず、確認画面と同じ評価結果を使う。
export function compareTrainingPreview(
  origin: Individual,
  ranked: RankedIndividual,
  roster: Individual[],
  settings: EvaluationSettings,
) {
  const target = ranked.evaluated.assumedMasterId
  if (!target || ranked.needsEvolutionChoice) return null
  const candidates = [{ individual: origin, ranked, reasons: [] as string[] }]
  for (const individual of roster) {
    if (individual.id === origin.id) continue
    const id = planEvolution(individual).currentMasterId
    if (!id || resolveTrainingTargets([id], target).target?.id !== target) continue
    const local = settingsForSharedCompare(individual, settings, target)
    candidates.push({ individual, ranked: rankEvaluated(evaluateIndividual(individual, local), settings), reasons: [] })
  }
  return compareRankings(origin, candidates, settings)
}

function compareRankings(
  origin: Individual,
  candidates: { individual: Individual; ranked: RankedIndividual; reasons: string[] }[],
  settings: EvaluationSettings,
) {
  // 共通の目的食材は並べ替えで変えない。起点を外した場合は選択中の候補を使う。
  const eligible = candidates.filter(({ reasons }) => reasons.length === 0)
  const reference = eligible.find(({ individual, ranked }) => individual.id === origin.id && ranked.role)
    ?? eligible.find(({ ranked }) => ranked.role)
  const ingredientCandidates = (eligible.length ? eligible : candidates)
    .filter(({ ranked }) => ranked.targetIngredient)
  const source = ingredientCandidates.find(({ individual }) => individual.id === origin.id)
    ?? ingredientCandidates[0]
  const sharedIngredient = source?.ranked.targetIngredient ?? null
  const autoTarget = sharedIngredient && !settings.targetIngredient
    ? sharedIngredient
    : undefined

  const compared = candidates.map(({ individual, ranked: original, reasons }) => {
    if (reference?.ranked.role && original.role && reference.ranked.role !== original.role) {
      reasons.push('得意から決まる役割が異なるため、同条件の順位に入れていません。')
    }
    const ranked = autoTarget && original.role === 'ingredient'
      ? { ...original, targetIngredient: autoTarget, targetIngredientAssumed: true }
      : original
    return {
      identity: compareIdentity(individual),
      ranked,
      aligned: reasons.length === 0,
      mismatchReasons: reasons,
      place: null,
      fields: compareFields(ranked),
    } satisfies ComparedIndividual
  })

  const alignedEntries = compared.filter((entry) => entry.aligned)
  const rankedAligned = assignPlaces(alignedEntries)
  const pending = alignedEntries.filter((entry) => entry.ranked.rank === 'pending')
  const unaligned = compared.filter((entry) => !entry.aligned)

  return {
    sharedIngredient,
    ingredientReference: autoTarget ? displayName(source.individual) : null,
    aligned: rankedAligned,
    pending,
    unaligned,
    differingFieldKeys: differingFieldKeys([...rankedAligned, ...pending, ...unaligned]),
  }
}
