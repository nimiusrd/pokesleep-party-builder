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
export const BERRY_FINDING = 'きのみの数S'
export const BERRY_FINDING_POINTS = 6
export const DEFAULT_SKILL_BERRY_POINTS = 2
export const SKILL_INVENTORY_LIMIT = 1

// 識別済みのメインスキルを使う。配点未指定の系統は従来どおり。
const skillBerryPoints = new Map([
  ['きのみバースト', 2],
  ['げんきチャージS', 2],
  ['きのみゾーン', 1.5],
  ['エナジーチャージS', 1.5],
  ['エナジーチャージM', 1.5],
  ['エナジーチャージS(ゆめのかけら)', 1.5],
  ['おてつだいサポートS', 1],
  ['おてつだいサポートM', 1],
  ['おてつだいブースト', 1],
  ['おてつだいカバーS', 1],
  ['ゆびをふる', 1],
  ['料理パワーアップS', 0.5],
  ['料理チャンスS', 0.5],
  ['料理アシストS', 0.5],
  ['料理アドバンスS', 0.5],
  ['げんきオールS', 0],
  ['げんきエールS', 0],
  ['食材ゲットS', 0],
  ['食材セレクトS', 0],
  ['ゆめのかけらゲットS', 0],
])

export function skillBerryBase(classified: string | null): number {
  return skillBerryPoints.get(classified ?? '') ?? DEFAULT_SKILL_BERRY_POINTS
}

type InventoryUpgrade = `最大所持数アップ${'S' | 'M' | 'L'}`

export function isInventoryUpgrade(name: string): name is InventoryUpgrade {
  return name === '最大所持数アップS' || name === '最大所持数アップM' || name === '最大所持数アップL'
}

// リボン、所持数アップ自体の加算を含まない、評価する姿の基準値で判定する。
export function skillInventoryBase(name: InventoryUpgrade, capacity: number | null, hasBerry: boolean): number {
  if (capacity == null || capacity >= 28) return 0
  if (!hasBerry) return capacity <= 15 ? 0.5 : 0
  return capacity < 23 && name !== '最大所持数アップS' ? 1 : 0.5
}

// chanceRole はそのサブスキルを確率小計にも含める役割。
export const SUBSKILL_POINTS = [
  {
    name: 'おてつだいボーナス',
    berry: HELPING_BONUS_POINTS,
    ingredient: HELPING_BONUS_POINTS,
    skill: HELPING_BONUS_POINTS,
  },
  { name: BERRY_FINDING, berry: BERRY_FINDING_POINTS, ingredient: 0, skill: DEFAULT_SKILL_BERRY_POINTS },
  { name: 'おてつだいスピードM', berry: 2.5, ingredient: 2, skill: 2 },
  { name: 'おてつだいスピードS', berry: 1.5, ingredient: 1, skill: 1 },
  { name: '食材確率アップM', berry: -0.5, ingredient: 4, skill: 0, chanceRole: 'ingredient' },
  { name: '食材確率アップS', berry: 0, ingredient: 2, skill: 0, chanceRole: 'ingredient' },
  { name: 'スキル確率アップM', berry: 0, ingredient: 0, skill: 5, chanceRole: 'skill' },
  { name: 'スキル確率アップS', berry: 0, ingredient: 0, skill: 2, chanceRole: 'skill' },
]

export const INGREDIENT_NATURE_POINTS = { up: 2.5, down: -3 } as const

type NaturePoints = Record<keyof NatureEffect, number>

export const NATURE_POINTS: Record<RankRole, Partial<Record<NatureStat, NaturePoints>>> = {
  berry: { speed: { up: 2, down: -1.5 }, ingredient: { up: -0.5, down: 0.5 } },
  ingredient: { speed: { up: 1, down: -1 }, ingredient: INGREDIENT_NATURE_POINTS },
  skill: { speed: { up: 1, down: -1 }, skill: { up: 3, down: -3 } },
}

// 表示点の10倍で保持する。半点の30%は内部値1.5のまま丸めない。
export const FULL_WEIGHT = 10
export const DEFERRED_WEIGHTS: Partial<Record<number, number>> = { 70: 8, 80: 3 }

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
