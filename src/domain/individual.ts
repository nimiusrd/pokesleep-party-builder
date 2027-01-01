import {
  INGREDIENT_SLOT_COUNT,
  LEGACY_SUBSKILL_UNLOCK_LEVELS,
  SUBSKILL_UNLOCK_LEVELS,
  type Individual,
  type IndividualDraft,
  type IngredientSlot,
  type SubskillSlot,
} from './types.ts'
import { blankToNull } from './text.ts'

export class SubskillMigrationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SubskillMigrationError'
  }
}

export function createId(): string {
  return crypto.randomUUID()
}

export function canonicalSubskillUnlockLevel(unlockLevel: number): number {
  if (unlockLevel === 75) {
    return LEGACY_SUBSKILL_UNLOCK_LEVELS[75]
  }
  if (unlockLevel === 100) {
    return LEGACY_SUBSKILL_UNLOCK_LEVELS[100]
  }
  return unlockLevel
}

export function migrateSubskillSlots(subskills: readonly SubskillSlot[]): SubskillSlot[] {
  const migrated: SubskillSlot[] = []
  const indexByLevel = new Map<number, number>()

  for (const slot of subskills) {
    const unlockLevel = canonicalSubskillUnlockLevel(slot.unlockLevel)
    const name = blankToNull(slot.name)
    const existingIndex = indexByLevel.get(unlockLevel)

    if (existingIndex == null) {
      indexByLevel.set(unlockLevel, migrated.length)
      migrated.push({ unlockLevel, name })
      continue
    }

    const existing = migrated[existingIndex]
    const existingName = existing?.name ?? null
    if (existingName != null && name != null && existingName !== name) {
      throw new SubskillMigrationError(
        `サブスキルLv${unlockLevel}の旧データと新データの名前が一致しません。`,
      )
    }

    if (existingName == null && name != null && existing) {
      migrated[existingIndex] = { unlockLevel, name }
    }
  }

  return migrated
}

export function migrateIndividual(individual: Individual): Individual {
  return {
    ...individual,
    subskills: migrateSubskillSlots(individual.subskills),
  }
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
    mintUsed: false,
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
  const migrated = migrateIndividual(individual)
  const ingredients = emptyIngredients()
  for (let index = 0; index < INGREDIENT_SLOT_COUNT; index += 1) {
    const slot = migrated.ingredients[index]
    ingredients[index] = {
      name: blankToNull(slot?.name ?? null),
      count: slot?.count ?? null,
    }
  }

  const subskillsByLevel = new Map(
    migrated.subskills.map((slot) => [slot.unlockLevel, blankToNull(slot.name)]),
  )

  return {
    id: migrated.id,
    species: blankToNull(migrated.species),
    form: blankToNull(migrated.form),
    nickname: blankToNull(migrated.nickname),
    level: migrated.level,
    sp: migrated.sp,
    type: blankToNull(migrated.type),
    specialty: blankToNull(migrated.specialty),
    nature: blankToNull(migrated.nature),
    mintUsed: migrated.mintUsed === true,
    ingredients,
    mainSkill: blankToNull(migrated.mainSkill),
    mainSkillLevel: migrated.mainSkillLevel,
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

export function displaySpecies(individual: Pick<Individual, 'species' | 'form'>): string {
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
