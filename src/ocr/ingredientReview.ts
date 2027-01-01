import { hasSingleIngredientLeader } from './ingredientIcon.ts'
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
  const matchingNames = (entry: Species) => {
    const slot = entry.slots[index]
    return slot.customizable ? [] : slot.known.filter((item) => item.count === count).map((item) => item.name)
  }
  // 全候補が支持する食材を先にし、矛盾する画像候補も手で選べるように残す。
  const matches = species.map(matchingNames)
  const supported = (name: string) => matches.length > 0 && matches.every((names) => names.includes(name))
  const ordered = [...candidates].sort((a, b) => Number(supported(b.name)) - Number(supported(a.name)))
  const first = candidates[0].name
  const selectedNames = selected && matchingNames(selected)
  // 見切れ時は種族が同率首位でも、全候補で個数から画像の単独首位に絞れる枠だけ補う。
  const uniqueMatch = (names: string[]) => names.length === 1 && names[0] === first
  const automatic = image.clipped
    ? !image.firstExcluded && hasSingleIngredientLeader(image.margin) && matches.length > 0 &&
      matches.every(uniqueMatch) && (!selectedNames || uniqueMatch(selectedNames))
    : image.accepted && selectedNames?.includes(first) && supported(first)
  return { candidates: ordered, automatic: automatic ? [first] : [] }
}
