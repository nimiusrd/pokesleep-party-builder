import { NATURES, SPECIES, SUBSKILLS } from './dictionaries.ts'
import { correctAgainstDictionary, type CorrectionOptions } from './correct.ts'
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
import { assignSubskillBoxesToSlots, readSubskillLocks, subskillBoxes, subskillCorrection } from './subskillLayout.ts'
import type { DetailExtraction, ExtractedNumber, ExtractedText, ImageSize, IngredientDraft, OcrBox, PixelBuffer } from './types.ts'

export { findIngredientQuantityBoxes, assignQuantityBoxesToSlots } from './ingredientLayout.ts'
export { assignSubskillBoxesToSlots } from './subskillLayout.ts'

function correctedText(
  box: OcrBox | null,
  dictionary: readonly string[],
  options: CorrectionOptions,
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

function readNickname(box: OcrBox | null): ExtractedText {
  if (!box) return unreadText()
  const { text, score } = box
  const name = text.trim()
  // ニックネームの「又」「三」は残し、置換後の全文が種族名に一致した場合だけ補正する。
  const candidate = name.replaceAll('又', 'ヌ').replaceAll('三', 'ミ')
  if (candidate !== name && SPECIES.includes(candidate)) {
    return textField(text, candidate, reviewIfLowScore(score, 'corrected'), score)
  }
  return textField(text, name, looksLikeIconOnly(text) ? 'needs-review' : reviewIfLowScore(score, 'ok'), score)
}

function readNature(boxes: OcrBox[]): ExtractedText {
  const ordered = sortReadingOrder(boxes)
  const prefix = /^(性格|せいかく)/
  const label = ordered.find((box) => prefix.test(normalizeOcrText(box.text)))
  const candidates = ordered.filter((box) => {
    if (!label) return true
    // ラベルと同じ行の右側には補正対象の能力名もある。下段も含めて性格辞書で照合する。
    if (sameRow(label, box)) return boxCenter(box).x > boxCenter(label).x
    return box.y > label.y && box.y < label.y + 3 * label.height
  })

  if (label) {
    const text = stripLabelPunctuation(normalizeOcrText(label.text).replace(prefix, ''))
    if (!looksLikeIconOnly(text)) candidates.unshift({ ...label, text })
  }
  let fallback = unreadText()
  for (const box of candidates) {
    const field = correctedText(box, NATURES, { ignoreDakuten: true })
    if (NATURES.some((nature) => nature === field.value)) return field
    // ラベルに続く未知の読みは確認用に残し、離れた別の列は再読み取りを妨げないよう除く。
    if (label && !fallback.raw && sameRow(label, box) && box.x - label.x - label.width < label.height) {
      fallback = field
    }
  }
  return fallback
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

export function extractDetail(input: OcrBox[], size: ImageSize, pixels?: PixelBuffer): DetailExtraction {
  const boxes = dedupeOverlappingBoxes(input)
  const anchors = detailAnchors(boxes)
  const { level, name, points } = readHeader(boxes, anchors)
  const { skill, level: skillLevel } = readMainSkill(boxes, anchors)
  const { area, candidates, labels } = subskillBoxes(input, skill ?? anchors.heading ?? null, anchors.status)
  const slots = assignSubskillBoxesToSlots(candidates, size, labels, anchors.status)
  const quantities = findIngredientQuantityBoxes(boxes, size)
  const natureBoxes = anchors.status ? boxes.filter((box) => box.y > anchors.status!.y) : boxes
  const nickname = readNickname(name)
  const species = SPECIES.find((entry) => entry === nickname.value)

  return {
    nickname,
    speciesHint: species ? textField(nickname.raw, species, 'needs-review', nickname.score) : unreadText(),
    level: numeric(level, parseLevel),
    sp: numeric(points, parseSp),
    observedInventory: readInventory(input, size),
    berryCount: readBerryCount(findBerryRow(input, size).quantity),
    subskillLocks: readSubskillLocks(area, pixels, slots),
    nature: readNature(natureBoxes),
    mainSkill: correctedMainSkill(skill),
    mainSkillLevel: numeric(skillLevel, parseSkillLevel),
    ingredients: quantities.map(extractIngredient) as DetailExtraction['ingredients'],
    subskills: slots.map((box) => correctedText(box, SUBSKILLS, subskillCorrection)) as DetailExtraction['subskills'],
  }
}
