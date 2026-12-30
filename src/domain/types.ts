export const SCHEMA_VERSION = 1
export const PARTY_SLOT_COUNT = 5
export const INGREDIENT_SLOT_COUNT = 3
export const SUBSKILL_UNLOCK_LEVELS = [10, 25, 50, 75, 100] as const

export type IngredientSlot = {
  name: string | null
  count: number | null
}

export type SubskillSlot = {
  unlockLevel: number
  name: string | null
}

export type Individual = {
  id: string
  species: string | null
  form: string | null
  nickname: string | null
  level: number | null
  sp: number | null
  type: string | null
  specialty: string | null
  nature: string | null
  ingredients: [IngredientSlot, IngredientSlot, IngredientSlot]
  mainSkill: string | null
  mainSkillLevel: number | null
  subskills: SubskillSlot[]
}

export type PartySlot = string | null

export type PartySlots = [PartySlot, PartySlot, PartySlot, PartySlot, PartySlot]

export type Party = {
  id: string
  name: string
  slots: PartySlots
}

export type PartyReference = {
  partyId: string
  partyName: string
  slotIndexes: number[]
}

export type IndividualDraft = Omit<Individual, 'id'>
