import {
  findMasterPokemon,
  publishedMasterCatalog,
  type MasterCatalog,
} from '../data/masterCatalog.ts'
import {
  evaluateIndividual,
  formatAssumedState,
  formatEvaluatedIngredients,
  isEvaluatedSubskillUnlocked,
  planEvolution,
  type EvaluatedIndividual,
  type EvolutionOption,
} from './evaluation.ts'
import type { EvaluationSettings } from './evaluationSettings.ts'
import { displayName, displaySpecies, shortId } from './individual.ts'
import { rankIndividual, type RankedIndividual } from './rankEvaluation.ts'
import { RANK_ROLE_LABELS, type RankRoleMode } from './rankTable.ts'
import type { Individual } from './types.ts'

export type CompareSortKey = 'rank' | 'name' | 'recordedLevel'

export type CompareIdentity = {
  individualId: string
  label: string
  recordedSpeciesLabel: string
  recordedLevel: number | null
  recordedLevelLabel: string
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
  sharedEvolutionChoices: EvolutionOption[]
  needsSharedEvolutionChoice: boolean
  cannotShareEvolution: boolean
  aligned: ComparedIndividual[]
  pending: ComparedIndividual[]
  unaligned: ComparedIndividual[]
  differingFieldKeys: string[]
}

const RANK_ORDER: Record<RankedIndividual['rank'], number> = {
  S: 0,
  A: 1,
  B: 2,
  C: 3,
  pending: 4,
}

export function compareIdentity(individual: Individual): CompareIdentity {
  const recordedLevelLabel =
    individual.level != null ? `記録Lv${individual.level}` : '記録Lv未入力'
  return {
    individualId: individual.id,
    recordedSpeciesLabel: displaySpecies(individual),
    recordedLevel: individual.level,
    recordedLevelLabel,
    label: `${displayName(individual)} / ${displaySpecies(individual)} / ${recordedLevelLabel} / ID:${shortId(individual.id)}`,
  }
}

export function sameSpeciesCandidates(origin: Individual, roster: Individual[]): Individual[] {
  if (!origin.species) {
    return roster.filter((individual) => individual.id === origin.id)
  }
  return roster.filter((individual) => individual.species === origin.species)
}

function optionLabel(option: EvolutionOption): string {
  return option.label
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
  const planned = defaultSharedEvolutionId(individuals, catalog)
  if (planned) {
    return planned
  }
  if (settings.mode !== 'trained' || individuals.length === 0) {
    return null
  }
  const choices = sharedEvolutionChoices(individuals, catalog)
  if (choices.length === 0) {
    return null
  }
  const choiceIds = new Set(choices.map((choice) => choice.id))
  const savedIds = [
    ...new Set(
      individuals
        .map((individual) => settings.evolutionByIndividualId[individual.id])
        .filter((id): id is string => Boolean(id) && choiceIds.has(id)),
    ),
  ]
  if (savedIds.length !== 1) {
    return null
  }
  const saved = savedIds[0]!
  const conflicting = individuals.some((individual) => {
    const chosen = settings.evolutionByIndividualId[individual.id]
    return Boolean(chosen) && chosen !== saved
  })
  return conflicting ? null : saved
}

export function settingsForSharedCompare(
  individual: Individual,
  settings: EvaluationSettings,
  sharedEvolutionId: string | null,
  catalog: MasterCatalog = publishedMasterCatalog,
): EvaluationSettings {
  if (settings.mode === 'current') {
    return settings
  }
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
  settings: EvaluationSettings,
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

  if (settings.mode === 'trained') {
    if (sharedEvolutionId) {
      const plan = planEvolution(individual, catalog)
      const shared = plan.options.find((option) => option.id === sharedEvolutionId)
      if (!shared) {
        const wanted =
          catalog.pokemonById.get(sharedEvolutionId)?.species ?? sharedEvolutionId
        reasons.push(`共通の進化先「${wanted}」へは進めないため、同条件の順位に入れていません。`)
      } else if (evaluated.assumedMasterId !== sharedEvolutionId) {
        reasons.push(
          `仮定する姿が${evaluated.assumedSpecies ?? '未確定'}で、共通の進化先「${optionLabel(shared)}」と違います。`,
        )
      }
    } else if (planEvolution(individual, catalog).needsChoice) {
      // 分岐未選択は判定保留として扱い、条件不一致にはしない。
    } else if (
      evaluated.assumedSpecies !== origin.species &&
      evaluated.evolution.uniqueFinalId == null &&
      evaluated.evolution.missingEvolutionInfo
    ) {
      reasons.push('進化関係が未登録で、共通の進化先を確定できません。')
    }

    if (evaluated.keptAboveTarget) {
      reasons.push(
        `現在Lv${individual.level}が目標Lv${settings.targetLevel}を超えているため、目標Lvに揃えられません。`,
      )
    } else if (
      individual.level != null &&
      evaluated.assumedLevel != null &&
      evaluated.assumedLevel !== settings.targetLevel
    ) {
      reasons.push(
        `仮定Lv${evaluated.assumedLevel}が共通の目標Lv${settings.targetLevel}と違います。`,
      )
    }
  } else {
    const currentIds = selected.map(
      (item) => findMasterPokemon(catalog, item.species, item.form)?.id ?? null,
    )
    const currentAligned = currentIds.every((id) => id === currentIds[0])
    if (!currentAligned) {
      const originSelected = selected.some((item) => item.id === origin.id)
      const reference = formReference(origin, selected)
      const referenceMaster = findMasterPokemon(catalog, reference.species, reference.form)
      const currentMaster = findMasterPokemon(catalog, individual.species, individual.form)
      if ((referenceMaster?.id ?? null) !== (currentMaster?.id ?? null)) {
        reasons.push(
          originSelected
            ? `現在の姿が${displaySpecies(individual)}で、比較の起点${displaySpecies(origin)}と違います。`
            : `現在の姿が${displaySpecies(individual)}で、選んだ個体の姿と揃っていません。`,
        )
      }
    }
  }

  return reasons
}

function formatIngredientSequence(evaluated: EvaluatedIndividual): string {
  return formatEvaluatedIngredients(evaluated)
}

function formatUnlockedSubskills(evaluated: EvaluatedIndividual): string {
  if (evaluated.assumedLevel == null) {
    const named = evaluated.subskills.filter((slot) => slot.name)
    return named.length > 0
      ? `Lv未入力のため解放不明: ${named.map((slot) => slot.name).join('、')}`
      : '入力済みサブスキルなし（Lv未入力）'
  }
  const unlocked = evaluated.subskills.filter((slot) => isEvaluatedSubskillUnlocked(evaluated, slot))
  return unlocked.length > 0 ? unlocked.map((slot) => slot.name).join('、') : '解放済みサブスキルなし'
}

function formatFutureSubskills(evaluated: EvaluatedIndividual): string {
  if (evaluated.assumedLevel == null) {
    return 'Lv未入力のため将来の解放は不明'
  }
  const locked = evaluated.subskills.filter(
    (slot) => slot.name && evaluated.assumedLevel != null && evaluated.assumedLevel < slot.unlockLevel,
  )
  if (locked.length === 0) {
    return '将来解放のサブスキルなし'
  }
  return locked.map((slot) => `${slot.name}（Lv${slot.unlockLevel}）`).join('、')
}

function formatReasons(ranked: RankedIndividual): string {
  return ranked.reasons.map((reason) => reason.text).join(' / ')
}

export function compareFields(ranked: RankedIndividual): CompareField[] {
  const evaluated = ranked.evaluated
  return [
    { key: 'rank', label: 'ランク', value: ranked.rankLabel },
    { key: 'score', label: '合計点', value: ranked.score == null ? '判定保留' : String(ranked.score) },
    { key: 'reasons', label: '判定理由', value: formatReasons(ranked) },
    { key: 'assumed', label: '仮定した姿とLv', value: formatAssumedState(evaluated) },
    { key: 'ingredients', label: '食材配列と個数', value: formatIngredientSequence(evaluated) },
    { key: 'nature', label: '性格', value: evaluated.nature ?? '未確認' },
    { key: 'unlockedSubskills', label: '解放済みサブスキル', value: formatUnlockedSubskills(evaluated) },
    { key: 'futureSubskills', label: '将来のサブスキル', value: formatFutureSubskills(evaluated) },
    { key: 'team', label: 'チームへの貢献', value: ranked.helpingBonusNote },
    {
      key: 'unconfirmed',
      label: '未確認',
      value: ranked.unconfirmed.length > 0 ? ranked.unconfirmed.join('、') : 'なし',
    },
    {
      key: 'mainSkill',
      label: 'メインスキル',
      value: ranked.mainSkill.display ?? '未確認',
    },
  ]
}

function assignPlaces(entries: ComparedIndividual[]): ComparedIndividual[] {
  const ranked = entries
    .filter((entry) => entry.ranked.rank !== 'pending')
    .sort((left, right) => {
      const scoreDiff = (right.ranked.score ?? Number.NEGATIVE_INFINITY) - (left.ranked.score ?? Number.NEGATIVE_INFINITY)
      if (scoreDiff !== 0) {
        return scoreDiff
      }
      return RANK_ORDER[left.ranked.rank] - RANK_ORDER[right.ranked.rank]
    })

  let place = 1
  return ranked.map((entry, index) => {
    if (index > 0) {
      const previous = ranked[index - 1]!
      const tied =
        previous.ranked.score === entry.ranked.score && previous.ranked.rank === entry.ranked.rank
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
  sharedEvolutionId: string | null = defaultSharedEvolutionId(selected),
  catalog: MasterCatalog = publishedMasterCatalog,
): SameSpeciesCompareResult {
  const choices = sharedEvolutionChoices(selected, catalog)
  const cannotShareEvolution = selected.length > 1 && choices.length === 0
  const needsSharedEvolutionChoice =
    settings.mode === 'trained' &&
    !cannotShareEvolution &&
    sharedEvolutionId == null &&
    selected.some((individual) => planEvolution(individual, catalog).needsChoice)

  const compared = selected.map((individual) => {
    const localSettings = settingsForSharedCompare(individual, settings, sharedEvolutionId, catalog)
    const ranked = rankIndividual(individual, localSettings)
    const evaluated = ranked.evaluated
    const reasons = mismatchReasons(
      individual,
      origin,
      selected,
      evaluated,
      settings,
      sharedEvolutionId,
      catalog,
    )
    if (cannotShareEvolution && selected.length > 1) {
      reasons.push('選んだ個体で共通の進化先を揃えられないため、同条件の順位に入れていません。')
    }
    const aligned = reasons.length === 0
    return {
      identity: compareIdentity(individual),
      ranked,
      aligned,
      mismatchReasons: reasons,
      place: null,
      fields: compareFields(ranked),
    } satisfies ComparedIndividual
  })

  const alignedEntries = compared.filter((entry) => entry.aligned)
  const placed = assignPlaces(alignedEntries)
  const placedById = new Map(placed.map((entry) => [entry.identity.individualId, entry]))
  const aligned = alignedEntries
    .map((entry) => placedById.get(entry.identity.individualId) ?? entry)
    .sort((left, right) => (left.place ?? 0) - (right.place ?? 0))
  const pending = aligned.filter((entry) => entry.ranked.rank === 'pending')
  const rankedAligned = aligned.filter((entry) => entry.ranked.rank !== 'pending')
  const unaligned = compared.filter((entry) => !entry.aligned)

  const sharedPokemon = sharedEvolutionId ? catalog.pokemonById.get(sharedEvolutionId) : undefined

  return {
    originId: origin.id,
    species: origin.species,
    sharedEvolutionId,
    sharedEvolutionLabel: sharedPokemon
      ? sharedPokemon.form
        ? `${sharedPokemon.species}（${sharedPokemon.form}）`
        : sharedPokemon.species
      : null,
    sharedEvolutionChoices: choices,
    needsSharedEvolutionChoice,
    cannotShareEvolution,
    aligned: rankedAligned,
    pending,
    unaligned,
    differingFieldKeys: differingFieldKeys([...rankedAligned, ...pending, ...unaligned]),
  }
}

export function ranksMatchSingleEvaluation(
  individual: Individual,
  settings: EvaluationSettings,
  sharedEvolutionId: string | null,
): boolean {
  const comparedSettings = settingsForSharedCompare(individual, settings, sharedEvolutionId)
  const compared = rankIndividual(individual, comparedSettings)
  const single = rankIndividual(individual, comparedSettings)
  return (
    compared.rank === single.rank &&
    compared.score === single.score &&
    compared.rankLabel === single.rankLabel &&
    compared.reasons.map((reason) => reason.text).join('\n') ===
      single.reasons.map((reason) => reason.text).join('\n')
  )
}

export function roleLabelForCompare(role: RankRoleMode): string {
  if (role === 'auto') {
    return '得意に合わせる'
  }
  return RANK_ROLE_LABELS[role]
}

export function evaluateForCompare(
  individual: Individual,
  settings: EvaluationSettings,
  sharedEvolutionId: string | null,
): EvaluatedIndividual {
  return evaluateIndividual(
    individual,
    settingsForSharedCompare(individual, settings, sharedEvolutionId),
  )
}
