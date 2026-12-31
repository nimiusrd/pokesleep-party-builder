import { fillMissingFields, planDetailRegions } from './detailRegions.ts'
import { suggestIngredients } from './ingredientDictionary.ts'
import { extractDetail, findIngredientQuantityBoxes } from './extractDetail.ts'
import { extractPartySlot, partySlotBand } from './extractParty.ts'
import {
  cropIngredientPixels,
  extractIngredientFeature,
  planIngredientCrops,
} from './ingredientIcon.ts'
import { replaceBandBoxes } from './geometry.ts'
import { cropCanvas, discardCanvas, discardLoadedImage, loadImageFile, type LoadedImage } from './imageIo.ts'
import { recognizeImage } from './engine.ts'
import type {
  DetailExtraction,
  IngredientFeatureVector,
  PartyExtraction,
  PartySlotDraft,
  ScreenKind,
} from './types.ts'

export type RecognitionOutput = {
  kind: ScreenKind
  party?: PartyExtraction
  detail?: DetailExtraction
  dictionaryError?: string | null
  features: Array<IngredientFeatureVector | null>
  backend: string
  elapsedMs: number
  width: number
  height: number
}

export async function recognizeScreenshot(
  file: Blob,
  kind: ScreenKind,
  options: { backend?: 'auto' | 'wasm'; signal?: AbortSignal } = {},
): Promise<RecognitionOutput> {
  const started = performance.now()
  let loaded: LoadedImage | null = null
  try {
    loaded = await loadImageFile(file)
    if (kind === 'party') {
      const slots: PartySlotDraft[] = []
      let backend = 'unknown'
      for (let index = 0; index < 5; index += 1) {
        const crop = cropCanvas(loaded.canvas, partySlotBand(
          { width: loaded.canvas.width, height: loaded.canvas.height },
          index,
        ))
        try {
          const ocr = await recognizeImage(crop, options)
          backend = ocr.backend
          slots.push(extractPartySlot(index, ocr.boxes))
        } finally {
          discardCanvas(crop)
        }
      }
      return {
        kind,
        party: {
          kind: 'party',
          slots: slots as PartyExtraction['slots'],
        },
        features: [],
        backend,
        elapsedMs: performance.now() - started,
        width: loaded.pixels.width,
        height: loaded.pixels.height,
      }
    }

    const ocr = await recognizeImage(loaded.canvas, options)
    const full = extractDetail(ocr.boxes, ocr.size)
    let detailBoxes = ocr.boxes
    const regions = planDetailRegions(ocr.boxes, ocr.size, full)
    for (const region of regions) {
      const crop = cropCanvas(loaded.canvas, region)
      try {
        const partial = await recognizeImage(crop, options)
        if (partial.boxes.length) {
          const translated = partial.boxes.map((box) => ({ ...box, x: box.x + region.x, y: box.y + region.y }))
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
      : fillMissingFields(full, extractDetail(detailBoxes, ocr.size))
    const quantities = findIngredientQuantityBoxes(detailBoxes, ocr.size)
    const { pixels } = loaded
    const features = planIngredientCrops(ocr.size, quantities, detailBoxes).map((crop) => {
      const region = crop && cropIngredientPixels(pixels, crop)
      if (!region) return null
      const vector = extractIngredientFeature(region)
      return vector.some(Boolean) ? vector : null
    })
    const { matches, error } = await suggestIngredients(features)
    options.signal?.throwIfAborted()
    detail.ingredients.forEach((slot, i) => {
      const match = matches[i]
      if (match) {
        slot.candidate = match.name
        slot.candidateScore = match.score
        slot.name = { ...slot.name, score: match.score, status: 'needs-review' }
      }
    })
    return {
      kind,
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
