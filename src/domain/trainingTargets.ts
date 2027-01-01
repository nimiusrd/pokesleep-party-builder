import { evolutionPaths, publishedMasterCatalog, type MasterCatalog, type MasterPokemon } from '../data/masterCatalog.ts'

type TrainingOption = {
  pokemon: MasterPokemon
  paths: MasterPokemon[][]
  reachableFromAll: boolean
}

export type TrainingTargets = {
  kind: 'common' | 'choice' | 'pending'
  options: TrainingOption[]
  target: MasterPokemon | null
  reason?: string
}

export function resolveTrainingTargets(
  candidateIds: readonly string[],
  selectedId?: string,
  catalog: MasterCatalog = publishedMasterCatalog,
): TrainingTargets {
  const pending = (reason: string): TrainingTargets => ({ kind: 'pending', options: [], target: null, reason })
  if (!candidateIds.length) return pending('種族の手掛かりが不足しているか、読み取り結果に矛盾があります。')

  const byTarget = new Map<string, TrainingOption>()
  for (const id of new Set(candidateIds)) {
    const paths = evolutionPaths(catalog, id)
    if (!paths) return pending('進化表に欠落または不整合があるため、育成先を判定できません。')
    for (const path of paths) {
      const pokemon = path[path.length - 1]
      const option = byTarget.get(pokemon.id) ?? { pokemon, paths: [], reachableFromAll: false }
      option.paths.push(path)
      byTarget.set(pokemon.id, option)
    }
  }

  // 自動集約は終点の和集合が1件のときだけ。手動指定でも到達不能な候補を除外しない。
  const options = [...byTarget.values()]
  for (const option of options) {
    const starts = new Set(option.paths.map((path) => path[0].id))
    option.reachableFromAll = candidateIds.every((id) => starts.has(id))
  }
  if (options.length === 1) return { kind: 'common', options, target: options[0].pokemon }
  const chosen = selectedId && byTarget.get(selectedId)
  return { kind: 'choice', options, target: chosen && chosen.reachableFromAll ? chosen.pokemon : null }
}
