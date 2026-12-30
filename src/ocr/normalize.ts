const DAKUTEN_MAP: Record<string, string> = {
  が: 'か',
  ぎ: 'き',
  ぐ: 'く',
  げ: 'け',
  ご: 'こ',
  ざ: 'さ',
  じ: 'し',
  ず: 'す',
  ぜ: 'せ',
  ぞ: 'そ',
  だ: 'た',
  ぢ: 'ち',
  づ: 'つ',
  で: 'て',
  ど: 'と',
  ば: 'は',
  び: 'ひ',
  ぶ: 'ふ',
  べ: 'へ',
  ぼ: 'ほ',
  ぱ: 'は',
  ぴ: 'ひ',
  ぷ: 'ふ',
  ぺ: 'へ',
  ぽ: 'ほ',
  ガ: 'カ',
  ギ: 'キ',
  グ: 'ク',
  ゲ: 'ケ',
  ゴ: 'コ',
  ザ: 'サ',
  ジ: 'シ',
  ズ: 'ス',
  ゼ: 'セ',
  ゾ: 'ソ',
  ダ: 'タ',
  ヂ: 'チ',
  ヅ: 'ツ',
  デ: 'テ',
  ド: 'ト',
  バ: 'ハ',
  ビ: 'ヒ',
  ブ: 'フ',
  ベ: 'ヘ',
  ボ: 'ホ',
  パ: 'ハ',
  ピ: 'ヒ',
  プ: 'フ',
  ペ: 'ヘ',
  ポ: 'ホ',
}

export function toHalfWidth(value: string): string {
  return value.normalize('NFKC')
}

export function collapseSpaces(value: string): string {
  return value.replace(/[\s\u3000]+/g, '')
}

export function normalizeOcrText(value: string): string {
  return collapseSpaces(toHalfWidth(value)).replace(/[：:]/g, '')
}

export function stripFieldLabels(value: string): string {
  return normalizeOcrText(value)
    .replace(/^(Lv|LV|lv|レベル)/, '')
    .replace(/^(SP|Sp|sp)/, '')
    .replace(/,/g, '')
}

export function foldDakuten(value: string): string {
  return [...normalizeOcrText(value)].map((char) => DAKUTEN_MAP[char] ?? char).join('')
}

export function looksLikeIconOnly(value: string): boolean {
  const normalized = normalizeOcrText(value)
  if (normalized === '') {
    return true
  }
  return !/[\p{L}\p{N}]/u.test(normalized)
}
