import { fillMissingFields, planDetailRegions } from './detailRegions.ts'
import { suggestIngredients } from './ingredientDictionary.ts'
import { extractDetail, findIngredientQuantityBoxes, readBerryCount } from './extractDetail.ts'
import { findBerryRow } from './ingredientLayout.ts'
import { berryDictionaryUrl } from './assets.ts'
import { berryAboveCard, berryByLabel, extractBerryFeature, matchBerryFeature, parseBerryDictionary, type BerryMatch } from './berryIcon.ts'
import { readSubskillLocks } from './subskillLayout.ts'
import {
  cropIngredientPixels,
  extractIngredientFeature,
  planIngredientCrops,
} from './ingredientIcon.ts'
import { replaceBandBoxes } from './geometry.ts'
import { cropCanvas, discardCanvas, discardLoadedImage, loadImageFile, type LoadedImage } from './imageIo.ts'
import { recognizeImage } from './engine.ts'
import type { DetailExtraction, IngredientFeatureVector } from './types.ts'

export type RecognitionOutput = {
  detail: DetailExtraction
  dictionaryError: string | null
  features: Array<IngredientFeatureVector | null>
  backend: string
  elapsedMs: number
  width: number
  height: number
}

async function suggestBerry(feature: number[] | null, foundRegion: boolean, signal?: AbortSignal): Promise<BerryMatch> {
  if (!feature) return { type: null, reason: foundRegion ? 'pixels' : 'region' }
  try {
    const response = await fetch(berryDictionaryUrl(), { signal })
    if (response.ok) return matchBerryFeature(feature, parseBerryDictionary(await response.json()))
  } catch {
    signal?.throwIfAborted()
  }
  return { type: null, reason: 'dictionary' }
}

export async function recognizeScreenshot(
  file: Blob,
  options: { backend?: 'auto' | 'wasm'; signal?: AbortSignal; allowLocalFeatures?: boolean } = {},
): Promise<RecognitionOutput> {
  const started = performance.now()
  let loaded: LoadedImage | null = null
  try {
    loaded = await loadImageFile(file)
    const ocr = await recognizeImage(loaded.canvas, options)
    const full = extractDetail(ocr.boxes, ocr.size)
    let detailBoxes = ocr.boxes
    const allBoxes = [...ocr.boxes]
    const regions = planDetailRegions(ocr.boxes, ocr.size, full)
    for (const region of regions) {
      const crop = cropCanvas(loaded.canvas, region)
      try {
        const partial = await recognizeImage(crop, options)
        if (partial.boxes.length) {
          const translated = partial.boxes.map((box) => ({ ...box, x: box.x + region.x, y: box.y + region.y }))
          // 重なった別の個数をスコア順の重複除去で消さない。
          allBoxes.push(...translated)
          detailBoxes = replaceBandBoxes(detailBoxes, translated, region.y, region.y + region.height)
        }
      } catch (error) {
        if (options.signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) throw error
        // 部分読み取りが失敗しても全画面の検出を残す。
      } finally {
        discardCanvas(crop)
      }
    }
    const detail = detailBoxes === ocr.boxes
      ? full
      : fillMissingFields(full, extractDetail(allBoxes, ocr.size))
    const quantities = findIngredientQuantityBoxes(detailBoxes, ocr.size)
    const { pixels } = loaded
    const card = berryAboveCard(pixels)
    const { label, quantity } = findBerryRow(allBoxes, ocr.size, card)
    const region = card ?? (label && berryByLabel(pixels, label, quantity))
    const berryFeature = region && extractBerryFeature(pixels, region, quantity)
    detail.berryCount = readBerryCount(quantity)
    detail.subskillLocks = readSubskillLocks(detailBoxes)
    const features = planIngredientCrops(ocr.size, quantities, detailBoxes).map((crop) => {
      const region = crop && cropIngredientPixels(pixels, crop)
      if (!region) return null
      const vector = extractIngredientFeature(region)
      return vector.some(Boolean) ? vector : null
    })
    const [{ matches, error }, berry] = await Promise.all([
      suggestIngredients(features, { allowLocalFeatures: options.allowLocalFeatures }),
      suggestBerry(berryFeature, !!region, options.signal),
    ])
    detail.berry = berry
    options.signal?.throwIfAborted()
    detail.ingredients.forEach((slot, i) => {
      const match = matches[i]
      if (match) {
        slot.candidate = match.name
        slot.candidateScore = match.score
        slot.alternatives = match.alternatives
        slot.name = { ...slot.name, score: match.score, status: 'needs-review' }
      }
    })
    return {
      detail,
      features,
      dictionaryError: error,
      backend: ocr.backend,
      elapsedMs: performance.now() - started,
      width: pixels.width,
      height: pixels.height,
    }
  } finally {
    discardLoadedImage(loaded)
  }
}
