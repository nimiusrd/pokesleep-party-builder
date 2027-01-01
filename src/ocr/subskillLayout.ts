import { SUBSKILL_UNLOCK_LEVELS } from '../domain/types.ts'
import { correctAgainstDictionary } from './correct.ts'
import { SUBSKILLS } from './dictionaries.ts'
import { boxCenter, clusterBoxesBySharedY, median } from './geometry.ts'
import { normalizeOcrText } from './normalize.ts'
import type { ImageSize, OcrBox } from './types.ts'

const unlock = /^Lv[.]?(10|25|50|70|80)$/i
export const subskillCorrection = { allowExtraChar: true, ignoreCase: true }

// 解放Lvに明記された状態だけを採用。ロックの文字が読めないことは解放の根拠にしない。
export function readSubskillLocks(boxes: OcrBox[]) {
  return SUBSKILL_UNLOCK_LEVELS.map((level) => {
    const states = new Set<boolean>()
    for (const box of boxes) {
      if (box.score < 0.7) continue
      const match = normalizeOcrText(box.text).match(/^Lv[.]?(\d+)(ロック|未解放|解放済み?)?$/i)
      if (!match || Number(match[1]) !== level) continue
      if (match[2]) states.add(!match[2].startsWith('解放'))
      else for (const neighbor of boxes) {
        const text = normalizeOcrText(neighbor.text)
        if (neighbor.score >= 0.7 && /^(ロック|未解放|解放済み?)$/.test(text) &&
            Math.abs(boxCenter(neighbor).y - boxCenter(box).y) < box.height * 0.7 &&
            Math.abs(neighbor.x - box.x - box.width) < box.height) states.add(!text.startsWith('解放'))
      }
    }
    return states.size === 1 ? [...states][0] : null
  })
}

export function subskillBoxes(boxes: OcrBox[], main: OcrBox | null, status?: OcrBox) {
  const area = boxes.filter((box) =>
    (!main || boxCenter(box).y > boxCenter(main).y + main.height) && (!status || box.y < status.y))
  const labels = area.filter((box) => unlock.test(normalizeOcrText(box.text)))
  const parts = area.map((box) => {
    const match = normalizeOcrText(box.text).match(/^Lv[.]?(10|25|50|70|80)(.+)$/i)
    if (!match) return box
    labels.push({ ...box, text: 'Lv.' + match[1] })
    return { ...box, text: match[2] }
  })
  const candidates = parts.filter(({ text }) => {
    if (/メインスキル|サブスキル|詳細ステータス/.test(text)) return false
    const value = correctAgainstDictionary(text, SUBSKILLS, subskillCorrection).value
    if (SUBSKILLS.some((entry) => entry === value)) return true
    // 辞書外の読み取りは近い表記だけ原文のまま要確認にする。
    const raw = normalizeOcrText(text)
    return SUBSKILLS.some((entry) => entry.length === raw.length &&
      [...entry].filter((c, i) => c !== raw[i]).length === 1)
  })
  return { candidates, labels }
}

export function assignSubskillBoxesToSlots(
  boxes: OcrBox[],
  size: ImageSize,
  labels: OcrBox[] = [],
  status?: OcrBox,
): Array<OcrBox | null> {
  const slots: Array<OcrBox | null> = Array(5).fill(null)
  if (!boxes.length) return slots
  const height = median(boxes.map((box) => box.height))
  const rows = clusterBoxesBySharedY(boxes, height * 0.85)
  const centers = rows.map((row) => median(row.map((box) => boxCenter(box).y)))
  const pairs = rows.filter((row) => row.length === 2)
  const divider = median(pairs.map((pair) => (boxCenter(pair[0]).x + boxCenter(pair[1]).x) / 2)) || size.width / 2
  const column = (box: OcrBox) => Number(boxCenter(box).x > divider)
  const markers = labels.map((label) => ({
    ...boxCenter(label),
    index: SUBSKILL_UNLOCK_LEVELS.findIndex((lv) => lv === Number(normalizeOcrText(label.text).match(unlock)?.[1])),
  }))
  const anchored = rows.map((row, i) => {
    const nearest = markers.filter((marker) =>
      marker.index >= 0 && row.some((box) => column(box) === marker.index % 2 &&
        Math.abs(boxCenter(box).x - marker.x) < size.width * 0.26) &&
      centers[i] - marker.y >= -height * 0.6 && centers[i] - marker.y < height * 2.7,
    ).sort((a, b) => Math.abs(centers[i] - a.y) - Math.abs(centers[i] - b.y))[0]
    return nearest ? Math.floor(nearest.index / 2) : null
  })

  // 行全体が欠けても左右の空きを詰めない。解放Lv、行間、最終段が左だけという制約を使う。
  const step = rows.length > 1 ? centers[1] - centers[0] : height * 3.5
  const offsets = rows.map((_, i) => i)
  if (rows.length === 2 && step > height * 5 && !rows[1].some(column)) offsets[1] = 2
  const origins = anchored.flatMap((index, i) => index == null ? [] : [index - offsets[i]])
  let start = origins[0] ?? 0
  if (!origins.length && rows.length < 3) {
    const last = rows.at(-1)!
    if (status && !last.some(column) && status.y - centers.at(-1)! < step * 1.65) {
      start = 2 - offsets.at(-1)!
    } else if (rows.length === 1 && !status && last.length === 1) {
      return slots
    }
  }
  rows.forEach((row, i) => {
    const r = rows.length === 3 ? i : anchored[i] ?? start + offsets[i]
    if (r < 0 || r > 2) return
    for (const box of row) {
      const index = r * 2 + column(box)
      const current = slots[index]
      if (index < slots.length && (!current || current.score < box.score)) slots[index] = box
    }
  })
  return slots
}
