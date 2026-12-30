import type { Individual } from './types.ts'

export type RosterFilter = {
  name: string
  type: string
  specialty: string
}

export const EMPTY_ROSTER_FILTER: RosterFilter = {
  name: '',
  type: '',
  specialty: '',
}

function includesQuery(value: string | null, query: string): boolean {
  if (!query) {
    return true
  }
  return (value ?? '').toLocaleLowerCase('ja').includes(query)
}

export function matchesRosterFilter(individual: Individual, filter: RosterFilter): boolean {
  const nameQuery = filter.name.trim().toLocaleLowerCase('ja')
  const typeQuery = filter.type.trim().toLocaleLowerCase('ja')
  const specialtyQuery = filter.specialty.trim().toLocaleLowerCase('ja')

  const nameMatched =
    !nameQuery ||
    includesQuery(individual.nickname, nameQuery) ||
    includesQuery(individual.species, nameQuery) ||
    includesQuery(individual.form, nameQuery)

  return (
    nameMatched &&
    includesQuery(individual.type, typeQuery) &&
    includesQuery(individual.specialty, specialtyQuery)
  )
}

export function filterRoster(individuals: Individual[], filter: RosterFilter): Individual[] {
  return individuals.filter((individual) => matchesRosterFilter(individual, filter))
}
