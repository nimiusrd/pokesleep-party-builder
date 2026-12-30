export function blankToNull(value: string | null | undefined): string | null {
  if (value == null) {
    return null
  }

  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export function parseOptionalNumber(value: string): number | null {
  const trimmed = value.trim()
  if (trimmed === '') {
    return null
  }

  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) {
    throw new Error('数値として読めない入力があります。')
  }

  return parsed
}

export function numberToInput(value: number | null): string {
  return value == null ? '' : String(value)
}

export function textToInput(value: string | null): string {
  return value ?? ''
}
