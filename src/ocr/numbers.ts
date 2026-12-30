import { stripFieldLabels } from './normalize.ts'

export function parseLevel(raw: string | null): number | null {
  if (raw == null) {
    return null
  }
  const digits = stripFieldLabels(raw).replace(/[^\d]/g, '')
  if (digits === '') {
    return null
  }
  const value = Number(digits)
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    return null
  }
  return value
}

export function parseSp(raw: string | null): number | null {
  if (raw == null) {
    return null
  }
  const digits = stripFieldLabels(raw).replace(/[^\d]/g, '')
  if (digits === '') {
    return null
  }
  const value = Number(digits)
  if (!Number.isInteger(value) || value < 0) {
    return null
  }
  return value
}

export function parseSkillLevel(raw: string | null): number | null {
  if (raw == null) {
    return null
  }
  const digits = stripFieldLabels(raw).replace(/[^\d]/g, '')
  if (digits === '') {
    return null
  }
  const value = Number(digits)
  if (!Number.isInteger(value) || value < 1 || value > 8) {
    return null
  }
  return value
}

export function parseIngredientCount(raw: string | null): number | null {
  if (raw == null) {
    return null
  }

  let normalized = stripFieldLabels(raw).replace(/[×xX]/g, '')
  if (/^l$/i.test(normalized) || /l$/i.test(normalized)) {
    normalized = normalized.replace(/l$/i, '1')
  }
  const digits = normalized.replace(/[^\d]/g, '')
  if (digits === '') {
    return null
  }
  const value = Number(digits)
  if (!Number.isInteger(value) || value < 0 || value > 99) {
    return null
  }
  return value
}

export function isLevelToken(text: string): boolean {
  return /^(?:lv|LV|Lv)?\.?\s*\d{1,3}$/.test(text.normalize('NFKC').replace(/\s+/g, ''))
}

export function isSpToken(text: string): boolean {
  return /^(?:sp|SP)?\s*[\d,]{1,7}$/.test(text.normalize('NFKC'))
}
