import type { OcrBox, PixelBuffer } from '../ocr/types.ts'

// 単純な長方形を組み合わせた合成入力。辞書のベクトルや実画像は使わない。
export function ribbonHeader(width: number, bonus: 0 | 1 | 3 | 6 | 8, dy = 0) {
  const scale = width / 1206
  const height = Math.round(480 * scale)
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  const pixels: PixelBuffer = { data, width, height }
  const header = (text: string, x: number): OcrBox => ({
    text, x: x * scale, y: (180 + dy) * scale, width: 130 * scale, height: 30 * scale, score: 0.95,
  })
  const boxes = [header('とくいなもの', 680), header('お気に入り', 1050)]
  const w = Math.round({ 0: 0, 1: 48, 3: 66, 6: 70, 8: 80 }[bonus] * scale)
  const h = Math.round(70 * scale)
  const left = Math.round(982 * scale - w / 2)
  const top = Math.round((247 + dy) * scale - h / 2)
  const blue = [40, 80, 180, 255], gold = [240, 190, 40, 255]
  function block(color: number[], x: number, y: number, right: number, bottom: number) {
    for (let row = Math.round(y * h); row < Math.round(bottom * h); row++) {
      for (let col = Math.round(x * w); col < Math.round(right * w); col++) {
        data.set(color, ((top + row) * width + left + col) * 4)
      }
    }
  }
  if (bonus === 1) {
    block(blue, 0.1, 0, 0.3, 1)
    block(blue, 0.7, 0, 0.9, 1)
    block(blue, 0.2, 0.8, 0.8, 1)
    block(gold, 0, 0.25, 1, 0.38)
    block(gold, 0.2, 0.1, 0.82, 0.66)
  } else if (bonus === 3) {
    block(blue, 0, 0.24, 0.4, 0.77)
    block(blue, 0.3, 0.65, 0.65, 1)
    block(gold, 0.4, 0, 0.78, 0.65)
    block(gold, 0.68, 0.42, 1, 0.55)
  } else if (bonus === 6 || bonus === 8) {
    const edge = bonus === 6 ? 0.22 : 0.1
    block(blue, 0, edge, 0.22, 0.83)
    block(blue, 0.78, edge, 1, 0.83)
    block(blue, 0.22, 0.79, 0.78, 1)
    if (bonus === 8) block(blue, 0.12, 0, 0.88, 0.1)
    else block(gold, 0.45, 0, 0.55, 0.2)
    block(gold, 0.23, 0.19, 0.77, 0.73)
  }
  return { boxes, pixels }
}
