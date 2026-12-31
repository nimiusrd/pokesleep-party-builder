import { publishedMasterCatalog } from '../data/masterCatalog.ts'
import { MAIN_SKILLS, MEW_SKILL_OPTIONS } from '../ocr/dictionaries.ts'
import { MAX_TARGET_LEVEL, MIN_TARGET_LEVEL } from './evaluationSettings.ts'
import { publishedMasterTypes } from './fieldConditions.ts'

const pokemon = [...publishedMasterCatalog.pokemonById.values()]

export const SPECIES_OPTIONS = [...new Set(pokemon.map((entry) => entry.species))]
  .sort((a, b) => a.localeCompare(b, 'ja'))
export const TYPE_OPTIONS = publishedMasterTypes()
export const SPECIALTY_OPTIONS = [...new Set(pokemon.map((entry) => entry.specialty))]
export const INGREDIENT_COUNTS = [...new Set(pokemon.flatMap((entry) =>
  entry.ingredientSlots.flatMap((slot) => slot.candidates.map((item) => item.count)),
))].sort((a, b) => a - b).map(String)
export const LEVEL_OPTIONS = Array.from({ length: MAX_TARGET_LEVEL - MIN_TARGET_LEVEL + 1 },
  (_, index) => String(index + MIN_TARGET_LEVEL))
export const SKILL_LEVEL_OPTIONS = Array.from({ length: 8 }, (_, index) => String(index + 1))
export const MAIN_SKILL_OPTIONS = [...new Set([
  ...MAIN_SKILLS,
  ...pokemon.flatMap((entry) => entry.mainSkill ? [entry.mainSkill] : []),
])]
export const MEW_OPTIONS = MEW_SKILL_OPTIONS.map((skill) => `オールマイティー(${skill})`)
