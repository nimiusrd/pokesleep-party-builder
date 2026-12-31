// #58 の対応記録。編成の好物と #59 のきのみ辞書の検証で共用する。
export const BERRY_TYPES = {
  キーのみ: 'ノーマル',
  ヒメリのみ: 'ほのお',
  オレンのみ: 'みず',
  ウブのみ: 'でんき',
  ドリのみ: 'くさ',
  チーゴのみ: 'こおり',
  クラボのみ: 'かくとう',
  カゴのみ: 'どく',
  フィラのみ: 'じめん',
  シーヤのみ: 'ひこう',
  マゴのみ: 'エスパー',
  ラムのみ: 'むし',
  オボンのみ: 'いわ',
  ブリーのみ: 'ゴースト',
  ヤチェのみ: 'ドラゴン',
  ウイのみ: 'あく',
  ベリブのみ: 'はがね',
  モモンのみ: 'フェアリー',
} as const

export type BerryName = keyof typeof BERRY_TYPES
export const BERRY_NAMES = Object.keys(BERRY_TYPES)
const berriesByType = new Map<string, string>(
  Object.entries(BERRY_TYPES).map(([berryName, type]) => [type, berryName]),
)

export function typeForBerry(berryName: string): string | null {
  return Object.hasOwn(BERRY_TYPES, berryName) ? BERRY_TYPES[berryName as BerryName] : null
}

export function berryForType(type: string): string | null {
  return berriesByType.get(type) ?? null
}
