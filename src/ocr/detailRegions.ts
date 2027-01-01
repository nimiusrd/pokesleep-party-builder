import { detailAnchors } from './detailText.ts'
import { numberField } from './fields.ts'
import { median } from './geometry.ts'
import { findIngredientQuantityBoxes, ingredientGrid } from './ingredientLayout.ts'
import { normalizeOcrText } from './normalize.ts'
import type { DetailExtraction, ImageSize, OcrBox } from './types.ts'

type Region = { x: number; y: number; width: number; height: number }

export function planDetailRegions(boxes: OcrBox[], size: ImageSize, detail: DetailExtraction) {
  const regions: Region[] = []
  const { sp, help, heading, status, nature, inventory } = detailAnchors(boxes)
  const h = median(boxes.map((b) => b.height).filter((v) => v > 0))
  if (!h) return regions
  function add(top: number, bottom: number, left = 0, right = size.width) {
    const x = Math.max(0, Math.floor(left))
    const y = Math.max(0, Math.floor(top))
    const width = Math.min(size.width, Math.ceil(right)) - x
    const height = Math.min(size.height, Math.ceil(bottom)) - y
    if (height >= h && width >= h) regions.push({ x, y, width, height })
  }

  const header = sp ?? boxes.find((b) => /^lv/i.test(normalizeOcrText(b.text)) && heading && b.y < heading.y)
  if (header && (!detail.nickname.value || !detail.level.value || detail.sp.value == null)) {
    add(header.y - 4 * h, header.y + 5 * h, 0, Math.min(size.width, header.x + 17 * h))
  }
  if (inventory && detail.observedInventory.status === 'unread') {
    add(inventory.y - h, inventory.y + inventory.height + h, inventory.x - h)
  }
  if (detail.ingredients.some((item) => !item.count.value)) {
    const slots = findIngredientQuantityBoxes(boxes, size)
    const grid = ingredientGrid(size, slots)
    if (grid) {
      const x = grid.labelX + slots.indexOf(null) * grid.pitch
      add(grid.labelY - 1.5 * h, grid.labelY + 1.5 * h, x - grid.pitch / 2, x + grid.pitch / 2)
    } else if (help) {
      add(help.y - 8 * h, help.y, size.width * 0.3)
    }
  }
  if (heading && (!detail.mainSkill.value || !detail.mainSkillLevel.value)) {
    add(heading.y, Math.min(status?.y ?? size.height, heading.y + 7 * h))
  }
  if (heading && status && detail.subskills.some((item) => !item.value)) {
    add(Math.max(heading.y + 3 * h, status.y - 16 * h), status.y)
  }
  const natureAnchor = nature ?? status
  if (!detail.nature.value && natureAnchor) {
    const y = natureAnchor.y
    add(y - h, y + (nature ? 3 : 10) * h)
  }
  return regions
}

export function fillMissingFields(full: DetailExtraction, supplemented: DetailExtraction): DetailExtraction {
  const result = { ...full }
  if (!full.nickname.value) {
    result.nickname = supplemented.nickname
    result.speciesHint = supplemented.speciesHint
  }
  if (full.level.value == null) result.level = supplemented.level
  if (full.sp.value == null) result.sp = supplemented.sp
  if (full.observedInventory.status === 'unread') result.observedInventory = supplemented.observedInventory
  else if (full.observedInventory.value != null && (supplemented.observedInventory.status === 'needs-review' ||
    (supplemented.observedInventory.value != null && full.observedInventory.value !== supplemented.observedInventory.value))) {
    result.observedInventory = numberField(null, null, 'needs-review', null)
  }
  if (!full.nature.value) result.nature = supplemented.nature
  if (!full.mainSkill.value) result.mainSkill = supplemented.mainSkill
  if (!full.mainSkillLevel.value && result.mainSkill.value === supplemented.mainSkill.value) {
    result.mainSkillLevel = supplemented.mainSkillLevel
  }
  result.ingredients = full.ingredients.map((item, i) =>
    item.count.value == null ? supplemented.ingredients[i] : item) as DetailExtraction['ingredients']
  result.subskills = full.subskills.map((item, i) =>
    item.value == null ? supplemented.subskills[i] : item) as DetailExtraction['subskills']
  result.subskillLocks = supplemented.subskillLocks ?? full.subskillLocks
  return result
}
