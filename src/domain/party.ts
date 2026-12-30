import { PARTY_SLOT_COUNT, type Party, type PartyReference, type PartySlots } from './types.ts'
import { createId } from './individual.ts'
import { blankToNull } from './text.ts'

export function emptySlots(): PartySlots {
  return [null, null, null, null, null]
}

export function createParty(name: string, slots: PartySlots = emptySlots(), id = createId()): Party {
  return normalizeParty({ id, name, slots })
}

export function normalizeParty(party: Party): Party {
  const slots = emptySlots()
  for (let index = 0; index < PARTY_SLOT_COUNT; index += 1) {
    slots[index] = party.slots[index] ?? null
  }

  return {
    id: party.id,
    name: blankToNull(party.name) ?? '',
    slots,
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
  }))
}

export function displayPartyName(party: Party): string {
  return party.name || '（無名の編成）'
}
