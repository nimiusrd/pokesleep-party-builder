import { boxCenter, clusterBoxesBySharedY, dedupeOverlappingBoxes, median, unionBoxes } from './geometry.ts'
import { normalizeOcrText } from './normalize.ts'
import { parseIngredientCount } from './numbers.ts'
import type { ImageSize, OcrBox } from './types.ts'

type QuantitySlots = [OcrBox | null, OcrBox | null, OcrBox | null]

// 個数はアイコンの右下。画面幅から列間隔と列番号の目安を得る。
const labelOffset = 0.28
const pitchRatio = 0.164

export function assignQuantityBoxesToSlots(boxes: OcrBox[], size: ImageSize): QuantitySlots {
  const slots: QuantitySlots = [null, null, null]
  const row = [...boxes].sort((a, b) => a.x - b.x)
  const estimate = size.width * pitchRatio
  let best = Infinity
  // 同じ行の左側にはきのみの個数がある場合もある。3列全体の間隔で照合する。
  for (let start = 0; start < row.length; start++) {
    const sequence = row.slice(start, start + 3)
    if (sequence.length < 2) continue
    for (const indices of sequence.length === 3 ? [[0, 1, 2]] : [[0, 1], [1, 2], [0, 2]]) {
      const xs = sequence.map((box) => boxCenter(box).x)
      const step = (xs.at(-1)! - xs[0]) / (indices.at(-1)! - indices[0])
      if (step < estimate * 0.64 || step > estimate * 1.55) continue
      const origin = xs[0] - indices[0] * step
      const residual = Math.abs(origin - size.width / 2 - labelOffset * step) / step
      if (residual > 0.65 || xs.some((x, i) => Math.abs(x - origin - indices[i] * step) > step * 0.24)) continue
      const error = residual + Math.abs(step / estimate - 1) + (3 - indices.length)
      if (error >= best) continue
      best = error
      slots.fill(null)
      indices.forEach((col, i) => { slots[col] = sequence[i] })
    }
  }
  return slots
}

export function findIngredientQuantityBoxes(boxes: OcrBox[], size: ImageSize): QuantitySlots {
  const ordered = dedupeOverlappingBoxes(boxes)
  const below = ordered.filter((box) =>
    /^(おてつだい時間|メインスキル|詳細ステータス)/.test(normalizeOcrText(box.text)))
  const bottom = Math.min(size.height, ...below.map((box) => box.y))
  const tokens = ordered.filter((box) => boxCenter(box).y < bottom &&
    /^[×x](?:\d{1,2}|[lL])?$|^\d{1,2}$/i.test(normalizeOcrText(box.text)))
  const rows = clusterBoxesBySharedY(tokens, median(tokens.map((box) => box.height)) * 0.85)
  let best: QuantitySlots = [null, null, null]
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x)
    const quantities: OcrBox[] = []
    for (let i = 0; i < row.length; i++) {
      let box = row[i]
      const text = normalizeOcrText(box.text)
      if (!/^[×x]/i.test(text)) continue
      const next = row[i + 1]
      if (text.length === 1 && next && /^\d{1,2}$/.test(normalizeOcrText(next.text)) &&
          next.x - box.x - box.width < box.height) {
        box = unionBoxes([box, next])!
        i++
      }
      if (parseIngredientCount(box.text)) quantities.push(box)
    }
    const slots = assignQuantityBoxesToSlots(quantities, size)
    if (slots.filter(Boolean).length > best.filter(Boolean).length) best = slots
  }
  return best
}

export function ingredientGrid(size: ImageSize, slots: Array<OcrBox | null>) {
  const labels = slots.flatMap((box, index) => box ? [{ ...boxCenter(box), index }] : [])
  if (labels.length < 2) return null
  const first = labels[0]
  const last = labels.at(-1)!
  const pitch = (last.x - first.x) / (last.index - first.index)
  const labelX = median(labels.map(({ x, index }) => x - pitch * index))
  const labelY = median(labels.map(({ y }) => y))
  // 標準の列幅なら画面中央を基準にし、左右の切り抜き・余白があればラベル列から逆算する。
  const centered = size.width / 2 - pitch * 0.045
  const inferred = labelX - pitch * labelOffset
  const regularWidth = Math.abs(pitch / size.width - pitchRatio) < 0.01
  const iconX = regularWidth || Math.abs(centered - inferred) < pitch * 0.1 ? centered : inferred
  return { pitch, labelX, labelY, iconX }
}
