export type MainSkillObservation = {
  species: string
  form: string | null
  mainSkill: string
  checkedOn: string
}

export type MasterPokemonSkill = {
  id?: string
  species: string
  form: string | null
  mainSkill: string | null
}

export type MasterSkillDocument = {
  pokemon: MasterPokemonSkill[]
}

export type SkillTarget = {
  species: string
  form: string | null
  label: string
}

export type SkillMismatch = SkillTarget & {
  masterSkill: string
  observationSkill: string
}

export type MainSkillReconciliation = {
  matched: SkillTarget[]
  masterOnly: SkillTarget[]
  missing: SkillTarget[]
  pending: SkillTarget[]
  mismatch: SkillMismatch[]
  unapplied: SkillTarget[]
}

export type IntegrityIssue = {
  kind: 'unapplied' | 'mismatch'
  label: string
  message: string
}

export function speciesFormKey(species: string, form: string | null): string {
  return `${species}\0${String(form)}`
}

export function skillTargetLabel(species: string, form: string | null): string {
  return form ? `${species}（${form}）` : species
}

function target(species: string, form: string | null): SkillTarget {
  return { species, form, label: skillTargetLabel(species, form) }
}

export function reconcileMainSkills(
  master: MasterSkillDocument,
  observations: readonly MainSkillObservation[],
): MainSkillReconciliation {
  const observationByKey = new Map(
    observations.map((row) => [speciesFormKey(row.species, row.form), row]),
  )
  const masterKeys = new Set(master.pokemon.map((row) => speciesFormKey(row.species, row.form)))

  const matched: SkillTarget[] = []
  const masterOnly: SkillTarget[] = []
  const missing: SkillTarget[] = []
  const mismatch: SkillMismatch[] = []
  const unapplied: SkillTarget[] = []
  for (const pokemon of master.pokemon) {
    const item = target(pokemon.species, pokemon.form)
    const observation = observationByKey.get(speciesFormKey(pokemon.species, pokemon.form))
    if (!observation) {
      if (pokemon.mainSkill == null) missing.push(item)
      else masterOnly.push(item)
    } else if (pokemon.mainSkill == null) {
      unapplied.push(item)
    } else if (pokemon.mainSkill !== observation.mainSkill) {
      mismatch.push({ ...item, masterSkill: pokemon.mainSkill, observationSkill: observation.mainSkill })
    } else {
      matched.push(item)
    }
  }

  const pending = observations
    .filter((row) => !masterKeys.has(speciesFormKey(row.species, row.form)))
    .map((row) => target(row.species, row.form))

  return { matched, masterOnly, missing, pending, mismatch, unapplied }
}

export function mainSkillIntegrityIssues(report: MainSkillReconciliation): IntegrityIssue[] {
  return [
    ...report.unapplied.map((item) => ({
      kind: 'unapplied' as const,
      label: item.label,
      message: `${item.label}は登録済みなのに目視記録が未反映です`,
    })),
    ...report.mismatch.map((item) => ({
      kind: 'mismatch' as const,
      label: item.label,
      message: `${item.label}のスキル名が矛盾しています: ${item.masterSkill} / ${item.observationSkill}`,
    })),
  ]
}

export function formatMainSkillReconciliation(report: MainSkillReconciliation): string {
  const lines = [
    `観測と一致: ${report.matched.length}件 ${report.matched.map((item) => item.label).join('、') || 'なし'}`,
    `マスターのみ: ${report.masterOnly.length}件 ${report.masterOnly.map((item) => item.label).join('、') || 'なし'}`,
    `スキル未登録: ${report.missing.length}件 ${report.missing.map((item) => item.label).join('、') || 'なし'}`,
    `対応する種族・すがたなし: ${report.pending.length}件 ${report.pending.map((item) => item.label).join('、') || 'なし'}`,
    `不一致: ${report.mismatch.length}件 ${
      report.mismatch
        .map((item) => `${item.label}（マスター:${item.masterSkill} / 記録:${item.observationSkill}）`)
        .join('、') || 'なし'
    }`,
    `未反映: ${report.unapplied.length}件 ${report.unapplied.map((item) => item.label).join('、') || 'なし'}`,
  ]
  return lines.join('\n')
}

export function applyMainSkillObservations<T extends MasterSkillDocument>(
  master: T,
  observations: readonly MainSkillObservation[],
): T {
  const next = structuredClone(master)
  const byKey = new Map(next.pokemon.map((row) => [speciesFormKey(row.species, row.form), row]))

  for (const observation of observations) {
    const row = byKey.get(speciesFormKey(observation.species, observation.form))
    if (!row) {
      continue
    }
    if (row.mainSkill && row.mainSkill !== observation.mainSkill) {
      throw new Error(`${skillTargetLabel(row.species, row.form)}のメインスキルが目視記録と異なります`)
    }
    row.mainSkill = observation.mainSkill
  }
  return next
}

export function masterMainSkill(
  master: MasterSkillDocument,
  species: string,
  form: string | null,
): string | null {
  const matches = master.pokemon.filter((row) => row.species === species && row.form === form)
  if (matches.length !== 1) {
    return null
  }
  return matches[0].mainSkill
}

export function formsForSpecies(master: MasterSkillDocument, species: string): Array<string | null> {
  return master.pokemon.filter((row) => row.species === species).map((row) => row.form)
}
