/// <reference types="node" />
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

function firstSourceId(document: unknown): string {
  const sources = (document as { verification: { sources: Record<string, unknown> } }).verification.sources
  const sourceId = Object.keys(sources)[0]
  if (!sourceId) {
    throw new Error('出典がありません')
  }
  return sourceId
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
  it('accepts constructed unverified skills, empty slots, pending observations, dictionary-only ingredients, and branching', () => {
    const documents = cloneDocuments()
    const master = documents.master as {
      pokemon: Array<{
        id: string
        mainSkill: string | null
        verifiedBy: { mainSkill?: string[] }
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
      evolutions: Array<{ from: string; to: string; verifiedBy: string[] }>
    }

    expect(master.pokemon.length).toBeGreaterThan(2)
    const first = master.pokemon[0]
    first.mainSkill = null
    delete first.verifiedBy.mainSkill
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
    const evoSourceId = firstSourceId(documents.evolutions)
    for (const toId of branchTargets.slice(0, 2)) {
      if (!evolutions.evolutions.some((row) => row.from === fromId && row.to === toId)) {
        evolutions.evolutions.push({ from: fromId, to: toId, verifiedBy: [evoSourceId] })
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
    ;(documents.evolutions as { schemaVersion: number }).schemaVersion = 3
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
    const master = documents.master as { pokemon: Array<{ id: string }> }
    evolutions.evolutions.push(
      {
        from: master.pokemon[0].id,
        to: master.pokemon[1].id,
        verifiedBy: [firstSourceId(documents.evolutions)],
      },
      {
        from: master.pokemon[1].id,
        to: master.pokemon[0].id,
        verifiedBy: [firstSourceId(documents.evolutions)],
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
