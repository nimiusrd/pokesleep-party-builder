import type { ExtractedNumber, ExtractedText, FieldStatus } from './types.ts'

export function unreadText(): ExtractedText {
  return { raw: null, value: null, status: 'unread', score: null }
}

export function emptyText(): ExtractedText {
  return { raw: null, value: null, status: 'empty', score: null }
}

export function unreadNumber(): ExtractedNumber {
  return { raw: null, value: null, status: 'unread', score: null }
}

export function emptyNumber(): ExtractedNumber {
  return { raw: null, value: null, status: 'empty', score: null }
}

export function textField(
  raw: string | null,
  value: string | null,
  status: FieldStatus,
  score: number | null,
): ExtractedText {
  return { raw, value, status, score }
}

export function numberField(
  raw: string | null,
  value: number | null,
  status: FieldStatus,
  score: number | null,
): ExtractedNumber {
  return { raw, value, status, score }
}

export function reviewIfLowScore(score: number | null, fallback: FieldStatus): FieldStatus {
  if (score != null && score < 0.7) {
    return 'needs-review'
  }
  return fallback
}
