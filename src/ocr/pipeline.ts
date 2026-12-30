import { ingredientDictionaryUrl } from './assets.ts'
import { extractDetail, findIngredientQuantityBoxes } from './extractDetail.ts'
import { extractPartySlot, partySlotBand } from './extractParty.ts'
import { loadLocalIngredientFeatures } from './featureStore.ts'
import {
  cropIngredientPixels,
  extractIngredientFeature,
  matchIngredientFeature,
  mergeIngredientDictionaries,
  planIngredientCrops,
} from './ingredientIcon.ts'
import { replaceBandBoxes } from './geometry.ts'
import { cropCanvas, discardCanvas, discardLoadedImage, loadImageFile, type LoadedImage } from './imageIo.ts'
import { recognizeImage } from './engine.ts'
import type {
  DetailExtraction,
  IngredientFeatureDictionary,
  IngredientFeatureVector,
  PartyExtraction,
  PartySlotDraft,
  ScreenKind,
} from './types.ts'

export type RecognitionOutput = {
  kind: ScreenKind
  party?: PartyExtraction
  detail?: DetailExtraction
  features: Array<IngredientFeatureVector | null>
  backend: string
  elapsedMs: number
  width: number
  height: number
}

async function loadShippedDictionary(): Promise<IngredientFeatureDictionary> {
  const response = await fetch(ingredientDictionaryUrl())
  if (!response.ok) {
    return {
      version: 1,
      feature: 'bg-diff-direction-hist-125',
      background: [255, 252, 231],
      threshold: 0.985,
      binsPerChannel: 5,
      ingredients: {},
    }
  }
  return (await response.json()) as IngredientFeatureDictionary
}

function applyIngredientCandidates(
  detail: DetailExtraction,
  pixels: { width: number; height: number; data: Uint8ClampedArray | Uint8Array },
  boxes: Parameters<typeof findIngredientQuantityBoxes>[0],
  dictionary: IngredientFeatureDictionary,
): { detail: DetailExtraction; features: Array<IngredientFeatureVector | null> } {
  const quantities = findIngredientQuantityBoxes(boxes, { width: pixels.width, height: pixels.height })
  const crops = planIngredientCrops({ width: pixels.width, height: pixels.height }, quantities)
  const features: Array<IngredientFeatureVector | null> = [null, null, null]
  const ingredients = detail.ingredients.map((slot, index) => {
    const crop = crops[index]
    if (!crop) {
      return slot
    }
    const cropped = cropIngredientPixels(pixels, crop)
    if (!cropped) {
      return slot
    }
    const feature = extractIngredientFeature(cropped, dictionary.background)
    features[index] = feature
    const match = matchIngredientFeature(feature, dictionary)
    if (!match) {
      return slot
    }
    return {
      ...slot,
      candidate: match.name,
      candidateScore: match.score,
      name: {
        raw: slot.name.raw,
        value: slot.name.value,
        status: 'needs-review' as const,
        score: match.score,
      },
    }
  }) as DetailExtraction['ingredients']

  return {
    detail: { ...detail, ingredients },
    features,
  }
}

export async function recognizeScreenshot(
  file: Blob,
  kind: ScreenKind,
  options: { backend?: 'auto' | 'wasm'; signal?: AbortSignal } = {},
): Promise<RecognitionOutput> {
  let loaded: LoadedImage | null = null
  try {
    loaded = await loadImageFile(file)
    if (kind === 'party') {
      const slots: PartySlotDraft[] = []
      let backend = 'unknown'
      let elapsedMs = 0
      for (let index = 0; index < 5; index += 1) {
        const crop = cropCanvas(loaded.canvas, partySlotBand(
          { width: loaded.canvas.width, height: loaded.canvas.height },
          index,
        ))
        try {
          const ocr = await recognizeImage(crop, options)
          backend = ocr.backend
          elapsedMs += ocr.elapsedMs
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
        elapsedMs,
        width: loaded.pixels.width,
        height: loaded.pixels.height,
      }
    }

    const ocr = await recognizeImage(loaded.canvas, options)
    const ingredientBand = cropCanvas(loaded.canvas, {
      x: 0,
      y: Math.floor(loaded.canvas.height * 0.28),
      width: loaded.canvas.width,
      height: Math.floor(loaded.canvas.height * 0.28),
    })
    let detailBoxes = ocr.boxes
    let elapsedMs = ocr.elapsedMs
    try {
      const bandOcr = await recognizeImage(ingredientBand, options)
      elapsedMs += bandOcr.elapsedMs
      const offsetY = Math.floor(loaded.canvas.height * 0.28)
      const bandBottom = offsetY + ingredientBand.height
      detailBoxes = replaceBandBoxes(
        ocr.boxes,
        bandOcr.boxes.map((box) => ({ ...box, y: box.y + offsetY })),
        offsetY,
        bandBottom,
      )
    } finally {
      discardCanvas(ingredientBand)
    }

    const extracted = extractDetail(detailBoxes, ocr.size)
    const [shipped, local] = await Promise.all([loadShippedDictionary(), loadLocalIngredientFeatures()])
    const dictionary = mergeIngredientDictionaries(shipped, local)
    const withCandidates = applyIngredientCandidates(extracted, loaded.pixels, detailBoxes, dictionary)
    return {
      kind,
      detail: withCandidates.detail,
      features: withCandidates.features,
      backend: ocr.backend,
      elapsedMs,
      width: loaded.pixels.width,
      height: loaded.pixels.height,
    }
  } finally {
    discardLoadedImage(loaded)
  }
}
