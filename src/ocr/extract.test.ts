import { describe, expect, it } from 'vitest'
import observations from '../data/main-skill-observations.json'
import { assignSubskillBoxesToSlots, extractDetail, findIngredientQuantityBoxes } from './extractDetail.ts'
import { replaceBandBoxes } from './geometry.ts'
import { fillMissingFields, planDetailRegions } from './detailRegions.ts'
import { extractIngredientFeature, matchIngredientFeature, planIngredientCrops } from './ingredientIcon.ts'
import { parseIngredientCount } from './numbers.ts'
import { correctAgainstDictionary } from './correct.ts'
import { MAIN_SKILLS, NATURES, SUBSKILLS } from './dictionaries.ts'
import type { IngredientFeatureDictionary, OcrBox, PixelBuffer } from './types.ts'

function box(text: string, x: number, y: number, width = 80, height = 24, score = 0.95): OcrBox {
  return { text, score, x, y, width, height }
}

function solidPixels(
  width: number,
  height: number,
  color: [number, number, number],
): PixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let index = 0; index < width * height; index += 1) {
    data[index * 4] = color[0]
    data[index * 4 + 1] = color[1]
    data[index * 4 + 2] = color[2]
    data[index * 4 + 3] = 255
  }
  return { width, height, data }
}

describe('displayed inventory', () => {
  const size = { width: 600, height: 1000 }
  const label = box('最大所持数', 50, 190, 120)
  const read = (...boxes: OcrBox[]) => extractDetail(boxes, size).observedInventory

  it.each([0.5, 1, 2])('reads a shifted row with separate digits and unit at scale %s', (scale) => {
    const boxes = [box('最大 所持 数：', 50, 190), box('２ ５', 310, 193, 40), box('個', 351, 191),
      box('アメ', 40, 240), box('250個', 300, 240), box('×2', 310, 130)]
      .map((b) => ({ ...b, x: b.x * scale, y: 100 + b.y * scale, width: b.width * scale, height: b.height * scale }))
    const detail = extractDetail(boxes, { width: 600 * scale, height: 1000 * scale })
    expect(detail.observedInventory).toMatchObject({ status: 'ok', value: 25 })
    expect(read(box('最大所持数　１９ 個', 45, 190))).toMatchObject({ status: 'ok', value: 19 })
    expect(read(box('最大', 45, 190, 50), box('所持数', 100, 190), box('19個', 360, 190)).value).toBe(19)
  })

  it('ignores skills, candy, ingredients, other rows and cropped or incomplete values', () => {
    const count = box('25個', 300, 190)
    for (const boxes of [
      [count], [label, { ...count, x: 8 }], [label, { ...count, y: 230 }], [label, { ...count, x: 540 }],
      [label, box('0個', 300, 190)], [label, box('25', 300, 190)], [label, box('×2', 300, 190)],
      [label, box('アメ', 200, 190), count], [label, box('アップS', 200, 190), count],
      ...['S', 'M', 'L'].map((grade) => [box('最大所持数アップ' + grade, 50, 190), count]),
    ]) expect(read(...boxes).value).toBeNull()
  })

  it('retries an unread row but keeps weak or conflicting observations unknown', () => {
    const count = box('19個', 300, 190)
    const retry = extractDetail([label, count], size)
    const missing = extractDetail([label], size)
    const different = extractDetail([label, box('12個', 300, 190)], size)
    expect(fillMissingFields(retry, different).observedInventory.value).toBeNull()
    expect(read(label, count, { ...count }).value).toBe(19)
    expect(planDetailRegions([label], size, missing)).toEqual([{ x: 26, y: 166, width: 574, height: 72 }])
    expect(fillMissingFields(missing, retry).observedInventory.value).toBe(19)
    for (const boxes of [
      [label, { ...count, score: 0.4 }], [{ ...label, score: 0.4 }, count],
      [label, count, { ...count, text: '12個' }], [label, count, box('12個', 410, 190)],
      [label, count, box('最大所持数12個', 40, 250)],
    ]) {
      const full = extractDetail(boxes, size)
      expect(full.observedInventory).toMatchObject({ value: null, status: 'needs-review' })
      expect(fillMissingFields(full, retry).observedInventory.value).toBeNull()
    }
  })
})

describe('synthetic detail extraction', () => {
  it('reads visible text, corrects unique dictionary hits, and leaves icon ingredients unconfirmed', () => {
    const size = { width: 1206, height: 2622 }
    const boxes = [
      box('すずのすけ', 300, 420, 220, 40),
      box('Lv', 180, 420, 40),
      box('32', 230, 420, 50),
      box('SP', 180, 470, 40),
      box('1,234', 230, 470, 80),
      box('性格', 180, 560, 60),
      box('すぶとい', 260, 560, 100),
      box('x2', 560, 980, 40),
      box('xl', 760, 980, 40),
      box('x4', 960, 980, 40),
      box('メインスキル', 160, 1200, 140),
      box('エナジーチャージS', 320, 1200, 220),
      box('Lv3', 560, 1200, 50),
      box('ゆめのかけナらボーナス', 180, 1500, 260),
      box('きのみの数S', 720, 1500, 160),
      box('Lv.25', 755, 1460),
    ]

    const result = extractDetail(boxes, size)
    expect(result.nickname.value).toBe('すずのすけ')
    expect(result.speciesHint.value).toBeNull()
    expect(result.level.value).toBe(32)
    expect(result.sp.value).toBe(1234)
    expect(result.nature.raw).toBe('すぶとい')
    expect(result.nature.value).toBe('ずぶとい')
    expect(result.nature.status).toBe('corrected')
    expect(result.mainSkill.value).toBe('エナジーチャージS')
    expect(result.mainSkillLevel.value).toBe(3)
    expect(result.ingredients.map((slot) => slot.count.value)).toEqual([2, 1, 4])
    expect(result.ingredients.every((slot) => slot.name.value == null)).toBe(true)
    expect(result.ingredients.every((slot) => slot.name.status === 'needs-review')).toBe(true)
    expect(result.subskills[0].value).toBe('ゆめのかけらボーナス')
    expect(result.subskills[0].status).toBe('corrected')
    expect(result.subskills[1].value).toBe('きのみの数S')
  })

  it('keeps three quantity slots when box heights differ slightly', () => {
    const size = { width: 1206, height: 2622 }
    const boxes = [
      box('x2', 560, 980, 40, 24),
      box('x1', 760, 980, 40, 25),
      box('x4', 960, 980, 40, 26),
    ]
    expect(findIngredientQuantityBoxes(boxes, size).map((item) => item?.text ?? null)).toEqual([
      'x2',
      'x1',
      'x4',
    ])
    expect(extractDetail(boxes, size).ingredients.map((slot) => slot.count.value)).toEqual([2, 1, 4])
  })

  it('does not shift quantity slots when the same detections appear twice', () => {
    const size = { width: 1206, height: 2622 }
    const boxes = [
      box('x2', 560, 980, 40, 24),
      box('x1', 760, 980, 40, 24),
      box('x4', 960, 980, 40, 24),
      box('x2', 561, 981, 40, 24, 0.9),
      box('x1', 761, 981, 40, 24, 0.9),
      box('x4', 961, 981, 40, 24, 0.9),
    ]
    const merged = replaceBandBoxes(boxes.slice(0, 3), boxes.slice(3), 900, 1100)
    expect(extractDetail(merged, size).ingredients.map((slot) => slot.count.value)).toEqual([2, 1, 4])
    expect(extractDetail(boxes, size).ingredients.map((slot) => slot.count.value)).toEqual([2, 1, 4])
  })

  it('keeps a low-confidence subskill in its original unlock slot', () => {
    const size = { width: 1206, height: 2622 }
    const result = extractDetail(
      [
        box('きのみの数S', 180, 1500, 160, 24, 0.4),
        box('おてつだいボーナス', 720, 1500, 200, 24, 0.95),
      ],
      size,
    )
    expect(result.subskills[0].value).toBe('きのみの数S')
    expect(result.subskills[0].status).toBe('needs-review')
    expect(result.subskills[1].value).toBe('おてつだいボーナス')
    expect(result.subskills[2].value).toBeNull()
  })

  it('keeps later subskills in their spatial slots when an earlier name is unmatched', () => {
    const size = { width: 1206, height: 2622 }
    const boxes = [
      box('きのみの数5', 180, 1500, 160, 24, 0.92),
      box('おてつだいボーナス', 720, 1500, 200, 24, 0.95),
    ]
    expect(assignSubskillBoxesToSlots(boxes, size).map((item) => item?.text ?? null)).toEqual([
      'きのみの数5',
      'おてつだいボーナス',
      null,
      null,
      null,
    ])
    const result = extractDetail(boxes, size)
    expect(result.subskills[0].raw).toBe('きのみの数5')
    expect(result.subskills[0].status).toBe('needs-review')
    expect(result.subskills[1].value).toBe('おてつだいボーナス')
    expect(result.subskills[2].value).toBeNull()
  })

  it('does not pack a later subskill into the first slot when the first box is missing', () => {
    const size = { width: 1206, height: 2622 }
    const result = extractDetail([box('Lv.25', 755, 1460), box('おてつだいボーナス', 720, 1500, 200, 24, 0.95)], size)
    expect(result.subskills[0].value).toBeNull()
    expect(result.subskills[1].value).toBe('おてつだいボーナス')
  })

  it('keeps later ingredient quantities in their spatial slots when an earlier count is missing', () => {
    const size = { width: 1206, height: 2622 }
    const boxes = [box('x1', 760, 980, 40, 24), box('x4', 960, 980, 40, 24)]
    expect(findIngredientQuantityBoxes(boxes, size).map((item) => item?.text ?? null)).toEqual([
      null,
      'x1',
      'x4',
    ])
    expect(extractDetail(boxes, size).ingredients.map((slot) => slot.count.value)).toEqual([null, 1, 4])
    expect(planIngredientCrops(size, findIngredientQuantityBoxes(boxes, size)).map((crop) => crop?.slotIndex ?? null)).toEqual([
      0,
      1,
      2,
    ])
  })

  it('reads a level when Lv. and the number are separate boxes', () => {
    const size = { width: 1206, height: 2622 }
    const dotted = extractDetail([box('Lv.', 180, 420, 40), box('32', 230, 420, 50)], size)
    const plain = extractDetail([box('Lv', 180, 420, 40), box('32', 230, 420, 50)], size)
    expect(dotted.level.value).toBe(32)
    expect(dotted.level.raw).toBe('32')
    expect(plain.level.value).toBe(32)
  })

  it('reads confirmed unique and classification main skill names', () => {
    const size = { width: 1206, height: 2622 }
    const unique = extractDetail(
      [box('メインスキル', 160, 1200, 140), box('きょううん', 320, 1200, 160)],
      size,
    )
    const classification = extractDetail(
      [box('メインスキル', 160, 1200, 140), box('食材セレクトS', 320, 1200, 180)],
      size,
    )
    expect(unique.mainSkill.value).toBe('きょううん')
    expect(classification.mainSkill.value).toBe('食材セレクトS')
  })

  it('keeps confirmed main skill names and omits unconfirmed ones', () => {
    expect(MAIN_SKILLS).toEqual(expect.arrayContaining([
      'おてつだいブースト',
      'スキルコピー',
      '食材セレクトS',
      'マイナス',
      'プラス',
      '料理アシストS',
      'きょううん',
      'ビルドアップ',
      'プレゼント',
      'かいりきバサミ',
      'つきのひかり',
      'はどうだん',
      'おてつだいカバーS',
      'きのみゾーン',
      '料理アドバンスS',
      'きのみジュース',
      'りゅうせいぐん',
      'サイコブレイク',
      'マジカルフレイム',
      'オールマイティー',
    ]))
    expect(MAIN_SKILLS.some((name) => /[（）]/.test(name))).toBe(false)
    expect(MAIN_SKILLS).toContain('エナジーチャージS(ゆめのかけら)')
  })

  it('keeps halfwidth parentheses when correcting a main skill name', () => {
    expect(correctAgainstDictionary('エナジーチャージS(ゆめのかけら)', MAIN_SKILLS)).toEqual({
      raw: 'エナジーチャージS(ゆめのかけら)',
      value: 'エナジーチャージS(ゆめのかけら)',
      corrected: false,
    })
  })

  it('suggests observed species including pending names without replacing nicknames', () => {
    for (const species of new Set(observations.map((row) => row.species))) {
      const result = extractDetail(
        [box(species, 300, 420, 180, 40), box('Lv12', 200, 420, 70)],
        { width: 1206, height: 2622 },
      )
      expect(result.nickname.value).toBe(species)
      expect(result.speciesHint.value).toBe(species)
      expect(result.speciesHint.status).toBe('needs-review')
    }
  })
})

describe('correction and quantity rules', () => {
  it('corrects only unique dictionary candidates', () => {
    expect(correctAgainstDictionary('すぶとい', NATURES, { ignoreDakuten: true })).toEqual({
      raw: 'すぶとい',
      value: 'ずぶとい',
      corrected: true,
    })
    expect(correctAgainstDictionary('ゆめのかけナらボーナス', SUBSKILLS, { allowExtraChar: true }).value).toBe(
      'ゆめのかけらボーナス',
    )
  })

  it('treats a trailing l in quantity text as 1', () => {
    expect(parseIngredientCount('xl')).toBe(1)
    expect(parseIngredientCount('x2')).toBe(2)
  })
})

describe('ingredient histogram candidates', () => {
  it('suggests a candidate only above the similarity threshold and stores no pixels', () => {
    const apple = extractIngredientFeature(solidPixels(24, 24, [210, 40, 40]))
    const milk = extractIngredientFeature(solidPixels(24, 24, [240, 240, 230]))
    const dictionary: IngredientFeatureDictionary = {
      version: 1,
      feature: 'bg-diff-direction-hist-125',
      background: [255, 252, 231],
      threshold: 0.985,
      binsPerChannel: 5,
      ingredients: {
        とくせんリンゴ: [apple],
        モーモーミルク: [milk],
      },
    }

    const query = (vector: number[]) => ({ vector, bands: [], visibleRatio: 1, state: 'unlocked' as const, clipped: false })
    expect(matchIngredientFeature(query(apple), dictionary).candidates[0].name).toBe('とくせんリンゴ')
    expect(JSON.stringify(dictionary)).not.toMatch(/png|jpeg|pixel/i)
    const distant = extractIngredientFeature(solidPixels(24, 24, [30, 180, 70]))
    expect(matchIngredientFeature(query(distant), dictionary).accepted).toBe(false)
  })
})
