import { foldDakuten, normalizeOcrText } from './normalize.ts'

export type CorrectionResult = {
  raw: string
  value: string
  corrected: boolean
}

export type CorrectionOptions = { ignoreDakuten?: boolean; allowExtraChar?: boolean; ignoreCase?: boolean }

function uniqueMatch(candidates: string[]): string | null {
  const unique = [...new Set(candidates)]
  return unique.length === 1 ? unique[0] : null
}

export function correctAgainstDictionary(
  raw: string,
  dictionary: readonly string[],
  options: CorrectionOptions = {},
): CorrectionResult {
  const normalized = normalizeOcrText(raw)
  if (normalized === '') {
    return { raw, value: raw, corrected: false }
  }

  const exact = dictionary.find((entry) => normalizeOcrText(entry) === normalized)
  if (exact) {
    return { raw, value: exact, corrected: exact !== raw }
  }

  if (options.ignoreCase) {
    const upper = normalized.toUpperCase()
    const unique = uniqueMatch(dictionary.filter((entry) => normalizeOcrText(entry).toUpperCase() === upper))
    if (unique) return { raw, value: unique, corrected: true }
  }

  if (options.ignoreDakuten) {
    const folded = foldDakuten(normalized)
    const matches = dictionary.filter((entry) => foldDakuten(entry) === folded)
    const unique = uniqueMatch(matches)
    if (unique) {
      return { raw, value: unique, corrected: true }
    }
  }

  if (options.allowExtraChar && normalized.length >= 2) {
    const matches: string[] = []
    for (let index = 0; index < normalized.length; index += 1) {
      const shortened = `${normalized.slice(0, index)}${normalized.slice(index + 1)}`
      for (const entry of dictionary) {
        if (normalizeOcrText(entry) === shortened) {
          matches.push(entry)
        }
      }
    }
    const unique = uniqueMatch(matches)
    if (unique) {
      return { raw, value: unique, corrected: true }
    }
  }

  return { raw, value: raw, corrected: false }
}

export function suggestSpecies(displayName: string, dictionary: readonly string[]): string | null {
  const normalized = normalizeOcrText(displayName)
  const matches = dictionary.filter((entry) => normalizeOcrText(entry) === normalized)
  return uniqueMatch(matches)
}
