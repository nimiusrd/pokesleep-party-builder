import { sameRow, sortReadingOrder, unionBoxes } from './geometry.ts'
import { SUBSKILLS } from './dictionaries.ts'
import { correctMainSkill, isIdentifiedMainSkill, parseMewSkill } from './mainSkill.ts'
import { normalizeOcrText } from './normalize.ts'
import { parseLevel, parseSkillLevel } from './numbers.ts'
import type { OcrBox } from './types.ts'

export function detailAnchors(boxes: OcrBox[]) {
  const ordered = sortReadingOrder(boxes)
  const first = (pattern: RegExp) => ordered.find((box) => pattern.test(normalizeOcrText(box.text)))
  return {
    sp: first(/^SP[.]?[\d,]*$/i),
    help: first(/^おてつだい時間/),
    heading: first(/^メインスキル/),
    status: first(/^詳細ステータス/),
    nature: first(/^(性格|せいかく)/),
  }
}

function rightOf(boxes: OcrBox[], start: OcrBox) {
  return boxes.filter((box) => box.x > start.x && sameRow(start, box)).sort((a, b) => a.x - b.x)
}

const levelPrefix = /^(?:lv|レベル)\s*[.:]?\s*/i
const skillSuffix = /(?:lv|レベル)[.:]?\s*(\d{1,2})$/i

function knownSkill(text: string) {
  return isIdentifiedMainSkill(correctMainSkill(text, { allowExtraChar: true }).value)
}

export function readHeader(boxes: OcrBox[], { sp, heading, help, status } = detailAnchors(boxes)) {
  let points: OcrBox | null = null
  if (sp) {
    const digits = normalizeOcrText(sp.text).replace(/^sp[.]?/i, '')
    const neighbor = rightOf(boxes, sp)[0]
    if (/^\d[\d,]*$/.test(digits)) points = { ...sp, text: digits }
    else if (neighbor && /^\d[\d,]*$/.test(normalizeOcrText(neighbor.text))) points = neighbor
  }
  const limit = Math.min(heading?.y ?? Infinity, help?.y ?? Infinity, status?.y ?? Infinity)
  const levels = sortReadingOrder(boxes).filter((box) =>
    levelPrefix.test(box.text.normalize('NFKC').trim()) && box.y < limit &&
    (!sp || Math.abs(sp.y - box.y) < Math.max(sp.height, box.height) * 5))
  if (sp) levels.sort((a, b) => Math.abs(a.x - sp.x) - Math.abs(b.x - sp.x))

  for (const token of levels) {
    const neighbors = rightOf(boxes, token)
    const suffix = token.text.normalize('NFKC').trim().replace(levelPrefix, '')
    const source = suffix ? token : neighbors.shift()
    if (!source || source.x - token.x - token.width > token.height * 2) continue
    const digits = (suffix || source.text.normalize('NFKC').trim()).match(/^(\d{1,3})(?!\d)\s*(.*)$/)
    if (!digits || !parseLevel(digits[1])) continue
    if (boxes.some((b) => b.x < token.x && sameRow(b, token) && knownSkill(b.text))) continue
    const level = { ...source, text: digits[1] }
    const parts: OcrBox[] = []
    if (digits[2]) {
      // 結合ボックスでも表示名の全角文字や記号は原文のまま残す。
      const raw = source.text.trim().replace(/^(?:[lｌ][vｖ]|レベル)\s*[.．:：]?\s*/i, '')
      parts.push({ ...source, text: raw.replace(/^[0-9０-９]{1,3}\s*/, '') })
    }
    let previous = source
    for (const box of neighbors) {
      const text = normalizeOcrText(box.text)
      if (box.x - previous.x - previous.width > Math.max(previous.height, box.height) * (parts.length ? 0.8 : 2.5) ||
          /^(?:SP[\d,]*$|Lv[.]?\d|[×x]\d|おてつだい能力|おてつだい時間|食材$|きのみ$|メインスキル|詳細ステータス|タイプ|とくい)/i.test(text)) break
      parts.push(box)
      previous = box
    }
    const name = unionBoxes(parts)
    if (!sp) {
      if (!name && (heading || status || help || levels.length > 1 || token === source)) continue
      if (name && SUBSKILLS.some((skill) => normalizeOcrText(name.text) === skill)) continue
    }
    return { level, name, points }
  }
  return { level: null, name: null, points }
}

// 見出しと値を分離した後でのみ辞書を引く。解放Lv・説明中の裸の数字は対象外。
export function readMainSkill(boxes: OcrBox[], { heading, status } = detailAnchors(boxes)) {
  const candidates = sortReadingOrder(boxes).filter((box) =>
    (!heading || (box.y >= heading.y || sameRow(heading, box)) &&
      box.y - heading.y < 6 * Math.max(box.height, heading.height)) && (!status || box.y < status.y))
  let fallback: OcrBox | null = null
  for (const box of candidates) {
    const text = box.text.trim()
    if (/サブスキル/.test(normalizeOcrText(text))) continue
    const raw = text.replace(/^メインスキル[\s:：・]*/, '')
    if (!raw || levelPrefix.test(normalizeOcrText(raw))) continue
    const row = rightOf(candidates, box)
    const parts = [{ ...box, text: raw }]
    for (const neighbor of row) {
      const last = parts.at(-1)!
      if (skillSuffix.test(normalizeOcrText(last.text)) || levelPrefix.test(normalizeOcrText(neighbor.text)) ||
          neighbor.x - last.x - last.width > Math.max(last.height, neighbor.height)) break
      parts.push(neighbor)
    }
    const joined = unionBoxes(parts)!
    const embedded = joined.text.normalize('NFKC').match(skillSuffix)
    const name = embedded ? joined.text.slice(0, embedded.index).trim() : joined.text
    const neighbor = row[parts.length - 1]
    let level: OcrBox | null = null
    if (embedded) {
      level = { ...joined, text: embedded[0] }
    } else if (neighbor && levelPrefix.test(normalizeOcrText(neighbor.text))) {
      level = neighbor
      const number = row[parts.length]
      if (!/\d/.test(neighbor.text) && number && /^\d+$/.test(normalizeOcrText(number.text))) {
        level = unionBoxes([neighbor, number])
      }
    }
    const skill = { ...joined, text: name }
    const known = knownSkill(name)
    if (level && skillSuffix.test(normalizeOcrText(level.text)) && parseSkillLevel(level.text) != null) {
      if (known || (heading && box.y > heading.y && !fallback && !/説明|効果|解放|レベル/.test(name) &&
          /^[\p{L}()（）ー]{2,25}$/u.test(name))) {
        return { skill, level }
      }
    }
    if (!fallback && (known || parseMewSkill(name)) && (heading || raw !== text)) fallback = skill
  }
  return { skill: fallback, level: null }
}
