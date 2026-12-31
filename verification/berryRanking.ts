import dictionary from '../public/ocr/berry-features.json' with { type: 'json' }
import { matchBerryFeature, parseBerryDictionary } from '../src/ocr/berryIcon.ts'
import { extractDetail } from '../src/ocr/extractDetail.ts'
import { isChangeableMainSkill, isIdentifiedMainSkill } from '../src/ocr/mainSkill.ts'
import { inferSpecialty } from '../src/ocr/specialty.ts'
import { suggestSpeciesForms } from '../src/ocr/suggestSpecies.ts'
import type { Entry } from './identifiability.ts'
import { recordRanking, scenario } from './ranking.ts'

// 配信見本の自己照合。画像の認識精度や見本と独立した検証とは区別する。
function checkDictionary() {
  const samples = parseBerryDictionary(dictionary)
  const types = new Map<string, string>()
  const counts = { samples: 0, correct: 0, incorrect: 0, held: 0 }
  for (const sample of samples) {
    for (const vector of sample.vectors) {
      const match = matchBerryFeature(vector, samples)
      counts.samples++
      if (!match.type) counts.held++
      else if (match.type !== sample.type) counts.incorrect++
      else {
        counts.correct++
        types.set(sample.type, match.type)
      }
    }
  }
  if (counts.correct !== counts.samples) throw new Error('きのみ辞書の自己照合に失敗しました。')
  return { counts, types }
}

const conditions = [
  { name: '両方欠落', berry: false, food: false },
  { name: '初期食材のみ', berry: false, food: true },
  { name: 'きのみのみ', berry: true, food: false },
  { name: '両方', berry: true, food: true },
] as const
const modes = ['off', 'known', 'unknown'] as const

function readCounts(displayed: number | null, first: number | null) {
  const box = (text: string, x: number, y: number) => ({ text, x, y, width: 40, height: 30, score: 1 })
  const boxes = [box('きのみ', 120, 300), box('食材', 120, 460)]
  if (displayed != null) boxes.push(box('×' + displayed, 525, 350))
  if (first != null) boxes.push(box(first === 1 ? 'xl' : 'x' + first, 525, 510))
  const detail = extractDetail(boxes, { width: 1000, height: 1800 })
  if (detail.berryCount?.value !== displayed || detail.ingredients[0].count.value !== first) {
    throw new Error('きのみと初期食材の合成個数を読み分けられません。')
  }
  return { displayed: detail.berryCount.value, first: detail.ingredients[0].count.value }
}

export function evaluateBerryRanking(entries: readonly Entry[]) {
  const { counts, types } = checkDictionary()
  const typeComparison = [scenario(false, false), scenario(true, false)]
  const comparisons = conditions.flatMap((condition) => modes.map((mode) => ({
    ...scenario(true, false), ...condition, mode, ambiguous: 0, held: 0, dropped: 0,
  })))
  const skipped = []
  for (const entry of entries) {
    const berryType = types.get(entry.type)
    const { mainSkill, ingredientSlots, specialty } = entry
    const initial = ingredientSlots[0]
    if (!berryType || !mainSkill || !isIdentifiedMainSkill(mainSkill) || isChangeableMainSkill(mainSkill) ||
        !initial?.candidates.length || initial.customizable || !['きのみ', '食材', 'スキル', 'オール'].includes(specialty)) {
      skipped.push(entry.id)
      continue
    }
    const base = specialty === 'きのみ' || specialty === 'オール' ? 2 : 1
    for (const { name, count } of initial.candidates) {
      const evidence = { displayName: '', type: '', specialty: '', mainSkill, ingredients: [{ name, count }] }
      for (const row of typeComparison) {
        const ranked = suggestSpeciesForms({ ...evidence, berryType: row.type ? berryType : null })
        recordRanking(row, entry, ranked)
      }
      // 解放Lvちょうど。生成側は解放済みSの有無を両方試し、欠落条件では推定側に渡さない。
      for (const active of [false, true]) for (const condition of conditions) {
        const observed = readCounts(condition.berry ? base + Number(active) : null, condition.food ? count : null)
        const input = { ...evidence, berryType, ingredients: [{ name, count: observed.first }] }
        const baseline = suggestSpeciesForms(input)
        const retained = baseline.some(({ entry: candidate }) => candidate.id === entry.id)
        for (const row of comparisons) {
          if (row.name !== condition.name) continue
          const inferred = row.mode === 'off' ? undefined : inferSpecialty({
            ...observed, level: 10, subskills: [row.mode === 'unknown' ? null : active ? 'きのみの数S' : 'おてつだいボーナス'],
          })
          const ranked = inferred ? suggestSpeciesForms({ ...input, inferredSpecialty: inferred }) : baseline
          if (inferred) {
            if (inferred.candidates.length === 4) row.held++
            else if (inferred.candidates.length > 1) row.ambiguous++
            if (!inferred.candidates.some((item) => item === specialty)) throw new Error('得意の正解が候補から消えました。')
          }
          if (retained && !ranked.some(({ entry: candidate }) => candidate.id === entry.id)) row.dropped++
          recordRanking(row, entry, ranked)
        }
      }
    }
  }
  return { dictionary: counts, included: entries.length - skipped.length, skipped, typeComparison, comparisons }
}
