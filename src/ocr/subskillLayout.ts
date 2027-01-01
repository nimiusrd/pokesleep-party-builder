import { SUBSKILL_UNLOCK_LEVELS } from '../domain/types.ts'
import { correctAgainstDictionary } from './correct.ts'
import { SUBSKILLS } from './dictionaries.ts'
import { boxCenter, clusterBoxesBySharedY, dedupeOverlappingBoxes, median } from './geometry.ts'
import { normalizeOcrText } from './normalize.ts'
import type { ImageSize, OcrBox, PixelBuffer } from './types.ts'

const unlock = /^Lv[.]?(10|25|50|70|80)$/i
export const subskillCorrection = { allowExtraChar: true, ignoreCase: true }

// 鍵が文字として読めない場合も、解放Lvの茶色の帯と左側の白い鍵を照合する。
function hasLockBadge(box: OcrBox, index: number, pixels: PixelBuffer) {
  const { width, height, data } = pixels
  const center = boxCenter(box)
  const h = box.height
  const right = Math.round(box.x + box.width)
  if (h < 6 || box.width < 2 * h || box.width > 5 * h ||
      (center.x > width / 2) !== (index % 2 === 1)) return false
  // OCRの枠に鍵まで含まれることがあるので、数字の右端を基準にする。
  const left = Math.round(right - 4 * h)
  const split = Math.round(right - 2.9 * h)
  const top = Math.round(center.y - 0.45 * h)
  const bottom = Math.round(center.y + 0.45 * h)
  if (left < 0 || right > width || top < 0 || bottom > height) return false
  function onBrown(start: number, end: number) {
    let brown = 0, white = 0
    for (let y = top; y < bottom; y++) for (let x = start; x < end; x++) {
      const i = (y * width + x) * 4
      if (!data[i + 3]) continue
      const r = data[i], g = data[i + 1], b = data[i + 2]
      if (r > 100 && r < 190 && r - g > 20 && g - b > 12) brown++
      if (Math.min(r, g, b) > 220) white++
    }
    const area = (end - start) * (bottom - top)
    return brown > area * 0.4 && white > area * 0.05
  }
  return onBrown(left, split) && onBrown(split, right)
}

// 鍵の見落としだけで解放済みとしない。未解放枠より前で、濃いスキル名が見える枠に限る。
function hasActiveText(box: OcrBox, pixels: PixelBuffer) {
  const { width, height, data } = pixels
  if (!Number.isFinite(box.score) || box.score < 0.7 || box.x < 0 || box.y < 0 ||
      box.x + box.width > width || box.y + box.height > height) return false
  let dark = 0
  for (let y = Math.ceil(box.y); y < box.y + box.height; y++) {
    for (let x = Math.ceil(box.x); x < box.x + box.width; x++) {
      const i = (y * width + x) * 4
      if (data[i + 3] && Math.max(data[i], data[i + 1], data[i + 2]) < 150) dark++
    }
  }
  return dark > box.width * box.height * 0.08
}

export function readSubskillLocks(boxes: OcrBox[], pixels?: PixelBuffer, slots: (OcrBox | null)[] = []) {
  const locks: (boolean | null)[] = []
  const trusted = boxes.filter((box) => box.score >= 0.7)
  for (const [index, level] of SUBSKILL_UNLOCK_LEVELS.entries()) {
    const states = new Set<boolean>()
    for (const box of trusted) {
      const match = normalizeOcrText(box.text).match(/^(🔒)?Lv[.]?(\d+)(ロック|未解放|解放済み?)?$/i)
      if (!match || Number(match[2]) !== level) continue
      if (match[1] || (pixels && hasLockBadge(box, index, pixels))) states.add(true)
      if (match[3]) states.add(!match[3].startsWith('解放'))
      for (const neighbor of trusted) {
        if (Math.abs(boxCenter(neighbor).y - boxCenter(box).y) >= box.height * 0.7) continue
        const text = normalizeOcrText(neighbor.text)
        if (text === '🔒' && Math.abs(box.x - neighbor.x - neighbor.width) < box.height) states.add(true)
        if (/^(ロック|未解放|解放済み?)$/.test(text) &&
            Math.abs(neighbor.x - box.x - box.width) < box.height) states.add(!text.startsWith('解放'))
      }
    }
    // 同じ枠に相反する表示があれば、他の枠から解放状態を補わない。
    if (states.size > 1) return SUBSKILL_UNLOCK_LEVELS.map(() => null)
    locks.push([...states][0] ?? null)
  }
  const firstLocked = locks.indexOf(true)
  if (pixels && firstLocked > 0) {
    for (let i = 0; i < firstLocked; i++) {
      const slot = slots[i]
      if (slot && locks[i] == null && hasActiveText(slot, pixels)) locks[i] = false
    }
  }
  return locks
}

export function subskillBoxes(boxes: OcrBox[], main: OcrBox | null, status?: OcrBox) {
  const area = boxes.filter((box) =>
    (!main || boxCenter(box).y > boxCenter(main).y + main.height) && (!status || box.y < status.y))
  // 再読み取りとの矛盾を検出するため、ロック判定には重複を除く前の枠を渡す。
  const unique = dedupeOverlappingBoxes(area)
  const labels = unique.filter((box) => unlock.test(normalizeOcrText(box.text)))
  const parts = unique.map((box) => {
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
  return { area, candidates, labels }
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
