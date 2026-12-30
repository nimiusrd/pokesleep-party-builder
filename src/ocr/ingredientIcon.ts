import type {
  ImageSize,
  IngredientFeatureDictionary,
  IngredientFeatureVector,
  OcrBox,
  PixelBuffer,
} from './types.ts'
import { boxCenter, scaleFromReference } from './geometry.ts'

export const INGREDIENT_FEATURE_SIZE = 125
export const INGREDIENT_MATCH_THRESHOLD = 0.985
export const DEFAULT_BACKGROUND: [number, number, number] = [255, 252, 231]

const REFERENCE_WIDTH = 1206
const REFERENCE_HEIGHT = 2622
const CROP_SIZE = 124
const CROP_CENTERS_X = [594, 792, 990]
const HEADER_Y = 361
const QUANTITY_MASK_X = 84
const QUANTITY_MASK_Y = 110

export type IngredientCrop = {
  x: number
  y: number
  size: number
  slotIndex: number
}

function l2Normalize(values: number[]): number[] {
  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0))
  if (norm === 0) {
    return values.map(() => 0)
  }
  return values.map((value) => value / norm)
}

function cosineSimilarity(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length)
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index]
    leftNorm += left[index] * left[index]
    rightNorm += right[index] * right[index]
  }
  if (leftNorm === 0 || rightNorm === 0) {
    return 0
  }
  return dot / Math.sqrt(leftNorm * rightNorm)
}

function binIndex(component: number): number | null {
  if (component < -0.25 || component > 1) {
    return null
  }
  const scaled = (component + 0.25) / 1.25
  return Math.min(4, Math.max(0, Math.floor(scaled * 5)))
}

export function extractIngredientFeature(
  pixels: PixelBuffer,
  background: [number, number, number] = DEFAULT_BACKGROUND,
): IngredientFeatureVector {
  const histogram = new Array<number>(INGREDIENT_FEATURE_SIZE).fill(0)
  const { width, height, data } = pixels

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const vr = background[0] - data[offset]
      const vg = background[1] - data[offset + 1]
      const vb = background[2] - data[offset + 2]
      const magnitudeSq = vr * vr + vg * vg + vb * vb
      if (magnitudeSq === 0) {
        continue
      }
      const magnitude = Math.sqrt(magnitudeSq)
      const bx = binIndex(vr / magnitude)
      const by = binIndex(vg / magnitude)
      const bz = binIndex(vb / magnitude)
      if (bx == null || by == null || bz == null) {
        continue
      }
      histogram[bx * 25 + by * 5 + bz] += magnitudeSq
    }
  }

  return l2Normalize(histogram.map((value) => Math.sqrt(value)))
}

export function quantizeFeature(vector: IngredientFeatureVector): number[] {
  return l2Normalize(vector).map((value) => Math.round(value * 255))
}

export function restoreFeature(vector: number[]): IngredientFeatureVector {
  return l2Normalize(vector.map((value) => value / 255))
}

export function planIngredientCrops(
  size: ImageSize,
  quantityBoxes: Array<OcrBox | null>,
): Array<IngredientCrop | null> {
  const scale = scaleFromReference(size, REFERENCE_WIDTH, REFERENCE_HEIGHT)
  const cropSize = Math.max(24, Math.round(CROP_SIZE * ((scale.x + scale.y) / 2)))
  const third = quantityBoxes[2]
  const anchorY = third ? boxCenter(third).y : null

  return [0, 1, 2].map((slotIndex) => {
    const quantity = quantityBoxes[slotIndex]
    if (!quantity && anchorY == null) {
      return null
    }

    const centerX = quantity
      ? boxCenter(quantity).x
      : CROP_CENTERS_X[slotIndex] * scale.x
    const centerY = quantity
      ? boxCenter(quantity).y - 80 * scale.y
      : (anchorY ?? 0) - 80 * scale.y

    if (!quantity && slotIndex !== 2 && !quantityBoxes[2]) {
      return null
    }

    const x = Math.round(centerX - cropSize / 2)
    const y = Math.round(centerY - cropSize / 2)
    return { x, y, size: cropSize, slotIndex }
  })
}

export function cropIngredientPixels(
  image: PixelBuffer,
  crop: IngredientCrop,
): PixelBuffer | null {
  const scaleY = image.height / REFERENCE_HEIGHT
  const headerLimit = HEADER_Y * scaleY
  const startX = Math.max(0, crop.x)
  const startY = Math.max(0, crop.y)
  const endX = Math.min(image.width, crop.x + crop.size)
  const endY = Math.min(image.height, crop.y + crop.size)
  const width = endX - startX
  const height = endY - startY

  if (width < 8 || height < 8) {
    return null
  }

  if (crop.slotIndex === 0) {
    const visibleTop = Math.max(startY, headerLimit)
    const visibleHeight = endY - visibleTop
    if (visibleHeight < crop.size * (4 / 24)) {
      return null
    }
  }

  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceX = startX + x
      const sourceY = startY + y
      const dest = (y * width + x) * 4
      const localX = sourceX - crop.x
      const localY = sourceY - crop.y
      const maskedQuantity = localX > QUANTITY_MASK_X * (crop.size / CROP_SIZE) && localY > QUANTITY_MASK_Y * (crop.size / CROP_SIZE)
      const maskedHeader = crop.slotIndex === 0 && sourceY < headerLimit
      if (maskedQuantity || maskedHeader) {
        data[dest] = DEFAULT_BACKGROUND[0]
        data[dest + 1] = DEFAULT_BACKGROUND[1]
        data[dest + 2] = DEFAULT_BACKGROUND[2]
        data[dest + 3] = 255
        continue
      }
      const source = (sourceY * image.width + sourceX) * 4
      data[dest] = image.data[source]
      data[dest + 1] = image.data[source + 1]
      data[dest + 2] = image.data[source + 2]
      data[dest + 3] = image.data[source + 3] ?? 255
    }
  }

  return { width, height, data }
}

export function matchIngredientFeature(
  feature: IngredientFeatureVector,
  dictionary: IngredientFeatureDictionary,
): { name: string; score: number } | null {
  const restoredQuery = l2Normalize(feature)
  let bestName: string | null = null
  let bestScore = -1

  for (const [name, vectors] of Object.entries(dictionary.ingredients)) {
    for (const raw of vectors) {
      const candidate = raw.length === INGREDIENT_FEATURE_SIZE && raw.some((value) => value > 1)
        ? restoreFeature(raw)
        : l2Normalize(raw)
      const score = cosineSimilarity(restoredQuery, candidate)
      if (score > bestScore) {
        bestScore = score
        bestName = name
      }
    }
  }

  if (!bestName || bestScore < (dictionary.threshold || INGREDIENT_MATCH_THRESHOLD)) {
    return null
  }

  return { name: bestName, score: bestScore }
}

export function mergeIngredientDictionaries(
  shipped: IngredientFeatureDictionary,
  local: Record<string, IngredientFeatureVector[]>,
): IngredientFeatureDictionary {
  const ingredients: Record<string, IngredientFeatureVector[]> = { ...shipped.ingredients }
  for (const [name, vectors] of Object.entries(local)) {
    const current = ingredients[name] ?? []
    ingredients[name] = [...current, ...vectors].slice(0, 2)
  }
  return { ...shipped, ingredients }
}
