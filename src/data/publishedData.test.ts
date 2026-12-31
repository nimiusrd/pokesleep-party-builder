/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createMasterCatalog, publishedMasterCatalog } from './masterCatalog.ts'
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

function firstCandidateSlot(documents: PublishedDataDocuments): {
  pokemonIndex: number
  slotIndex: number
  candidateIndex: number
} {
  const master = documents.master as {
    pokemon: Array<{ ingredientSlots: Array<{ candidates: unknown[] }> }>
  }
  for (const [pokemonIndex, pokemon] of master.pokemon.entries()) {
    for (const [slotIndex, slot] of pokemon.ingredientSlots.entries()) {
      if (slot.candidates.length > 0) {
        return { pokemonIndex, slotIndex, candidateIndex: 0 }
      }
    }
  }
  throw new Error('候補のある食材枠がありません')
}

function canReach(edges: Array<{ from: string; to: string }>, start: string, goal: string): boolean {
  const children = new Map<string, string[]>()
  for (const edge of edges) {
    const next = children.get(edge.from) ?? []
    next.push(edge.to)
    children.set(edge.from, next)
  }
  const stack = [start]
  const seen = new Set<string>()
  while (stack.length > 0) {
    const node = stack.pop()
    if (!node || seen.has(node)) {
      continue
    }
    if (node === goal) {
      return true
    }
    seen.add(node)
    stack.push(...(children.get(node) ?? []))
  }
  return false
}

describe('published data schemas', () => {
  it('accepts positive inventory, null and older rows without a base', () => {
    const documents = cloneDocuments()
    const { pokemon } = documents.master as { pokemon: Array<{ baseInventory?: number | null }> }
    pokemon[0].baseInventory = 1
    pokemon[1].baseInventory = null
    delete pokemon[2].baseInventory
    expect(validatePublishedData(documents)).toEqual([])
    const original = publishedMasterCatalog.pokemonById.get('0334')!
    const legacy = { ...original, baseInventory: undefined }
    expect(createMasterCatalog([legacy], []).pokemonById.get(original.id)?.baseInventory).toBeNull()
  })

  it.each([0, -1, 2.5, '12', Number.MAX_SAFE_INTEGER + 1])('rejects invalid inventory %s', (value) => {
    const documents = cloneDocuments()
    const { pokemon } = documents.master as { pokemon: Array<{ baseInventory: unknown }> }
    pokemon[0].baseInventory = value
    expectIssues(documents, PUBLISHED_DATA_FILES.master, '/pokemon/0/baseInventory')
  })

  it('loads schema files and accepts each schema document', () => {
    const schemas = loadSchemaDocuments()
    expect(Object.keys(schemas).sort()).toEqual([
      'common.schema.json',
      'ingredient-features.schema.json',
      'main-skill-observations.schema.json',
      'pokemon-evolutions.schema.json',
      'pokemon-master.schema.json',
    ])
    expect(validateSchemaDocuments(schemas)).toEqual([])
  })

  it('reuses the shared source and date definitions from the master and evolution schemas', () => {
    const schemas = loadSchemaDocuments()
    const master = JSON.stringify(schemas['pokemon-master.schema.json'])
    const evolutions = JSON.stringify(schemas['pokemon-evolutions.schema.json'])
    const observations = JSON.stringify(schemas['main-skill-observations.schema.json'])
    expect(master).toContain('common.schema.json#/$defs/references')
    expect(evolutions).toContain('common.schema.json#/$defs/references')
    expect(observations).toContain('common.schema.json#/$defs/isoDate')
  })

  it('validates the published src/data files', () => {
    const issues = validatePublishedData(loadPublishedData())
    expect(issues, formatValidationIssues(issues)).toEqual([])
  })

  it('can follow the public references from both masters', () => {
    const { master, evolutions } = loadPublishedData()
    for (const document of [master, evolutions]) {
      const { source } = document as { source: { references: string } }
      expect(source.references).toBe('docs/master-sources.md')
      expect(readFileSync(resolve(import.meta.dirname, '../..', source.references), 'utf8')).toContain('マスターデータの出典')
    }
  })

  it('rejects treating configurable slots as ordinary slots or vice versa', () => {
    for (const species of ['ミュウ', 'フシギダネ']) {
      const documents = cloneDocuments()
      const master = documents.master as {
        pokemon: Array<{ species: string; ingredientSlots: Array<{ customizable?: boolean }> }>
      }
      const slot = master.pokemon.find((row) => row.species === species)!.ingredientSlots[0]
      if (species === 'ミュウ') delete slot.customizable
      else slot.customizable = true
      expectIssues(documents, PUBLISHED_DATA_FILES.master, '/ingredientSlots/0/customizable')
    }
  })
})

describe('published data allowed gaps', () => {
  it('accepts missing skills, empty slots, pending observations, dictionary-only ingredients, and branching', () => {
    const documents = cloneDocuments()
    const master = documents.master as {
      pokemon: Array<{
        id: string
        mainSkill: string | null
        ingredientSlots: Array<{ candidates: unknown[] }>
      }>
    }
    const observations = documents.observations as Array<{
      species: string
      form: string | null
      mainSkill: string
      checkedOn: string
    }>
    const features = documents.features as { ingredients: Record<string, number[][]> }
    const evolutions = documents.evolutions as {
      evolutions: Array<{ from: string; to: string }>
    }

    expect(master.pokemon.length).toBeGreaterThan(2)
    const first = master.pokemon[0]
    first.mainSkill = null
    first.ingredientSlots = first.ingredientSlots.map((slot) => ({ ...slot, candidates: [] }))

    observations.push({
      species: 'テスト未登録種',
      form: null,
      mainSkill: '食材ゲットS',
      checkedOn: '2026-12-30',
    })

    const sampleVectors = Object.values(features.ingredients)[0]
    features.ingredients['テスト辞書食材'] = sampleVectors.map((vector) => vector.slice())

    const fromId = master.pokemon[0].id
    const branchTargets = master.pokemon
      .slice(1)
      .map((row) => row.id)
      .filter((toId) => toId !== fromId && !canReach(evolutions.evolutions, toId, fromId))
    expect(branchTargets.length).toBeGreaterThan(1)
    for (const toId of branchTargets.slice(0, 2)) {
      if (!evolutions.evolutions.some((row) => row.from === fromId && row.to === toId)) {
        evolutions.evolutions.push({ from: fromId, to: toId })
      }
    }

    const issues = validatePublishedData(documents)
    expect(issues, formatValidationIssues(issues)).toEqual([])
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
    ;(documents.evolutions as { schemaVersion: number }).schemaVersion = 2
    expectIssues(documents, PUBLISHED_DATA_FILES.evolutions, '/schemaVersion')
  })

  it('rejects a zero ingredient count', () => {
    const documents = cloneDocuments()
    const location = firstCandidateSlot(documents)
    const master = documents.master as {
      pokemon: Array<{ ingredientSlots: Array<{ candidates: Array<{ count: number }> }> }>
    }
    master.pokemon[location.pokemonIndex].ingredientSlots[location.slotIndex].candidates[location.candidateIndex].count =
      0
    expectIssues(
      documents,
      PUBLISHED_DATA_FILES.master,
      `/pokemon/${location.pokemonIndex}/ingredientSlots/${location.slotIndex}/candidates/${location.candidateIndex}/count`,
    )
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

  it('requires the correct input tables and a public reference document', () => {
    const documents = cloneDocuments()
    const master = documents.master as { source: { inputs: string[] } }
    master.source.inputs = ['pokemons.json']
    expectIssues(documents, PUBLISHED_DATA_FILES.master, '/source/inputs')
    const evolutions = documents.evolutions as { source: { references: string } }
    evolutions.source.references = 'unknown'
    expectIssues(documents, PUBLISHED_DATA_FILES.evolutions, '/source/references')
  })

  it('rejects obsolete verification metadata even on individual facts', () => {
    const documents = cloneDocuments()
    const master = documents.master as { pokemon: Array<{ ingredientSlots: Array<{ candidates: object[] }> }> }
    Object.assign(master.pokemon[0], { verifiedBy: {} })
    const { pokemonIndex, slotIndex, candidateIndex } = firstCandidateSlot(documents)
    Object.assign(master.pokemon[pokemonIndex].ingredientSlots[slotIndex].candidates[candidateIndex], { verifiedBy: [] })
    Object.assign(documents.evolutions as object, { verification: {} })
    expectIssues(documents, PUBLISHED_DATA_FILES.master, '/pokemon/0/verifiedBy')
    expectIssues(documents, PUBLISHED_DATA_FILES.master, '/candidates/' + candidateIndex + '/verifiedBy')
    expectIssues(documents, PUBLISHED_DATA_FILES.evolutions, '/verification')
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
      evolutions: Array<{ from: string; to: string }>
    }
    const master = documents.master as { pokemon: Array<{ id: string }> }
    evolutions.evolutions.push(
      {
        from: master.pokemon[0].id,
        to: master.pokemon[1].id,
      },
      {
        from: master.pokemon[1].id,
        to: master.pokemon[0].id,
      },
    )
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
    const location = firstCandidateSlot(documents)
    const slot = master.pokemon[location.pokemonIndex].ingredientSlots[location.slotIndex]
    slot.candidates.push({ ...slot.candidates[location.candidateIndex] })
    expectIssues(
      documents,
      PUBLISHED_DATA_FILES.master,
      `/pokemon/${location.pokemonIndex}/ingredientSlots/${location.slotIndex}/candidates`,
    )
  })

  it('rejects duplicate skill observations', () => {
    const documents = cloneDocuments()
    const observations = documents.observations as Array<Record<string, unknown>>
    observations.push({ ...observations[0] })
    expectIssues(documents, PUBLISHED_DATA_FILES.observations, `/${observations.length - 1}`)
  })
})
