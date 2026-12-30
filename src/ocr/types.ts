export type ScreenKind = 'party' | 'detail'

export type OcrBox = {
  text: string
  score: number
  x: number
  y: number
  width: number
  height: number
}

export type FieldStatus = 'ok' | 'corrected' | 'needs-review' | 'unread' | 'empty'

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

export type PartySlotDraft = {
  index: number
  occupancy: 'filled' | 'empty' | 'unread'
  displayName: ExtractedText
  level: ExtractedNumber
}

export type PartyExtraction = {
  kind: 'party'
  slots: [PartySlotDraft, PartySlotDraft, PartySlotDraft, PartySlotDraft, PartySlotDraft]
}

export type IngredientDraft = {
  name: ExtractedText
  count: ExtractedNumber
  candidate: string | null
  candidateScore: number | null
}

export type DetailExtraction = {
  kind: 'detail'
  nickname: ExtractedText
  speciesHint: ExtractedText
  level: ExtractedNumber
  sp: ExtractedNumber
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
