import evolutionsDocument from './pokemon-evolutions.json'
import masterDocument from './pokemon-master.json'

export type MasterIngredientCandidate = {
  name: string
  count: number
}

export type MasterIngredientSlot = {
  unlockLevel: number
  customizable?: boolean
  candidates: MasterIngredientCandidate[]
}

export type MasterPokemon = {
  id: string
  dexNo: number
  species: string
  form: string | null
  type: string
  specialty: string
  mainSkill: string | null
  baseInventory: number | null
  ingredientSlots: [MasterIngredientSlot, MasterIngredientSlot, MasterIngredientSlot]
}

export type MasterEvolution = {
  from: string
  to: string
}

export type MasterCatalog = {
  pokemonById: Map<string, MasterPokemon>
  pokemonBySpeciesForm: Map<string, MasterPokemon>
  evolutionsFrom: Map<string, string[]>
  evolutionsTo: Map<string, string[]>
}

function speciesFormKey(species: string, form: string | null): string {
  return `${species}\u0000${form ?? ''}`
}

function addEdge(map: Map<string, string[]>, from: string, to: string): void {
  const current = map.get(from)
  if (current) {
    if (!current.includes(to)) {
      current.push(to)
    }
    return
  }
  map.set(from, [to])
}

export function createMasterCatalog(
  pokemon: readonly (Omit<MasterPokemon, 'baseInventory'> & { baseInventory?: number | null })[],
  evolutions: readonly MasterEvolution[],
): MasterCatalog {
  const pokemonById = new Map<string, MasterPokemon>()
  const pokemonBySpeciesForm = new Map<string, MasterPokemon>()
  const evolutionsFrom = new Map<string, string[]>()
  const evolutionsTo = new Map<string, string[]>()

  for (const row of pokemon) {
    const entry = { ...row, baseInventory: row.baseInventory ?? null }
    pokemonById.set(entry.id, entry)
    pokemonBySpeciesForm.set(speciesFormKey(entry.species, entry.form), entry)
  }

  for (const edge of evolutions) {
    addEdge(evolutionsFrom, edge.from, edge.to)
    addEdge(evolutionsTo, edge.to, edge.from)
  }

  return { pokemonById, pokemonBySpeciesForm, evolutionsFrom, evolutionsTo }
}

// 登録された進化元だけをたどる。系列が未登録なら段階を断定しない。
export function evolutionStage(catalog: MasterCatalog, id: string): number | null {
  if (!catalog.evolutionsTo.has(id) && !catalog.evolutionsFrom.has(id)) return null
  const seen = new Set<string>()
  while (catalog.evolutionsTo.has(id)) {
    const parents = catalog.evolutionsTo.get(id)!
    if (parents.length !== 1 || seen.has(id)) return null
    seen.add(id)
    id = parents[0]
  }
  return seen.size + 1
}

export function findMasterPokemon(
  catalog: MasterCatalog,
  species: string | null,
  form: string | null,
): MasterPokemon | undefined {
  if (!species) {
    return undefined
  }
  return catalog.pokemonBySpeciesForm.get(speciesFormKey(species, form))
}

export function findIngredientCount(
  pokemon: MasterPokemon | undefined,
  slotIndex: number,
  name: string | null,
): number | null {
  const slot = pokemon?.ingredientSlots[slotIndex]
  if (!name || !slot || slot.customizable) return null
  return slot.candidates.find((candidate) => candidate.name === name)?.count ?? null
}

export const publishedMasterCatalog = createMasterCatalog(
  masterDocument.pokemon as unknown as MasterPokemon[],
  evolutionsDocument.evolutions as unknown as MasterEvolution[],
)
