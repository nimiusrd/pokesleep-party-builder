import type { PixelBuffer } from './types.ts'

export type LoadedImage = {
  bitmap: ImageBitmap
  canvas: HTMLCanvasElement
  pixels: PixelBuffer
}

export async function loadImageFile(file: Blob): Promise<LoadedImage> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('画像を展開できませんでした。')
  }
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) {
    bitmap.close()
    throw new Error('画像を展開できませんでした。')
  }
  context.drawImage(bitmap, 0, 0)
  const imageData = context.getImageData(0, 0, canvas.width, canvas.height)
  return {
    bitmap,
    canvas,
    pixels: {
      width: imageData.width,
      height: imageData.height,
      data: imageData.data,
    },
  }
}

export function cropCanvas(
  source: HTMLCanvasElement,
  region: { x: number; y: number; width: number; height: number },
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, region.width)
  canvas.height = Math.max(1, region.height)
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('画像を切り出せませんでした。')
  }
  context.drawImage(
    source,
    region.x,
    region.y,
    region.width,
    region.height,
    0,
    0,
    canvas.width,
    canvas.height,
  )
  return canvas
}

export function discardCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) {
    return
  }
  canvas.width = 0
  canvas.height = 0
}

export function discardLoadedImage(loaded: LoadedImage | null): void {
  if (!loaded) {
    return
  }
  loaded.bitmap.close()
  loaded.canvas.width = 0
  loaded.canvas.height = 0
}
