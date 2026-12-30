/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import {
  PUBLISHED_DATA_FILES,
  formatValidationIssues,
  loadPublishedData,
  loadSchemaDocuments,
  validatePublishedData,
  validateSchemaDocuments,
  type PublishedDataDocuments,
} from './validatePublishedData.ts'

function cloneDocuments(): PublishedDataDocuments {
  return structuredClone(loadPublishedData())
}

function expectIssues(documents: PublishedDataDocuments, file: string, pathPart: string): string {
  const issues = validatePublishedData(documents)
  const formatted = formatValidationIssues(issues)
  expect(issues.length, formatted).toBeGreaterThan(0)
  expect(formatted).toContain(file)
  expect(formatted).toContain(pathPart)
  return formatted
}

describe('published data schemas', () => {
  it('loads schema files and accepts each schema document', () => {
    const schemas = loadSchemaDocuments()
    expect(Object.keys(schemas).sort()).toEqual([
      'ingredient-features.schema.json',
      'main-skill-observations.schema.json',
      'pokemon-evolutions.schema.json',
      'pokemon-master.schema.json',
      'verification.schema.json',
    ])
    expect(validateSchemaDocuments(schemas)).toEqual([])
  })

  it('reuses the shared verification definitions from the master and evolution schemas', () => {
    const schemas = loadSchemaDocuments()
    const master = JSON.stringify(schemas['pokemon-master.schema.json'])
    const evolutions = JSON.stringify(schemas['pokemon-evolutions.schema.json'])
    const observations = JSON.stringify(schemas['main-skill-observations.schema.json'])
    expect(master).toContain('verification.schema.json#/$defs/verification')
    expect(evolutions).toContain('verification.schema.json#/$defs/verification')
    expect(observations).toContain('verification.schema.json#/$defs/isoDate')
  })

  it('validates the published src/data files', () => {
    const issues = validatePublishedData(loadPublishedData())
    expect(issues, formatValidationIssues(issues)).toEqual([])
  })
})

describe('published data allowed gaps', () => {
  it('accepts unverified main skills, empty ingredient slots, pending observations, and dictionary-only ingredients', () => {
    const documents = cloneDocuments()
    const master = documents.master as {
      pokemon: Array<{
        mainSkill: string | null
        ingredientSlots: Array<{ candidates: unknown[] }>
      }>
    }
    const observations = documents.observations as Array<{ species: string; form: string | null }>
    const features = documents.features as { ingredients: Record<string, number[][]> }
    const evolutions = documents.evolutions as { evolutions: Array<{ from: string; to: string }> }

    expect(master.pokemon.some((row) => row.mainSkill === null)).toBe(true)
    expect(master.pokemon.some((row) => row.ingredientSlots.some((slot) => slot.candidates.length === 0))).toBe(
      true,
    )
    expect(
      observations.some(
        (row) =>
          !(documents.master as { pokemon: Array<{ species: string; form: string | null }> }).pokemon.some(
            (pokemon) => pokemon.species === row.species && pokemon.form === row.form,
          ),
      ),
    ).toBe(true)
    const masterIngredientNames = new Set(
      (
        documents.master as {
          pokemon: Array<{ ingredientSlots: Array<{ candidates: Array<{ name: string }> }> }>
        }
      ).pokemon.flatMap((row) => row.ingredientSlots.flatMap((slot) => slot.candidates.map((candidate) => candidate.name))),
    )
    expect(Object.keys(features.ingredients).some((name) => !masterIngredientNames.has(name))).toBe(true)
    const fromCounts = new Map<string, number>()
    for (const row of evolutions.evolutions) {
      fromCounts.set(row.from, (fromCounts.get(row.from) ?? 0) + 1)
    }
    expect([...fromCounts.values()].some((count) => count > 1)).toBe(true)

    const extra = cloneDocuments()
    const extraIssues = validatePublishedData(extra)
    expect(extraIssues, formatValidationIssues(extraIssues)).toEqual([])
  })
})

describe('published data synthetic failures', () => {
  it('rejects a missing required field', () => {
    const documents = cloneDocuments()
    delete (documents.master as { schemaVersion?: number }).schemaVersion
    expectIssues(documents, PUBLISHED_DATA_FILES.master, '/schemaVersion')
  })

  it('rejects an unknown key', () => {
    const documents = cloneDocuments()
    ;(documents.features as { extra?: boolean }).extra = true
    expectIssues(documents, PUBLISHED_DATA_FILES.features, '/extra')
  })

  it('rejects an unsupported schema version', () => {
    const documents = cloneDocuments()
    ;(documents.evolutions as { schemaVersion: number }).schemaVersion = 3
    expectIssues(documents, PUBLISHED_DATA_FILES.evolutions, '/schemaVersion')
  })

  it('rejects a zero ingredient count', () => {
    const documents = cloneDocuments()
    const master = documents.master as {
      pokemon: Array<{ ingredientSlots: Array<{ candidates: Array<{ count: number }> }> }>
    }
    master.pokemon[0].ingredientSlots[0].candidates[0].count = 0
    expectIssues(documents, PUBLISHED_DATA_FILES.master, '/pokemon/0/ingredientSlots/0/candidates/0/count')
  })

  it('rejects swapped ingredient slot order', () => {
    const documents = cloneDocuments()
    const master = documents.master as {
      pokemon: Array<{ ingredientSlots: unknown[] }>
    }
    const slots = master.pokemon[0].ingredientSlots
    master.pokemon[0].ingredientSlots = [slots[1], slots[0], slots[2]]
    expectIssues(documents, PUBLISHED_DATA_FILES.master, '/pokemon/0/ingredientSlots/0')
  })

  it('rejects an invalid observation date', () => {
    const documents = cloneDocuments()
    const observations = documents.observations as Array<{ checkedOn: string }>
    observations[0].checkedOn = '2026-02-30'
    expectIssues(documents, PUBLISHED_DATA_FILES.observations, '/0/checkedOn')
  })

  it('rejects an empty observation skill name', () => {
    const documents = cloneDocuments()
    const observations = documents.observations as Array<{ mainSkill: string }>
    observations[0].mainSkill = ''
    expectIssues(documents, PUBLISHED_DATA_FILES.observations, '/0/mainSkill')
  })

  it('rejects a feature vector whose length does not match the descriptor', () => {
    const documents = cloneDocuments()
    const features = documents.features as { ingredients: Record<string, number[][]> }
    const name = Object.keys(features.ingredients)[0]
    features.ingredients[name][0] = features.ingredients[name][0].slice(0, 124)
    expectIssues(documents, PUBLISHED_DATA_FILES.features, `/ingredients/${name}/0`)
  })

  it('rejects a dangling verification source', () => {
    const documents = cloneDocuments()
    const master = documents.master as {
      pokemon: Array<{ verifiedBy: { species: string[] } }>
    }
    master.pokemon[0].verifiedBy.species = ['missing-source']
    expectIssues(documents, PUBLISHED_DATA_FILES.master, '/pokemon/0/verifiedBy/species')
  })

  it('rejects a dangling evolution reference', () => {
    const documents = cloneDocuments()
    const evolutions = documents.evolutions as { evolutions: Array<{ to: string }> }
    evolutions.evolutions[0].to = '9999'
    expectIssues(documents, PUBLISHED_DATA_FILES.evolutions, '/evolutions/0/to')
  })

  it('rejects a self-referencing evolution', () => {
    const documents = cloneDocuments()
    const evolutions = documents.evolutions as { evolutions: Array<{ from: string; to: string }> }
    evolutions.evolutions[0].to = evolutions.evolutions[0].from
    expectIssues(documents, PUBLISHED_DATA_FILES.evolutions, '/evolutions/0')
  })

  it('rejects a cyclic evolution chain', () => {
    const documents = cloneDocuments()
    const evolutions = documents.evolutions as {
      evolutions: Array<{ from: string; to: string; verifiedBy: string[] }>
    }
    evolutions.evolutions.push({
      from: '0003',
      to: '0001',
      verifiedBy: ['manual-2026-12-30'],
    })
    expectIssues(documents, PUBLISHED_DATA_FILES.evolutions, '/evolutions')
  })

  it('rejects a public id that does not match species and form', () => {
    const documents = cloneDocuments()
    const master = documents.master as { pokemon: Array<{ id: string }> }
    master.pokemon[0].id = '0002'
    expectIssues(documents, PUBLISHED_DATA_FILES.master, '/pokemon/0/id')
  })

  it('rejects duplicate ingredients in the same slot', () => {
    const documents = cloneDocuments()
    const master = documents.master as {
      pokemon: Array<{ ingredientSlots: Array<{ candidates: Array<{ name: string }> }> }>
    }
    const slot = master.pokemon[0].ingredientSlots[1]
    slot.candidates.push({ ...slot.candidates[0] })
    expectIssues(documents, PUBLISHED_DATA_FILES.master, '/pokemon/0/ingredientSlots/1/candidates')
  })

  it('rejects duplicate skill observations', () => {
    const documents = cloneDocuments()
    const observations = documents.observations as Array<Record<string, unknown>>
    observations.push({ ...observations[0] })
    expectIssues(documents, PUBLISHED_DATA_FILES.observations, `/${observations.length - 1}`)
  })
})
