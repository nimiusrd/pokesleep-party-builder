import type { ImageSize, OcrBox } from './types.ts'

export function boxCenter(box: OcrBox): { x: number; y: number } {
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  }
}

export function unionBoxes(boxes: OcrBox[]): OcrBox | null {
  if (boxes.length === 0) {
    return null
  }
  const left = Math.min(...boxes.map((box) => box.x))
  const top = Math.min(...boxes.map((box) => box.y))
  const right = Math.max(...boxes.map((box) => box.x + box.width))
  const bottom = Math.max(...boxes.map((box) => box.y + box.height))
  return {
    text: boxes.map((box) => box.text).join(''),
    score: Math.min(...boxes.map((box) => box.score)),
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  }
}

export function sortReadingOrder(boxes: OcrBox[]): OcrBox[] {
  return [...boxes].sort((left, right) => {
    if (Math.abs(left.y - right.y) > Math.max(left.height, right.height) * 0.6) {
      return left.y - right.y
    }
    return left.x - right.x
  })
}

export function sameRow(left: OcrBox, right: OcrBox): boolean {
  const leftCenter = boxCenter(left).y
  const rightCenter = boxCenter(right).y
  return Math.abs(leftCenter - rightCenter) <= Math.max(left.height, right.height) * 0.8
}

export function scaleFromReference(size: ImageSize, referenceWidth = 1206, referenceHeight = 2622) {
  return {
    x: size.width / referenceWidth,
    y: size.height / referenceHeight,
  }
}

export function boxesFromOcrItems(
  items: Array<{ text: string; score: number; poly: Array<[number, number] | number[]> }>,
): OcrBox[] {
  return items.flatMap((item) => {
    if (!item.poly || item.poly.length === 0) {
      return []
    }
    const xs = item.poly.map((point) => point[0] ?? 0)
    const ys = item.poly.map((point) => point[1] ?? 0)
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    return [
      {
        text: item.text,
        score: item.score,
        x,
        y,
        width: Math.max(...xs) - x,
        height: Math.max(...ys) - y,
      },
    ]
  })
}
