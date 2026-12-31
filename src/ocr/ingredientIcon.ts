import type {
  ImageSize,
  IngredientFeatureDictionary,
  IngredientFeatureVector,
  OcrBox,
  PixelBuffer,
} from './types.ts'
import { boxCenter } from './geometry.ts'
import { ingredientGrid } from './ingredientLayout.ts'
import { normalizeOcrText } from './normalize.ts'

export const INGREDIENT_FEATURE_SIZE = 125
export const INGREDIENT_MATCH_THRESHOLD = 0.985
export const DEFAULT_BACKGROUND: [number, number, number] = [255, 252, 231]

export type IngredientCrop = {
  x: number
  y: number
  size: number
  slotIndex: number
  headerLimit?: number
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
  boxes: OcrBox[] = [],
): Array<IngredientCrop | null> {
  const grid = ingredientGrid(size, quantityBoxes)
  if (!grid) return [null, null, null]
  const { pitch, labelY, iconX } = grid
  const cropSize = Math.round(pitch * 0.625)
  const header = boxes.filter((box) => /^(SP|Lv[.]?\d+)/i.test(normalizeOcrText(box.text)) &&
    box.x < iconX - pitch && box.y < labelY)
  const headerLimit = Math.ceil(Math.max(0, ...header.map((box) => box.y + box.height + pitch * 0.15)))
  return [0, 1, 2].map((slotIndex) => {
    const centerX = iconX + slotIndex * pitch
    const centerY = labelY - 0.405 * pitch
    const x = Math.round(centerX - cropSize / 2)
    const y = Math.round(centerY - cropSize / 2)
    const locked = boxes.some((box) =>
      /^(?:Lv[.]?(?:30|60)|ロック|未解放|🔒)$/i.test(normalizeOcrText(box.text)) &&
      Math.abs(boxCenter(box).x - centerX) < pitch / 2 &&
      Math.abs(boxCenter(box).y - centerY) < pitch / 2)
    if (locked || x < 0 || x + cropSize > size.width || y < 0 || y + cropSize > size.height) return null
    if (slotIndex === 0 && y + cropSize - headerLimit < cropSize / 6) return null
    return { x, y, size: cropSize, slotIndex, headerLimit }
  })
}

export function cropIngredientPixels(
  image: PixelBuffer,
  crop: IngredientCrop,
): PixelBuffer | null {
  const headerLimit = crop.headerLimit ?? 0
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
      const maskedQuantity = localX > crop.size * 0.68 && localY > crop.size * 0.89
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
): { name: string; score: number; alternatives?: string[] } | null {
  const restoredQuery = l2Normalize(feature)
  const threshold = dictionary.threshold || INGREDIENT_MATCH_THRESHOLD
  const matches: Array<{ name: string; score: number }> = []

  for (const [name, vectors] of Object.entries(dictionary.ingredients)) {
    let bestScore = -1
    for (const raw of vectors) {
      const candidate = raw.length === INGREDIENT_FEATURE_SIZE && raw.some((value) => value > 1)
        ? restoreFeature(raw)
        : l2Normalize(raw)
      bestScore = Math.max(bestScore, cosineSimilarity(restoredQuery, candidate))
    }
    if (bestScore >= threshold) matches.push({ name, score: bestScore })
  }

  // 同点は辞書順を維持し、すがたや枠で絞り込めるよう次点以降も残す。
  const [first, ...rest] = matches.sort((a, b) => b.score - a.score)
  return first ? { ...first, alternatives: rest.map((match) => match.name) } : null
}

export function mergeIngredientDictionaries(
  shipped: IngredientFeatureDictionary,
  local: Record<string, IngredientFeatureVector[]>,
): IngredientFeatureDictionary {
  // 同点の場合は端末で確認した見本を優先する。
  const ingredients: Record<string, IngredientFeatureVector[]> = Object.create(null)
  for (const [name, vectors] of Object.entries(local)) {
    if (!Array.isArray(vectors)) continue
    const confirmed = vectors.filter((vector) =>
      Array.isArray(vector) && vector.length === INGREDIENT_FEATURE_SIZE && vector.every(Number.isFinite),
    )
    if (confirmed.length) ingredients[name] = confirmed.slice(-2)
  }
  for (const [name, vectors] of Object.entries(shipped.ingredients)) {
    ingredients[name] = [...(ingredients[name] ?? []), ...vectors]
  }
  return { ...shipped, ingredients }
}
