import type { MasterIngredientSlot, MasterPokemon } from '../src/data/masterCatalog.ts'
import { RIBBON_BONUSES } from '../src/ocr/inventory.ts'
import { identifyMainSkill, isChangeableMainSkill, isIdentifiedMainSkill } from '../src/ocr/mainSkill.ts'

export type Entry = Pick<MasterPokemon, 'id' | 'species' | 'form' | 'type' | 'specialty' | 'mainSkill'> & {
  ingredientSlots: readonly MasterIngredientSlot[]
  baseInventory?: number | null
}

type Condition = {
  type: boolean
  specialty: 'off' | 'known' | 'unknown' // きのみの数Sの解放状態
  inventory: boolean
}

const yields = new Map([
  ['きのみ', { berries: 2, food: 1 }], ['食材', { berries: 1, food: 2 }],
  ['スキル', { berries: 1, food: 1 }], ['オール', { berries: 2, food: 2 }],
])
const unlocks = [1, 30, 60]
const positive = (n: number) => Number.isSafeInteger(n) && n > 0

function prepare(entry: Entry) {
  const { id, mainSkill, baseInventory, ingredientSlots } = entry
  const errors: string[] = []
  const production = yields.get(entry.specialty)
  const skill = mainSkill && isIdentifiedMainSkill(mainSkill) && !isChangeableMainSkill(mainSkill)
    ? identifyMainSkill(mainSkill) : null
  if (baseInventory != null && !positive(baseInventory)) errors.push('invalid-base-inventory')
  const foods = unlocks.map((level, index) => {
    const slot = ingredientSlots[index]
    if (!slot) return null
    if (slot.unlockLevel !== level) errors.push(`invalid-unlock-${level}`)
    if (slot.customizable || !slot.candidates.length) return null
    const possible = slot.candidates.filter(({ name, count }) => name.trim() && positive(count) &&
      (index !== 0 || !production || count === production.food))
    if (!possible.length) errors.push(`no-feasible-food-${level}`)
    return possible
  })
  return { id, skill, foods, type: entry.type, production, baseInventory, errors }
}

type Profile = ReturnType<typeof prepare>

function commonInventory(a: number, b: number) {
  // 同じ解放済み補正は両辺から消える。例では所持数アップを持たない個体を使う。
  for (const left of RIBBON_BONUSES) {
    for (const right of RIBBON_BONUSES) {
      if (a + left === b + right) {
        return { observedInventory: a + left, activeSkillBonus: 0, ribbonBonuses: [left, right] }
      }
    }
  }
  return null
}

function commonBerries(a: number, b: number, known: boolean) {
  for (const left of [0, 1]) {
    for (const right of [0, 1]) {
      if (known && left !== right) continue
      if (a + left === b + right) {
        return { displayedBerries: a + left, berryFindingS: known ? !!left : null, activeByCandidate: [!!left, !!right] }
      }
    }
  }
  return null
}

// いずれかの既知の観測で分離できれば、他の観測が欠けていても重ならない。
function compare(a: Profile, b: Profile, condition: Condition) {
  const ids = [a.id, b.id]
  if (a.errors.length || b.errors.length) return { ids, missing: ['invalid-definition'] }
  const missing: string[] = []
  if (!a.skill || !b.skill) missing.push('mainSkill')
  else if (a.skill !== b.skill) return null

  const ingredients = []
  for (const [index, unlockLevel] of unlocks.entries()) {
    const left = a.foods[index]
    const right = b.foods[index]
    if (!left || !right) {
      missing.push(`ingredient-${unlockLevel}`)
      continue
    }
    const common = left.find((x) => right.some((y) => x.name === y.name && x.count === y.count))
    if (!common) return null
    ingredients.push({ unlockLevel, name: common.name, count: common.count })
  }

  if (condition.type) {
    if (!a.type || !b.type) missing.push('type')
    else if (a.type !== b.type) return null
  }
  let berries
  if (condition.specialty !== 'off') {
    if (!a.production || !b.production) missing.push('specialty')
    else {
      berries = commonBerries(a.production.berries, b.production.berries, condition.specialty === 'known')
      if (!berries) return null
    }
  }
  let inventory
  if (condition.inventory) {
    if (a.baseInventory == null || b.baseInventory == null) missing.push('baseInventory')
    else {
      inventory = commonInventory(a.baseInventory, b.baseInventory)
      if (!inventory) return null
    }
  }
  if (missing.length) return { ids, missing }
  return { ids, witness: { mainSkill: a.skill, ingredients, type: condition.type ? a.type : undefined, berries, inventory } }
}

function analyzeCondition(rows: Profile[], condition: Condition) {
  const unresolved = []
  const overlaps = []
  const unique = new Set(rows.filter((row) => !row.errors.length).map((row) => row.id))
  for (const [i, a] of rows.entries()) {
    for (let j = i + 1; j < rows.length; j++) {
      const result = compare(a, rows[j], condition)
      if (!result) continue
      unique.delete(a.id)
      unique.delete(rows[j].id)
      if (result.missing) unresolved.push(result)
      else overlaps.push(result)
    }
  }
  const pairs = rows.length * (rows.length - 1) / 2
  return {
    condition,
    counts: {
      candidates: rows.length, pairs, alwaysUnique: unique.size,
      disjoint: pairs - unresolved.length - overlaps.length,
      possibleOverlap: overlaps.length, unresolved: unresolved.length,
    },
    alwaysUnique: [...unique], overlaps, unresolved,
  }
}

export function analyzeMaster(entries: readonly Entry[]) {
  if (!entries.length || new Set(entries.map((row) => row.id)).size !== entries.length) {
    throw new Error('種族マスターが空か、IDが重複しています。')
  }
  const rows = entries.map(prepare)
  const scenarios = []
  for (const specialty of ['off', 'known', 'unknown'] as const) {
    for (const inventory of [false, true]) {
      for (const type of [false, true]) {
        scenarios.push(analyzeCondition(rows, { type, specialty, inventory }))
      }
    }
  }
  return {
    catalog: entries.map(({ id, species, form }) => ({ id, species, form })),
    inventoryCoverage: rows.filter((r) => r.baseInventory != null && positive(r.baseInventory)).length,
    unsatisfiable: rows.filter((row) => row.errors.length).map(({ id, errors }) => ({ id, errors })),
    scenarios,
  }
}
