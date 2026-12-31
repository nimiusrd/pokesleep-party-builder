export const RANK_TABLE_VERSION = '2'

export const RANK_TABLE_SOURCE_NOTE =
  'この評価表はアプリ独自の判断です。種族の絶対的な強さではなく、同じ役割での個体適性を見ます。性格は画面で読める上昇・下降の向きだけを使い、倍率・非公開の確率・推測のエナジーは使いません。'

export type RankRole = 'ingredient' | 'berry' | 'skill'
export type RankEmphasis = 'role' | 'helpingBonus'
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

export const RANK_EMPHASIS_LABELS: Record<RankEmphasis, string> = {
  role: '役割特化',
  helpingBonus: 'おてつだいボーナス重視',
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

// 各行はきのみ・食材・スキル役の独自配点。確率補正だけを上限判定に使う。
export const SUBSKILL_POINTS = [
  { name: 'きのみの数S', berry: 4, ingredient: 0, skill: 2 },
  { name: 'おてつだいスピードM', berry: 3, ingredient: 2, skill: 2 },
  { name: 'おてつだいスピードS', berry: 1, ingredient: 1, skill: 1 },
  { name: '食材確率アップM', berry: 0, ingredient: 3, skill: 0, chance: true },
  { name: '食材確率アップS', berry: 0, ingredient: 2, skill: 0, chance: true },
  { name: 'スキル確率アップM', berry: 0, ingredient: 0, skill: 4, chance: true },
  { name: 'スキル確率アップS', berry: 0, ingredient: 0, skill: 2, chance: true },
]

export const NATURE_POINTS: Record<RankRole, Partial<Record<NatureStat, number>>> = {
  berry: { speed: 2 },
  ingredient: { speed: 1, ingredient: 2 },
  skill: { speed: 1, skill: 3 },
}

export const HELPING_BONUS_POINTS = { berry: 4, ingredient: 3, skill: 3 } as const
export const INGREDIENT_SLOT_MATCH_POINTS = { 1: 1, 2: 1, 3: 2 } as const

export const RANK_BOUNDARIES: Record<RankLetter, number> = {
  SSS: 13,
  SS: 10,
  S: 8,
  A: 6,
  B: 4,
  C: Number.NEGATIVE_INFINITY,
}

export function rankFromScore(score: number): RankLetter {
  return RANK_ORDER.find((rank) => score >= RANK_BOUNDARIES[rank]) ?? 'C'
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
