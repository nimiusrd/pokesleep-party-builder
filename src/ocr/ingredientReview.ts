import { hasSingleIngredientLeader } from './ingredientIcon.ts'
import { leadingSpecies, suggestSpeciesForms, type selectedSpecies, type SpeciesEvidence } from './suggestSpecies.ts'
import type { IngredientCandidate, IngredientRanking } from './types.ts'

type Species = NonNullable<ReturnType<typeof selectedSpecies>>

// 表示順の先頭と、種族・個数の支持も類似度も同じ候補だけが同率1位。
function reviewRanking(candidates: IngredientCandidate[], supported: (name: string) => boolean) {
  const [first] = candidates
  const leaderCount = candidates.filter(({ name, score }) =>
    supported(name) === supported(first.name) && !hasSingleIngredientLeader(Math.abs(first.score - score))).length
  return { candidates, leaderCount }
}

// Lv.30・60の入力補助専用。種族推定に使う画像単独の採用条件は変えない。
const LATER_SLOT_PREFILL_THRESHOLD = 0.94
const LATER_SLOT_MIN_MARGIN = 0.015

// 自枠の画像もニックネームも使わずに先頭に残る種族・すがたをすべて比較する。
// 個数は画像照合の結果から独立した観測。種族から補った値は evidence に含めない。
function independentSpecies(evidence: SpeciesEvidence, index: number) {
  const ranked = suggestSpeciesForms({
    ...evidence,
    displayName: '',
    ingredients: evidence.ingredients.map((item, i) => i === index ? { name: null, count: item.count } : item),
  })
  const leaders = leadingSpecies(ranked)
  if (leaders.some((item) => !item.directMatch || item.conflicts.length)) return []
  return leaders.map(({ entry }) => entry)
}

export function reviewIngredient(
  image: IngredientRanking,
  index: number,
  evidence: SpeciesEvidence,
  selected: Species | undefined,
  explicit: boolean,
  leaders: readonly Species[] = [],
) {
  const { candidates } = image
  const count = evidence.ingredients[index]?.count
  if (count == null || !candidates.length) {
    return { ...reviewRanking(candidates, () => false), automatic: [], alternatives: [] }
  }
  const species = explicit ? (selected ? [selected] : []) : independentSpecies(evidence, index)
  const matchingNames = (entry: Species) => {
    const slot = entry.slots[index]
    return slot.customizable ? [] : slot.known.filter((item) => item.count === count).map((item) => item.name)
  }
  // 全候補が支持する食材を先にし、矛盾する画像候補も手で選べるように残す。
  const matches = species.map(matchingNames)
  const supported = (name: string) => matches.length > 0 && matches.every((names) => names.includes(name))
  const ordered = [...candidates].sort((a, b) => Number(supported(b.name)) - Number(supported(a.name)))
  const selectedNames = selected && matchingNames(selected)
  const currentMatches = selectedNames ? [selectedNames] : leaders.map(matchingNames)
  // 除外や並べ替えで繰り上がった候補、同率首位は使わない。
  const { name: first, score } = candidates[0]
  const single = !image.firstExcluded && hasSingleIngredientLeader(image.margin)
  // 元の画像順位で比較する。次点がなければ競合する画像候補はない。
  const laterImage = score >= LATER_SLOT_PREFILL_THRESHOLD &&
    (image.margin === null || image.margin >= LATER_SLOT_MIN_MARGIN)
  const canUseImage = !image.clipped && image.state === 'unlocked' &&
    (index === 0 ? image.accepted : laterImage)
  // 画像で同じ個数の食材を区別できないときも、見切れ枠とLv.30・60枠は個数で一意に絞れれば補う。
  const agrees = (names: string[]) => names.includes(first) && (canUseImage || names.length === 1)
  const compatible = selectedNames ? agrees(selectedNames)
    : image.clipped || (leaders.length > 1 && currentMatches.every(agrees))
  const automatic = single && (canUseImage || image.clipped || index > 0) &&
    compatible && matches.length > 0 && matches.every(agrees)
  // 画像の順位表にない食材も含める。種族が同率なら首位全件で成立し得る名前を重複なく数える。
  const alternatives = automatic && !image.clipped
    ? [...new Set(currentMatches.flat())].filter((name) => name !== first) : []
  return { ...reviewRanking(ordered, supported), automatic: automatic ? [first] : [], alternatives }
}
