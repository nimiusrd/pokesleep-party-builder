import { NATURES, SPECIES, SUBSKILLS } from './dictionaries.ts'
import { correctAgainstDictionary } from './correct.ts'
import { correctMainSkill, isIdentifiedMainSkill, parseMewSkill } from './mainSkill.ts'
import {
  numberField,
  reviewIfLowScore,
  textField,
  unreadNumber,
  unreadText,
} from './fields.ts'
import { boxCenter, dedupeOverlappingBoxes, sameRow, sortReadingOrder } from './geometry.ts'
import { parseIngredientCount, parseLevel, parseSkillLevel, parseSp } from './numbers.ts'
import { looksLikeIconOnly, normalizeOcrText } from './normalize.ts'
import { detailAnchors, readHeader, readInventory, readMainSkill } from './detailText.ts'
import { findBerryRow, findIngredientQuantityBoxes } from './ingredientLayout.ts'
import { assignSubskillBoxesToSlots, readSubskillLocks, subskillBoxes } from './subskillLayout.ts'
import type { DetailExtraction, ExtractedNumber, ExtractedText, ImageSize, IngredientDraft, OcrBox } from './types.ts'

export { findIngredientQuantityBoxes, assignQuantityBoxesToSlots } from './ingredientLayout.ts'
export { assignSubskillBoxesToSlots } from './subskillLayout.ts'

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

function correctedMainSkill(box: OcrBox | null): ExtractedText {
  if (!box) {
    return unreadText()
  }
  if (looksLikeIconOnly(box.text)) {
    return textField(box.text, null, 'needs-review', box.score)
  }
  const correction = correctMainSkill(box.text, { allowExtraChar: true })
  if (parseMewSkill(box.text)?.effect === null) {
    return textField(box.text, box.text, 'needs-review', box.score)
  }
  const status = correction.corrected
    ? 'corrected'
    : isIdentifiedMainSkill(correction.value)
      ? reviewIfLowScore(box.score, 'ok')
      : 'needs-review'
  return textField(box.text, correction.value, status, box.score)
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

function numeric(box: OcrBox | null, parse: (raw: string) => number | null): ExtractedNumber {
  if (!box) return unreadNumber()
  const value = parse(box.text)
  return numberField(box.text, value, value == null ? 'needs-review' : reviewIfLowScore(box.score, 'ok'), box.score)
}

export function readBerryCount(box: OcrBox | null) {
  const count = numeric(box, parseIngredientCount)
  if (count.value != null && (count.value < 1 || count.value > 3)) count.status = 'needs-review'
  return count
}

export function extractDetail(input: OcrBox[], size: ImageSize): DetailExtraction {
  const boxes = dedupeOverlappingBoxes(input)
  const anchors = detailAnchors(boxes)
  const { level, name, points } = readHeader(boxes, anchors)
  const { skill, level: skillLevel } = readMainSkill(boxes, anchors)
  const { candidates, labels } = subskillBoxes(boxes, skill ?? anchors.heading ?? null, anchors.status)
  const slots = assignSubskillBoxesToSlots(candidates, size, labels, anchors.status)
  const quantities = findIngredientQuantityBoxes(boxes, size)
  const natureBoxes = anchors.status ? boxes.filter((box) => box.y > anchors.status!.y) : boxes
  const nature = findLabeledValue(natureBoxes, ['性格', 'せいかく']) ?? findByDictionary(natureBoxes, NATURES)
  const nickname = name
    ? textField(name.text, name.text.trim(), looksLikeIconOnly(name.text) ? 'needs-review' : reviewIfLowScore(name.score, 'ok'), name.score)
    : unreadText()
  const species = SPECIES.find((entry) => entry === nickname.value)

  return {
    nickname,
    speciesHint: species ? textField(nickname.raw, species, 'needs-review', nickname.score) : unreadText(),
    level: numeric(level, parseLevel),
    sp: numeric(points, parseSp),
    observedInventory: readInventory(input, size),
    berryCount: readBerryCount(findBerryRow(input, size).quantity),
    subskillLocks: readSubskillLocks(boxes),
    nature: correctedText(nature, NATURES, { ignoreDakuten: true }),
    mainSkill: correctedMainSkill(skill),
    mainSkillLevel: numeric(skillLevel, parseSkillLevel),
    ingredients: quantities.map(extractIngredient) as DetailExtraction['ingredients'],
    subskills: slots.map((box) => correctedText(box, SUBSKILLS, { allowExtraChar: true })) as DetailExtraction['subskills'],
  }
}
