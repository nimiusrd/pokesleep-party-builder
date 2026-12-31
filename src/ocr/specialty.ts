import { SUBSKILL_UNLOCK_LEVELS } from '../domain/types.ts'
import { SUBSKILLS } from './dictionaries.ts'
import { normalizeOcrText } from './normalize.ts'

type Observation = {
  displayed: number | null
  first: number | null
  level: number | null
  subskills: readonly (string | null)[]
  locks?: readonly (boolean | null)[]
}

const production = [
  { name: 'きのみ', berry: 2, food: 1 },
  { name: '食材', berry: 1, food: 2 },
  { name: 'スキル', berry: 1, food: 1 },
  { name: 'オール', berry: 2, food: 2 },
] as const
const knownSkills = new Set<string>(SUBSKILLS)

function berryBonus({ level, subskills, locks }: Observation) {
  if (level == null || !Number.isInteger(level) || level < 1 || level > 100) return 'unknown'
  let missing = false
  let active = false
  for (const [index, unlock] of SUBSKILL_UNLOCK_LEVELS.entries()) {
    const locked = level < unlock
    if (locks?.[index] != null && locks[index] !== locked) return 'conflict'
    if (locked) continue
    const skill = normalizeOcrText(subskills[index] ?? '')
    if (!knownSkills.has(skill)) missing = true
    if (skill === 'きのみの数S') active = true
  }
  return active ? 'active' : missing ? 'unknown' : 'inactive'
}

export function inferSpecialty(input: Observation) {
  const bonus = berryBonus(input)
  const { displayed, first } = input
  const food = first === 1 || first === 2 ? first : null
  const offsets = bonus === 'active' ? [1] : bonus === 'inactive' ? [0] : bonus === 'unknown' ? [0, 1] : []
  const corrected = displayed == null ? [] : offsets.map((n) => displayed - n).filter((n) => n === 1 || n === 2)
  const reasons: string[] = []
  if (bonus === 'conflict') reasons.push('撮影時のLvとロック表示が矛盾しています')
  else if (displayed == null) reasons.push('きのみの個数が不明です')
  else if (!corrected.length) reasons.push('きのみの個数と補正が合いません')
  else if (corrected.length > 1) reasons.push('きのみの数Sの解放状態が不明です')
  if (food == null) reasons.push(first == null ? '初期食材の個数が不明です' : '初期食材の個数が範囲外です')
  const byBerry = production.filter((item) => !corrected.length || corrected.includes(item.berry))
  const candidates = byBerry.filter((item) => food == null || item.food === food).map((item) => item.name)
  return { displayed, bonus, corrected, food, reasons, candidates, berryCandidates: byBerry.map((item) => item.name) }
}

export type SpecialtyInference = ReturnType<typeof inferSpecialty>

// 初期食材を既に照合した場合と、変更可能・未登録のオールでは、きのみだけを独立に照合する。
export function specialtyAgreement(inferred: SpecialtyInference, specialty: string, counted: boolean) {
  if (!production.some((item) => item.name === specialty)) return null
  const allowed = counted || specialty === 'オール' ? inferred.berryCandidates : inferred.candidates
  return allowed.length === production.length ? null : allowed.some((name) => name === specialty)
}
