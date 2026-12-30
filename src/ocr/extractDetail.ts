import { MAIN_SKILLS, NATURES, SPECIES, SUBSKILLS } from './dictionaries.ts'
import { correctAgainstDictionary, suggestSpecies } from './correct.ts'
import { correctMainSkill, isIdentifiedMainSkill } from './mainSkill.ts'
import {
  numberField,
  reviewIfLowScore,
  textField,
  unreadNumber,
  unreadText,
} from './fields.ts'
import { boxCenter, clusterBoxesBySharedY, dedupeOverlappingBoxes, sameRow, sortReadingOrder } from './geometry.ts'
import { isLevelToken, isSpToken, parseIngredientCount, parseLevel, parseSkillLevel, parseSp } from './numbers.ts'
import { looksLikeIconOnly, normalizeOcrText } from './normalize.ts'
import type { DetailExtraction, ExtractedNumber, ExtractedText, ImageSize, IngredientDraft, OcrBox } from './types.ts'

function correctedText(
  box: OcrBox | null,
  dictionary: readonly string[],
  options: { ignoreDakuten?: boolean; allowExtraChar?: boolean },
): ExtractedText {
  if (!box) {
    return unreadText()
  }
  if (looksLikeIconOnly(box.text)) {
    return textField(box.text, null, 'needs-review', box.score)
  }
  const correction = correctAgainstDictionary(box.text, dictionary, options)
  const status = correction.corrected
    ? 'corrected'
    : dictionary.some((entry) => normalizeOcrText(entry) === normalizeOcrText(correction.value))
      ? reviewIfLowScore(box.score, 'ok')
      : 'needs-review'
  return textField(box.text, correction.value, status, box.score)
}

function stripLabelPunctuation(value: string): string {
  return value.replace(/^[.．。:：、,\s]+/, '').replace(/[.．。:：、,\s]+$/, '')
}

function hasLabeledValue(value: string): boolean {
  return /[\p{L}\p{N}]/u.test(value)
}

function findLabeledValue(boxes: OcrBox[], labels: string[]): OcrBox | null {
  const ordered = sortReadingOrder(boxes)
  for (const box of ordered) {
    const text = normalizeOcrText(box.text)
    if (labels.some((label) => text === label || text.startsWith(label))) {
      const remainder = stripLabelPunctuation(labels.reduce((current, label) => current.replace(label, ''), text))
      if (hasLabeledValue(remainder) && remainder !== text) {
        return { ...box, text: remainder }
      }
      const neighbor = ordered.find(
        (candidate) => candidate !== box && sameRow(candidate, box) && boxCenter(candidate).x > boxCenter(box).x,
      )
      if (neighbor) {
        return neighbor
      }
    }
  }
  return null
}

function findByDictionary(boxes: OcrBox[], dictionary: readonly string[]): OcrBox | null {
  const ordered = sortReadingOrder(boxes)
  for (const box of ordered) {
    const normalized = normalizeOcrText(box.text)
    if (dictionary.some((entry) => normalizeOcrText(entry) === normalized)) {
      return box
    }
    const correction = correctAgainstDictionary(box.text, dictionary, {
      ignoreDakuten: true,
      allowExtraChar: true,
    })
    if (correction.corrected) {
      return box
    }
  }
  return null
}

function findMainSkillBox(boxes: OcrBox[]): OcrBox | null {
  const labeled = findLabeledValue(boxes, ['メインスキル'])
  if (labeled) {
    return labeled
  }

  const ordered = sortReadingOrder(boxes)
  for (const box of ordered) {
    if (isIdentifiedMainSkill(box.text)) {
      return box
    }
    const correction = correctMainSkill(box.text, { allowExtraChar: true })
    if (correction.corrected || isIdentifiedMainSkill(correction.value)) {
      return box
    }
  }
  return findByDictionary(boxes, MAIN_SKILLS)
}

function correctedMainSkill(box: OcrBox | null): ExtractedText {
  if (!box) {
    return unreadText()
  }
  if (looksLikeIconOnly(box.text)) {
    return textField(box.text, null, 'needs-review', box.score)
  }
  const correction = correctMainSkill(box.text, { allowExtraChar: true })
  const status = correction.corrected
    ? 'corrected'
    : isIdentifiedMainSkill(correction.value)
      ? reviewIfLowScore(box.score, 'ok')
      : 'needs-review'
  return textField(box.text, correction.value, status, box.score)
}

function findName(boxes: OcrBox[], size: ImageSize): OcrBox | null {
  const topBoxes = sortReadingOrder(boxes).filter((box) => boxCenter(box).y < size.height * 0.28)
  const candidates = topBoxes.filter((box) => {
    const text = normalizeOcrText(box.text)
    return text !== '' && !looksLikeIconOnly(text) && !isLevelToken(box.text) && !isSpToken(box.text)
  })
  return candidates[0] ?? null
}

function findLevel(boxes: OcrBox[]): OcrBox | null {
  const labeled = findLabeledValue(boxes, ['Lv', 'LV', 'レベル'])
  if (labeled && parseLevel(labeled.text) != null) {
    return labeled
  }
  return (
    sortReadingOrder(boxes).find((box) => isLevelToken(box.text) && parseLevel(box.text) != null) ??
    labeled
  )
}

function findSp(boxes: OcrBox[]): OcrBox | null {
  return (
    findLabeledValue(boxes, ['SP']) ??
    sortReadingOrder(boxes).find((box) => /^SP/i.test(normalizeOcrText(box.text)) && parseSp(box.text) != null) ??
    null
  )
}

function findMainSkillLevel(boxes: OcrBox[], skillBox: OcrBox | null): ExtractedNumber {
  if (!skillBox) {
    return unreadNumber()
  }
  const neighbor = boxes.find(
    (box) => box !== skillBox && sameRow(box, skillBox) && parseSkillLevel(box.text) != null,
  )
  if (!neighbor) {
    const embedded = parseSkillLevel(skillBox.text)
    if (embedded != null && /[0-9]/.test(skillBox.text)) {
      return numberField(skillBox.text, embedded, 'ok', skillBox.score)
    }
    return unreadNumber()
  }
  const value = parseSkillLevel(neighbor.text)
  return numberField(
    neighbor.text,
    value,
    value == null ? 'needs-review' : reviewIfLowScore(neighbor.score, 'ok'),
    neighbor.score,
  )
}

export function findIngredientQuantityBoxes(boxes: OcrBox[], size: ImageSize): Array<OcrBox | null> {
  const quantityBoxes = dedupeOverlappingBoxes(boxes).filter((box) => {
    const count = parseIngredientCount(box.text)
    const text = box.text.normalize('NFKC').replace(/\s+/g, '')
    const looksLikeQuantity = /^[x×]?[\dlL]{1,2}$/.test(text)
    return count != null && looksLikeQuantity && boxCenter(box).y > size.height * 0.25 && boxCenter(box).y < size.height * 0.75
  })

  if (quantityBoxes.length === 0) {
    return [null, null, null]
  }

  const rows = clusterBoxesBySharedY(quantityBoxes)
  const bestRow = [...rows].sort((left, right) => right.length - left.length)[0] ?? []
  return assignQuantityBoxesToSlots(bestRow, size)
}

const INGREDIENT_SLOT_CENTERS_X = [594, 792, 990]
const REFERENCE_DETAIL_WIDTH = 1206

export function assignQuantityBoxesToSlots(
  boxes: OcrBox[],
  size: ImageSize,
): [OcrBox | null, OcrBox | null, OcrBox | null] {
  const slots: [OcrBox | null, OcrBox | null, OcrBox | null] = [null, null, null]
  const scaleX = size.width / REFERENCE_DETAIL_WIDTH

  for (const box of boxes) {
    const centerX = boxCenter(box).x
    let bestSlot = 0
    let bestDistance = Number.POSITIVE_INFINITY
    for (let slotIndex = 0; slotIndex < 3; slotIndex += 1) {
      const distance = Math.abs(centerX - INGREDIENT_SLOT_CENTERS_X[slotIndex] * scaleX)
      if (distance < bestDistance) {
        bestDistance = distance
        bestSlot = slotIndex
      }
    }

    const current = slots[bestSlot]
    if (current == null || box.score > current.score) {
      slots[bestSlot] = box
    }
  }

  return slots
}

function extractIngredient(quantityBox: OcrBox | null): IngredientDraft {
  if (!quantityBox) {
    return {
      name: unreadText(),
      count: unreadNumber(),
      candidate: null,
      candidateScore: null,
    }
  }

  const count = parseIngredientCount(quantityBox.text)
  return {
    name: textField(null, null, 'needs-review', null),
    count: numberField(
      quantityBox.text,
      count,
      count == null ? 'needs-review' : reviewIfLowScore(quantityBox.score, 'ok'),
      quantityBox.score,
    ),
    candidate: null,
    candidateScore: null,
  }
}

function isKnownSubskill(value: string | null): boolean {
  if (value == null) {
    return false
  }
  return SUBSKILLS.some((entry) => entry === value)
}

const SUBSKILL_SLOT_CENTERS_Y = [1512, 1592, 1672, 1752, 1832]
const REFERENCE_DETAIL_HEIGHT = 2622
const SUBSKILL_BAND_TOP_RATIO = 0.52
const SUBSKILL_BAND_BOTTOM_RATIO = 0.8

function isSubskillLabel(text: string): boolean {
  const normalized = normalizeOcrText(text)
  return (
    normalized === 'サブスキル' ||
    normalized.startsWith('サブスキル') ||
    normalized === 'メインスキル' ||
    normalized.startsWith('メインスキル') ||
    normalized === '性格' ||
    normalized.startsWith('性格')
  )
}

function isSubskillCandidate(box: OcrBox, size: ImageSize): boolean {
  const field = correctedText(box, SUBSKILLS, { allowExtraChar: true })
  if (isKnownSubskill(field.value) || field.status === 'corrected') {
    return true
  }

  const centerY = boxCenter(box).y
  if (centerY < size.height * SUBSKILL_BAND_TOP_RATIO || centerY > size.height * SUBSKILL_BAND_BOTTOM_RATIO) {
    return false
  }
  if (looksLikeIconOnly(box.text) || isSubskillLabel(box.text) || isLevelToken(box.text) || isSpToken(box.text)) {
    return false
  }
  if (parseIngredientCount(box.text) != null && /^[x×]?[\dlL]{1,2}$/.test(box.text.normalize('NFKC').replace(/\s+/g, ''))) {
    return false
  }
  return normalizeOcrText(box.text).length >= 2
}

export function assignSubskillBoxesToSlots(
  boxes: OcrBox[],
  size: ImageSize,
): [OcrBox | null, OcrBox | null, OcrBox | null, OcrBox | null, OcrBox | null] {
  const slots: [OcrBox | null, OcrBox | null, OcrBox | null, OcrBox | null, OcrBox | null] = [
    null,
    null,
    null,
    null,
    null,
  ]
  const scaleY = size.height / REFERENCE_DETAIL_HEIGHT

  for (const box of boxes) {
    const centerY = boxCenter(box).y
    let bestSlot = 0
    let bestDistance = Number.POSITIVE_INFINITY
    for (let slotIndex = 0; slotIndex < 5; slotIndex += 1) {
      const distance = Math.abs(centerY - SUBSKILL_SLOT_CENTERS_Y[slotIndex] * scaleY)
      if (distance < bestDistance) {
        bestDistance = distance
        bestSlot = slotIndex
      }
    }

    const current = slots[bestSlot]
    if (current == null || box.score > current.score) {
      slots[bestSlot] = box
    }
  }

  return slots
}

function extractSubskills(boxes: OcrBox[], size: ImageSize): DetailExtraction['subskills'] {
  const candidates = dedupeOverlappingBoxes(boxes).filter((box) => isSubskillCandidate(box, size))
  const assigned = assignSubskillBoxesToSlots(candidates, size)

  return assigned.map((box) => {
    if (!box) {
      return unreadText()
    }
    const field = correctedText(box, SUBSKILLS, { allowExtraChar: true })
    if (isKnownSubskill(field.value) || field.status === 'corrected') {
      return field
    }
    return textField(box.text, field.value, 'needs-review', box.score)
  }) as DetailExtraction['subskills']
}

export function extractDetail(boxes: OcrBox[], size: ImageSize): DetailExtraction {
  const nameBox = findName(boxes, size)
  const nickname = nameBox
    ? textField(
        nameBox.text,
        normalizeOcrText(nameBox.text),
        looksLikeIconOnly(nameBox.text) ? 'needs-review' : reviewIfLowScore(nameBox.score, 'ok'),
        nameBox.score,
      )
    : unreadText()

  const speciesGuess = nickname.value ? suggestSpecies(nickname.value, SPECIES) : null
  const levelBox = findLevel(boxes)
  const spBox = findSp(boxes)
  const natureBox = findLabeledValue(boxes, ['性格']) ?? findByDictionary(boxes, NATURES)
  const skillBox = findMainSkillBox(boxes)
  const quantities = findIngredientQuantityBoxes(boxes, size)

  const levelValue = parseLevel(levelBox?.text ?? null)
  const spValue = parseSp(spBox?.text ?? null)

  return {
    kind: 'detail',
    nickname,
    speciesHint: speciesGuess
      ? textField(nickname.raw, speciesGuess, 'needs-review', nickname.score)
      : unreadText(),
    level: levelBox
      ? numberField(
          levelBox.text,
          levelValue,
          levelValue == null ? 'needs-review' : reviewIfLowScore(levelBox.score, 'ok'),
          levelBox.score,
        )
      : unreadNumber(),
    sp: spBox
      ? numberField(
          spBox.text,
          spValue,
          spValue == null ? 'needs-review' : reviewIfLowScore(spBox.score, 'ok'),
          spBox.score,
        )
      : unreadNumber(),
    nature: correctedText(natureBox, NATURES, { ignoreDakuten: true }),
    mainSkill: correctedMainSkill(skillBox),
    mainSkillLevel: findMainSkillLevel(boxes, skillBox),
    ingredients: [
      extractIngredient(quantities[0]),
      extractIngredient(quantities[1]),
      extractIngredient(quantities[2]),
    ],
    subskills: extractSubskills(boxes, size),
  }
}
