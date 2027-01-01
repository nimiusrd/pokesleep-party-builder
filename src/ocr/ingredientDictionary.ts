import { ingredientDictionaryUrl, ingredientPartialDictionaryUrl } from './assets.ts'
import { INGREDIENTS } from './dictionaries.ts'
import { loadLocalIngredientFeatures } from './featureStore.ts'
import {
  DEFAULT_BACKGROUND,
  INGREDIENT_FEATURE_SIZE,
  INGREDIENT_MATCH_THRESHOLD,
  canMatchPartialIngredient,
  matchIngredientFeature,
} from './ingredientIcon.ts'
import type { IngredientFeature, IngredientFeatureDictionary, IngredientPartialDictionary, IngredientSample } from './types.ts'

const format: Omit<IngredientFeatureDictionary, 'ingredients'> = {
  version: 1,
  feature: 'bg-diff-direction-hist-125',
  background: DEFAULT_BACKGROUND,
  binsPerChannel: 5,
  threshold: INGREDIENT_MATCH_THRESHOLD,
}

function validVector(value: unknown, quantized: boolean) {
  return Array.isArray(value) && value.length === INGREDIENT_FEATURE_SIZE &&
    value.every((v) => Number.isFinite(v) && v >= 0 && (quantized ? Number.isInteger(v) && v <= 255 : v <= 1)) &&
    value.some((v) => v > 0)
}

function validBands(bands: unknown, quantized: boolean) {
  return Array.isArray(bands) && bands.length === 4 &&
    bands.every((band) => band === null || validVector(band, quantized))
}

function validSample(sample: IngredientSample, quantized: boolean) {
  return ['locked', 'unlocked', 'unknown'].includes(sample?.state) && typeof sample.clipped === 'boolean' &&
    validVector(sample.vector, quantized) && validBands(sample.bands, quantized)
}

export function parseIngredientPartialDictionary(value: unknown): IngredientPartialDictionary {
  const data = value as Record<string, unknown> | null
  const samples = data?.samples as IngredientPartialDictionary | undefined
  if (data?.version !== format.version || data.feature !== format.feature || data.binsPerChannel !== format.binsPerChannel ||
      !Array.isArray(data.background) || data.background.length !== 3 ||
      data.background.some((v, i) => v !== format.background[i]) || typeof data.source !== 'string' ||
      data.bandOrder !== 'top to bottom, four equal horizontal strips' ||
      data.encoding !== 'quantizeFeature: round(255 * L2-normalized component), null for unavailable band' ||
      data.metric !== 'mean cosine over common non-null bands of matching state' || Object.keys(data).length !== 9 ||
      !samples || typeof samples !== 'object' || Array.isArray(samples) || Object.keys(samples).length !== INGREDIENTS.length) {
    throw new Error('食材の部分辞書の形式が不正です。')
  }
  for (const name of INGREDIENTS) {
    const rows = samples[name]
    if (!Array.isArray(rows) || rows.some((row) => !row || Object.keys(row).length !== 2 ||
      (row.state !== 'locked' && row.state !== 'unlocked') || !validBands(row.bands, true) || !row.bands.some(Boolean)) ||
      !['locked', 'unlocked'].every((state) => rows.some((row) => row.state === state && row.bands.every(Boolean)))) {
      throw new Error('食材の部分辞書の見本が不正です。')
    }
  }
  return samples
}

export function parseIngredientDictionary(value: unknown): IngredientFeatureDictionary {
  const data = value as Partial<IngredientFeatureDictionary> | null
  if (data?.version !== format.version || data.feature !== format.feature ||
      data.binsPerChannel !== format.binsPerChannel || data.threshold !== format.threshold ||
      !Array.isArray(data.background) || data.background.length !== 3 ||
      !format.background.every((v, i) => data.background?.[i] === v)) {
    throw new Error('食材辞書の形式が対応していません。')
  }
  const items = data.ingredients
  if (!items || typeof items !== 'object' || Array.isArray(items) || !Object.keys(items).length) {
    throw new Error('配信された食材辞書が空です。')
  }
  for (const [name, vectors] of Object.entries(items)) {
    if (!name.trim() || !Array.isArray(vectors) || !vectors.length ||
        !vectors.every((vector) => validVector(vector, true))) {
      throw new Error('食材辞書の特徴量が不正です。')
    }
  }
  const { samples } = data
  if (samples !== undefined && (!samples || typeof samples !== 'object' || Array.isArray(samples) ||
      Object.entries(samples).some(([name, rows]) => !Object.hasOwn(items, name) ||
        !Array.isArray(rows) || !rows.length || !rows.every((sample) => validSample(sample, true))))) {
    throw new Error('食材辞書の表示状態別の特徴量が不正です。')
  }
  return { ...format, ingredients: items, samples }
}

function mergeIngredientDictionaries(
  shipped: IngredientFeatureDictionary,
  local: Awaited<ReturnType<typeof loadLocalIngredientFeatures>>,
): IngredientFeatureDictionary {
  const ingredients: IngredientFeatureDictionary['ingredients'] = Object.create(null)
  const samples: Record<string, IngredientSample[]> = Object.create(null)
  for (const [name, record] of Object.entries(local)) {
    if (Array.isArray(record.vectors)) {
      ingredients[name] = record.vectors.filter((v) => validVector(v, false) || validVector(v, true)).slice(-2)
    }
    if (Array.isArray(record.samples)) {
      samples[name] = record.samples.filter((s) => validSample(s, false))
    }
  }
  for (const [name, vectors] of Object.entries(shipped.ingredients)) {
    ingredients[name] = [...(ingredients[name] ?? []), ...vectors]
  }
  for (const [name, rows] of Object.entries(shipped.samples ?? {})) {
    samples[name] = [...(samples[name] ?? []), ...rows]
  }
  return { ...shipped, ingredients, samples }
}

export async function loadShippedDictionary(retry = false) {
  const response = await fetch(ingredientDictionaryUrl(), { cache: retry ? 'reload' : 'default' })
  if (!response.ok) throw new Error(`食材辞書を取得できませんでした（HTTP ${response.status}）。`)
  return parseIngredientDictionary(await response.json())
}

async function loadPartialDictionary(retry: boolean, signal?: AbortSignal) {
  const response = await fetch(ingredientPartialDictionaryUrl(), { cache: retry ? 'reload' : 'default', signal })
  if (!response.ok) throw new Error('食材の部分辞書を取得できませんでした。')
  return parseIngredientPartialDictionary(await response.json())
}

// 再試行にも画像は不要。取得できた辞書だけでも照合を続ける。
export async function suggestIngredients(
  features: Array<IngredientFeature | null>,
  { retry = false, allowLocalFeatures = true, signal }: { retry?: boolean; allowLocalFeatures?: boolean; signal?: AbortSignal } = {},
) {
  const needsBands = features.some((feature) => feature && canMatchPartialIngredient(feature))
  const [shipped, local, partial] = await Promise.allSettled([
    loadShippedDictionary(retry),
    allowLocalFeatures ? loadLocalIngredientFeatures() : {},
    needsBands ? loadPartialDictionary(retry, signal) : undefined,
  ])
  signal?.throwIfAborted()
  const errors: string[] = []
  if (shipped.status === 'rejected') {
    const error = shipped.reason
    errors.push(error instanceof SyntaxError ? '食材辞書のJSONを解析できませんでした。'
      : error instanceof Error ? `配信辞書の読み込み失敗（${error.message}）` : '配信辞書を取得できませんでした。')
  }
  if (local.status === 'rejected') errors.push('端末に保存した食材辞書を開けませんでした。')
  if (partial.status === 'rejected') errors.push('見切れた食材の部分辞書を読み込めませんでした。')
  const dictionary = mergeIngredientDictionaries(
    shipped.status === 'fulfilled' ? shipped.value : { ...format, ingredients: {} },
    local.status === 'fulfilled' ? local.value : {},
  )
  return {
    matches: features.map((feature) => feature && matchIngredientFeature(feature, dictionary,
      partial.status === 'fulfilled' ? partial.value : undefined)),
    error: errors.join(' ') || null,
  }
}
