import { fillMissingFields, planDetailRegions } from './detailRegions.ts'
import { suggestIngredients } from './ingredientDictionary.ts'
import { extractDetail, findIngredientQuantityBoxes, readBerryCount } from './extractDetail.ts'
import { findBerryRow } from './ingredientLayout.ts'
import { berryDictionaryUrl, ribbonDictionaryUrl, ribbonPartialDictionaryUrl } from './assets.ts'
import { berryAboveCard, berryByLabel, extractBerryFeature, matchBerryFeature, parseBerryDictionary, type BerryMatch } from './berryIcon.ts'
import {
  matchPartialRibbonFeature, matchRibbonFeature, parseRibbonDictionary, parseRibbonPartialDictionary,
  readRibbonFeature, type RibbonMatch,
} from './ribbonIcon.ts'
import {
  readIngredientSlot,
  planIngredientCrops,
} from './ingredientIcon.ts'
import { replaceBandBoxes } from './geometry.ts'
import { cropCanvas, discardCanvas, loadImageFile } from './imageIo.ts'
import { recognizeImage } from './engine.ts'
import type { DetailExtraction, IngredientFeature } from './types.ts'

export type RecognitionOutput = {
  detail: DetailExtraction
  dictionaryError: string | null
  features: Array<IngredientFeature | null>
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

async function suggestRibbon(feature: ReturnType<typeof readRibbonFeature>, signal?: AbortSignal): Promise<RibbonMatch> {
  if (feature === null || typeof feature === 'string') return { bonus: null, reason: feature ?? 'pixels' }
  try {
    const response = await fetch(Array.isArray(feature) ? ribbonDictionaryUrl() : ribbonPartialDictionaryUrl(), { signal })
    if (response.ok) {
      const dictionary = await response.json()
      return Array.isArray(feature)
        ? matchRibbonFeature(feature, parseRibbonDictionary(dictionary))
        : matchPartialRibbonFeature(feature, parseRibbonPartialDictionary(dictionary))
    }
  } catch {
    signal?.throwIfAborted()
  }
  return { bonus: null, reason: 'dictionary' }
}

type RecognitionOptions = { backend?: 'auto' | 'wasm'; signal?: AbortSignal; allowLocalFeatures?: boolean }

async function readScreenshot(file: Blob, options: RecognitionOptions) {
  const { canvas, readPixels } = await loadImageFile(file, options.signal)
  try {
    const ocr = await recognizeImage(canvas, options)
    // 全画面の推論が終わってから、アイコン・鍵の判定に使う原寸画素を確保する。
    const pixels = readPixels()
    const full = extractDetail(ocr.boxes, ocr.size, pixels)
    let detailBoxes = ocr.boxes
    const allBoxes = [...ocr.boxes]
    const regions = planDetailRegions(ocr.boxes, ocr.size, full)
    for (const region of regions) {
      const crop = cropCanvas(canvas, region)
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
      : fillMissingFields(full, extractDetail(allBoxes, ocr.size, pixels))
    const quantities = findIngredientQuantityBoxes(detailBoxes, ocr.size)
    const card = berryAboveCard(pixels)
    const { label, quantity } = findBerryRow(allBoxes, ocr.size, card)
    const region = card ?? (label && berryByLabel(pixels, label, quantity))
    const berryFeature = region && extractBerryFeature(pixels, region, quantity)
    const ribbonFeature = readRibbonFeature(allBoxes, pixels)
    detail.berryCount = readBerryCount(quantity)
    const level = detail.level.status === 'ok' ? detail.level.value : null
    const crops = planIngredientCrops(ocr.size, quantities, allBoxes, level)
    const features = crops.map((crop, i) => {
      detail.ingredients[i].state = crop?.state ?? 'unknown'
      if (!crop) return null
      const { clipped, feature } = readIngredientSlot(pixels, crop)
      detail.ingredients[i].clipped = clipped
      return feature
    })
    return {
      detail, features, berryFeature, ribbonFeature, foundRegion: !!region,
      backend: ocr.backend, width: pixels.width, height: pixels.height,
    } as const
  } finally {
    discardCanvas(canvas)
  }
}

export async function recognizeScreenshot(
  file: Blob,
  options: RecognitionOptions = {},
): Promise<RecognitionOutput> {
  const started = performance.now()
  const { detail, features, berryFeature, ribbonFeature, foundRegion, backend, width, height } = await readScreenshot(file, options)
  const [{ matches, error }, berry, ribbon] = await Promise.all([
    suggestIngredients(features, { allowLocalFeatures: options.allowLocalFeatures, signal: options.signal }),
    suggestBerry(berryFeature, foundRegion, options.signal),
    suggestRibbon(ribbonFeature, options.signal),
  ])
  detail.berry = berry
  detail.ribbon = ribbon
  options.signal?.throwIfAborted()
  detail.ingredients.forEach((slot, i) => {
    const match = matches[i]
    if (match) {
      slot.image = match
      const first = match.candidates[0]
      if (first) slot.name = { ...slot.name, score: first.score, status: 'needs-review' }
    }
  })
  return {
    detail,
    features,
    dictionaryError: error,
    backend,
    elapsedMs: performance.now() - started,
    width,
    height,
  }
}
