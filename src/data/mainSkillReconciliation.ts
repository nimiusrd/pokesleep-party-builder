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
  verifiedBy?: {
    mainSkill?: string[]
  }
}

export type MasterSkillDocument = {
  verification?: {
    sources?: Record<string, { kind?: string; checkedOn?: string; description?: string }>
  }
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
  confirmed: SkillTarget[]
  unverified: SkillTarget[]
  pending: SkillTarget[]
  mismatch: SkillMismatch[]
  unapplied: SkillTarget[]
  danglingSources: SkillTarget[]
  nullWithEvidence: SkillTarget[]
}

export type IntegrityIssue = {
  kind: 'unapplied' | 'mismatch' | 'dangling-source' | 'null-with-evidence'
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

function sourceMap(master: MasterSkillDocument): Record<string, { kind?: string }> {
  return master.verification?.sources ?? {}
}

export function observationSourceId(checkedOn: string): string {
  return `screen-${checkedOn}`
}

export function hasResolvableInGameSkillEvidence(
  pokemon: MasterPokemonSkill,
  sources: Record<string, { kind?: string }>,
): boolean {
  const refs = pokemon.verifiedBy?.mainSkill ?? []
  if (refs.length === 0) {
    return false
  }
  return refs.every((ref) => sources[ref]?.kind === 'in_game')
}

export function reconcileMainSkills(
  master: MasterSkillDocument,
  observations: readonly MainSkillObservation[],
): MainSkillReconciliation {
  const sources = sourceMap(master)
  const observationByKey = new Map(
    observations.map((row) => [speciesFormKey(row.species, row.form), row]),
  )
  const masterKeys = new Set(master.pokemon.map((row) => speciesFormKey(row.species, row.form)))

  const confirmed: SkillTarget[] = []
  const unverified: SkillTarget[] = []
  const mismatch: SkillMismatch[] = []
  const unapplied: SkillTarget[] = []
  const danglingSources: SkillTarget[] = []
  const nullWithEvidence: SkillTarget[] = []

  for (const pokemon of master.pokemon) {
    const item = target(pokemon.species, pokemon.form)
    const observation = observationByKey.get(speciesFormKey(pokemon.species, pokemon.form))
    const refs = pokemon.verifiedBy?.mainSkill ?? []
    const dangling = refs.some((ref) => sources[ref] == null)
    if (dangling) {
      danglingSources.push(item)
    }
    if (pokemon.mainSkill == null && refs.length > 0) {
      nullWithEvidence.push(item)
    }

    if (observation) {
      if (pokemon.mainSkill == null) {
        unapplied.push(item)
        continue
      }
      if (pokemon.mainSkill !== observation.mainSkill) {
        mismatch.push({
          ...item,
          masterSkill: pokemon.mainSkill,
          observationSkill: observation.mainSkill,
        })
        continue
      }
      if (hasResolvableInGameSkillEvidence(pokemon, sources) && !dangling) {
        confirmed.push(item)
      } else {
        unverified.push(item)
      }
      continue
    }

    if (pokemon.mainSkill == null) {
      unverified.push(item)
      continue
    }

    if (hasResolvableInGameSkillEvidence(pokemon, sources) && !dangling) {
      confirmed.push(item)
    } else {
      unverified.push(item)
    }
  }

  const pending = observations
    .filter((row) => !masterKeys.has(speciesFormKey(row.species, row.form)))
    .map((row) => target(row.species, row.form))

  return {
    confirmed,
    unverified,
    pending,
    mismatch,
    unapplied,
    danglingSources,
    nullWithEvidence,
  }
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
    ...report.danglingSources.map((item) => ({
      kind: 'dangling-source' as const,
      label: item.label,
      message: `${item.label}のメインスキル出典が参照不能です`,
    })),
    ...report.nullWithEvidence.map((item) => ({
      kind: 'null-with-evidence' as const,
      label: item.label,
      message: `${item.label}は mainSkill が null なのに確認済みの根拠が付いています`,
    })),
  ]
}

export function formatMainSkillReconciliation(report: MainSkillReconciliation): string {
  const lines = [
    `確認済み: ${report.confirmed.length}件 ${report.confirmed.map((item) => item.label).join('、') || 'なし'}`,
    `未確認: ${report.unverified.length}件 ${report.unverified.map((item) => item.label).join('、') || 'なし'}`,
    `種族登録待ち: ${report.pending.length}件 ${report.pending.map((item) => item.label).join('、') || 'なし'}`,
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
  const sources = { ...(next.verification?.sources ?? {}) }
  const byKey = new Map(next.pokemon.map((row) => [speciesFormKey(row.species, row.form), row]))

  for (const observation of observations) {
    const row = byKey.get(speciesFormKey(observation.species, observation.form))
    if (!row) {
      continue
    }
    if (row.mainSkill && row.mainSkill !== observation.mainSkill) {
      throw new Error(`${skillTargetLabel(row.species, row.form)}のメインスキルが目視記録と異なります`)
    }
    const source = observationSourceId(observation.checkedOn)
    sources[source] = {
      ...(sources[source] ?? {}),
      kind: 'in_game',
      checkedOn: observation.checkedOn,
      description: sources[source]?.description ?? '個体詳細画面のメインスキル名を目視確認',
    }
    row.mainSkill = observation.mainSkill
    const previous = row.verifiedBy?.mainSkill ?? []
    row.verifiedBy = {
      ...(row.verifiedBy ?? {}),
      mainSkill: previous.includes(source) ? previous : [...previous, source],
    }
  }

  if (next.verification) {
    next.verification = { ...next.verification, sources }
  } else {
    next.verification = { sources }
  }
  return next
}

export function confirmedMainSkill(
  master: MasterSkillDocument,
  species: string,
  form: string | null,
): string | null {
  const matches = master.pokemon.filter((row) => row.species === species && row.form === form)
  if (matches.length !== 1) {
    return null
  }
  const [row] = matches
  if (row.mainSkill == null) {
    return null
  }
  if (!hasResolvableInGameSkillEvidence(row, sourceMap(master))) {
    return null
  }
  return row.mainSkill
}

export function formsForSpecies(master: MasterSkillDocument, species: string): Array<string | null> {
  return master.pokemon.filter((row) => row.species === species).map((row) => row.form)
}
