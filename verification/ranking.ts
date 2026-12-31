import { readInventory } from '../src/ocr/detailText.ts'
import { isChangeableMainSkill, isIdentifiedMainSkill } from '../src/ocr/mainSkill.ts'
import { inferSpecialty } from '../src/ocr/specialty.ts'
import { suggestSpeciesForms } from '../src/ocr/suggestSpecies.ts'
import type { Entry } from './identifiability.ts'

function counts() {
  return { first: 0, topThree: 0, uniqueFirst: 0 }
}

export function scenario(type: boolean, inventory: boolean, specialty = false) {
  return { type, inventory, specialty, cases: 0, deferred: 0, tied: 0, absent: 0, species: counts(), exact: counts() }
}

export function recordRanking(
  row: ReturnType<typeof scenario>,
  answer: Pick<Entry, 'id' | 'species'>,
  candidates: ReturnType<typeof suggestSpeciesForms>,
) {
  const [first, second] = candidates
  row.cases++
  if (!candidates.some(({ entry }) => entry.id === answer.id)) row.absent++
  if (!first) return
  if (first.inventoryRank === 'unknown') row.deferred++
  const tied = second && first.score === second.score && first.conflicts.length === second.conflicts.length &&
    first.inventoryRank === second.inventoryRank
  if (tied) row.tied++
  for (const key of ['id', 'species'] as const) {
    const metrics = key === 'id' ? row.exact : row.species
    if (candidates.slice(0, 3).some(({ entry }) => entry[key] === answer[key])) metrics.topThree++
    if (first.entry[key] === answer[key]) {
      metrics.first++
      if (!tied) metrics.uniqueFirst++
    }
  }
}

// 生成側はLv.25のSとMを足し、リボン段階は推定側に渡さない。
function syntheticInventory(base: number, ribbon: number) {
  const displayed = base + 6 + 12 + ribbon
  const field = readInventory([
    { text: '最大所持数', x: 40, y: 120, width: 100, height: 20, score: 1 },
    { text: displayed + '個', x: 240, y: 120, width: 50, height: 20, score: 1 },
  ], { width: 360, height: 640 })
  if (field.value !== displayed) throw new Error('合成した最大所持数を読み取れません。')
  return {
    observedInventory: field.value, level: 25, ribbonBonus: null,
    subskills: ['最大所持数アップS', '最大所持数アップM'],
  }
}

export function evaluateRanking(entries: readonly Entry[]) {
  const scenarios = [
    scenario(false, false), scenario(false, true), scenario(true, false), scenario(true, true), scenario(true, true, true),
  ]
  const skipped = []
  for (const entry of entries) {
    const { mainSkill, baseInventory, ingredientSlots } = entry
    if (baseInventory == null || !Number.isSafeInteger(baseInventory) || baseInventory <= 0 ||
        !mainSkill || !isIdentifiedMainSkill(mainSkill) || isChangeableMainSkill(mainSkill) ||
        ingredientSlots.length !== 3 || ingredientSlots.some((slot) => slot.customizable || !slot.candidates.length)) {
      skipped.push(entry.id)
      continue
    }
    const [initial, middle, last] = ingredientSlots
    for (const a of initial.candidates) for (const b of middle.candidates) for (const c of last.candidates) {
      for (const ribbon of [0, 1, 3, 6, 8]) {
        const inventory = syntheticInventory(baseInventory, ribbon)
        for (const row of scenarios) {
          const ranked = suggestSpeciesForms({
            displayName: '', mainSkill, ingredients: [a, b, c], specialty: '',
            type: '', berryType: row.type ? entry.type : null, inventory: row.inventory ? inventory : undefined,
            inferredSpecialty: row.specialty ? inferSpecialty({
              displayed: ['きのみ', 'オール'].includes(entry.specialty) ? 2 : 1,
              first: a.count, level: inventory.level, subskills: inventory.subskills,
            }) : undefined,
          })
          const correct = ranked.find((item) => item.entry.id === entry.id)
          if (!correct || (row.inventory && correct.inventoryRank !== 'match' && correct.inventoryRank !== 'unknown')) {
            throw new Error(`合成した正解が候補から消えたか、所持数の判定と矛盾しています（${entry.id}、リボン +${ribbon}）。`)
          }
          recordRanking(row, entry, ranked)
        }
      }
    }
  }
  return { included: entries.length - skipped.length, skipped, scenarios }
}
