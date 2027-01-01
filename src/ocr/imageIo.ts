import type { PixelBuffer } from './types.ts'

type Region = { x: number; y: number; width: number; height: number }

function drawToCanvas(source: ImageBitmap | HTMLCanvasElement, region?: Region) {
  const canvas = document.createElement('canvas')
  try {
    canvas.width = region ? Math.max(1, region.width) : source.width
    canvas.height = region ? Math.max(1, region.height) : source.height
    const context = canvas.getContext('2d', { willReadFrequently: !region })
    if (!context) {
      throw new Error(region ? '画像を切り出せませんでした。' : '画像を展開できませんでした。')
    }
    if (region) {
      const { x, y, width, height } = region
      context.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height)
    } else {
      context.drawImage(source, 0, 0)
    }
    return context
  } catch (error) {
    discardCanvas(canvas)
    throw error
  }
}

export async function loadImageFile(file: Blob, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const bitmap = await createImageBitmap(file)
  try {
    signal?.throwIfAborted()
    const context = drawToCanvas(bitmap)
    const { canvas } = context
    return {
      canvas,
      readPixels: (): PixelBuffer => context.getImageData(0, 0, canvas.width, canvas.height),
    }
  } finally {
    bitmap.close()
  }
}

export function cropCanvas(source: HTMLCanvasElement, region: Region): HTMLCanvasElement {
  return drawToCanvas(source, region).canvas
}

export function discardCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0
  canvas.height = 0
}
