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

export function boxIou(left: OcrBox, right: OcrBox): number {
  const overlapX = Math.max(0, Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x))
  const overlapY = Math.max(0, Math.min(left.y + left.height, right.y + right.height) - Math.max(left.y, right.y))
  const intersection = overlapX * overlapY
  if (intersection === 0) {
    return 0
  }
  const union = left.width * left.height + right.width * right.height - intersection
  return union <= 0 ? 0 : intersection / union
}

export function replaceBandBoxes(
  fullBoxes: OcrBox[],
  bandBoxes: OcrBox[],
  bandTop: number,
  bandBottom: number,
): OcrBox[] {
  const kept = fullBoxes.filter((box) => {
    const centerY = boxCenter(box).y
    return centerY < bandTop || centerY >= bandBottom
  })
  return dedupeOverlappingBoxes([...kept, ...bandBoxes])
}

export function dedupeOverlappingBoxes(boxes: OcrBox[], iouThreshold = 0.5): OcrBox[] {
  const ranked = [...boxes].sort((left, right) => right.score - left.score)
  const kept: OcrBox[] = []
  for (const box of ranked) {
    if (kept.some((existing) => boxIou(existing, box) >= iouThreshold)) {
      continue
    }
    kept.push(box)
  }
  return kept
}

export function clusterBoxesBySharedY(boxes: OcrBox[], tolerance?: number): OcrBox[][] {
  if (boxes.length === 0) {
    return []
  }

  const heights = [...boxes.map((box) => box.height)].sort((left, right) => left - right)
  const medianHeight = heights[Math.floor(heights.length / 2)] ?? 24
  const sharedTolerance = tolerance ?? Math.max(16, medianHeight * 0.8)
  const sorted = [...boxes].sort((left, right) => boxCenter(left).y - boxCenter(right).y)
  const rows: OcrBox[][] = []

  for (const box of sorted) {
    const centerY = boxCenter(box).y
    const row = rows.find((candidate) => {
      const meanY =
        candidate.reduce((sum, item) => sum + boxCenter(item).y, 0) / candidate.length
      return Math.abs(centerY - meanY) <= sharedTolerance
    })
    if (row) {
      row.push(box)
    } else {
      rows.push([box])
    }
  }

  return rows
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
