import type {
  ImageSize,
  IngredientCandidate,
  IngredientFeature,
  IngredientFeatureDictionary,
  IngredientPartialDictionary,
  IngredientRanking,
  IngredientSample,
  IngredientFeatureVector,
  IngredientState,
  OcrBox,
  PixelBuffer,
} from './types.ts'
import { boxCenter, sameRow, unionBoxes } from './geometry.ts'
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
  headerLimit: number
  state: IngredientState
  locks: OcrBox[]
  quantity: OcrBox | null
}

function l2Normalize(values: number[]): number[] {
  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0))
  if (norm === 0) {
    return values.map(() => 0)
  }
  return values.map((value) => value / norm)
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
      if (!data[offset + 3]) continue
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

function lockLabels(boxes: OcrBox[]) {
  return boxes.flatMap((box) => {
    const text = normalizeOcrText(box.text)
    if (/^(?:ロック|未解放|🔒|(?:🔒)?Lv[.]?(?:30|60))$/i.test(text)) return [box]
    if (!/^(?:🔒)?Lv[.]?$/i.test(text)) return []
    const number = boxes.find((other) => /^(30|60)$/.test(normalizeOcrText(other.text)) &&
      sameRow(box, other) && other.x > box.x && other.x - box.x - box.width < box.height)
    return number ? [unionBoxes([box, number])!] : []
  })
}

export function planIngredientCrops(
  size: ImageSize,
  quantityBoxes: Array<OcrBox | null>,
  boxes: OcrBox[] = [],
  level: number | null = null,
): Array<IngredientCrop | null> {
  const grid = ingredientGrid(size, quantityBoxes)
  if (!grid) return [null, null, null]
  const { pitch, labelY, iconX } = grid
  const cropSize = Math.round(pitch * 0.625)
  const labels = lockLabels(boxes)
  const header = boxes.filter((box) => /^(SP|Lv[.]?\d+)/i.test(normalizeOcrText(box.text)) &&
    box.x < iconX - pitch && box.y < labelY)
  const headerLimit = Math.ceil(Math.max(0, ...header.map((box) => box.y + box.height + pitch * 0.15)))
  return [1, 30, 60].map((unlock, slotIndex) => {
    const centerX = iconX + slotIndex * pitch
    const centerY = labelY - 0.405 * pitch
    const x = Math.round(centerX - cropSize / 2)
    const y = Math.round(centerY - cropSize / 2)
    if (cropSize < 8 || x + cropSize <= 0 || x >= size.width || y >= size.height) return null
    const limit = slotIndex === 0 ? headerLimit : 0
    // 初期枠は画像照合に必要な面積が残らなくても、見切れを種族からの補完に伝える。
    if (slotIndex !== 0 && y + cropSize < cropSize / 6) return null

    const locks = slotIndex === 0 ? [] : labels.filter((box) => {
      const digits = normalizeOcrText(box.text).match(/(30|60)$/)
      return (!digits || Number(digits[1]) === unlock) &&
        Math.abs(boxCenter(box).x - centerX) < pitch / 2 &&
        Math.abs(boxCenter(box).y - centerY) < pitch / 2
    })
    // ラベルがないことは解放の証拠にならない。撮影時のLvと矛盾する場合も保留する。
    let state: IngredientState = slotIndex === 0 ? 'unlocked' : 'unknown'
    if (level != null && Number.isInteger(level) && level >= 1 && level <= 100) {
      state = level < unlock ? 'locked' : 'unlocked'
    }
    if (locks.length) {
      state = locks.some((box) => box.score >= 0.7) && state !== 'unlocked' ? 'locked' : 'unknown'
    }
    const quantity = quantityBoxes[slotIndex]
    return { x, y, size: cropSize, slotIndex, headerLimit: limit, state, locks, quantity }
  })
}

// 名前カード下端の赤い横線。文字が画面外に出ていても境界が残っていれば使う。
function cardBottom({ data, width, height }: PixelBuffer, crop: IngredientCrop) {
  const start = Math.floor(width * 0.07), end = Math.floor(width * 0.39)
  let limit = crop.headerLimit
  for (let y = Math.max(0, crop.y, limit); y < Math.min(height, crop.y + crop.size); y++) {
    let red = 0
    for (let x = start; x < end; x++) {
      const i = (y * width + x) * 4
      if (data[i] > 188 && data[i + 1] < 180 && data[i + 2] < 165) red++
    }
    if (red > (end - start) * 0.78) limit = y + 1
  }
  return limit
}

function inside(box: OcrBox, x: number, y: number) {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height
}

export function cropIngredientPixels(image: PixelBuffer, crop: IngredientCrop) {
  const { x, y, size, locks, quantity } = crop
  if (size < 8 || x + size <= 0 || y + size <= 0 || x >= image.width || y >= image.height) return null
  const outsideFrame = x < 0 || x + size > image.width || y + size > image.height
  const headerLimit = crop.slotIndex === 0 ? cardBottom(image, crop) : 0
  const data = new Uint8ClampedArray(size * size * 4)
  let visible = 0, hiddenRows = size
  // 画面上端とカード下端のうち、下にある方までを一度だけ除く。
  const startRow = Math.max(0, headerLimit - y)
  // 画面外の画素は透明のままにし、元の正方形の帯位置を保つ。
  for (let row = startRow; row < Math.min(size, image.height - y); row++) {
    for (let col = Math.max(0, -x); col < Math.min(size, image.width - x); col++) {
      const left = x + col, top = y + row
      const source = (top * image.width + left) * 4
      if (!image.data[source + 3]) continue
      // 上端の透明な行も含め、鍵・個数を除く前に最初の可視行を記録する。
      if (hiddenRows === size) hiddenRows = row
      // 個数バッジの角と実際に重なる文字・鍵の枠だけを除く。上端全体を切り落とさない。
      if ((col > size * 0.68 && row > size * 0.89) ||
          (quantity && inside(quantity, left, top))) continue
      // OCRが鍵とLvを1枠で囲むことがある。薄い絵に重なる濃い文字と鍵だけを除く。
      if (locks.some((box) => inside(box, left, top)) &&
          Math.min(image.data[source], image.data[source + 1], image.data[source + 2]) < 128) continue
      const dest = (row * size + col) * 4
      data[dest] = image.data[source]
      data[dest + 1] = image.data[source + 1]
      data[dest + 2] = image.data[source + 2]
      data[dest + 3] = 255
      visible++
    }
  }
  return {
    width: size, height: size, data, outsideFrame, clipped: outsideFrame || hiddenRows > 0,
    topClip: { height: size, hiddenRows }, visibleRatio: visible / (size * size),
  }
}

function featureFromCrop(pixels: NonNullable<ReturnType<typeof cropIngredientPixels>>, state: IngredientState): IngredientFeature | null {
  const { width, height, data, visibleRatio, topClip, outsideFrame, clipped } = pixels
  if (visibleRatio < 1 / 6) return null
  // 一様な背景や圧縮ノイズだけでは、正規化後に高い類似度になることがある。
  let foreground = 0
  const bands = Array.from({ length: 4 }, (_, i) => {
    const start = Math.floor(i * height / 4)
    const rows = Math.floor((i + 1) * height / 4) - start
    const band = data.subarray(start * width * 4, (start + rows) * width * 4)
    let visible = 0, colored = 0
    for (let j = 0; j < band.length; j += 4) {
      if (!band[j + 3]) continue
      visible++
      if (Math.max(band[j], band[j + 1], band[j + 2]) - Math.min(band[j], band[j + 1], band[j + 2]) >= 32) colored++
    }
    foreground += colored
    if (visible < rows * width / 2 || colored < rows * width / 50) return null
    const vector = extractIngredientFeature({ width, height: rows, data: band })
    return vector.some(Boolean) ? vector : null
  })
  if (foreground < width * height / 50) return null
  const vector = extractIngredientFeature(pixels)
  if (!vector.some(Boolean)) return null
  return { vector, bands, state, clipped, outsideFrame, topClip, visibleRatio }
}

export function readIngredientSlot(image: PixelBuffer, crop: IngredientCrop) {
  const pixels = cropIngredientPixels(image, crop)
  return { clipped: pixels?.clipped ?? true, feature: pixels && featureFromCrop(pixels, crop.state) }
}

export function readIngredientFeature(image: PixelBuffer, crop: IngredientCrop): IngredientFeature | null {
  return readIngredientSlot(image, crop).feature
}

// 端末に残る浮動小数と配信用の量子化ベクトルを同じ尺度で比較する。
function cosineSimilarity(left: number[], right: number[]) {
  let dot = 0, leftNorm = 0, rightNorm = 0
  for (let i = 0; i < left.length; i++) {
    dot += left[i] * right[i]
    leftNorm += left[i] ** 2
    rightNorm += right[i] ** 2
  }
  if (!leftNorm || !rightNorm) return 0
  return Math.min(1, dot / Math.sqrt(leftNorm * rightNorm))
}

export function canMatchPartialIngredient(query: IngredientFeature) {
  return query.clipped && query.state !== 'unknown' && query.bands.some(Boolean)
}

function bandSimilarity(query: IngredientFeature, sample: Pick<IngredientSample, 'state' | 'bands'>) {
  if (!canMatchPartialIngredient(query) || query.state !== sample.state) return null
  let sum = 0, matchedBands = 0
  for (const [i, band] of query.bands.entries()) {
    const other = sample.bands[i]
    if (!band || !other) continue
    sum += cosineSimilarity(band, other)
    matchedBands++
  }
  return matchedBands ? { score: sum / matchedBands, matchedBands } : null
}

function keepBest(scores: Map<string, IngredientCandidate>, candidate: IngredientCandidate) {
  const previous = scores.get(candidate.name)
  if (candidate.score > (previous?.score ?? 0) ||
      (previous && candidate.score === previous.score && (candidate.matchedBands ?? 0) > (previous.matchedBands ?? 0))) {
    scores.set(candidate.name, candidate)
  }
}

function ingredientScores(query: IngredientFeature, dictionary: IngredientFeatureDictionary) {
  const best = new Map<string, IngredientCandidate>()
  for (const [name, samples] of Object.entries(dictionary.samples ?? {})) {
    for (const sample of samples) {
      if (query.state !== sample.state) continue
      if (query.clipped) {
        const match = bandSimilarity(query, sample)
        if (match) keepBest(best, { name, ...match })
      } else if (!sample.clipped) {
        // 見切れた見本を通常枠の自動入力に使わない。
        keepBest(best, { name, score: cosineSimilarity(query.vector, sample.vector) })
      }
    }
  }
  // 旧辞書から帯や表示状態は復元できない。見えている画素の全体特徴だけで比較する。
  for (const [name, vectors] of Object.entries(dictionary.ingredients)) {
    for (const vector of vectors) keepBest(best, { name, score: cosineSimilarity(query.vector, vector) })
  }
  return best
}

function topThree(scores: Map<string, IngredientCandidate>) {
  const candidates = [...scores.values()].sort((a, b) => b.score - a.score).slice(0, 3)
  return { candidates, margin: candidates[1] ? candidates[0].score - candidates[1].score : null }
}

export function hasSingleIngredientLeader(margin: number | null) {
  return margin === null || margin > 1e-12
}

export function matchIngredientFeature(
  feature: IngredientFeature,
  dictionary: IngredientFeatureDictionary,
  partial?: IngredientPartialDictionary,
): IngredientRanking {
  const { state, clipped, visibleRatio, topClip, outsideFrame } = feature
  const scores = ingredientScores(feature, dictionary)
  // 従来は左右・下端が欠けると画像の根拠がなかった。新たな候補は表示専用。
  let baseline: IngredientRanking['baseline'] = feature.outsideFrame ? { candidates: [], margin: null } : undefined
  if (partial && canMatchPartialIngredient(feature)) {
    baseline ??= topThree(scores)
    for (const [name, rows] of Object.entries(partial)) {
      for (const row of rows) {
        const match = bandSimilarity(feature, row)
        if (match) keepBest(scores, { name, ...match })
      }
    }
  }
  const { candidates, margin } = topThree(scores)
  const [first] = candidates
  const accepted = state === 'unlocked' && !clipped && !!first &&
    first.score >= dictionary.threshold && hasSingleIngredientLeader(margin)
  return { candidates, margin, visibleRatio, topClip, outsideFrame, clipped, state, accepted, baseline }
}

export function rankIngredientFeature(query: IngredientFeature, dictionary: IngredientFeatureDictionary,
  partial?: IngredientPartialDictionary): IngredientCandidate[] {
  return matchIngredientFeature(query, dictionary, partial).candidates
}
