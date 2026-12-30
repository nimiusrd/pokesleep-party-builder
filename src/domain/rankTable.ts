export const RANK_TABLE_VERSION = '1'

export const RANK_TABLE_SOURCE_NOTE =
  'この評価表はアプリ独自の判断です。種族の絶対的な強さではなく、同じ役割での個体適性を見ます。性格は画面で読める上昇・下降の向きだけを使い、倍率・非公開の確率・推測のエナジーは使いません。'

export type RankRole = 'ingredient' | 'berry' | 'skill'
export type RankEmphasis = 'role' | 'helpingBonus'
export type RankRoleMode = 'auto' | RankRole
export type RankLetter = 'S' | 'A' | 'B' | 'C'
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
  S: 'S（最優先で育成）',
  A: 'A（育成推奨）',
  B: 'B（用途次第）',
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

export const SUBSKILL_POINTS = {
  ingredientChanceM: 3,
  ingredientChanceS: 2,
  berryCountS: 4,
  skillChanceM: 3,
  skillChanceS: 2,
  skillLevelM: 2,
  skillLevelS: 1,
  speedMForBerry: 3,
  speedSForBerry: 2,
  speedMForOther: 2,
  speedSForOther: 1,
  helpingBonus: 4,
} as const

export const NATURE_POINTS = {
  ingredientChance: 2,
  skillChance: 2,
  speedForBerry: 2,
  speedForOther: 1,
  berryIngredientDown: 1,
} as const

export const INGREDIENT_SLOT_MATCH_POINTS = 2
export const INGREDIENT_SLOT_MISS_POINTS = -1

export const INGREDIENT_SEQUENCE_POINTS: Record<string, number> = {
  AAA: 3,
  AAB: 2,
  ABA: 1,
  ABB: 1,
  ABC: 0,
  AA: 1,
  AB: 0,
}

export const RANK_BOUNDARIES = {
  S: 10,
  A: 6,
  B: 3,
} as const

export const RANK_TABLE_EXCEPTIONS = [
  'AAA配列を全役割の必須条件にしない。',
  'きのみの数Sを全役割の必須条件にしない。',
  'おてつだいボーナスは役割特化ではチーム貢献として別に示し、ランク点に入れない。',
  'おてつだいボーナス重視のときだけ、解放済みおてつだいボーナスを加点する。',
  '現在LvとSPの高さは育成後ランクに使わない。',
  '未解放の枠は減点せず、次の解放で評価が変わる箇所として示す。',
  '役割に関係ない欠落では判定保留にしない。',
  '進化後メインスキルがマスター未登録でも、個体の確認済み入力を使える。',
  'メインスキル名の半角括弧は変換せず、一致しないときは括弧内の分類スキルを参照する。',
] as const

export function rankFromScore(score: number): RankLetter {
  if (score >= RANK_BOUNDARIES.S) {
    return 'S'
  }
  if (score >= RANK_BOUNDARIES.A) {
    return 'A'
  }
  if (score >= RANK_BOUNDARIES.B) {
    return 'B'
  }
  return 'C'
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
