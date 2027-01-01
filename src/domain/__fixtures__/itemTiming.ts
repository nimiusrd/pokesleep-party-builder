import type { RankLetter } from '../rankTable.ts'

// #78・#80・#84 用。Lv.50 固定の採点テストと異なり、開始Lvと抽選に関わる解放順を保持。
// 種族は最終進化後のとくいに、食材は同一性を示す記号に置換。性格や採点・抽選に
// 影響しない枠を変えた合成入力。実際の個体や種族マスターの照合には使わない。
// 各区間は両端を含む。毎回、未使用の状態から各アイテムを最大1個ずつ使う。
// 点数は rankIndividual と同じ10倍の値。slot は強化する枠の解放Lv。
type Score = [practical: number, rank: RankLetter, complete: number, completeRank: RankLetter]

export type ItemTimingSample = {
  id: string
  specialty: 'きのみ' | '食材' | 'スキル'
  pattern: 'AAA' | 'AAB' | 'AAC' | 'ABA' | 'ABB' | 'ABC'
  start: number
  nature: string
  names: [string, string, string, string, string]
  windows: {
    from: number
    through: number
    base: Score
    mint: Score
    options: { slot: number; to: string; seed: Score; both: Score }[]
  }[]
}

export const itemTimingSamples: ItemTimingSample[] = [
  {
    id: 'item-01', specialty: 'きのみ', pattern: 'AAA', start: 14, nature: 'わんぱく',
    names: ['きのみの数S', 'おてつだいスピードS', 'スキルレベルアップS', 'リサーチEXPボーナス', '睡眠EXPボーナス'],
    windows: [
      { from: 14, through: 24, base: [80, 'S', 80, 'S'], mint: [75, 'A', 75, 'A'], options: [] },
      { from: 25, through: 49, base: [80, 'S', 80, 'S'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 25, to: 'おてつだいスピードM', seed: [90, 'SS', 90, 'SS'], both: [85, 'S', 85, 'S'] },
      ] },
      { from: 50, through: 69, base: [80, 'S', 80, 'S'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 25, to: 'おてつだいスピードM', seed: [90, 'SS', 90, 'SS'], both: [85, 'S', 85, 'S'] },
        { slot: 50, to: 'スキルレベルアップM', seed: [80, 'S', 80, 'S'], both: [75, 'A', 75, 'A'] },
      ] },
      { from: 70, through: 70, base: [80, 'S', 80, 'S'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 25, to: 'おてつだいスピードM', seed: [90, 'SS', 90, 'SS'], both: [85, 'S', 85, 'S'] },
        { slot: 50, to: 'スキルレベルアップM', seed: [80, 'S', 80, 'S'], both: [75, 'A', 75, 'A'] },
      ] },
    ],
  },
  {
    id: 'item-02', specialty: 'きのみ', pattern: 'AAA', start: 14, nature: 'わんぱく',
    names: ['おてつだいボーナス', '最大所持数アップS', '睡眠EXPボーナス', 'スキルレベルアップS', 'きのみの数S'],
    windows: [
      { from: 14, through: 24, base: [53, 'B', 95, 'SS'], mint: [48, 'B', 90, 'SS'], options: [] },
      { from: 25, through: 49, base: [53, 'B', 95, 'SS'], mint: [48, 'B', 90, 'SS'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [53, 'B', 95, 'SS'], both: [48, 'B', 90, 'SS'] },
      ] },
      { from: 50, through: 69, base: [53, 'B', 95, 'SS'], mint: [48, 'B', 90, 'SS'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [53, 'B', 95, 'SS'], both: [48, 'B', 90, 'SS'] },
      ] },
      { from: 70, through: 70, base: [53, 'B', 95, 'SS'], mint: [48, 'B', 90, 'SS'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [53, 'B', 95, 'SS'], both: [48, 'B', 90, 'SS'] },
        { slot: 70, to: 'スキルレベルアップM', seed: [53, 'B', 95, 'SS'], both: [48, 'B', 90, 'SS'] },
      ] },
    ],
  },
  {
    id: 'item-03', specialty: 'きのみ', pattern: 'AAA', start: 14, nature: 'わんぱく',
    names: ['きのみの数S', 'スキル確率アップS', 'おてつだいスピードS', '睡眠EXPボーナス', 'おてつだいスピードM'],
    windows: [
      { from: 14, through: 24, base: [87.5, 'S', 105, 'SS'], mint: [82.5, 'S', 100, 'SS'], options: [] },
      { from: 25, through: 49, base: [87.5, 'S', 105, 'SS'], mint: [82.5, 'S', 100, 'SS'], options: [
        { slot: 25, to: 'スキル確率アップM', seed: [87.5, 'S', 105, 'SS'], both: [82.5, 'S', 100, 'SS'] },
      ] },
      { from: 50, through: 69, base: [87.5, 'S', 105, 'SS'], mint: [82.5, 'S', 100, 'SS'], options: [
        { slot: 25, to: 'スキル確率アップM', seed: [87.5, 'S', 105, 'SS'], both: [82.5, 'S', 100, 'SS'] },
      ] },
      { from: 70, through: 70, base: [87.5, 'S', 105, 'SS'], mint: [82.5, 'S', 100, 'SS'], options: [
        { slot: 25, to: 'スキル確率アップM', seed: [87.5, 'S', 105, 'SS'], both: [82.5, 'S', 100, 'SS'] },
      ] },
    ],
  },
  {
    id: 'item-04', specialty: 'きのみ', pattern: 'AAA', start: 14, nature: 'ひかえめ',
    names: ['きのみの数S', 'おてつだいボーナス', '最大所持数アップS', 'ゆめのかけらボーナス', '睡眠EXPボーナス'],
    windows: [
      { from: 14, through: 24, base: [70, 'A', 70, 'A'], mint: [90, 'SS', 90, 'SS'], options: [] },
      { from: 25, through: 49, base: [70, 'A', 70, 'A'], mint: [90, 'SS', 90, 'SS'], options: [] },
      { from: 50, through: 69, base: [70, 'A', 70, 'A'], mint: [90, 'SS', 90, 'SS'], options: [
        { slot: 50, to: '最大所持数アップM', seed: [70, 'A', 70, 'A'], both: [90, 'SS', 90, 'SS'] },
      ] },
      { from: 70, through: 70, base: [70, 'A', 70, 'A'], mint: [90, 'SS', 90, 'SS'], options: [
        { slot: 50, to: '最大所持数アップM', seed: [70, 'A', 70, 'A'], both: [90, 'SS', 90, 'SS'] },
      ] },
    ],
  },
  {
    id: 'item-05', specialty: 'きのみ', pattern: 'AAA', start: 14, nature: 'わんぱく',
    names: ['きのみの数S', 'リサーチEXPボーナス', '食材確率アップM', 'おてつだいスピードS', '睡眠EXPボーナス'],
    windows: [
      { from: 14, through: 24, base: [72, 'A', 75, 'A'], mint: [67, 'A', 70, 'A'], options: [] },
      { from: 25, through: 49, base: [72, 'A', 75, 'A'], mint: [67, 'A', 70, 'A'], options: [] },
      { from: 50, through: 69, base: [72, 'A', 75, 'A'], mint: [67, 'A', 70, 'A'], options: [] },
      { from: 70, through: 70, base: [75, 'A', 75, 'A'], mint: [70, 'A', 70, 'A'], options: [
        { slot: 70, to: 'おてつだいスピードM', seed: [85, 'S', 85, 'S'], both: [80, 'S', 80, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-06', specialty: 'きのみ', pattern: 'AAA', start: 15, nature: 'わんぱく',
    names: ['きのみの数S', '最大所持数アップS', 'スキル確率アップM', 'おてつだいスピードS', '最大所持数アップM'],
    windows: [
      { from: 15, through: 24, base: [77, 'A', 80, 'S'], mint: [72, 'A', 75, 'A'], options: [] },
      { from: 25, through: 49, base: [77, 'A', 80, 'S'], mint: [72, 'A', 75, 'A'], options: [] },
      { from: 50, through: 69, base: [77, 'A', 80, 'S'], mint: [72, 'A', 75, 'A'], options: [] },
      { from: 70, through: 70, base: [80, 'S', 80, 'S'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 70, to: 'おてつだいスピードM', seed: [90, 'SS', 90, 'SS'], both: [85, 'S', 85, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-07', specialty: 'きのみ', pattern: 'AAA', start: 15, nature: 'わんぱく',
    names: ['きのみの数S', '食材確率アップS', 'おてつだいスピードS', '睡眠EXPボーナス', 'スキル確率アップM'],
    windows: [
      { from: 15, through: 24, base: [80, 'S', 80, 'S'], mint: [75, 'A', 75, 'A'], options: [] },
      { from: 25, through: 49, base: [80, 'S', 80, 'S'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 25, to: '食材確率アップM', seed: [75, 'A', 75, 'A'], both: [70, 'A', 70, 'A'] },
      ] },
      { from: 50, through: 69, base: [80, 'S', 80, 'S'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 25, to: '食材確率アップM', seed: [75, 'A', 75, 'A'], both: [70, 'A', 70, 'A'] },
        { slot: 50, to: 'おてつだいスピードM', seed: [90, 'SS', 90, 'SS'], both: [85, 'S', 85, 'S'] },
      ] },
      { from: 70, through: 70, base: [80, 'S', 80, 'S'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 25, to: '食材確率アップM', seed: [75, 'A', 75, 'A'], both: [70, 'A', 70, 'A'] },
        { slot: 50, to: 'おてつだいスピードM', seed: [90, 'SS', 90, 'SS'], both: [85, 'S', 85, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-08', specialty: 'きのみ', pattern: 'AAA', start: 15, nature: 'わんぱく',
    names: ['きのみの数S', 'おてつだいスピードM', '睡眠EXPボーナス', '最大所持数アップS', '食材確率アップS'],
    windows: [
      { from: 15, through: 24, base: [90, 'SS', 90, 'SS'], mint: [85, 'S', 85, 'S'], options: [] },
      { from: 25, through: 49, base: [90, 'SS', 90, 'SS'], mint: [85, 'S', 85, 'S'], options: [] },
      { from: 50, through: 69, base: [90, 'SS', 90, 'SS'], mint: [85, 'S', 85, 'S'], options: [] },
      { from: 70, through: 70, base: [90, 'SS', 90, 'SS'], mint: [85, 'S', 85, 'S'], options: [
        { slot: 70, to: '最大所持数アップM', seed: [90, 'SS', 90, 'SS'], both: [85, 'S', 85, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-09', specialty: 'きのみ', pattern: 'AAA', start: 15, nature: 'のうてんき',
    names: ['きのみの数S', '最大所持数アップS', '食材確率アップM', 'おてつだいスピードM', 'スキル確率アップS'],
    windows: [
      { from: 15, through: 24, base: [75, 'A', 80, 'S'], mint: [75, 'A', 80, 'S'], options: [] },
      { from: 25, through: 49, base: [75, 'A', 80, 'S'], mint: [75, 'A', 80, 'S'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [75, 'A', 80, 'S'], both: [75, 'A', 80, 'S'] },
      ] },
      { from: 50, through: 69, base: [75, 'A', 80, 'S'], mint: [75, 'A', 80, 'S'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [75, 'A', 80, 'S'], both: [75, 'A', 80, 'S'] },
      ] },
      { from: 70, through: 70, base: [80, 'S', 80, 'S'], mint: [80, 'S', 80, 'S'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [80, 'S', 80, 'S'], both: [80, 'S', 80, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-10', specialty: 'きのみ', pattern: 'AAA', start: 15, nature: 'わんぱく',
    names: ['きのみの数S', 'おてつだいスピードM', '食材確率アップM', '最大所持数アップS', '睡眠EXPボーナス'],
    windows: [
      { from: 15, through: 24, base: [85, 'S', 85, 'S'], mint: [80, 'S', 80, 'S'], options: [] },
      { from: 25, through: 49, base: [85, 'S', 85, 'S'], mint: [80, 'S', 80, 'S'], options: [] },
      { from: 50, through: 69, base: [85, 'S', 85, 'S'], mint: [80, 'S', 80, 'S'], options: [] },
      { from: 70, through: 70, base: [85, 'S', 85, 'S'], mint: [80, 'S', 80, 'S'], options: [
        { slot: 70, to: '最大所持数アップM', seed: [85, 'S', 85, 'S'], both: [80, 'S', 80, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-11', specialty: 'きのみ', pattern: 'AAA', start: 15, nature: 'わんぱく',
    names: ['きのみの数S', '食材確率アップS', '最大所持数アップS', 'スキル確率アップS', 'おてつだいスピードS'],
    windows: [
      { from: 15, through: 24, base: [69.5, 'A', 80, 'S'], mint: [64.5, 'A', 75, 'A'], options: [] },
      { from: 25, through: 49, base: [69.5, 'A', 80, 'S'], mint: [64.5, 'A', 75, 'A'], options: [
        { slot: 25, to: '食材確率アップM', seed: [64.5, 'A', 75, 'A'], both: [59.5, 'B', 70, 'A'] },
      ] },
      { from: 50, through: 69, base: [69.5, 'A', 80, 'S'], mint: [64.5, 'A', 75, 'A'], options: [
        { slot: 25, to: '食材確率アップM', seed: [64.5, 'A', 75, 'A'], both: [59.5, 'B', 70, 'A'] },
        { slot: 50, to: '最大所持数アップM', seed: [69.5, 'A', 80, 'S'], both: [64.5, 'A', 75, 'A'] },
      ] },
      { from: 70, through: 70, base: [69.5, 'A', 80, 'S'], mint: [64.5, 'A', 75, 'A'], options: [
        { slot: 25, to: '食材確率アップM', seed: [64.5, 'A', 75, 'A'], both: [59.5, 'B', 70, 'A'] },
        { slot: 50, to: '最大所持数アップM', seed: [69.5, 'A', 80, 'S'], both: [64.5, 'A', 75, 'A'] },
        { slot: 70, to: 'スキル確率アップM', seed: [69.5, 'A', 80, 'S'], both: [64.5, 'A', 75, 'A'] },
      ] },
    ],
  },
  {
    id: 'item-12', specialty: 'きのみ', pattern: 'AAA', start: 15, nature: 'さみしがり',
    names: ['睡眠EXPボーナス', 'きのみの数S', '食材確率アップS', '最大所持数アップS', 'おてつだいスピードS'],
    windows: [
      { from: 15, through: 24, base: [84.5, 'S', 95, 'SS'], mint: [64.5, 'A', 75, 'A'], options: [] },
      { from: 25, through: 49, base: [84.5, 'S', 95, 'SS'], mint: [64.5, 'A', 75, 'A'], options: [] },
      { from: 50, through: 69, base: [84.5, 'S', 95, 'SS'], mint: [64.5, 'A', 75, 'A'], options: [
        { slot: 50, to: '食材確率アップM', seed: [79.5, 'A', 90, 'SS'], both: [59.5, 'B', 70, 'A'] },
      ] },
      { from: 70, through: 70, base: [84.5, 'S', 95, 'SS'], mint: [64.5, 'A', 75, 'A'], options: [
        { slot: 50, to: '食材確率アップM', seed: [79.5, 'A', 90, 'SS'], both: [59.5, 'B', 70, 'A'] },
        { slot: 70, to: '最大所持数アップM', seed: [84.5, 'S', 95, 'SS'], both: [64.5, 'A', 75, 'A'] },
      ] },
    ],
  },
  {
    id: 'item-13', specialty: 'きのみ', pattern: 'AAA', start: 16, nature: 'わんぱく',
    names: ['きのみの数S', 'おてつだいボーナス', '最大所持数アップS', 'おてつだいスピードS', 'スキルレベルアップS'],
    windows: [
      { from: 16, through: 24, base: [107, 'SS', 110, 'SSS'], mint: [102, 'SS', 105, 'SS'], options: [] },
      { from: 25, through: 49, base: [107, 'SS', 110, 'SSS'], mint: [102, 'SS', 105, 'SS'], options: [] },
      { from: 50, through: 69, base: [107, 'SS', 110, 'SSS'], mint: [102, 'SS', 105, 'SS'], options: [
        { slot: 50, to: '最大所持数アップM', seed: [107, 'SS', 110, 'SSS'], both: [102, 'SS', 105, 'SS'] },
      ] },
      { from: 70, through: 70, base: [110, 'SSS', 110, 'SSS'], mint: [105, 'SS', 105, 'SS'], options: [
        { slot: 50, to: '最大所持数アップM', seed: [110, 'SSS', 110, 'SSS'], both: [105, 'SS', 105, 'SS'] },
        { slot: 70, to: 'おてつだいスピードM', seed: [120, 'SSS', 120, 'SSS'], both: [115, 'SSS', 115, 'SSS'] },
      ] },
    ],
  },
  {
    id: 'item-14', specialty: 'きのみ', pattern: 'AAA', start: 20, nature: 'わんぱく',
    names: ['最大所持数アップM', '睡眠EXPボーナス', 'きのみの数S', '最大所持数アップS', 'スキル確率アップS'],
    windows: [
      { from: 20, through: 24, base: [65, 'A', 65, 'A'], mint: [60, 'A', 60, 'A'], options: [
        { slot: 10, to: '最大所持数アップL', seed: [65, 'A', 65, 'A'], both: [60, 'A', 60, 'A'] },
      ] },
      { from: 25, through: 49, base: [65, 'A', 65, 'A'], mint: [60, 'A', 60, 'A'], options: [
        { slot: 10, to: '最大所持数アップL', seed: [65, 'A', 65, 'A'], both: [60, 'A', 60, 'A'] },
      ] },
      { from: 50, through: 69, base: [65, 'A', 65, 'A'], mint: [60, 'A', 60, 'A'], options: [
        { slot: 10, to: '最大所持数アップL', seed: [65, 'A', 65, 'A'], both: [60, 'A', 60, 'A'] },
      ] },
      { from: 70, through: 70, base: [65, 'A', 65, 'A'], mint: [60, 'A', 60, 'A'], options: [
        { slot: 10, to: '最大所持数アップL', seed: [65, 'A', 65, 'A'], both: [60, 'A', 60, 'A'] },
      ] },
    ],
  },
  {
    id: 'item-15', specialty: 'きのみ', pattern: 'AAA', start: 28, nature: 'わんぱく',
    names: ['きのみの数S', '最大所持数アップS', '食材確率アップS', 'リサーチEXPボーナス', 'スキル確率アップS'],
    windows: [
      { from: 28, through: 49, base: [65, 'A', 65, 'A'], mint: [60, 'A', 60, 'A'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [65, 'A', 65, 'A'], both: [60, 'A', 60, 'A'] },
      ] },
      { from: 50, through: 69, base: [65, 'A', 65, 'A'], mint: [60, 'A', 60, 'A'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [65, 'A', 65, 'A'], both: [60, 'A', 60, 'A'] },
        { slot: 50, to: '食材確率アップM', seed: [60, 'A', 60, 'A'], both: [55, 'B', 55, 'B'] },
      ] },
      { from: 70, through: 70, base: [65, 'A', 65, 'A'], mint: [60, 'A', 60, 'A'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [65, 'A', 65, 'A'], both: [60, 'A', 60, 'A'] },
        { slot: 50, to: '食材確率アップM', seed: [60, 'A', 60, 'A'], both: [55, 'B', 55, 'B'] },
      ] },
    ],
  },
  {
    id: 'item-16', specialty: 'きのみ', pattern: 'AAA', start: 34, nature: 'さみしがり',
    names: ['きのみの数S', '最大所持数アップS', 'おてつだいスピードM', '睡眠EXPボーナス', 'おてつだいスピードS'],
    windows: [
      { from: 34, through: 49, base: [109.5, 'SS', 120, 'SSS'], mint: [89.5, 'S', 100, 'SS'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [109.5, 'SS', 120, 'SSS'], both: [89.5, 'S', 100, 'SS'] },
      ] },
      { from: 50, through: 69, base: [109.5, 'SS', 120, 'SSS'], mint: [89.5, 'S', 100, 'SS'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [109.5, 'SS', 120, 'SSS'], both: [89.5, 'S', 100, 'SS'] },
      ] },
      { from: 70, through: 70, base: [109.5, 'SS', 120, 'SSS'], mint: [89.5, 'S', 100, 'SS'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [109.5, 'SS', 120, 'SSS'], both: [89.5, 'S', 100, 'SS'] },
      ] },
    ],
  },
  {
    id: 'item-17', specialty: 'スキル', pattern: 'AAA', start: 14, nature: 'おとなしい',
    names: ['リサーチEXPボーナス', 'おてつだいスピードM', 'スキル確率アップS', 'ゆめのかけらボーナス', 'げんき回復ボーナス'],
    windows: [
      { from: 14, through: 24, base: [70, 'S', 70, 'S'], mint: [40, 'B', 40, 'B'], options: [] },
      { from: 25, through: 49, base: [70, 'S', 70, 'S'], mint: [40, 'B', 40, 'B'], options: [] },
      { from: 50, through: 69, base: [70, 'S', 70, 'S'], mint: [40, 'B', 40, 'B'], options: [
        { slot: 50, to: 'スキル確率アップM', seed: [100, 'SS', 100, 'SS'], both: [70, 'S', 70, 'S'] },
      ] },
      { from: 70, through: 70, base: [70, 'S', 70, 'S'], mint: [40, 'B', 40, 'B'], options: [
        { slot: 50, to: 'スキル確率アップM', seed: [100, 'SS', 100, 'SS'], both: [70, 'S', 70, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-18', specialty: 'スキル', pattern: 'AAA', start: 15, nature: 'おとなしい',
    names: ['きのみの数S', 'リサーチEXPボーナス', 'おてつだいスピードS', 'スキル確率アップM', '最大所持数アップM'],
    windows: [
      { from: 15, through: 24, base: [100, 'SS', 110, 'SS'], mint: [70, 'S', 80, 'S'], options: [] },
      { from: 25, through: 49, base: [100, 'SS', 110, 'SS'], mint: [70, 'S', 80, 'S'], options: [] },
      { from: 50, through: 69, base: [100, 'SS', 110, 'SS'], mint: [70, 'S', 80, 'S'], options: [
        { slot: 50, to: 'おてつだいスピードM', seed: [110, 'SS', 120, 'SS'], both: [80, 'S', 90, 'S'] },
      ] },
      { from: 70, through: 70, base: [110, 'SS', 110, 'SS'], mint: [80, 'S', 80, 'S'], options: [
        { slot: 50, to: 'おてつだいスピードM', seed: [120, 'SS', 120, 'SS'], both: [90, 'S', 90, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-19', specialty: 'スキル', pattern: 'AAA', start: 15, nature: 'さみしがり',
    names: ['おてつだいボーナス', 'おてつだいスピードS', '睡眠EXPボーナス', 'スキルレベルアップS', '最大所持数アップM'],
    windows: [
      { from: 15, through: 24, base: [50, 'B', 50, 'B'], mint: [40, 'B', 40, 'B'], options: [] },
      { from: 25, through: 49, base: [50, 'B', 50, 'B'], mint: [40, 'B', 40, 'B'], options: [
        { slot: 25, to: 'おてつだいスピードM', seed: [60, 'B', 60, 'B'], both: [50, 'B', 50, 'B'] },
      ] },
      { from: 50, through: 69, base: [50, 'B', 50, 'B'], mint: [40, 'B', 40, 'B'], options: [
        { slot: 25, to: 'おてつだいスピードM', seed: [60, 'B', 60, 'B'], both: [50, 'B', 50, 'B'] },
      ] },
      { from: 70, through: 70, base: [50, 'B', 50, 'B'], mint: [40, 'B', 40, 'B'], options: [
        { slot: 25, to: 'おてつだいスピードM', seed: [60, 'B', 60, 'B'], both: [50, 'B', 50, 'B'] },
        { slot: 70, to: 'スキルレベルアップM', seed: [50, 'B', 50, 'B'], both: [40, 'B', 40, 'B'] },
      ] },
    ],
  },
  {
    id: 'item-20', specialty: 'スキル', pattern: 'AAA', start: 15, nature: 'しんちょう',
    names: ['おてつだいボーナス', '睡眠EXPボーナス', 'リサーチEXPボーナス', 'スキル確率アップS', '最大所持数アップS'],
    windows: [
      { from: 15, through: 24, base: [76, 'S', 80, 'S'], mint: [46, 'B', 50, 'B'], options: [] },
      { from: 25, through: 49, base: [76, 'S', 80, 'S'], mint: [46, 'B', 50, 'B'], options: [] },
      { from: 50, through: 69, base: [76, 'S', 80, 'S'], mint: [46, 'B', 50, 'B'], options: [] },
      { from: 70, through: 70, base: [80, 'S', 80, 'S'], mint: [50, 'B', 50, 'B'], options: [
        { slot: 70, to: 'スキル確率アップM', seed: [110, 'SS', 110, 'SS'], both: [80, 'S', 80, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-21', specialty: 'スキル', pattern: 'AAA', start: 15, nature: 'しんちょう',
    names: ['睡眠EXPボーナス', 'スキル確率アップS', 'リサーチEXPボーナス', 'おてつだいスピードS', '食材確率アップM'],
    windows: [
      { from: 15, through: 24, base: [58, 'B', 60, 'A'], mint: [28, 'C', 30, 'C'], options: [] },
      { from: 25, through: 49, base: [58, 'B', 60, 'A'], mint: [28, 'C', 30, 'C'], options: [
        { slot: 25, to: 'スキル確率アップM', seed: [88, 'S', 90, 'S'], both: [58, 'B', 60, 'A'] },
      ] },
      { from: 50, through: 69, base: [58, 'B', 60, 'A'], mint: [28, 'C', 30, 'C'], options: [
        { slot: 25, to: 'スキル確率アップM', seed: [88, 'S', 90, 'S'], both: [58, 'B', 60, 'A'] },
      ] },
      { from: 70, through: 70, base: [60, 'A', 60, 'A'], mint: [30, 'C', 30, 'C'], options: [
        { slot: 25, to: 'スキル確率アップM', seed: [90, 'S', 90, 'S'], both: [60, 'A', 60, 'A'] },
        { slot: 70, to: 'おてつだいスピードM', seed: [70, 'S', 70, 'S'], both: [40, 'B', 40, 'B'] },
      ] },
    ],
  },
  {
    id: 'item-22', specialty: 'スキル', pattern: 'AAA', start: 15, nature: 'わんぱく',
    names: ['きのみの数S', '最大所持数アップM', 'おてつだいスピードM', 'おてつだいスピードS', 'おてつだいボーナス'],
    windows: [
      { from: 15, through: 24, base: [57, 'B', 80, 'B'], mint: [57, 'B', 80, 'B'], options: [] },
      { from: 25, through: 49, base: [57, 'B', 80, 'B'], mint: [57, 'B', 80, 'B'], options: [
        { slot: 25, to: '最大所持数アップL', seed: [57, 'B', 80, 'B'], both: [57, 'B', 80, 'B'] },
      ] },
      { from: 50, through: 69, base: [57, 'B', 80, 'B'], mint: [57, 'B', 80, 'B'], options: [
        { slot: 25, to: '最大所持数アップL', seed: [57, 'B', 80, 'B'], both: [57, 'B', 80, 'B'] },
      ] },
      { from: 70, through: 70, base: [59, 'B', 80, 'B'], mint: [59, 'B', 80, 'B'], options: [
        { slot: 25, to: '最大所持数アップL', seed: [59, 'B', 80, 'B'], both: [59, 'B', 80, 'B'] },
      ] },
    ],
  },
  {
    id: 'item-23', specialty: 'スキル', pattern: 'AAA', start: 16, nature: 'しんちょう',
    names: ['睡眠EXPボーナス', '最大所持数アップS', 'きのみの数S', 'おてつだいスピードS', '食材確率アップS'],
    windows: [
      { from: 16, through: 24, base: [58, 'B', 60, 'A'], mint: [28, 'C', 30, 'C'], options: [] },
      { from: 25, through: 49, base: [58, 'B', 60, 'A'], mint: [28, 'C', 30, 'C'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [58, 'B', 60, 'A'], both: [28, 'C', 30, 'C'] },
      ] },
      { from: 50, through: 69, base: [58, 'B', 60, 'A'], mint: [28, 'C', 30, 'C'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [58, 'B', 60, 'A'], both: [28, 'C', 30, 'C'] },
      ] },
      { from: 70, through: 70, base: [60, 'A', 60, 'A'], mint: [30, 'C', 30, 'C'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [60, 'A', 60, 'A'], both: [30, 'C', 30, 'C'] },
        { slot: 70, to: 'おてつだいスピードM', seed: [70, 'A', 70, 'A'], both: [40, 'B', 40, 'B'] },
      ] },
    ],
  },
  {
    id: 'item-24', specialty: 'スキル', pattern: 'AAA', start: 50, nature: 'さみしがり',
    names: ['スキル確率アップS', 'おてつだいスピードM', 'スキル確率アップM', '最大所持数アップM', '食材確率アップS'],
    windows: [
      { from: 50, through: 69, base: [100, 'SS', 100, 'SS'], mint: [90, 'S', 90, 'S'], options: [] },
      { from: 70, through: 70, base: [100, 'SS', 100, 'SS'], mint: [90, 'S', 90, 'S'], options: [
        { slot: 70, to: '最大所持数アップL', seed: [100, 'SS', 100, 'SS'], both: [90, 'S', 90, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-25', specialty: '食材', pattern: 'ABB', start: 13, nature: 'やんちゃ',
    names: ['おてつだいボーナス', 'スキルレベルアップS', '食材確率アップS', '食材確率アップM', 'スキル確率アップS'],
    windows: [
      { from: 13, through: 24, base: [127, 'SS', 135, 'SSS'], mint: [117, 'SS', 125, 'SS'], options: [] },
      { from: 25, through: 49, base: [127, 'SS', 135, 'SSS'], mint: [117, 'SS', 125, 'SS'], options: [
        { slot: 25, to: 'スキルレベルアップM', seed: [127, 'SS', 135, 'SSS'], both: [117, 'SS', 125, 'SS'] },
      ] },
      { from: 50, through: 69, base: [127, 'SS', 135, 'SSS'], mint: [117, 'SS', 125, 'SS'], options: [
        { slot: 25, to: 'スキルレベルアップM', seed: [127, 'SS', 135, 'SSS'], both: [117, 'SS', 125, 'SS'] },
      ] },
      { from: 70, through: 70, base: [135, 'SSS', 135, 'SSS'], mint: [125, 'SS', 125, 'SS'], options: [
        { slot: 25, to: 'スキルレベルアップM', seed: [135, 'SSS', 135, 'SSS'], both: [125, 'SS', 125, 'SS'] },
      ] },
    ],
  },
  {
    id: 'item-26', specialty: '食材', pattern: 'ABB', start: 14, nature: 'のんき',
    names: ['食材確率アップS', 'おてつだいスピードM', 'スキルレベルアップS', '睡眠EXPボーナス', 'スキル確率アップM'],
    windows: [
      { from: 14, through: 24, base: [75, 'A', 75, 'A'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 10, to: '食材確率アップM', seed: [95, 'S', 95, 'S'], both: [95, 'S', 95, 'S'] },
      ] },
      { from: 25, through: 49, base: [75, 'A', 75, 'A'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 10, to: '食材確率アップM', seed: [95, 'S', 95, 'S'], both: [95, 'S', 95, 'S'] },
      ] },
      { from: 50, through: 69, base: [75, 'A', 75, 'A'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 10, to: '食材確率アップM', seed: [95, 'S', 95, 'S'], both: [95, 'S', 95, 'S'] },
        { slot: 50, to: 'スキルレベルアップM', seed: [75, 'A', 75, 'A'], both: [75, 'A', 75, 'A'] },
      ] },
      { from: 70, through: 70, base: [75, 'A', 75, 'A'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 10, to: '食材確率アップM', seed: [95, 'S', 95, 'S'], both: [95, 'S', 95, 'S'] },
        { slot: 50, to: 'スキルレベルアップM', seed: [75, 'A', 75, 'A'], both: [75, 'A', 75, 'A'] },
      ] },
    ],
  },
  {
    id: 'item-27', specialty: '食材', pattern: 'ABB', start: 14, nature: 'おっとり',
    names: ['おてつだいスピードS', '食材確率アップS', '最大所持数アップS', '最大所持数アップM', 'スキルレベルアップS'],
    windows: [
      { from: 14, through: 24, base: [90, 'S', 90, 'S'], mint: [65, 'A', 65, 'A'], options: [
        { slot: 10, to: 'おてつだいスピードM', seed: [100, 'SS', 100, 'SS'], both: [75, 'A', 75, 'A'] },
      ] },
      { from: 25, through: 49, base: [90, 'S', 90, 'S'], mint: [65, 'A', 65, 'A'], options: [
        { slot: 10, to: 'おてつだいスピードM', seed: [100, 'SS', 100, 'SS'], both: [75, 'A', 75, 'A'] },
        { slot: 25, to: '食材確率アップM', seed: [110, 'SS', 110, 'SS'], both: [85, 'S', 85, 'S'] },
      ] },
      { from: 50, through: 69, base: [90, 'S', 90, 'S'], mint: [65, 'A', 65, 'A'], options: [
        { slot: 10, to: 'おてつだいスピードM', seed: [100, 'SS', 100, 'SS'], both: [75, 'A', 75, 'A'] },
        { slot: 25, to: '食材確率アップM', seed: [110, 'SS', 110, 'SS'], both: [85, 'S', 85, 'S'] },
      ] },
      { from: 70, through: 70, base: [90, 'S', 90, 'S'], mint: [65, 'A', 65, 'A'], options: [
        { slot: 10, to: 'おてつだいスピードM', seed: [100, 'SS', 100, 'SS'], both: [75, 'A', 75, 'A'] },
        { slot: 25, to: '食材確率アップM', seed: [110, 'SS', 110, 'SS'], both: [85, 'S', 85, 'S'] },
        { slot: 70, to: '最大所持数アップL', seed: [90, 'S', 90, 'S'], both: [65, 'A', 65, 'A'] },
      ] },
    ],
  },
  {
    id: 'item-28', specialty: '食材', pattern: 'AAA', start: 15, nature: 'のうてんき',
    names: ['睡眠EXPボーナス', '食材確率アップS', '食材確率アップM', 'おてつだいボーナス', '最大所持数アップM'],
    windows: [
      { from: 15, through: 24, base: [124, 'SS', 130, 'SSS'], mint: [124, 'SS', 130, 'SSS'], options: [] },
      { from: 25, through: 49, base: [124, 'SS', 130, 'SSS'], mint: [124, 'SS', 130, 'SSS'], options: [] },
      { from: 50, through: 69, base: [124, 'SS', 130, 'SSS'], mint: [124, 'SS', 130, 'SSS'], options: [] },
      { from: 70, through: 70, base: [130, 'SSS', 130, 'SSS'], mint: [130, 'SSS', 130, 'SSS'], options: [] },
    ],
  },
  {
    id: 'item-29', specialty: '食材', pattern: 'ABB', start: 15, nature: 'うっかりや',
    names: ['睡眠EXPボーナス', '最大所持数アップS', 'リサーチEXPボーナス', 'スキル確率アップS', '食材確率アップS'],
    windows: [
      { from: 15, through: 24, base: [66, 'A', 80, 'S'], mint: [41, 'B', 55, 'B'], options: [] },
      { from: 25, through: 49, base: [66, 'A', 80, 'S'], mint: [41, 'B', 55, 'B'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [66, 'A', 80, 'S'], both: [41, 'B', 55, 'B'] },
      ] },
      { from: 50, through: 69, base: [66, 'A', 80, 'S'], mint: [41, 'B', 55, 'B'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [66, 'A', 80, 'S'], both: [41, 'B', 55, 'B'] },
      ] },
      { from: 70, through: 70, base: [66, 'A', 80, 'S'], mint: [41, 'B', 55, 'B'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [66, 'A', 80, 'S'], both: [41, 'B', 55, 'B'] },
        { slot: 70, to: 'スキル確率アップM', seed: [66, 'A', 80, 'S'], both: [41, 'B', 55, 'B'] },
      ] },
    ],
  },
  {
    id: 'item-30', specialty: '食材', pattern: 'AAA', start: 16, nature: 'ずぶとい',
    names: ['睡眠EXPボーナス', 'きのみの数S', 'スキル確率アップS', 'リサーチEXPボーナス', 'おてつだいスピードS'],
    windows: [
      { from: 16, through: 24, base: [33, 'C', 40, 'B'], mint: [43, 'B', 50, 'B'], options: [] },
      { from: 25, through: 49, base: [33, 'C', 40, 'B'], mint: [43, 'B', 50, 'B'], options: [] },
      { from: 50, through: 69, base: [33, 'C', 40, 'B'], mint: [43, 'B', 50, 'B'], options: [
        { slot: 50, to: 'スキル確率アップM', seed: [33, 'C', 40, 'B'], both: [43, 'B', 50, 'B'] },
      ] },
      { from: 70, through: 70, base: [33, 'C', 40, 'B'], mint: [43, 'B', 50, 'B'], options: [
        { slot: 50, to: 'スキル確率アップM', seed: [33, 'C', 40, 'B'], both: [43, 'B', 50, 'B'] },
      ] },
    ],
  },
  {
    id: 'item-31', specialty: '食材', pattern: 'ABB', start: 20, nature: 'さみしがり',
    names: ['おてつだいスピードS', '食材確率アップM', '最大所持数アップS', 'スキル確率アップM', 'スキル確率アップS'],
    windows: [
      { from: 20, through: 24, base: [95, 'S', 95, 'S'], mint: [85, 'S', 85, 'S'], options: [
        { slot: 10, to: 'おてつだいスピードM', seed: [105, 'SS', 105, 'SS'], both: [95, 'S', 95, 'S'] },
      ] },
      { from: 25, through: 49, base: [95, 'S', 95, 'S'], mint: [85, 'S', 85, 'S'], options: [
        { slot: 10, to: 'おてつだいスピードM', seed: [105, 'SS', 105, 'SS'], both: [95, 'S', 95, 'S'] },
      ] },
      { from: 50, through: 69, base: [95, 'S', 95, 'S'], mint: [85, 'S', 85, 'S'], options: [
        { slot: 10, to: 'おてつだいスピードM', seed: [105, 'SS', 105, 'SS'], both: [95, 'S', 95, 'S'] },
        { slot: 50, to: '最大所持数アップM', seed: [95, 'S', 95, 'S'], both: [85, 'S', 85, 'S'] },
      ] },
      { from: 70, through: 70, base: [95, 'S', 95, 'S'], mint: [85, 'S', 85, 'S'], options: [
        { slot: 10, to: 'おてつだいスピードM', seed: [105, 'SS', 105, 'SS'], both: [95, 'S', 95, 'S'] },
        { slot: 50, to: '最大所持数アップM', seed: [95, 'S', 95, 'S'], both: [85, 'S', 85, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-32', specialty: '食材', pattern: 'ABB', start: 23, nature: 'のうてんき',
    names: ['食材確率アップM', '最大所持数アップL', '最大所持数アップM', '最大所持数アップS', 'おてつだいスピードS'],
    windows: [
      { from: 23, through: 24, base: [78, 'A', 85, 'S'], mint: [78, 'A', 85, 'S'], options: [] },
      { from: 25, through: 49, base: [78, 'A', 85, 'S'], mint: [78, 'A', 85, 'S'], options: [] },
      { from: 50, through: 69, base: [78, 'A', 85, 'S'], mint: [78, 'A', 85, 'S'], options: [] },
      { from: 70, through: 70, base: [78, 'A', 85, 'S'], mint: [78, 'A', 85, 'S'], options: [] },
    ],
  },
  {
    id: 'item-33', specialty: '食材', pattern: 'AAA', start: 51, nature: 'ひかえめ',
    names: ['おてつだいボーナス', '食材確率アップS', '睡眠EXPボーナス', 'おてつだいスピードS', 'スキル確率アップS'],
    windows: [
      { from: 51, through: 69, base: [113, 'SS', 115, 'SS'], mint: [98, 'S', 100, 'SS'], options: [
        { slot: 25, to: '食材確率アップM', seed: [133, 'SSS', 135, 'SSS'], both: [118, 'SS', 120, 'SS'] },
      ] },
      { from: 70, through: 70, base: [115, 'SS', 115, 'SS'], mint: [100, 'SS', 100, 'SS'], options: [
        { slot: 25, to: '食材確率アップM', seed: [135, 'SSS', 135, 'SSS'], both: [120, 'SS', 120, 'SS'] },
        { slot: 70, to: 'おてつだいスピードM', seed: [125, 'SS', 125, 'SS'], both: [110, 'SS', 110, 'SS'] },
      ] },
    ],
  },
  {
    id: 'item-34', specialty: '食材', pattern: 'ABB', start: 51, nature: 'のうてんき',
    names: ['食材確率アップM', '睡眠EXPボーナス', 'リサーチEXPボーナス', 'スキル確率アップS', '最大所持数アップS'],
    windows: [
      { from: 51, through: 69, base: [75, 'A', 75, 'A'], mint: [75, 'A', 75, 'A'], options: [] },
      { from: 70, through: 70, base: [75, 'A', 75, 'A'], mint: [75, 'A', 75, 'A'], options: [
        { slot: 70, to: 'スキル確率アップM', seed: [75, 'A', 75, 'A'], both: [75, 'A', 75, 'A'] },
      ] },
    ],
  },
  {
    id: 'item-35', specialty: '食材', pattern: 'AAA', start: 54, nature: 'さみしがり',
    names: ['睡眠EXPボーナス', 'ゆめのかけらボーナス', 'おてつだいスピードM', 'おてつだいスピードS', 'おてつだいボーナス'],
    windows: [
      { from: 54, through: 69, base: [87, 'S', 110, 'SS'], mint: [77, 'A', 100, 'SS'], options: [] },
      { from: 70, through: 70, base: [89, 'S', 110, 'SS'], mint: [79, 'A', 100, 'SS'], options: [] },
    ],
  },
  {
    id: 'item-36', specialty: '食材', pattern: 'AAA', start: 55, nature: 'おっとり',
    names: ['リサーチEXPボーナス', '最大所持数アップS', '食材確率アップS', 'おてつだいスピードS', 'スキル確率アップS'],
    windows: [
      { from: 55, through: 69, base: [93, 'S', 95, 'S'], mint: [68, 'A', 70, 'A'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [93, 'S', 95, 'S'], both: [68, 'A', 70, 'A'] },
        { slot: 50, to: '食材確率アップM', seed: [113, 'SS', 115, 'SS'], both: [88, 'S', 90, 'S'] },
      ] },
      { from: 70, through: 70, base: [95, 'S', 95, 'S'], mint: [70, 'A', 70, 'A'], options: [
        { slot: 25, to: '最大所持数アップM', seed: [95, 'S', 95, 'S'], both: [70, 'A', 70, 'A'] },
        { slot: 50, to: '食材確率アップM', seed: [115, 'SS', 115, 'SS'], both: [90, 'S', 90, 'S'] },
        { slot: 70, to: 'おてつだいスピードM', seed: [105, 'SS', 105, 'SS'], both: [80, 'S', 80, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-37', specialty: '食材', pattern: 'AAA', start: 60, nature: 'やんちゃ',
    names: ['おてつだいボーナス', '食材確率アップM', '睡眠EXPボーナス', 'おてつだいスピードS', 'スキル確率アップS'],
    windows: [
      { from: 60, through: 69, base: [128, 'SS', 130, 'SSS'], mint: [118, 'SS', 120, 'SS'], options: [] },
      { from: 70, through: 70, base: [130, 'SSS', 130, 'SSS'], mint: [120, 'SS', 120, 'SS'], options: [
        { slot: 70, to: 'おてつだいスピードM', seed: [140, 'SSS', 140, 'SSS'], both: [130, 'SSS', 130, 'SSS'] },
      ] },
    ],
  },
  {
    id: 'item-38', specialty: '食材', pattern: 'AAA', start: 62, nature: 'おっとり',
    names: ['睡眠EXPボーナス', 'おてつだいスピードS', 'おてつだいスピードM', '食材確率アップM', '最大所持数アップM'],
    windows: [
      { from: 62, through: 69, base: [127, 'SS', 135, 'SSS'], mint: [102, 'SS', 110, 'SS'], options: [] },
      { from: 70, through: 70, base: [135, 'SSS', 135, 'SSS'], mint: [110, 'SS', 110, 'SS'], options: [] },
    ],
  },
  {
    id: 'item-39', specialty: '食材', pattern: 'ABC', start: 63, nature: 'おっとり',
    names: ['食材確率アップM', 'おてつだいボーナス', 'スキル確率アップM', '睡眠EXPボーナス', 'リサーチEXPボーナス'],
    windows: [
      { from: 63, through: 69, base: [75, 'A', 75, 'A'], mint: [50, 'B', 50, 'B'], options: [] },
      { from: 70, through: 70, base: [75, 'A', 75, 'A'], mint: [50, 'B', 50, 'B'], options: [] },
    ],
  },
  {
    id: 'item-40', specialty: '食材', pattern: 'ABB', start: 64, nature: 'おっとり',
    names: ['おてつだいボーナス', '睡眠EXPボーナス', '食材確率アップM', '最大所持数アップS', 'スキル確率アップS'],
    windows: [
      { from: 64, through: 69, base: [130, 'SSS', 130, 'SSS'], mint: [105, 'SS', 105, 'SS'], options: [] },
      { from: 70, through: 70, base: [130, 'SSS', 130, 'SSS'], mint: [105, 'SS', 105, 'SS'], options: [
        { slot: 70, to: '最大所持数アップM', seed: [130, 'SSS', 130, 'SSS'], both: [105, 'SS', 105, 'SS'] },
      ] },
    ],
  },
  {
    id: 'item-41', specialty: '食材', pattern: 'AAC', start: 66, nature: 'ずぶとい',
    names: ['食材確率アップM', '睡眠EXPボーナス', 'おてつだいスピードS', 'スキル確率アップS', 'おてつだいスピードM'],
    windows: [
      { from: 66, through: 69, base: [56, 'B', 70, 'A'], mint: [66, 'A', 80, 'S'], options: [] },
      { from: 70, through: 70, base: [56, 'B', 70, 'A'], mint: [66, 'A', 80, 'S'], options: [
        { slot: 70, to: 'スキル確率アップM', seed: [56, 'B', 70, 'A'], both: [66, 'A', 80, 'S'] },
      ] },
    ],
  },
  {
    id: 'item-42', specialty: '食材', pattern: 'ABA', start: 70, nature: 'のうてんき',
    names: ['睡眠EXPボーナス', '食材確率アップM', 'おてつだいスピードM', 'スキル確率アップS', 'スキルレベルアップS'],
    windows: [
      { from: 70, through: 70, base: [45, 'B', 45, 'B'], mint: [45, 'B', 45, 'B'], options: [
        { slot: 70, to: 'スキル確率アップM', seed: [45, 'B', 45, 'B'], both: [45, 'B', 45, 'B'] },
      ] },
    ],
  },
]
