import { MAIN_SKILLS, NATURES, SPECIES, SUBSKILLS } from './dictionaries.ts'
import { correctAgainstDictionary, suggestSpecies } from './correct.ts'
import {
  numberField,
  reviewIfLowScore,
  textField,
  unreadNumber,
  unreadText,
} from './fields.ts'
import { boxCenter, sameRow, sortReadingOrder } from './geometry.ts'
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

function findLabeledValue(boxes: OcrBox[], labels: string[]): OcrBox | null {
  const ordered = sortReadingOrder(boxes)
  for (const box of ordered) {
    const text = normalizeOcrText(box.text)
    if (labels.some((label) => text === label || text.startsWith(label))) {
      const remainder = labels.reduce((current, label) => current.replace(label, ''), text)
      if (remainder !== '' && remainder !== text) {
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

function findName(boxes: OcrBox[], size: ImageSize): OcrBox | null {
  const topBoxes = sortReadingOrder(boxes).filter((box) => boxCenter(box).y < size.height * 0.28)
  const candidates = topBoxes.filter((box) => {
    const text = normalizeOcrText(box.text)
    return text !== '' && !looksLikeIconOnly(text) && !isLevelToken(box.text) && !isSpToken(box.text)
  })
  return candidates[0] ?? null
}

function findLevel(boxes: OcrBox[]): OcrBox | null {
  return (
    findLabeledValue(boxes, ['Lv', 'LV', 'レベル']) ??
    sortReadingOrder(boxes).find((box) => isLevelToken(box.text) && parseLevel(box.text) != null) ??
    null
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
  const quantityBoxes = boxes.filter((box) => {
    const count = parseIngredientCount(box.text)
    const text = box.text.normalize('NFKC').replace(/\s+/g, '')
    const looksLikeQuantity = /^[x×]?[\dlL]{1,2}$/.test(text)
    return count != null && looksLikeQuantity && boxCenter(box).y > size.height * 0.25 && boxCenter(box).y < size.height * 0.75
  })

  if (quantityBoxes.length === 0) {
    return [null, null, null]
  }

  const rows = new Map<number, OcrBox[]>()
  for (const box of quantityBoxes) {
    const key = Math.round(boxCenter(box).y / Math.max(box.height, 1))
    const row = rows.get(key) ?? []
    row.push(box)
    rows.set(key, row)
  }

  const bestRow = [...rows.values()].sort((left, right) => right.length - left.length)[0] ?? []
  const ordered = [...bestRow].sort((left, right) => left.x - right.x).slice(0, 3)
  return [ordered[0] ?? null, ordered[1] ?? null, ordered[2] ?? null]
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

function extractSubskills(boxes: OcrBox[]): DetailExtraction['subskills'] {
  const matches = sortReadingOrder(boxes)
    .map((box) => ({
      box,
      field: correctedText(box, SUBSKILLS, { allowExtraChar: true }),
    }))
    .filter((entry) => entry.field.status === 'ok' || entry.field.status === 'corrected')

  const unique: ExtractedText[] = []
  for (const match of matches) {
    if (!unique.some((field) => field.value === match.field.value)) {
      unique.push(match.field)
    }
  }

  return [0, 1, 2, 3, 4].map((index) => unique[index] ?? unreadText()) as DetailExtraction['subskills']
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
  const skillBox = findLabeledValue(boxes, ['メインスキル']) ?? findByDictionary(boxes, MAIN_SKILLS)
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
    mainSkill: correctedText(skillBox, MAIN_SKILLS, { allowExtraChar: true }),
    mainSkillLevel: findMainSkillLevel(boxes, skillBox),
    ingredients: [
      extractIngredient(quantities[0]),
      extractIngredient(quantities[1]),
      extractIngredient(quantities[2]),
    ],
    subskills: extractSubskills(boxes),
  }
}
