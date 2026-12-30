import {
  INGREDIENT_SLOT_COUNT,
  SUBSKILL_UNLOCK_LEVELS,
  type Individual,
  type IndividualDraft,
  type IngredientSlot,
  type SubskillSlot,
} from './types.ts'
import { blankToNull } from './text.ts'

export function createId(): string {
  return crypto.randomUUID()
}

export function emptyIngredient(): IngredientSlot {
  return { name: null, count: null }
}

export function emptyIngredients(): Individual['ingredients'] {
  return [emptyIngredient(), emptyIngredient(), emptyIngredient()]
}

export function emptySubskills(): SubskillSlot[] {
  return SUBSKILL_UNLOCK_LEVELS.map((unlockLevel) => ({
    unlockLevel,
    name: null,
  }))
}

export function createEmptyDraft(): IndividualDraft {
  return {
    species: null,
    form: null,
    nickname: null,
    level: null,
    sp: null,
    type: null,
    specialty: null,
    nature: null,
    ingredients: emptyIngredients(),
    mainSkill: null,
    mainSkillLevel: null,
    subskills: emptySubskills(),
  }
}

export function createIndividual(draft: IndividualDraft, id = createId()): Individual {
  return normalizeIndividual({ ...draft, id })
}

export function normalizeIndividual(individual: Individual): Individual {
  const ingredients = emptyIngredients()
  for (let index = 0; index < INGREDIENT_SLOT_COUNT; index += 1) {
    const slot = individual.ingredients[index]
    ingredients[index] = {
      name: blankToNull(slot?.name ?? null),
      count: slot?.count ?? null,
    }
  }

  const subskillsByLevel = new Map(
    individual.subskills.map((slot) => [slot.unlockLevel, blankToNull(slot.name)]),
  )

  return {
    id: individual.id,
    species: blankToNull(individual.species),
    form: blankToNull(individual.form),
    nickname: blankToNull(individual.nickname),
    level: individual.level,
    sp: individual.sp,
    type: blankToNull(individual.type),
    specialty: blankToNull(individual.specialty),
    nature: blankToNull(individual.nature),
    ingredients,
    mainSkill: blankToNull(individual.mainSkill),
    mainSkillLevel: individual.mainSkillLevel,
    subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel) => ({
      unlockLevel,
      name: subskillsByLevel.get(unlockLevel) ?? null,
    })),
  }
}

export function displayName(individual: Individual): string {
  if (individual.nickname) {
    return individual.nickname
  }
  if (individual.species) {
    return individual.species
  }
  return '（未入力の個体）'
}

export function displaySpecies(individual: Individual): string {
  if (!individual.species && !individual.form) {
    return '種族未入力'
  }
  if (individual.species && individual.form) {
    return `${individual.species}（${individual.form}）`
  }
  return individual.species ?? individual.form ?? '種族未入力'
}

export function shortId(id: string): string {
  return id.slice(0, 8)
}
