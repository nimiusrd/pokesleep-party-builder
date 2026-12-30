import { MAIN_SKILL_MASTER, MAIN_SKILLS } from './dictionaries.ts'
import { correctAgainstDictionary, type CorrectionResult } from './correct.ts'
import { normalizeOcrText } from './normalize.ts'

function masterMatch(value: string): string | null {
  const normalized = normalizeOcrText(value)
  return MAIN_SKILL_MASTER.find((entry) => normalizeOcrText(entry) === normalized) ?? null
}

function parseHalfwidthSkill(value: string): { outer: string; inner: string } | null {
  const match = /^([^()]+)\(([^()]+)\)$/.exec(value)
  if (!match) {
    return null
  }
  return { outer: match[1], inner: match[2] }
}

export function identifyMainSkill(raw: string): string {
  const normalized = normalizeOcrText(raw)
  if (normalized === '') {
    return raw
  }

  const exact = masterMatch(normalized)
  if (exact) {
    return exact
  }

  const parsed = parseHalfwidthSkill(normalized)
  if (!parsed) {
    return raw
  }

  const inner = masterMatch(parsed.inner)
  if (inner) {
    return inner
  }

  const outer = masterMatch(parsed.outer)
  if (outer) {
    return outer
  }

  return raw
}

export function isIdentifiedMainSkill(value: string): boolean {
  const identified = identifyMainSkill(value)
  if (masterMatch(identified)) {
    return true
  }
  return MAIN_SKILLS.some((entry) => normalizeOcrText(entry) === normalizeOcrText(identified))
}

export function correctMainSkill(
  raw: string,
  options: { allowExtraChar?: boolean } = {},
): CorrectionResult {
  const normalized = normalizeOcrText(raw)
  if (normalized === '') {
    return { raw, value: raw, corrected: false }
  }

  const identified = identifyMainSkill(raw)
  if (masterMatch(identified) && normalizeOcrText(identified) !== normalized) {
    return { raw, value: identified, corrected: true }
  }

  if (masterMatch(identified)) {
    return { raw, value: identified, corrected: identified !== raw }
  }

  return correctAgainstDictionary(raw, MAIN_SKILLS, options)
}
