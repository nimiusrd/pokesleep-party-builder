import type { BerryMatch } from './berryIcon.ts'

export type OcrBox = {
  text: string
  score: number
  x: number
  y: number
  width: number
  height: number
}

export type FieldStatus = 'ok' | 'corrected' | 'needs-review' | 'unread'

export type ExtractedText = {
  raw: string | null
  value: string | null
  status: FieldStatus
  score: number | null
}

export type ExtractedNumber = {
  raw: string | null
  value: number | null
  status: FieldStatus
  score: number | null
}

export type IngredientDraft = {
  name: ExtractedText
  count: ExtractedNumber
  candidate: string | null
  candidateScore: number | null
  alternatives?: string[]
}

export type DetailExtraction = {
  nickname: ExtractedText
  speciesHint: ExtractedText
  level: ExtractedNumber
  sp: ExtractedNumber
  observedInventory: ExtractedNumber
  berry?: BerryMatch
  berryCount?: ExtractedNumber
  subskillLocks?: (boolean | null)[]
  nature: ExtractedText
  mainSkill: ExtractedText
  mainSkillLevel: ExtractedNumber
  ingredients: [IngredientDraft, IngredientDraft, IngredientDraft]
  subskills: [ExtractedText, ExtractedText, ExtractedText, ExtractedText, ExtractedText]
}

export type ImageSize = {
  width: number
  height: number
}

export type IngredientFeatureVector = number[]

export type IngredientFeatureDictionary = {
  version: number
  feature: string
  background: [number, number, number]
  threshold: number
  binsPerChannel: number
  ingredients: Record<string, IngredientFeatureVector[]>
}

export type PixelBuffer = {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}
