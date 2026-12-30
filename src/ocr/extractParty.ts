import { emptyNumber, emptyText, numberField, reviewIfLowScore, textField, unreadNumber, unreadText } from './fields.ts'
import { boxCenter, sortReadingOrder } from './geometry.ts'
import { isLevelToken, parseLevel } from './numbers.ts'
import { looksLikeIconOnly, normalizeOcrText } from './normalize.ts'
import type { ImageSize, OcrBox, PartyExtraction, PartySlotDraft } from './types.ts'

const SLOT_COUNT = 5

function slotBand(size: ImageSize, index: number): { left: number; right: number } {
  const width = size.width / SLOT_COUNT
  return {
    left: width * index,
    right: width * (index + 1),
  }
}

function boxesInSlot(boxes: OcrBox[], size: ImageSize, index: number): OcrBox[] {
  const band = slotBand(size, index)
  return boxes.filter((box) => {
    const center = boxCenter(box).x
    return center >= band.left && center < band.right
  })
}

function pickLevel(boxes: OcrBox[]): OcrBox | null {
  const candidates = boxes.filter((box) => isLevelToken(box.text) || parseLevel(box.text) != null)
  if (candidates.length === 0) {
    return null
  }
  return sortReadingOrder(candidates).at(-1) ?? null
}

function pickName(boxes: OcrBox[], levelBox: OcrBox | null): OcrBox | null {
  const candidates = boxes.filter((box) => {
    if (levelBox && box === levelBox) {
      return false
    }
    const text = normalizeOcrText(box.text)
    if (text === '' || looksLikeIconOnly(text) || isLevelToken(box.text)) {
      return false
    }
    if (levelBox && boxCenter(box).y > boxCenter(levelBox).y + levelBox.height) {
      return false
    }
    return /[\p{L}]/u.test(text)
  })

  if (candidates.length === 0) {
    return null
  }

  return [...candidates].sort((left, right) => {
    if (levelBox) {
      const leftDistance = Math.abs(boxCenter(left).y - boxCenter(levelBox).y)
      const rightDistance = Math.abs(boxCenter(right).y - boxCenter(levelBox).y)
      if (leftDistance !== rightDistance) {
        return leftDistance - rightDistance
      }
    }
    return right.width * right.height - left.width * left.height
  })[0]
}

function extractSlot(index: number, boxes: OcrBox[]): PartySlotDraft {
  if (boxes.length === 0) {
    return {
      index,
      occupancy: 'empty',
      displayName: emptyText(),
      level: emptyNumber(),
    }
  }

  const levelBox = pickLevel(boxes)
  const nameBox = pickName(boxes, levelBox)
  const levelValue = parseLevel(levelBox?.text ?? null)
  const nameValue = nameBox ? normalizeOcrText(nameBox.text) : null

  if (!nameBox && !levelBox) {
    return {
      index,
      occupancy: 'unread',
      displayName: unreadText(),
      level: unreadNumber(),
    }
  }

  return {
    index,
    occupancy: nameBox || levelBox ? 'filled' : 'unread',
    displayName: nameBox
      ? textField(
          nameBox.text,
          nameValue,
          reviewIfLowScore(nameBox.score, nameValue ? 'ok' : 'needs-review'),
          nameBox.score,
        )
      : unreadText(),
    level: levelBox
      ? numberField(
          levelBox.text,
          levelValue,
          levelValue == null ? 'needs-review' : reviewIfLowScore(levelBox.score, 'ok'),
          levelBox.score,
        )
      : unreadNumber(),
  }
}

export function extractPartySlot(index: number, boxes: OcrBox[]): PartySlotDraft {
  return extractSlot(index, boxes)
}

export function extractParty(boxes: OcrBox[], size: ImageSize): PartyExtraction {
  const slots = [0, 1, 2, 3, 4].map((index) => extractSlot(index, boxesInSlot(boxes, size, index))) as PartyExtraction['slots']
  return { kind: 'party', slots }
}

export function partySlotBand(size: ImageSize, index: number): { x: number; y: number; width: number; height: number } {
  const width = size.width / 5
  return {
    x: Math.floor(width * index),
    y: 0,
    width: Math.ceil(width),
    height: size.height,
  }
}
