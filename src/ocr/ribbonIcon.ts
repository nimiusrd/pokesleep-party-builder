import { boxCenter, dedupeOverlappingBoxes } from './geometry.ts'
import { RIBBON_BONUSES } from './inventory.ts'
import { normalizeOcrText } from './normalize.ts'
import type { OcrBox, PixelBuffer } from './types.ts'

type EarnedBonus = Exclude<typeof RIBBON_BONUSES[number], 0>
type Sample = { bonus: EarnedBonus; vector: number[] }
type RibbonStrip = { edge: 'top' | 'bottom'; fraction: 0.25 | 0.5 | 0.75 }
type PartialFeature = RibbonStrip & { vector: number[] }
type PartialSample = PartialFeature & { bonus: EarnedBonus; hours: number }
export type RibbonMatch =
  | { bonus: EarnedBonus; reason: 'matched' }
  | { bonus: null; reason: 'partial'; candidate: RibbonStrip & {
      bonus: EarnedBonus; hours: number; distance: number; gap: number
    } }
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
const hours = [200, 500, 1000, 2000]
const fractions = [0.75, 0.5, 0.25] as const
// 実機の独立評価までは部分候補の表示にだけ使う暫定値。
const partialGates = { minBlue: 0.02, minMask: 0.05, maxDistance: 0.2, minRunnerUpGap: 0.025 }
const partialFormat = {
  version: 1, feature: 'ribbon-partial-color-moments-12', roi, rgb: format.rgb, metric: 'euclidean', unknown: null,
  geometry: {
    coordinates: 'pixel centers in full square ROI divided by side length, origin top left, y down',
    rows: 'round(side * fraction) from indicated edge',
    outerXDistanceExclusive: 0.25, standardDeviation: 'population', emptyColor: 'six zeros', decimalPlaces: 4,
  },
  vectorOrder: ['blue', 'gold'].flatMap((color) =>
    ['AreaOverStrip', 'MeanX', 'MeanY', 'StdX', 'StdY', 'OuterFractionOfColor'].map((field) => color + field)),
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

export function parseRibbonPartialDictionary(value: unknown): PartialSample[] {
  if (!value || typeof value !== 'object') throw new Error('リボンの部分辞書がありません。')
  const { ribbons, source, ...metadata } = value as Record<string, unknown>
  if (!compatible(metadata, partialFormat) || typeof source !== 'string' || !Array.isArray(ribbons) ||
      ribbons.length !== hours.length) throw new Error('リボンの部分辞書の形式が不正です。')
  const samples: PartialSample[] = []
  hours.forEach((hour, i) => {
    const row = ribbons.find((item) => item?.hours === hour)
    const bonus = RIBBON_BONUSES[i + 1]
    if (!bonus || row?.bonus !== bonus || Object.keys(row).length !== 3 ||
        !Array.isArray(row.parts) || row.parts.length !== 6) throw new Error('リボンの段階が不正です。')
    for (const edge of ['top', 'bottom'] as const) for (const fraction of fractions) {
      const part = row.parts.find((p: PartialFeature) => p?.edge === edge && p.fraction === fraction)
      const vector = part?.vector
      if (!Array.isArray(vector) || Object.keys(part).length !== 3 || vector.length !== partialFormat.vectorOrder.length ||
          !vector.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) || !vector.some(Boolean) ||
          (!vector[0] && vector.slice(1, 6).some(Boolean)) ||
          (!vector[6] && vector.slice(7).some(Boolean))) throw new Error('リボンの部分特徴量が不正です。')
      samples.push({ edge, fraction, hours: hour, bonus, vector })
    }
  })
  return samples
}

function colorOf(r: number, g: number, b: number) {
  if (b - r >= blue.minBMinusR && b - g >= blue.minBMinusG && b >= blue.minB) return 'blue'
  if (r - b >= gold.minRMinusB && g - b >= gold.minGMinusB && r >= gold.minR) return 'gold'
  return null
}

type Region = { left: number; top: number; side: number }
type HeaderLabels = { specialty: OcrBox; favorite: OcrBox }

function ribbonLabels(boxes: OcrBox[], { width, height }: PixelBuffer): HeaderLabels | 'header' | 'dialog' {
  const text = boxes.map((box) => normalizeOcrText(box.text))
  if (text.join('').includes('証の一覧') ||
      (text.some((s) => /^証の?$/.test(s)) && text.some((s) => /^の?一覧$/.test(s)))) return 'dialog'
  const labels = dedupeOverlappingBoxes(boxes.filter((box, i) =>
    /^(とくいなもの|お気に入り)$/.test(text[i]) && box.score >= 0.7 && box.width > 0 && box.height > 0 &&
    box.x > 0 && box.y > 0 && box.x + box.width < width && box.y + box.height < height))
  const specialty = labels.find((box) => normalizeOcrText(box.text) === 'とくいなもの')
  const favorite = labels.find((box) => normalizeOcrText(box.text) === 'お気に入り')
  if (labels.length !== 2 || !specialty || !favorite) return 'header'
  return { specialty, favorite }
}

export function findRibbonRegion(boxes: OcrBox[], pixels: PixelBuffer): Region | 'header' | 'dialog' {
  const labels = ribbonLabels(boxes, pixels)
  return typeof labels === 'string' ? labels : fullRibbonRegion(labels, pixels)
}

function fullRibbonRegion({ specialty, favorite }: HeaderLabels, pixels: PixelBuffer): Region | 'header' {
  const { width, height, data } = pixels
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

// 片側が欠けたときは色の重心で再配置すると座標がずれる。
// 1206px 幅のヘッダーの両ラベルの中心を使い、共通の平行移動だけを許す。
function partialRibbonRegion({ specialty, favorite }: HeaderLabels, pixels: PixelBuffer): Region | null {
  const anchors = { specialtyX: 745, favoriteX: 1115, y: 195 }
  const scale = pixels.width / roi.referenceWidth
  const half = Math.round(roi.halfSize * scale)
  const left = boxCenter(specialty), right = boxCenter(favorite)
  const dxLeft = left.x - anchors.specialtyX * scale, dxRight = right.x - anchors.favoriteX * scale
  const x = Math.round(roi.centerX * scale + (dxLeft + dxRight) / 2)
  const y = Math.round((roi.centerY - anchors.y) * scale + (left.y + right.y) / 2)
  if (half < 12 || Math.abs(dxLeft - dxRight) > half / 2 || Math.abs(left.y - right.y) > half / 2 ||
      Math.abs(y - roi.centerY * scale) > 3 * half || Math.abs(x - roi.centerX * scale) > half ||
      x - half < specialty.x + specialty.width || x + half > favorite.x) return null
  return { left: x - half, top: y - half, side: 2 * half }
}

// 画像端または完全に透明な行で切れていることを確認する。白い余白や色不足は欠損扱いしない。
function visibleRibbonStrip({ width, height, data }: PixelBuffer, { left, top, side }: Region) {
  if (left < 0 || left + side > width || side < 4) return null
  let start = side, end = 0
  for (let y = 0; y < side; y++) {
    if (top + y < 0 || top + y >= height) continue
    let opaque = 0
    for (let x = 0; x < side; x++) {
      const alpha = data[((top + y) * width + left + x) * 4 + 3]
      if (alpha === 255) opaque++
      else if (alpha !== 0) return null
    }
    if (!opaque) continue
    if (opaque !== side || (end && end !== y)) return null
    start = Math.min(start, y)
    end = y + 1
  }
  if (start === 0 && end === side) return null
  if (start !== 0 && end !== side) return null
  const edge = start === 0 ? 'top' : 'bottom'
  const fraction = fractions.find((f) => Math.round(side * f) <= end - start)
  if (!fraction) return null
  const rows = Math.round(side * fraction)
  return { edge, fraction, rows, offset: start === 0 ? 0 : side - rows } as const
}

export function extractPartialRibbonFeature(pixels: PixelBuffer, region: Region): PartialFeature | null {
  const strip = visibleRibbonStrip(pixels, region)
  if (!strip) return null
  const { edge, fraction, rows, offset } = strip
  const { left, top, side } = region
  const { width, data } = pixels
  const area = rows * side
  const sums = () => ({ n: 0, sx: 0, sy: 0, xx: 0, yy: 0, outer: 0 })
  const colors = { blue: sums(), gold: sums() }
  let bright = 0
  for (let y = offset; y < offset + rows; y++) for (let x = 0; x < side; x++) {
    const i = ((top + y) * width + left + x) * 4
    const r = data[i], g = data[i + 1], b = data[i + 2]
    if (r + g + b > 3 * gates.brightMeanRgbExclusive) bright++
    const color = colorOf(r, g, b)
    if (!color) continue
    const sum = colors[color]
    const u = (x + 0.5) / side, v = (y + 0.5) / side
    sum.n++
    sum.sx += u
    sum.sy += v
    sum.xx += u * u
    sum.yy += v * v
    if (Math.abs(u - 0.5) > partialFormat.geometry.outerXDistanceExclusive) sum.outer++
  }
  // 下端だけでは金色がない段階もある。青のないお気に入りの星は候補にしない。
  if (bright / area < gates.minBrightFraction || colors.blue.n / area < partialGates.minBlue ||
      (colors.blue.n + colors.gold.n) / area < partialGates.minMask) return null
  const vector = [colors.blue, colors.gold].flatMap(({ n, sx, sy, xx, yy, outer }) =>
    !n ? [0, 0, 0, 0, 0, 0] : [n / area, sx / n, sy / n,
      Math.sqrt(Math.max(0, xx / n - (sx / n) ** 2)), Math.sqrt(Math.max(0, yy / n - (sy / n) ** 2)), outer / n])
  return { edge, fraction, vector: vector.map((v) => Number(v.toFixed(partialFormat.geometry.decimalPlaces))) }
}

export function readRibbonFeature(boxes: OcrBox[], pixels: PixelBuffer): number[] | PartialFeature | 'header' | 'dialog' | null {
  const labels = ribbonLabels(boxes, pixels)
  if (typeof labels === 'string') return labels
  const region = fullRibbonRegion(labels, pixels)
  const full = region !== 'header' && extractRibbonFeature(pixels, region)
  if (full) return full
  const partial = partialRibbonRegion(labels, pixels)
  return (partial && extractPartialRibbonFeature(pixels, partial)) ?? (region === 'header' ? 'header' : null)
}

// 部分一致は表示専用。近接した段階や遠い見本は保留し、所持数の照合には常に null を渡す。
export function matchPartialRibbonFeature(feature: PartialFeature, samples: PartialSample[]): RibbonMatch {
  const { edge, fraction, vector } = feature
  if (vector.length !== partialFormat.vectorOrder.length || !vector.every(Number.isFinite) ||
      vector[0] < partialGates.minBlue || vector[0] + vector[6] < partialGates.minMask) return { bonus: null, reason: 'pixels' }
  const ranking = samples.filter((part) => part.edge === edge && part.fraction === fraction)
    .map((part) => ({ bonus: part.bonus, hours: part.hours,
      distance: Math.hypot(...part.vector.map((v, i) => v - vector[i])) }))
    .sort((a, b) => a.distance - b.distance)
  if (ranking.length !== hours.length) return { bonus: null, reason: 'dictionary' }
  const [first, second] = ranking
  const gap = second.distance - first.distance
  if (first.distance > partialGates.maxDistance) return { bonus: null, reason: 'distance' }
  if (gap < partialGates.minRunnerUpGap) return { bonus: null, reason: 'gap' }
  return { bonus: null, reason: 'partial', candidate: { ...first, edge, fraction, gap } }
}
