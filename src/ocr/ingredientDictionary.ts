import { ingredientDictionaryUrl } from './assets.ts'
import { loadLocalIngredientFeatures } from './featureStore.ts'
import {
  DEFAULT_BACKGROUND,
  INGREDIENT_FEATURE_SIZE,
  INGREDIENT_MATCH_THRESHOLD,
  matchIngredientFeature,
  mergeIngredientDictionaries,
} from './ingredientIcon.ts'
import type { IngredientFeatureDictionary, IngredientFeatureVector } from './types.ts'

const format: Omit<IngredientFeatureDictionary, 'ingredients'> = {
  version: 1,
  feature: 'bg-diff-direction-hist-125',
  background: DEFAULT_BACKGROUND,
  binsPerChannel: 5,
  threshold: INGREDIENT_MATCH_THRESHOLD,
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
        !vectors.every((vector) => Array.isArray(vector) && vector.length === INGREDIENT_FEATURE_SIZE &&
          vector.every((v) => Number.isInteger(v) && v >= 0 && v <= 255) && vector.some((v) => v > 0))) {
      throw new Error('食材辞書の特徴量が不正です。')
    }
  }
  return { ...format, ingredients: items }
}

export async function loadShippedDictionary(retry = false) {
  const response = await fetch(ingredientDictionaryUrl(), { cache: retry ? 'reload' : 'default' })
  if (!response.ok) throw new Error(`食材辞書を取得できませんでした（HTTP ${response.status}）。`)
  return parseIngredientDictionary(await response.json())
}

// 再試行にも画像は不要。取得できた辞書だけでも照合を続ける。
export async function suggestIngredients(
  features: Array<IngredientFeatureVector | null>,
  { retry = false, allowLocalFeatures = true }: { retry?: boolean; allowLocalFeatures?: boolean } = {},
) {
  const [shipped, local] = await Promise.allSettled([
    loadShippedDictionary(retry),
    allowLocalFeatures ? loadLocalIngredientFeatures() : {},
  ])
  const errors: string[] = []
  if (shipped.status === 'rejected') {
    const error = shipped.reason
    errors.push(error instanceof SyntaxError ? '食材辞書のJSONを解析できませんでした。'
      : error instanceof Error ? `配信辞書の読み込み失敗（${error.message}）` : '配信辞書を取得できませんでした。')
  }
  if (local.status === 'rejected') errors.push('端末に保存した食材辞書を開けませんでした。')
  const dictionary = mergeIngredientDictionaries(
    shipped.status === 'fulfilled' ? shipped.value : { ...format, ingredients: {} },
    local.status === 'fulfilled' ? local.value : {},
  )
  return {
    matches: features.map((feature) => feature && matchIngredientFeature(feature, dictionary)),
    error: errors.join(' ') || null,
  }
}
