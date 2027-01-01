import type { BerryMatch } from './berryIcon.ts'
import type { RibbonMatch } from './ribbonIcon.ts'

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
  state?: IngredientState
  image?: IngredientRanking
}

export type DetailExtraction = {
  nickname: ExtractedText
  speciesHint: ExtractedText
  level: ExtractedNumber
  sp: ExtractedNumber
  observedInventory: ExtractedNumber
  ribbon?: RibbonMatch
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

export type IngredientState = 'locked' | 'unlocked' | 'unknown'

export type IngredientSample = {
  state: IngredientState
  clipped: boolean
  vector: IngredientFeatureVector
  // 上から4帯。マスクで十分に見えない帯は空欄。
  bands: (IngredientFeatureVector | null)[]
}

export type IngredientFeature = IngredientSample & { visibleRatio: number }
export type IngredientCandidate = { name: string; score: number }
export type IngredientRanking = {
  candidates: IngredientCandidate[]
  // 入力対象外の食材を除いたとき、繰り上がった候補を画像の首位として扱わない。
  firstExcluded?: boolean
  margin: number | null
  visibleRatio: number
  clipped: boolean
  state: IngredientState
  // 画像単独の採用条件。入力時には種族・個数との整合も検査する。
  accepted: boolean
}

export type IngredientFeatureDictionary = {
  version: number
  feature: string
  background: [number, number, number]
  threshold: number
  binsPerChannel: number
  ingredients: Record<string, IngredientFeatureVector[]>
  samples?: Record<string, IngredientSample[]>
}

export type PixelBuffer = {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}
