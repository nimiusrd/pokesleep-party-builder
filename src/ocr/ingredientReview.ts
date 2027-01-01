import { suggestSpeciesForms, type selectedSpecies, type SpeciesEvidence } from './suggestSpecies.ts'
import type { IngredientRanking } from './types.ts'

type Species = NonNullable<ReturnType<typeof selectedSpecies>>

// 自枠の画像もニックネームも使わずに先頭に残る種族・すがたをすべて比較する。
// 個数は画像照合の結果から独立した観測。種族から補った値は evidence に含めない。
function independentSpecies(evidence: SpeciesEvidence, index: number) {
  const ranked = suggestSpeciesForms({
    ...evidence,
    displayName: '',
    ingredients: evidence.ingredients.map((item, i) => i === index ? { name: null, count: item.count } : item),
  })
  const first = ranked[0]
  if (!first?.directMatch || first.conflicts.length) return []
  return ranked.filter((item) => item.score === first.score && !item.conflicts.length &&
    item.inventoryRank === first.inventoryRank).map(({ entry }) => entry)
}

export function reviewIngredient(
  image: IngredientRanking,
  index: number,
  evidence: SpeciesEvidence,
  selected: Species | undefined,
  explicit: boolean,
) {
  const { candidates } = image
  const count = evidence.ingredients[index]?.count
  if (count == null || !candidates.length) return { candidates, automatic: [] }
  const species = explicit ? (selected ? [selected] : []) : independentSpecies(evidence, index)
  const compatible = (entry: Species, name: string) => {
    const slot = entry.slots[index]
    return !slot.customizable && slot.known.some((item) => item.name === name && item.count === count)
  }
  // 全候補が支持する食材を先にし、矛盾する画像候補も手で選べるように残す。
  const supported = (name: string) => species.length > 0 && species.every((entry) => compatible(entry, name))
  const ordered = [...candidates].sort((a, b) => Number(supported(b.name)) - Number(supported(a.name)))
  const first = candidates[0].name
  const automatic = image.accepted && selected && compatible(selected, first) && supported(first) ? [first] : []
  return { candidates: ordered, automatic }
}
