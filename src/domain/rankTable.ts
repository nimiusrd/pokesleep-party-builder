export const RANK_TABLE_VERSION = '3'

export const RANK_TABLE_SOURCE_NOTE =
  'この評価表はアプリ独自の判断です。種族の絶対的な強さではなく、同じ役割での個体適性を見ます。性格は画面で読める上昇・下降の向きだけを使い、倍率・非公開の確率・推測のエナジーは使いません。'

export type RankRole = 'ingredient' | 'berry' | 'skill'
export const RANK_MODES = ['practical', 'complete'] as const
export type RankMode = (typeof RANK_MODES)[number]
export type RankRoleMode = 'auto' | RankRole
export const RANK_ORDER = ['SSS', 'SS', 'S', 'A', 'B', 'C'] as const
export type RankLetter = (typeof RANK_ORDER)[number]
export type RankValue = RankLetter | 'pending'

export type NatureStat = 'speed' | 'energy' | 'ingredient' | 'skill' | 'exp'

export type NatureEffect = {
  up: NatureStat | null
  down: NatureStat | null
}

export const RANK_ROLE_LABELS: Record<RankRole, string> = {
  ingredient: '食材役',
  berry: 'きのみ役',
  skill: 'スキル役',
}

export const RANK_MODE_LABELS: Record<RankMode, string> = {
  practical: '実用',
  complete: '完成',
}

export const RANK_VALUE_LABELS: Record<RankValue, string> = {
  SSS: 'SSS（理想構成に近い）',
  SS: 'SS（厳選終了の有力候補）',
  S: 'S（優先して育成）',
  A: 'A（十分な育成候補）',
  B: 'B（手持ちや用途次第で採用）',
  C: 'C（再厳選候補）',
  pending: '判定保留',
}

export const NATURE_STAT_LABELS: Record<NatureStat, string> = {
  speed: 'おてつだいスピード',
  energy: 'げんき回復量',
  ingredient: '食材おてつだい確率',
  skill: 'メインスキル発生確率',
  exp: 'EXP獲得量',
}

// 性格画面で読める上昇・下降の向き。倍率は持たない。
export const NATURE_EFFECTS: Record<string, NatureEffect> = {
  さみしがり: { up: 'speed', down: 'energy' },
  いじっぱり: { up: 'speed', down: 'ingredient' },
  やんちゃ: { up: 'speed', down: 'skill' },
  ゆうかん: { up: 'speed', down: 'exp' },
  ずぶとい: { up: 'energy', down: 'speed' },
  わんぱく: { up: 'energy', down: 'ingredient' },
  のうてんき: { up: 'energy', down: 'skill' },
  のんき: { up: 'energy', down: 'exp' },
  ひかえめ: { up: 'ingredient', down: 'speed' },
  おっとり: { up: 'ingredient', down: 'energy' },
  うっかりや: { up: 'ingredient', down: 'skill' },
  れいせい: { up: 'ingredient', down: 'exp' },
  おだやか: { up: 'skill', down: 'speed' },
  おとなしい: { up: 'skill', down: 'energy' },
  しんちょう: { up: 'skill', down: 'ingredient' },
  なまいき: { up: 'skill', down: 'exp' },
  おくびょう: { up: 'exp', down: 'speed' },
  せっかち: { up: 'exp', down: 'energy' },
  ようき: { up: 'exp', down: 'ingredient' },
  むじゃき: { up: 'exp', down: 'skill' },
  がんばりや: { up: null, down: null },
  すなお: { up: null, down: null },
  まじめ: { up: null, down: null },
  てれや: { up: null, down: null },
  きまぐれ: { up: null, down: null },
}

export function natureEffect(nature: string | null) {
  return nature && Object.hasOwn(NATURE_EFFECTS, nature) ? NATURE_EFFECTS[nature] : null
}

export const HELPING_BONUS_POINTS = 3

// 各行はきのみ・食材・スキル役の独自配点。確率補正だけを上限判定に使う。
export const SUBSKILL_POINTS = [
  {
    name: 'おてつだいボーナス',
    berry: HELPING_BONUS_POINTS,
    ingredient: HELPING_BONUS_POINTS,
    skill: HELPING_BONUS_POINTS,
  },
  { name: 'きのみの数S', berry: 5, ingredient: 0, skill: 2 },
  { name: 'おてつだいスピードM', berry: 3, ingredient: 2, skill: 2 },
  { name: 'おてつだいスピードS', berry: 1, ingredient: 1, skill: 1 },
  { name: '食材確率アップM', berry: 0, ingredient: 4, skill: 0, chance: true },
  { name: '食材確率アップS', berry: 0, ingredient: 2, skill: 0, chance: true },
  { name: 'スキル確率アップM', berry: 0, ingredient: 0, skill: 5, chance: true },
  { name: 'スキル確率アップS', berry: 0, ingredient: 0, skill: 2, chance: true },
]

export const INGREDIENT_NATURE_POINTS = { up: 2.5, down: -3 } as const

type NaturePoints = Record<keyof NatureEffect, number>

export const NATURE_POINTS: Record<RankRole, Partial<Record<NatureStat, NaturePoints>>> = {
  berry: { speed: { up: 2, down: -2 } },
  ingredient: { speed: { up: 1, down: -1 }, ingredient: INGREDIENT_NATURE_POINTS },
  skill: { speed: { up: 1, down: -1 }, skill: { up: 3, down: -3 } },
}

// 合計・小計・境界はすべて0.1点単位。係数をそのまま基礎点に掛ける。
export const FULL_WEIGHT = 10
export const DEFERRED_SLOTS: Partial<Record<number, { weight: number; berryLimit: RankLetter }>> = {
  70: { weight: 8, berryLimit: 'S' },
  80: { weight: 3, berryLimit: 'A' },
}

export const INGREDIENT_PATTERN_POINTS = { AAA: 40, ABB: 35, 'AAB・AAC': 10, ABA: -15, ABC: -20 } as const

// 目的食材の自動選択だけに使う重み。個体点やランク上限には使わない。
export const TARGET_INGREDIENT_WEIGHTS = { 1: 1, 2: 1, 3: 2 } as const

export const RANK_BOUNDARIES: Record<RankRole, Record<RankLetter, number>> = {
  berry: { SSS: 110, SS: 90, S: 80, A: 60, B: 40, C: -Infinity },
  ingredient: { SSS: 130, SS: 100, S: 80, A: 60, B: 40, C: -Infinity },
  skill: { SSS: 130, SS: 100, S: 70, A: 60, B: 40, C: -Infinity },
}

export function rankFromScore(role: RankRole, score: number): RankLetter {
  return RANK_ORDER.find((rank) => score >= RANK_BOUNDARIES[role][rank]) ?? 'C'
}

export function chanceLimit(role: RankRole, chance: number): RankLetter | null {
  if (role === 'ingredient' && chance <= 0) return 'A'
  if (role === 'skill') {
    if (chance <= 0) return 'B'
    if (chance < 40) return 'A'
  }
  return null
}

export function formatPoints(score: number): string {
  return `${score / FULL_WEIGHT}点`
}

export function formatSignedPoints(score: number): string {
  return `${score > 0 ? '+' : ''}${formatPoints(score)}`
}

export function compareRanks(left: RankValue, right: RankValue): number {
  const order = (rank: RankValue) => rank === 'pending' ? RANK_ORDER.length : RANK_ORDER.indexOf(rank)
  return order(left) - order(right)
}

export function specialtyToRole(specialty: string | null): RankRole | null {
  if (specialty === '食材') {
    return 'ingredient'
  }
  if (specialty === 'きのみ') {
    return 'berry'
  }
  if (specialty === 'スキル') {
    return 'skill'
  }
  return null
}
