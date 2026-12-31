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
  pokemon: readonly MasterPokemon[],
  evolutions: readonly MasterEvolution[],
): MasterCatalog {
  const pokemonById = new Map<string, MasterPokemon>()
  const pokemonBySpeciesForm = new Map<string, MasterPokemon>()
  const evolutionsFrom = new Map<string, string[]>()
  const evolutionsTo = new Map<string, string[]>()

  for (const entry of pokemon) {
    pokemonById.set(entry.id, entry)
    pokemonBySpeciesForm.set(speciesFormKey(entry.species, entry.form), entry)
  }

  for (const edge of evolutions) {
    addEdge(evolutionsFrom, edge.from, edge.to)
    addEdge(evolutionsTo, edge.to, edge.from)
  }

  return { pokemonById, pokemonBySpeciesForm, evolutionsFrom, evolutionsTo }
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

export const publishedMasterCatalog = createMasterCatalog(
  masterDocument.pokemon as unknown as MasterPokemon[],
  evolutionsDocument.evolutions as unknown as MasterEvolution[],
)
