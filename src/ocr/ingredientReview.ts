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

function orderCandidates(image: IngredientRanking, supported: (name: string) => boolean) {
  const ordered = [...image.candidates]
  // 部分辞書の追加で上位3件から外れた従来の候補も、種族と個数に合えば表示する。
  for (const candidate of image.baseline?.candidates ?? []) {
    if (supported(candidate.name) && !ordered.some(({ name }) => name === candidate.name)) ordered.push(candidate)
  }
  ordered.sort((a, b) => Number(supported(b.name)) - Number(supported(a.name)))
  return reviewRanking(ordered.slice(0, 3), supported)
}

// Lv.30・60の入力補助専用。種族推定に使う画像単独の採用条件は変えない。
const LATER_SLOT_PREFILL_THRESHOLD = 0.94
const LATER_SLOT_MIN_MARGIN = 0.015

export function topClipRatio({ topClip }: IngredientRanking) {
  if (!topClip) return null
  const { height, hiddenRows } = topClip
  if (!Number.isInteger(height) || height <= 0 || !Number.isInteger(hiddenRows) ||
      hiddenRows < 0 || hiddenRows > height) return null
  return hiddenRows / height
}

// #133 の独立評価用。通常枠と異なり、次点なし・欠損率不明は通さない。
function passesClippedTrial(image: IngredientRanking) {
  const [first, second] = image.candidates
  const loss = topClipRatio(image)
  return !image.firstExcluded && image.state === 'unlocked' && !image.outsideFrame &&
    loss !== null && loss > 0 && loss <= 0.75 && !!second && first.name !== second.name &&
    first.score >= 0.94 && image.margin !== null && image.margin + Number.EPSILON >= 0.015
}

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

// 見切れた初期枠は画像候補と切り離して補う。表示件数で絞る前の首位全件で
// 固定の食材と個数が一致し、選択中のすがたや観測個数にも矛盾しないこと。
export function inferClippedFirstIngredient(evidence: SpeciesEvidence, selected: Species | undefined, explicit: boolean) {
  if (explicit && !selected) return null
  const leaders = independentSpecies(evidence, 0)
  const pair = leaders[0]?.slots[0].known[0]
  const count = evidence.ingredients[0]?.count
  if (!pair || (count != null && count !== pair.count)) return null
  function agrees(entry: Species) {
    const { customizable, known } = entry.slots[0]
    return !customizable && known.length === 1 && known[0].name === pair.name && known[0].count === pair.count
  }
  return leaders.every(agrees) && (!selected || agrees(selected)) ? pair : null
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
  const trial = image.clipped && passesClippedTrial(image)
  if (count == null || !candidates.length || (index === 0 && image.clipped && !trial)) {
    return { ...reviewRanking(candidates, () => false), automatic: [], alternatives: [], trialCandidate: null }
  }
  const species = explicit ? (selected ? [selected] : []) : independentSpecies(evidence, index)
  const matchingNames = (entry: Species) => {
    const slot = entry.slots[index]
    return slot.customizable ? [] : slot.known.filter((item) => item.count === count).map((item) => item.name)
  }
  const matches = species.map(matchingNames)
  const selectedNames = selected && matchingNames(selected)
  const { name: first, score } = candidates[0]
  const supported = (name: string) => matches.length > 0 && matches.every((names) => names.includes(name))
  if (image.clipped) {
    function uniqueMatch(name: string) {
      const only = (names: string[]) => names.length === 1 && names[0] === name
      return matches.length > 0 && matches.every(only) && (!selectedNames || only(selectedNames))
    }
    const trialCandidate = trial && uniqueMatch(first) ? first : null
    if (index === 0) {
      return { ...reviewRanking(candidates, () => false), automatic: [], alternatives: [], trialCandidate }
    }
    // Lv.30・60は部分辞書の併用前の単独首位が個数から一意に決まる場合だけ補う。
    const original = image.baseline ?? image
    const leader = original.candidates[0]
    const automatic = leader && !image.outsideFrame && !original.firstExcluded &&
      hasSingleIngredientLeader(original.margin) && uniqueMatch(leader.name) ? [leader.name] : []
    return { ...orderCandidates(image, supported), automatic, alternatives: [], trialCandidate }
  }
  const currentMatches = selectedNames ? [selectedNames] : leaders.map(matchingNames)
  // 除外や並べ替えで繰り上がった候補、同率首位は使わない。
  const single = !image.firstExcluded && hasSingleIngredientLeader(image.margin)
  // 元の画像順位で比較する。次点がなければ競合する画像候補はない。
  const laterImage = score >= LATER_SLOT_PREFILL_THRESHOLD &&
    (image.margin === null || image.margin >= LATER_SLOT_MIN_MARGIN)
  const canUseImage = image.state === 'unlocked' &&
    (index === 0 ? image.accepted : laterImage)
  // 画像で同じ個数の食材を区別できないときも、Lv.30・60枠は個数で一意に絞れれば補う。
  const agrees = (names: string[]) => names.includes(first) && (canUseImage || names.length === 1)
  const compatible = selectedNames ? agrees(selectedNames)
    : leaders.length > 1 && currentMatches.every(agrees)
  const automatic = single && (canUseImage || index > 0) &&
    compatible && matches.length > 0 && matches.every(agrees)
  // 画像の順位表にない食材も含める。種族が同率なら首位全件で成立し得る名前を重複なく数える。
  const alternatives = automatic
    ? [...new Set(currentMatches.flat())].filter((name) => name !== first) : []
  return { ...orderCandidates(image, supported), automatic: automatic ? [first] : [], alternatives, trialCandidate: null }
}
