import { describe, expect, it } from 'vitest'
import { extractDetail, findIngredientQuantityBoxes } from './extractDetail.ts'
import { planDetailRegions, fillMissingFields } from './detailRegions.ts'
import { planIngredientCrops } from './ingredientIcon.ts'
import type { OcrBox } from './types.ts'

function box(text: string, x: number, y: number, width = 60, height = 36): OcrBox {
  return { text, x: x - width / 2, y: y - height / 2, width, height, score: 0.95 }
}

const size = { width: 1206, height: 2622 }
const header = [
  box('12:30', 90, 50), box('おてつだい能力', 850, 125, 280),
  box('SP1,234', 150, 205, 160), box('Lv.32ポリゴン2', 240, 304, 340),
]
const quantities = [box('×2', 650, 450), box('X5', 848, 452), box('x7', 1046, 450)]
const skills = [
  box('メインスキル・サブスキル', 510, 910, 500),
  box('ものまね(スキルコピー)', 360, 1030, 425), box('Lv.', 820, 1030), box('3', 885, 1030),
  box('エナジーを1200増やす', 380, 1110, 420), box('×9', 650, 1170), box('×8', 850, 1170),
  box('きのみの数S', 300, 1420, 210), box('ゆめのかけナらボーナス', 900, 1420, 410),
  box('食材確率アップM', 300, 1560, 270), box('睡眠EXPボーナス', 900, 1555, 270),
  box('スキル確率アップS', 300, 1700, 280),
  box('詳細ステータス', 470, 1870, 250), box('性格 すぶとい', 340, 1990, 220),
]
const body = [...quantities, box('おてつだい時間', 235, 610, 260), ...skills]

describe('relative layout of detail screens', () => {
  it.each([0.5, 1, 1.5])('reads the nature below its label even with a stat on the same row at scale %s', (scale) => {
    const boxes = [
      box('詳細ステータス', 260, 300, 280),
      box('せいかく', 170, 430, 110),
      box('メインスキル発生確率', 810, 450, 370),
      box('なまいき', 330, 490, 160),
    ].map((b) => ({
      ...b, x: b.x * scale, y: b.y * scale, width: b.width * scale, height: b.height * scale,
    }))
    const dimensions = { width: size.width * scale, height: size.height * scale }
    const detail = extractDetail(boxes, dimensions)
    expect(detail.nature).toMatchObject({ raw: 'なまいき', value: 'なまいき', status: 'ok' })
    expect(planDetailRegions(boxes, dimensions, detail)).toEqual([])
  })

  it('retries a missing nature without using a stat or a nickname as the value', () => {
    const boxes = [
      box('ようき', 330, 100, 120),
      box('せいかく', 170, 430, 110),
      box('おてつだいスピード', 810, 450, 370),
    ]
    const full = extractDetail(boxes, size)
    expect(full.nature.value).toBeNull()
    expect(planDetailRegions(boxes, size, full)).toHaveLength(1)
    const retry = extractDetail([...boxes, box('すぶとい', 330, 490, 160)], size)
    expect(fillMissingFields(full, retry).nature).toMatchObject({
      raw: 'すぶとい', value: 'ずぶとい', status: 'corrected',
    })
  })

  it('keeps a reading next to the label for review unless a known nature is visible', () => {
    const boxes = [box('性格', 160, 430, 80), box('誤読', 260, 430, 80)]
    expect(extractDetail(boxes, size).nature).toMatchObject({ raw: '誤読', status: 'needs-review' })
    expect(extractDetail([...boxes, box('まじめ', 310, 490)], size).nature.value).toBe('まじめ')
  })

  it('still finds a nature below the status heading when the label is missing', () => {
    const boxes = [box('ようき', 330, 100), box('詳細ステータス', 260, 300), box('のんき', 330, 490)]
    expect(extractDetail(boxes, size).nature.value).toBe('のんき')
  })

  it.each([
    [1, 0, 0, 0, 2622], [0.6, 0, 70, -110, 1500], [1.2, 70, 25, 320, 3200], [1, -65, 0, -40, 2100],
  ])('tracks columns at scale %s with margin %s, padding %s and scroll %s', (scale, margin, padding, scroll, height) => {
    const dimensions = { width: size.width * scale + margin * 2, height }
    const boxes = [...header, ...body].map((item, i) => ({
      ...item,
      x: item.x * scale + margin,
      y: (item.y + (i < header.length ? 0 : scroll)) * scale + padding,
      width: item.width * scale,
      height: item.height * scale,
    })).reverse()
    const result = extractDetail(boxes, dimensions)
    expect(result.nickname.value).toBe('ポリゴン2')
    expect(result.level.value).toBe(32)
    expect(result.sp.value).toBe(1234)
    expect(result.nature.value).toBe('ずぶとい')
    expect(result.mainSkill).toMatchObject({ raw: 'ものまね(スキルコピー)', value: 'スキルコピー' })
    expect(result.mainSkillLevel.value).toBe(3)
    expect(result.ingredients.map((s) => s.count.value)).toEqual([2, 5, 7])
    expect(result.subskills.map((s) => s.value)).toEqual([
      'きのみの数S', 'ゆめのかけらボーナス', '食材確率アップM', '睡眠EXPボーナス', 'スキル確率アップS',
    ])
    expect(result.subskills[1].status).toBe('corrected')
    expect(planDetailRegions(boxes, dimensions, result)).toEqual([])
  })

  it('keeps a number in a split display name and never uses a clock or a heading as the name', () => {
    const boxes = [box('Lv.', 100, 304), box('32', 165, 304), box('2ごう', 290, 304, 120)]
    const result = extractDetail([...header.slice(0, 3), ...boxes], size)
    expect([result.level.value, result.nickname.raw]).toEqual([32, '2ごう'])
    expect(extractDetail([...header.slice(0, 3), ...body], size).nickname.value).toBeNull()
    expect(extractDetail([...body, box('Lv.70', 905, 1500)], size).level.value).toBeNull()
  })

  it.each([
    ['又オー', 'ヌオー', [box('Lv.32 又オー', 220, 300, 300)]],
    ['又メラ', 'ヌメラ', [box('Lv.32', 160, 300), box('又', 230, 300, 30), box('メラ', 282, 300)]],
    ['ユキハ三', 'ユキハミ', [box('Lv.32 ユキハ三', 220, 300, 300)]],
    ['ユキハ三', 'ユキハミ', [box('Lv.32', 160, 300), box('ユキハ', 260, 300, 100), box('三', 330, 300, 30)]],
    ['三三ッキュ', 'ミミッキュ', [box('Lv.32 三三ッキュ', 220, 300, 300)]],
  ])('corrects %s to %s and preserves the OCR reading (layout %#)', (raw, value, boxes) => {
    const result = extractDetail(boxes, size)
    expect(result.nickname).toMatchObject({ raw, value, status: 'corrected' })
    expect(result.speciesHint).toMatchObject({ raw, value, status: 'needs-review' })
  })

  it.each([
    ['ヌオー', 'ヌオー'], ['ユキハミ', 'ユキハミ'],
    ['又吉', null], ['又オーちゃん', null], ['又オー！', null], ['三郎', null], ['ユキハ三ちゃん', null],
  ] as const)('keeps the display name %s unchanged', (name, hint) => {
    const result = extractDetail([box('Lv.32', 160, 300), box(name, 280, 300, 160)], size)
    expect(result.nickname).toMatchObject({ raw: name, value: name, status: 'ok' })
    expect(result.speciesHint.value).toBe(hint)
  })

  it('preserves the raw full-width name and distinguishes unlock levels in a crop', () => {
    const result = extractDetail([box('Ｌｖ．３２ ２号Ａ', 220, 300, 300), box('SP1,234', 160, 210)], size)
    expect(result.nickname.raw).toBe('２号Ａ')
    expect(result.level.value).toBe(32)
    const crop = extractDetail([box('Lv.70睡眠EXPボーナス', 830, 90, 310)], size)
    expect(crop.level.value).toBeNull()
    expect(crop.subskills.map((s) => s.value)).toEqual([null, null, null, '睡眠EXPボーナス', null])
  })

  it('ignores the combined heading, description numbers and unlock levels', () => {
    const result = extractDetail([skills[0], ...skills.slice(4), box('Lv.10', 300, 1350)], size)
    expect(result.mainSkill.value).toBeNull()
    expect(result.mainSkillLevel.value).toBeNull()
    expect(result.ingredients.every((s) => s.count.value == null)).toBe(true)
    const joined = extractDetail([skills[0], box('食材ゲットSLv.5', 480, 1030, 330)], size)
    expect([joined.mainSkill.raw, joined.mainSkillLevel.value]).toEqual(['食材ゲットS', 5])
  })

  it('leaves holes in the two-column grid, including a missing row', () => {
    const missing = extractDetail(skills.filter((b) => !b.text.includes('食材確率')), size)
    expect(missing.subskills.map((s) => s.value)).toEqual([
      'きのみの数S', 'ゆめのかけらボーナス', null, '睡眠EXPボーナス', 'スキル確率アップS',
    ])
    const row = extractDetail(skills.filter((b) => b.y < 1500 || b.y > 1600), size)
    expect(row.subskills.map((s) => s.value)).toEqual([
      'きのみの数S', 'ゆめのかけらボーナス', null, null, 'スキル確率アップS',
    ])
    const clipped = extractDetail([box('Lv.70', 900, 1495), skills[10], skills[11], skills[12]], size)
    expect(clipped.subskills.map((s) => s.value)).toEqual([null, null, null, '睡眠EXPボーナス', 'スキル確率アップS'])
    expect(clipped.nickname.value).toBeNull()
  })

  it.each([0, 1, 2])('recovers the icon grid when count %i is unread without filling the count', (missing) => {
    const boxes = [box('×3', 255, 450), ...quantities.filter((_, i) => i !== missing), ...skills]
    const slots = findIngredientQuantityBoxes(boxes, size)
    expect(slots.map((s) => s?.text ?? null)).toEqual(quantities.map((q, i) => i === missing ? null : q.text))
    const crops = planIngredientCrops(size, slots, boxes)
    expect(crops.map((c) => c && c.x + c.size / 2)).toEqual([594, 792, 990])
    expect(crops[1]).toMatchObject({ size: 124, slotIndex: 1 })
    expect(Math.abs(crops[1]!.y + 62 - 370)).toBeLessThan(3)
    expect(extractDetail(boxes, size).ingredients[missing].count.value).toBeNull()
  })

  it('keeps the location of a clipped first slot even when a header or screen edge hides most of it', () => {
    const shifted = quantities.map((b) => ({ ...b, y: b.y - 140 }))
    const crops = planIngredientCrops(size, shifted, [...header, box('Lv.30', 790, 236, 100)])
    expect(crops.map((c) => c?.slotIndex ?? null)).toEqual([0, 1, 2])
    expect(crops[0]!.headerLimit).toBeGreaterThan(crops[0]!.y + crops[0]!.size)
    expect(crops[1]?.state).toBe('locked')
    const edge = planIngredientCrops(size, shifted.map((b) => ({ ...b, y: b.y - 280 })))
    expect(edge.map((c) => c?.slotIndex ?? null)).toEqual([0, null, null])
    expect(findIngredientQuantityBoxes([quantities[0]], size)).toEqual([null, null, null])
  })

  it('locates just the missing column and preserves full-image detections on empty or conflicting retries', () => {
    const boxes = [...header, ...body.filter((b) => b.text !== 'X5')]
    const full = extractDetail(boxes, size)
    const regions = planDetailRegions(boxes, size, full)
    expect(regions).toHaveLength(1)
    expect(regions[0].x).toBeLessThan(848)
    expect(regions[0].x + regions[0].width).toBeGreaterThan(848)
    expect(fillMissingFields(full, extractDetail([], size))).toEqual(full)
    const second = extractDetail([...header, ...body.map((b) => b.text === '×2' ? { ...b, text: '×8' } : b)], size)
    expect(fillMissingFields(full, second).ingredients.map((s) => s.count.value)).toEqual([2, 5, 7])
  })
})
