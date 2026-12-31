import { boxCenter } from './geometry.ts'
import type { OcrBox, PixelBuffer } from './types.ts'

// #59 の配信辞書と #58 の対応記録。フィールドの手動設定とは独立。
const types = new Map([
  ['キーのみ', 'ノーマル'], ['ヒメリのみ', 'ほのお'], ['オレンのみ', 'みず'], ['ウブのみ', 'でんき'],
  ['ドリのみ', 'くさ'], ['チーゴのみ', 'こおり'], ['クラボのみ', 'かくとう'], ['カゴのみ', 'どく'],
  ['フィラのみ', 'じめん'], ['シーヤのみ', 'ひこう'], ['マゴのみ', 'エスパー'], ['ラムのみ', 'むし'],
  ['オボンのみ', 'いわ'], ['ブリーのみ', 'ゴースト'], ['ヤチェのみ', 'ドラゴン'],
  ['ウイのみ', 'あく'], ['ベリブのみ', 'はがね'], ['モモンのみ', 'フェアリー'],
])
const variants = ['full', 'top20', 'top40', 'top60', 'top80', 'bottom20', 'bottom40', 'bottom60', 'bottom80']
const format = {
  version: 1, feature: 'rgb-hist-216', binsPerChannel: 6, minChannelRange: 50, normalization: 'sqrt-l2',
  quantizationScale: 255, metric: 'cosine', threshold: 0.90, referenceWidth: 1206, minScaledPixels: 500,
}
type Sample = { name: string; type: string; vectors: number[][] }
export type BerryMatch = {
  type: string | null
  candidate?: { name: string; type: string; score: number; variant: string }
  reason?: 'region' | 'pixels' | 'dictionary' | 'tie' | 'similarity'
}

function normalized(vector: number[]) {
  const norm = Math.hypot(...vector)
  return norm ? vector.map((v) => v / norm) : null
}

export function parseBerryDictionary(value: unknown): Sample[] {
  const data = value as Record<string, unknown> | null
  if (!data || Object.entries(format).some(([key, expected]) => data[key] !== expected) ||
      !Array.isArray(data.variants) || JSON.stringify(data.variants) !== JSON.stringify(variants) ||
      Object.keys(data).length !== Object.keys(format).length + 2) throw new Error('きのみ辞書の形式が不正です。')
  const entries = data.berries as Record<string, { type: string; vectors: number[][] }>
  if (!entries || Object.keys(entries).length !== types.size) throw new Error('きのみ辞書の収録数が不正です。')
  return Array.from(types, ([name, type]) => {
    const item = entries[name]
    if (item?.type !== type || Object.keys(item).length !== 2 ||
        !Array.isArray(item.vectors) || item.vectors.length !== variants.length) {
      throw new Error('きのみ辞書のタイプまたは見本数が不正です。')
    }
    const vectors = item.vectors.map((row) => {
      if (!Array.isArray(row) || row.length !== 216 ||
          !row.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)) throw new Error('きのみの特徴量が不正です。')
      const vector = normalized(row.map((v) => v / format.quantizationScale))
      if (!vector) throw new Error('きのみの特徴量が空です。')
      return vector
    })
    return { name, type, vectors }
  })
}

export function matchBerryFeature(feature: number[], dictionary: readonly Sample[]): BerryMatch {
  const input = feature.length === 216 && normalized(feature)
  if (!input) return { type: null, reason: 'pixels' }
  let best: BerryMatch['candidate']
  let tied = false
  for (const { name, type, vectors } of dictionary) {
    const scores = vectors.map((vector) => vector.reduce((sum, v, i) => sum + input[i] * v, 0))
    const maximum = Math.max(...scores)
    const score = Math.min(1, maximum)
    if (!best || score > best.score + 1e-12) {
      best = { name, type, score, variant: variants[scores.indexOf(maximum)] }
      tied = false
    } else if (type !== best.type && Math.abs(score - best.score) <= 1e-12) tied = true
  }
  if (!best) return { type: null, reason: 'dictionary' }
  if (best.score < format.threshold) return { type: null, candidate: best, reason: 'similarity' }
  if (tied) return { type: null, candidate: best, reason: 'tie' }
  return { type: best.type, candidate: best }
}

type Region = { left: number; right: number; top: number; bottom: number }

// スクロールで一部だけ残ったきのみ。カードの境界が見えないときは座標だけで決めない。
export function berryAboveCard({ width, height, data }: PixelBuffer): Region | null {
  const x0 = Math.floor(width * 0.07)
  const x1 = Math.floor(width * 0.39)
  let top = 0
  for (let y = 0; y < Math.min(height, Math.floor(width * 0.16)); y++) {
    let red = 0
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4
      if (data[i] > 188 && data[i + 1] < 180 && data[i + 2] < 165) red++
    }
    if (red > (x1 - x0) * 0.78) {
      if (y >= width * 0.145 || top >= y) return null
      return { left: Math.floor(width * 0.443), right: Math.floor(width * 0.545), top, bottom: y }
    }
    const bar = (y * width + x1) * 4
    if (data[bar] < 65 && data[bar + 1] > 180) top = y + 1
  }
  return null
}

export function berryByLabel({ width, height }: PixelBuffer, label: OcrBox, quantity: OcrBox | null): Region | null {
  const center = boxCenter(label)
  const x = quantity ? boxCenter(quantity).x - 0.05 * width : 0.494 * width
  const left = Math.floor(x - 0.051 * width)
  if (label.x + label.width > left) return null
  return {
    left, right: Math.floor(x + 0.051 * width),
    top: Math.max(0, Math.floor(center.y - 0.06 * width)),
    bottom: Math.min(height, Math.floor(center.y + 0.06 * width)),
  }
}

export function extractBerryFeature({ data, width }: PixelBuffer, region: Region, quantity: OcrBox | null) {
  const { left, right, top, bottom } = region
  const bins = Array<number>(216).fill(0)
  let count = 0
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      // 右下の個数バッジ。文字枠があればバッジよりはみ出す部分も除外する。
      if (x >= left + 0.069 * width && y >= bottom - 0.015 * width) continue
      if (quantity && x >= quantity.x && y >= quantity.y &&
          x < quantity.x + quantity.width && y < quantity.y + quantity.height) continue
      const i = (y * width + x) * 4
      const r = data[i], g = data[i + 1], b = data[i + 2]
      if (Math.max(r, g, b) - Math.min(r, g, b) < format.minChannelRange) continue
      bins[36 * Math.floor(r * 6 / 256) + 6 * Math.floor(g * 6 / 256) + Math.floor(b * 6 / 256)]++
      count++
    }
  }
  if (Math.round(count * (format.referenceWidth / width) ** 2) < format.minScaledPixels) return null
  return normalized(bins.map(Math.sqrt))
}
