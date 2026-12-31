/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Ajv2020, type AnySchema, type ErrorObject } from 'ajv/dist/2020.js'
import formIds from '../../scripts/master-forms.json' with { type: 'json' }

export const PUBLISHED_DATA_FILES = {
  master: 'pokemon-master.json',
  evolutions: 'pokemon-evolutions.json',
  observations: 'main-skill-observations.json',
  features: 'ingredient-features.json',
} as const

export const SCHEMA_FILES = {
  verification: 'verification.schema.json',
  master: 'pokemon-master.schema.json',
  evolutions: 'pokemon-evolutions.schema.json',
  observations: 'main-skill-observations.schema.json',
  features: 'ingredient-features.schema.json',
} as const

const FORM_ID_SUFFIX = new Map(Object.entries(formIds))

const DATA_DIR = dirname(fileURLToPath(import.meta.url))
const SCHEMA_DIR = join(DATA_DIR, 'schema')

export type PublishedDataDocuments = {
  master: unknown
  evolutions: unknown
  observations: unknown
  features: unknown
}

export type ValidationIssue = {
  file: string
  path: string
  message: string
}

type JsonObject = Record<string, unknown>

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown
}

export function loadPublishedData(): PublishedDataDocuments {
  return {
    master: readJson(join(DATA_DIR, PUBLISHED_DATA_FILES.master)),
    evolutions: readJson(join(DATA_DIR, PUBLISHED_DATA_FILES.evolutions)),
    observations: readJson(join(DATA_DIR, PUBLISHED_DATA_FILES.observations)),
    features: readJson(join(DATA_DIR, PUBLISHED_DATA_FILES.features)),
  }
}

export function loadSchemaDocuments(): Record<string, unknown> {
  return {
    [SCHEMA_FILES.verification]: readJson(join(SCHEMA_DIR, SCHEMA_FILES.verification)),
    [SCHEMA_FILES.master]: readJson(join(SCHEMA_DIR, SCHEMA_FILES.master)),
    [SCHEMA_FILES.evolutions]: readJson(join(SCHEMA_DIR, SCHEMA_FILES.evolutions)),
    [SCHEMA_FILES.observations]: readJson(join(SCHEMA_DIR, SCHEMA_FILES.observations)),
    [SCHEMA_FILES.features]: readJson(join(SCHEMA_DIR, SCHEMA_FILES.features)),
  }
}

export function formatValidationIssues(issues: ValidationIssue[]): string {
  return issues.map((issue) => `${issue.file}: ${issue.path}: ${issue.message}`).join('\n')
}

function issue(file: string, path: string, message: string): ValidationIssue {
  return { file, path, message }
}

function pointer(path: string): string {
  return path === '' ? '/' : path
}

function ajvPath(error: ErrorObject): string {
  if (error.keyword === 'required' && typeof error.params.missingProperty === 'string') {
    return pointer(`${error.instancePath}/${error.params.missingProperty}`)
  }
  if (error.keyword === 'additionalProperties' && typeof error.params.additionalProperty === 'string') {
    return pointer(`${error.instancePath}/${error.params.additionalProperty}`)
  }
  return pointer(error.instancePath)
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(5, 7))
  const day = Number(value.slice(8, 10))
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function expectedPublicId(dexNo: number, form: string | null): string | null {
  const prefix = String(dexNo).padStart(4, '0')
  if (form === null) {
    return prefix
  }
  const suffix = FORM_ID_SUFFIX.get(form)
  return suffix ? `${prefix}-${suffix}` : null
}

function sourceIdsOf(document: unknown): Set<string> {
  if (!isObject(document) || !isObject(document.verification) || !isObject(document.verification.sources)) {
    return new Set()
  }
  return new Set(Object.keys(document.verification.sources))
}

function collectDateIssues(file: string, path: string, value: unknown, issues: ValidationIssue[]): void {
  if (typeof value === 'string' && !isCalendarDate(value)) {
    issues.push(issue(file, path, `不正な日付です: ${value}`))
  }
}

function createAjv(): Ajv2020 {
  return new Ajv2020({
    allErrors: true,
    strict: true,
    validateSchema: true,
  })
}

export function validateSchemaDocuments(schemas = loadSchemaDocuments()): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const ajv = createAjv()

  for (const [file, schema] of Object.entries(schemas)) {
    if (!ajv.validateSchema(schema as AnySchema)) {
      for (const error of ajv.errors ?? []) {
        issues.push(issue(file, ajvPath(error), error.message ?? 'スキーマが不正です'))
      }
      continue
    }
    try {
      ajv.addSchema(schema as AnySchema, file)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'スキーマを登録できません'
      issues.push(issue(file, '/', message))
    }
  }

  return issues
}

function validateAgainstSchema(
  ajv: Ajv2020,
  schemaFile: string,
  dataFile: string,
  data: unknown,
): ValidationIssue[] {
  const validate = ajv.getSchema(schemaFile)
  if (!validate) {
    return [issue(schemaFile, '/', 'スキーマを読み込めません')]
  }
  if (validate(data)) {
    return []
  }
  return (validate.errors ?? []).map((error) =>
    issue(dataFile, ajvPath(error), error.message ?? 'スキーマに合いません'),
  )
}

function checkSourceRefs(
  file: string,
  path: string,
  refs: unknown,
  known: Set<string>,
  issues: ValidationIssue[],
): void {
  if (!Array.isArray(refs)) {
    return
  }
  refs.forEach((ref, index) => {
    if (typeof ref === 'string' && !known.has(ref)) {
      issues.push(issue(file, `${path}/${index}`, `出典参照切れです: ${ref}`))
    }
  })
}

function validateMasterIntegrity(master: unknown, issues: ValidationIssue[]): Map<string, { species: string; form: string | null }> {
  const file = PUBLISHED_DATA_FILES.master
  const byId = new Map<string, { species: string; form: string | null }>()
  if (!isObject(master) || !Array.isArray(master.pokemon)) {
    return byId
  }

  collectDateIssues(file, '/asOf', master.asOf, issues)
  if (isObject(master.verification) && isObject(master.verification.sources)) {
    for (const [sourceId, source] of Object.entries(master.verification.sources)) {
      if (isObject(source)) {
        collectDateIssues(file, `/verification/sources/${sourceId}/checkedOn`, source.checkedOn, issues)
      }
    }
  }

  const knownSources = sourceIdsOf(master)
  const seenSpeciesForms = new Map<string, string>()

  master.pokemon.forEach((entry, index) => {
    if (!isObject(entry)) {
      return
    }
    const path = `/pokemon/${index}`
    const id = typeof entry.id === 'string' ? entry.id : ''
    const dexNo = typeof entry.dexNo === 'number' ? entry.dexNo : NaN
    const species = typeof entry.species === 'string' ? entry.species : ''
    const form = entry.form === null || typeof entry.form === 'string' ? entry.form : null

    if (id) {
      if (byId.has(id)) {
        issues.push(issue(file, `${path}/id`, `公開IDが重複しています: ${id}`))
      } else {
        byId.set(id, { species, form })
      }
    }

    if (Number.isInteger(dexNo)) {
      const expected = expectedPublicId(dexNo, form)
      if (expected === null) {
        issues.push(issue(file, `${path}/form`, `公開IDに対応するすがたが未登録です: ${String(form)}`))
      } else if (id && id !== expected) {
        issues.push(issue(file, `${path}/id`, `公開IDが種族・すがたと一致しません: ${id} / ${expected}`))
      }
    }

    const speciesForm = `${species}\0${String(form)}`
    const previousId = seenSpeciesForms.get(speciesForm)
    if (previousId) {
      issues.push(issue(file, `${path}/species`, `種族とすがたの組が重複しています: ${species} / ${String(form)}`))
    } else if (species) {
      seenSpeciesForms.set(speciesForm, id)
    }

    if (isObject(entry.verifiedBy)) {
      for (const [field, refs] of Object.entries(entry.verifiedBy)) {
        checkSourceRefs(file, `${path}/verifiedBy/${field}`, refs, knownSources, issues)
      }
    }

    if (!Array.isArray(entry.ingredientSlots)) {
      return
    }
    entry.ingredientSlots.forEach((slot, slotIndex) => {
      if (!isObject(slot) || !Array.isArray(slot.candidates)) {
        return
      }
      const customizable = species === 'ミュウ' && form === null
      if ((slot.customizable === true) !== customizable) {
        issues.push(issue(file, `${path}/ingredientSlots/${slotIndex}/customizable`, '変更可能な食材枠の指定が種族・すがたと一致しません'))
      }
      if (species === 'ダークライ' && slot.candidates.length) {
        issues.push(issue(file, `${path}/ingredientSlots/${slotIndex}/candidates`, 'ダークライの食材枠に固定値は登録できません'))
      }
      const seenNames = new Set<string>()
      slot.candidates.forEach((candidate, candidateIndex) => {
        if (!isObject(candidate)) {
          return
        }
        const candidatePath = `${path}/ingredientSlots/${slotIndex}/candidates/${candidateIndex}`
        if (typeof candidate.name === 'string') {
          if (seenNames.has(candidate.name)) {
            issues.push(issue(file, `${candidatePath}/name`, `同一枠の食材が重複しています: ${candidate.name}`))
          }
          seenNames.add(candidate.name)
        }
        checkSourceRefs(file, `${candidatePath}/verifiedBy`, candidate.verifiedBy, knownSources, issues)
      })
    })
  })

  return byId
}

function validateEvolutionIntegrity(
  evolutions: unknown,
  masterIds: Map<string, { species: string; form: string | null }>,
  issues: ValidationIssue[],
): void {
  const file = PUBLISHED_DATA_FILES.evolutions
  if (!isObject(evolutions) || !Array.isArray(evolutions.evolutions)) {
    return
  }

  collectDateIssues(file, '/asOf', evolutions.asOf, issues)
  if (isObject(evolutions.verification) && isObject(evolutions.verification.sources)) {
    for (const [sourceId, source] of Object.entries(evolutions.verification.sources)) {
      if (isObject(source)) {
        collectDateIssues(file, `/verification/sources/${sourceId}/checkedOn`, source.checkedOn, issues)
      }
    }
  }

  const knownSources = sourceIdsOf(evolutions)
  const children = new Map<string, string[]>()
  const seenEdges = new Set<string>()

  evolutions.evolutions.forEach((entry, index) => {
    if (!isObject(entry)) {
      return
    }
    const path = `/evolutions/${index}`
    const from = typeof entry.from === 'string' ? entry.from : ''
    const to = typeof entry.to === 'string' ? entry.to : ''

    if (from && !masterIds.has(from)) {
      issues.push(issue(file, `${path}/from`, `進化元の参照切れです: ${from}`))
    }
    if (to && !masterIds.has(to)) {
      issues.push(issue(file, `${path}/to`, `進化先の参照切れです: ${to}`))
    }
    if (from && to && from === to) {
      issues.push(issue(file, path, `進化が自己参照しています: ${from}`))
    }
    const edge = `${from}\0${to}`
    if (from && to) {
      if (seenEdges.has(edge)) {
        issues.push(issue(file, path, `進化関係が重複しています: ${from} -> ${to}`))
      }
      seenEdges.add(edge)
      const next = children.get(from) ?? []
      next.push(to)
      children.set(from, next)
    }
    checkSourceRefs(file, `${path}/verifiedBy`, entry.verifiedBy, knownSources, issues)
  })

  const visiting = new Set<string>()
  const visited = new Set<string>()
  const visit = (node: string, trail: string[]): void => {
    if (visited.has(node)) {
      return
    }
    if (visiting.has(node)) {
      issues.push(issue(file, '/evolutions', `進化関係に循環があります: ${[...trail, node].join(' -> ')}`))
      return
    }
    visiting.add(node)
    for (const child of children.get(node) ?? []) {
      visit(child, [...trail, node])
    }
    visiting.delete(node)
    visited.add(node)
  }

  for (const node of children.keys()) {
    visit(node, [])
  }
}

function validateObservationIntegrity(observations: unknown, issues: ValidationIssue[]): void {
  const file = PUBLISHED_DATA_FILES.observations
  if (!Array.isArray(observations)) {
    return
  }
  const seen = new Set<string>()
  observations.forEach((entry, index) => {
    if (!isObject(entry)) {
      return
    }
    const path = `/${index}`
    collectDateIssues(file, `${path}/checkedOn`, entry.checkedOn, issues)
    const species = typeof entry.species === 'string' ? entry.species : ''
    const form = entry.form === null || typeof entry.form === 'string' ? entry.form : null
    const key = `${species}\0${String(form)}`
    if (seen.has(key)) {
      issues.push(issue(file, path, `スキル記録が重複しています: ${species} / ${String(form)}`))
    }
    seen.add(key)
  })
}

function validateFeatureIntegrity(features: unknown, issues: ValidationIssue[]): void {
  const file = PUBLISHED_DATA_FILES.features
  if (!isObject(features) || !isObject(features.descriptor) || !isObject(features.ingredients)) {
    return
  }
  const dimensions = features.descriptor.dimensions
  if (typeof dimensions !== 'number') {
    return
  }
  for (const [name, vectors] of Object.entries(features.ingredients)) {
    if (!Array.isArray(vectors)) {
      continue
    }
    vectors.forEach((vector, index) => {
      if (Array.isArray(vector) && vector.length !== dimensions) {
        issues.push(
          issue(
            file,
            `/ingredients/${name}/${index}`,
            `特徴量の長さが記述子と一致しません: ${vector.length} / ${dimensions}`,
          ),
        )
      }
    })
  }
}

export function validatePublishedData(documents: PublishedDataDocuments = loadPublishedData()): ValidationIssue[] {
  const schemaIssues = validateSchemaDocuments()
  if (schemaIssues.length > 0) {
    return schemaIssues
  }

  const ajv = createAjv()
  const schemas = loadSchemaDocuments()
  ajv.addSchema(schemas[SCHEMA_FILES.verification] as AnySchema, SCHEMA_FILES.verification)
  ajv.addSchema(schemas[SCHEMA_FILES.master] as AnySchema, SCHEMA_FILES.master)
  ajv.addSchema(schemas[SCHEMA_FILES.evolutions] as AnySchema, SCHEMA_FILES.evolutions)
  ajv.addSchema(schemas[SCHEMA_FILES.observations] as AnySchema, SCHEMA_FILES.observations)
  ajv.addSchema(schemas[SCHEMA_FILES.features] as AnySchema, SCHEMA_FILES.features)

  const issues: ValidationIssue[] = [
    ...validateAgainstSchema(ajv, SCHEMA_FILES.master, PUBLISHED_DATA_FILES.master, documents.master),
    ...validateAgainstSchema(ajv, SCHEMA_FILES.evolutions, PUBLISHED_DATA_FILES.evolutions, documents.evolutions),
    ...validateAgainstSchema(
      ajv,
      SCHEMA_FILES.observations,
      PUBLISHED_DATA_FILES.observations,
      documents.observations,
    ),
    ...validateAgainstSchema(ajv, SCHEMA_FILES.features, PUBLISHED_DATA_FILES.features, documents.features),
  ]

  const masterIds = validateMasterIntegrity(documents.master, issues)
  validateEvolutionIntegrity(documents.evolutions, masterIds, issues)
  validateObservationIntegrity(documents.observations, issues)
  validateFeatureIntegrity(documents.features, issues)
  return issues
}
