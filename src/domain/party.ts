import {
  copyFieldConditions,
  emptyFieldConditions,
  normalizeFieldConditions,
  normalizePartyPurpose,
} from './fieldConditions.ts'
import { PARTY_SLOT_COUNT, type Party, type PartyInput, type PartyReference, type PartySlots } from './types.ts'
import { createId } from './individual.ts'
import { blankToNull } from './text.ts'

export function emptySlots(): PartySlots {
  return [null, null, null, null, null]
}

export function createParty(name: string, slots: PartySlots = emptySlots(), id = createId()): Party {
  return normalizeParty({ id, name, slots })
}

export function cloneParty(
  party: Party,
  overrides: Partial<Pick<Party, 'id' | 'name' | 'slots' | 'purpose' | 'fieldConditions'>> = {},
): Party {
  return normalizeParty({
    id: overrides.id ?? party.id,
    name: overrides.name ?? party.name,
    slots: copySlots(overrides.slots ?? party.slots),
    purpose: overrides.purpose === undefined ? party.purpose : overrides.purpose,
    fieldConditions: copyFieldConditions(overrides.fieldConditions ?? party.fieldConditions),
  })
}

export function normalizeParty(party: PartyInput): Party {
  const slots = emptySlots()
  for (let index = 0; index < PARTY_SLOT_COUNT; index += 1) {
    slots[index] = party.slots[index] ?? null
  }

  return {
    id: party.id,
    name: blankToNull(party.name) ?? '',
    slots,
    purpose: normalizePartyPurpose(party.purpose),
    fieldConditions: normalizeFieldConditions(party.fieldConditions ?? emptyFieldConditions()),
  }
}

export function findPartyReferences(parties: Party[], individualId: string): PartyReference[] {
  return parties.flatMap((party) => {
    const slotIndexes = party.slots.flatMap((slot, index) => (slot === individualId ? [index] : []))
    if (slotIndexes.length === 0) {
      return []
    }

    return [
      {
        partyId: party.id,
        partyName: party.name || '（無名の編成）',
        slotIndexes,
      },
    ]
  })
}

export function clearIndividualFromParties(parties: Party[], individualId: string): Party[] {
  return parties.map((party) => ({
    ...party,
    slots: party.slots.map((slot) => (slot === individualId ? null : slot)) as PartySlots,
    fieldConditions: copyFieldConditions(party.fieldConditions),
  }))
}

export function displayPartyName(party: Party): string {
  return party.name || '（無名の編成）'
}

export function duplicateSlotIds(slots: PartySlots): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const slot of slots) {
    if (!slot) {
      continue
    }
    if (seen.has(slot)) {
      duplicates.add(slot)
    } else {
      seen.add(slot)
    }
  }
  return [...duplicates]
}

export function hasDuplicateSlots(slots: PartySlots): boolean {
  return duplicateSlotIds(slots).length > 0
}

export function slotIndexOf(slots: PartySlots, individualId: string): number {
  return slots.findIndex((slot) => slot === individualId)
}

export function placeIndividual(slots: PartySlots, index: number, individualId: string): PartySlots {
  if (index < 0 || index >= PARTY_SLOT_COUNT) {
    throw new Error('枠の位置が不正です。')
  }

  const existingIndex = slotIndexOf(slots, individualId)
  if (existingIndex !== -1 && existingIndex !== index) {
    throw new Error('同じ個体は複数の枠に置けません。')
  }

  const next = [...slots] as PartySlots
  next[index] = individualId
  return next
}

export function clearSlot(slots: PartySlots, index: number): PartySlots {
  if (index < 0 || index >= PARTY_SLOT_COUNT) {
    throw new Error('枠の位置が不正です。')
  }

  const next = [...slots] as PartySlots
  next[index] = null
  return next
}

export function swapSlots(slots: PartySlots, left: number, right: number): PartySlots {
  if (left < 0 || left >= PARTY_SLOT_COUNT || right < 0 || right >= PARTY_SLOT_COUNT) {
    throw new Error('枠の位置が不正です。')
  }

  const next = [...slots] as PartySlots
  const current = next[left]
  next[left] = next[right]
  next[right] = current
  return next
}

export function moveSlot(slots: PartySlots, index: number, direction: -1 | 1): PartySlots {
  return swapSlots(slots, index, index + direction)
}

export function copySlots(slots: PartySlots): PartySlots {
  return [...slots] as PartySlots
}

export function alternativePartyName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) {
    return '別案'
  }
  if (trimmed.endsWith(' 別案')) {
    return trimmed
  }
  return `${trimmed} 別案`
}

export function duplicatePartyName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) {
    return '複製'
  }
  return `${trimmed} の複製`
}
