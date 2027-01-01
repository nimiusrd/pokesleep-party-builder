import { isChangeableMainSkill, isIdentifiedMainSkill } from '../src/ocr/mainSkill.ts'
import { inferSpecialty } from '../src/ocr/specialty.ts'
import {
  leadingSpecies, speciesToPrefill, suggestSpeciesForms, type SpeciesSuggestion,
} from '../src/ocr/suggestSpecies.ts'
import type { Entry } from './identifiability.ts'

const currentWeight = 3
const alternativeWeight = 5

type Observation = {
  displayName: string
  mainSkill: string
  berryType: string | null
  food: string | null
  count: number | null
}

// 合成した画像は採用済みの単独首位だけ。表示名・スキル・個数は両配点で共通。
export function typeFoodRanks({ displayName, mainSkill, berryType, food, count }: Observation) {
  const current = suggestSpeciesForms({
    displayName, mainSkill, type: '', berryType, specialty: '',
    inferredSpecialty: inferSpecialty({ displayed: null, first: count, level: null, subskills: [] }),
    ingredients: [{ name: null, count, image: food ? {
      candidates: [{ name: food, score: 1 }], accepted: true, clipped: false,
      state: 'unlocked', visibleRatio: 1, margin: null,
    } : undefined }],
  })
  // 生成するタイプは公開マスターの既知値か未読。±3 → ±5 で一致・矛盾数は変わらない。
  // 所持数は全例未読なので、点数と矛盾数だけで全候補を再整列できる。
  const increase = alternativeWeight - currentWeight
  const alternative = berryType ? current.map((candidate) => {
    const type = candidate.entry.type
    const delta = !type ? 0 : type === berryType ? increase : -increase
    return { ...candidate, score: candidate.score + delta }
  }).sort((a, b) => b.score - a.score || a.conflicts.length - b.conflicts.length) : current
  return { current, alternative }
}

function prefillCounts() {
  return { correct: 0, wrong: 0, held: 0 }
}

function counts(typeWeight: number) {
  return {
    typeWeight, cases: 0, rank: { absent: 0, correct: 0, wrong: 0, tied: 0 },
    guarded: prefillCounts(), unguarded: prefillCounts(),
  }
}

function comparison() {
  return {
    current: counts(currentWeight), alternative: counts(alternativeWeight),
    lostCorrectLeader: 0, lostCorrectPrefill: 0,
  }
}

function record(row: ReturnType<typeof counts>, id: string, ranked: SpeciesSuggestion[]) {
  const leaders = leadingSpecies(ranked)
  const rank = !ranked.some(({ entry }) => entry.id === id) ? 'absent'
    : leaders.length > 1 ? 'tied' : leaders[0].entry.id === id ? 'correct' : 'wrong'
  // #101 の判定だけを外した対照群。同点や直接一致など、他の保留条件は共通。
  const outcome = (input: SpeciesSuggestion[]) => {
    const selected = speciesToPrefill(input, false)
    return !selected ? 'held' : selected.id === id ? 'correct' : 'wrong'
  }
  const guarded = outcome(ranked)
  const unguarded = ranked[0]?.typeFoodConflict
    ? outcome([{ ...ranked[0], typeFoodConflict: null }, ...ranked.slice(1)]) : guarded
  row.cases++
  row.rank[rank]++
  row.guarded[guarded]++
  row.unguarded[unguarded]++
  return { rank, guarded }
}

export function evaluateTypeFoodRanking(entries: readonly Entry[]) {
  const skipped = []
  const targets = []
  for (const { id, species, mainSkill, type, ingredientSlots } of entries) {
    const initial = ingredientSlots[0]
    if (!type) skipped.push({ id, reason: 'missing-type' })
    else if (!mainSkill || !isIdentifiedMainSkill(mainSkill) || isChangeableMainSkill(mainSkill)) {
      skipped.push({ id, reason: 'no-fixed-skill' })
    } else if (!initial || initial.customizable || initial.candidates.length !== 1) {
      skipped.push({ id, reason: 'no-single-initial-food' })
    } else {
      const { name, count } = initial.candidates[0]
      targets.push({ id, displayName: species, mainSkill, berryType: type, food: name, count })
    }
  }
  const scenarios = {
    clean: comparison(), noType: comparison(), noFoodName: comparison(), noFoodSlot: comparison(),
    wrongType: comparison(), wrongFoodName: comparison(),
    wrongTypeNoFoodName: comparison(), wrongFoodNameNoType: comparison(),
  }
  const types = new Set(targets.map((item) => item.berryType))
  for (const target of targets) {
    function compare(row: ReturnType<typeof comparison>, change: Partial<Pick<Observation, 'berryType' | 'food' | 'count'>>) {
      const { current, alternative } = typeFoodRanks({ ...target, ...change })
      const before = record(row.current, target.id, current)
      const after = record(row.alternative, target.id, alternative)
      if (before.rank === 'correct' && after.rank !== 'correct') row.lostCorrectLeader++
      if (before.guarded === 'correct' && after.guarded !== 'correct') row.lostCorrectPrefill++
    }
    compare(scenarios.clean, {})
    compare(scenarios.noType, { berryType: null })
    compare(scenarios.noFoodName, { food: null })
    compare(scenarios.noFoodSlot, { food: null, count: null })
    for (const berryType of types) {
      if (berryType === target.berryType) continue
      compare(scenarios.wrongType, { berryType })
      compare(scenarios.wrongTypeNoFoodName, { berryType, food: null })
    }
    // 個数を変えずに別のすがたを支持し得る名前を、登場する種族数によらず1回ずつ使う。
    const foods = new Set(targets.filter((item) => item.count === target.count).map((item) => item.food))
    for (const food of foods) {
      if (food === target.food) continue
      compare(scenarios.wrongFoodName, { food })
      compare(scenarios.wrongFoodNameNoType, { food, berryType: null })
    }
  }
  return { included: targets.map(({ id }) => id), skipped, scenarios }
}
