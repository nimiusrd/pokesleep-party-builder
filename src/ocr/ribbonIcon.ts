import { boxCenter, dedupeOverlappingBoxes } from './geometry.ts'
import { RIBBON_BONUSES } from './inventory.ts'
import { normalizeOcrText } from './normalize.ts'
import type { OcrBox, PixelBuffer } from './types.ts'

type EarnedBonus = Exclude<typeof RIBBON_BONUSES[number], 0>
type Sample = { bonus: EarnedBonus; vector: number[] }
export type RibbonMatch =
  | { bonus: EarnedBonus; reason: 'matched' }
  | { bonus: null; reason: 'header' | 'dialog' | 'pixels' | 'dictionary' | 'distance' | 'gap' }

// 原寸画素の解放後に辞書を取得する。抽出時と同じ仕様の辞書だけを使う。
const roi = {
  referenceWidth: 1206, centerX: 982, centerY: 247, halfSize: 48, requiresVisibleHeader: true,
  scale: 'imageWidth / referenceWidth', rounding: 'round center and halfSize separately',
}
const blue = { minBMinusR: 30, minBMinusG: 5, minB: 85 }
const gold = { minRMinusB: 60, minGMinusB: 35, minR: 155 }
const gates = {
  minMaskFraction: 0.1, minEachColorFraction: 0.035, brightMeanRgbExclusive: 215,
  minBrightFraction: 0.22, minBoxMarginPx: 1, minBoxSideFraction: 0.34,
}
const geometry = {
  box: 'tight union of blue and gold, inclusive pixel bounds',
  coordinates: 'pixel centers relative to box top left divided by box width and height, y down',
  outerXDistanceExclusive: 0.35, bottomYExclusive: 0.75, standardDeviation: 'population', decimalPlaces: 4,
}
const vectorOrder = ['boxWidthOverHeight', ...['blue', 'gold'].flatMap((color) =>
  ['AreaOverBox', 'MeanX', 'MeanY', 'StdX', 'StdY', 'OuterFractionOfColor', 'BottomFractionOfColor']
    .map((field) => color + field))]
const format = {
  version: 1, feature: 'ribbon-color-moments-15', roi, rgb: { range: [0, 255], blue, gold },
  gates, geometry, vectorOrder, metric: 'euclidean', maxDistance: 0.18, minRunnerUpGap: 0.06, unknown: null,
}

function compatible(value: unknown, expected: unknown): boolean {
  if (!expected || typeof expected !== 'object') return value === expected
  if (!value || typeof value !== 'object' || Array.isArray(value) !== Array.isArray(expected)) return false
  return Object.keys(value).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, item]) => compatible((value as Record<string, unknown>)[key], item))
}

export function parseRibbonDictionary(value: unknown): Sample[] {
  if (!value || typeof value !== 'object') throw new Error('リボン辞書がありません。')
  const { ribbons, source, ...metadata } = value as Record<string, unknown>
  const hours = [200, 500, 1000, 2000]
  if (!compatible(metadata, format) || typeof source !== 'string' || !Array.isArray(ribbons) ||
      ribbons.length !== hours.length) throw new Error('リボン辞書の形式が不正です。')
  return hours.map((hour, index) => {
    const entry = ribbons.find((item) => item?.hours === hour)
    const bonus = RIBBON_BONUSES[index + 1]
    if (!bonus || entry?.bonus !== bonus || Object.keys(entry).length !== 3 ||
        !Array.isArray(entry.vector) || entry.vector.length !== vectorOrder.length ||
        !entry.vector.every((v: number, i: number) => Number.isFinite(v) && v >= 0 && (i === 0 || v <= 1)) ||
        !entry.vector[0] || !entry.vector[1] || !entry.vector[8]) throw new Error('リボンの特徴量が不正です。')
    return { bonus, vector: entry.vector }
  })
}

function colorOf(r: number, g: number, b: number) {
  if (b - r >= blue.minBMinusR && b - g >= blue.minBMinusG && b >= blue.minB) return 'blue'
  if (r - b >= gold.minRMinusB && g - b >= gold.minGMinusB && r >= gold.minR) return 'gold'
  return null
}

type Region = { left: number; top: number; side: number }

export function findRibbonRegion(boxes: OcrBox[], { width, height, data }: PixelBuffer): Region | 'header' | 'dialog' {
  const text = boxes.map((box) => normalizeOcrText(box.text))
  if (text.join('').includes('証の一覧') ||
      (text.some((s) => /^証の?$/.test(s)) && text.some((s) => /^の?一覧$/.test(s)))) return 'dialog'
  const labels = dedupeOverlappingBoxes(boxes.filter((box, i) =>
    /^(とくいなもの|お気に入り)$/.test(text[i]) && box.score >= 0.7 && box.width > 0 && box.height > 0 &&
    box.x > 0 && box.y > 0 && box.x + box.width < width && box.y + box.height < height))
  const specialty = labels.find((box) => normalizeOcrText(box.text) === 'とくいなもの')
  const favorite = labels.find((box) => normalizeOcrText(box.text) === 'お気に入り')
  if (labels.length !== 2 || !specialty || !favorite) return 'header'

  const scale = width / roi.referenceWidth
  const half = Math.round(roi.halfSize * scale)
  const referenceX = Math.round(roi.centerX * scale)
  const y = Math.round(roi.centerY * scale)
  const left = boxCenter(specialty), right = boxCenter(favorite)
  // ラベル間に正方形が収まる範囲でだけ横位置を調整する。
  const minX = Math.ceil(specialty.x + specialty.width) + half
  const maxX = Math.floor(favorite.x) - half
  const x = Math.max(minX, Math.min(referenceX, maxX))
  if (half < 12 || minX > maxX || Math.abs(x - referenceX) > half / 2 ||
      left.x < width * 0.35 || left.x > x - 2 * half || right.x < x + 1.75 * half ||
      Math.abs(left.y - right.y) > 2 * half || Math.abs((left.y + right.y) / 2 - y) > 3 * half) return 'header'

  // 上下の余白が異なる端末では、両ラベルに近い帯の中で色のある行を探す。
  // 隣のお気に入りの星は探索に含めない。離れた複数の図形を切り分けて採用しない。
  const start = Math.max(0, Math.round(Math.max(left.y, right.y) - 2.5 * half))
  const end = Math.min(height, Math.round(Math.min(left.y, right.y) + 2.5 * half))
  let first = end, last = start
  for (let row = start; row < end; row++) {
    let count = 0
    for (let col = x - half; col < x + half; col++) {
      const i = (row * width + col) * 4
      if (colorOf(data[i], data[i + 1], data[i + 2])) count++
    }
    if (count < half * 0.2) continue
    first = Math.min(first, row)
    last = row
  }
  if (first > last || last - first + 1 >= 2 * half) return 'header'
  const center = Math.round((first + last + 1) / 2)
  const top = (Math.abs(center - y) <= 4 * scale ? y : center) - half
  if (top < 0 || top + 2 * half > height) return 'header'
  return { left: x - half, top, side: 2 * half }
}

export function extractRibbonFeature({ data, width, height }: PixelBuffer, { left, top, side }: Region) {
  if (left < 0 || top < 0 || left + side > width || top + side > height) return null
  let x0 = side, y0 = side, x1 = -1, y1 = -1, bright = 0
  const counts = { blue: 0, gold: 0 }
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const i = ((top + y) * width + left + x) * 4
    if (data[i + 3] !== 255) return null
    const r = data[i], g = data[i + 1], b = data[i + 2]
    if (r + g + b > 3 * gates.brightMeanRgbExclusive) bright++
    const color = colorOf(r, g, b)
    if (!color) continue
    counts[color]++
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  const area = side * side
  const w = x1 - x0 + 1, h = y1 - y0 + 1
  if (bright / area < gates.minBrightFraction || (counts.blue + counts.gold) / area < gates.minMaskFraction ||
      Math.min(counts.blue, counts.gold) / area < gates.minEachColorFraction ||
      Math.min(w, h) / side < gates.minBoxSideFraction ||
      Math.min(x0, y0, side - 1 - x1, side - 1 - y1) < gates.minBoxMarginPx) return null

  function moments(color: keyof typeof counts) {
    let sx = 0, sy = 0, xx = 0, yy = 0, outer = 0, bottom = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((top + y0 + y) * width + left + x0 + x) * 4
      if (colorOf(data[i], data[i + 1], data[i + 2]) !== color) continue
      const u = (x + 0.5) / w, v = (y + 0.5) / h
      sx += u
      sy += v
      xx += u * u
      yy += v * v
      if (Math.abs(u - 0.5) > geometry.outerXDistanceExclusive) outer++
      if (v > geometry.bottomYExclusive) bottom++
    }
    const n = counts[color]
    return [n / (w * h), sx / n, sy / n, Math.sqrt(Math.max(0, xx / n - (sx / n) ** 2)),
      Math.sqrt(Math.max(0, yy / n - (sy / n) ** 2)), outer / n, bottom / n]
  }
  return [w / h, ...moments('blue'), ...moments('gold')].map((v) => Number(v.toFixed(geometry.decimalPlaces)))
}

export function matchRibbonFeature(feature: number[], samples: Sample[]): RibbonMatch {
  if (samples.length !== RIBBON_BONUSES.length - 1) return { bonus: null, reason: 'dictionary' }
  if (feature.length !== vectorOrder.length || !feature.every(Number.isFinite)) return { bonus: null, reason: 'pixels' }
  const [first, second] = samples.map(({ bonus, vector }) => ({
    bonus, distance: Math.hypot(...vector.map((v, i) => v - feature[i])),
  })).sort((a, b) => a.distance - b.distance)
  if (first.distance > format.maxDistance) return { bonus: null, reason: 'distance' }
  if (second.distance - first.distance < format.minRunnerUpGap) return { bonus: null, reason: 'gap' }
  return { bonus: first.bonus, reason: 'matched' }
}
