import { MAIN_SKILL_ALIASES, MAIN_SKILL_MASTER, MAIN_SKILLS, MEW_SKILL_OPTIONS } from './dictionaries.ts'
import { correctAgainstDictionary, type CorrectionResult } from './correct.ts'
import { normalizeOcrText } from './normalize.ts'

const CHANGEABLE_SKILLS = new Set(['ゆびをふる', 'スキルコピー', 'へんしん', 'ものまね', 'オールマイティー'])

export function isChangeableMainSkill(skill: string | null): boolean {
  if (!skill) return false
  if (parseMewSkill(skill)) return true
  return CHANGEABLE_SKILLS.has(skill) || CHANGEABLE_SKILLS.has(identifyMainSkill(skill))
}

function masterName(value: string): string | null {
  const normalized = normalizeOcrText(value)
  return MAIN_SKILL_MASTER.find((entry) => normalizeOcrText(entry) === normalized) ?? null
}

function putIdentification(map: Record<string, string>, from: string, to: string): void {
  map[normalizeOcrText(from)] = to
}

// 括弧内は個体の現在の設定。種族の分類や、ほかの固有名の括弧内とは扱いが異なる。
export function parseMewSkill(value: string) {
  const text = normalizeOcrText(value)
  if (text !== 'オールマイティー' && !text.startsWith('オールマイティー(')) return null
  const effect = MEW_SKILL_OPTIONS.find((name) => text === `オールマイティー(${name})`) ?? null
  return { display: effect ? text : value, effect }
}

function buildMainSkillIdentification(): Record<string, string> {
  const map: Record<string, string> = {}

  for (const master of MAIN_SKILL_MASTER) {
    putIdentification(map, master, master)
  }

  for (const skill of MAIN_SKILLS) {
    const key = normalizeOcrText(skill)
    if (!(key in map)) {
      putIdentification(map, skill, skill)
    }
  }

  for (const [screen, identified] of Object.entries(MAIN_SKILL_ALIASES)) {
    putIdentification(map, screen, identified)
  }

  for (const effect of MEW_SKILL_OPTIONS) {
    putIdentification(map, `オールマイティー(${effect})`, 'オールマイティー')
  }

  return map
}

// 識別の正。画面表記（正規化後）から識別名への対応表。
export const MAIN_SKILL_IDENTIFICATION: Record<string, string> = buildMainSkillIdentification()

function assembleFromMasterNames(normalized: string): void {
  if (normalized in MAIN_SKILL_IDENTIFICATION) {
    return
  }

  for (const master of MAIN_SKILL_MASTER) {
    const inner = normalizeOcrText(master)
    const suffix = `(${inner})`
    if (normalized.endsWith(suffix) && normalized.length > suffix.length) {
      const outer = normalized.slice(0, -suffix.length)
      if (outer !== '' && !outer.includes('(') && !outer.includes(')')) {
        MAIN_SKILL_IDENTIFICATION[normalized] = master
        return
      }
    }
  }

  for (const master of MAIN_SKILL_MASTER) {
    const outer = normalizeOcrText(master)
    const prefix = `${outer}(`
    if (normalized.startsWith(prefix) && normalized.endsWith(')') && normalized.length > prefix.length + 1) {
      const inner = normalized.slice(prefix.length, -1)
      if (inner !== '' && !inner.includes('(') && !inner.includes(')')) {
        MAIN_SKILL_IDENTIFICATION[normalized] = master
        return
      }
    }
  }
}

export function identifyMainSkill(raw: string): string {
  const normalized = normalizeOcrText(raw)
  if (normalized === '') {
    return raw
  }

  const mapped = MAIN_SKILL_IDENTIFICATION[normalized]
  if (mapped) {
    return mapped
  }
  if (parseMewSkill(raw)) return raw

  assembleFromMasterNames(normalized)
  return MAIN_SKILL_IDENTIFICATION[normalized] ?? raw
}

export function isIdentifiedMainSkill(value: string): boolean {
  const identified = identifyMainSkill(value)
  if (masterName(identified)) {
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

  const mew = parseMewSkill(raw)
  if (mew) return { raw, value: mew.display, corrected: mew.display !== raw }

  const identified = identifyMainSkill(raw)
  if (masterName(identified) && normalizeOcrText(identified) !== normalized) {
    return { raw, value: identified, corrected: true }
  }

  if (masterName(identified)) {
    return { raw, value: identified, corrected: identified !== raw }
  }

  return correctAgainstDictionary(raw, MAIN_SKILLS, options)
}
