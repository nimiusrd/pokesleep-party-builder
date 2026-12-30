export const PAGES_BASE_PATH = '/pokesleep-party-builder/'

export function normalizeBaseUrl(baseUrl: string): string {
  if (!baseUrl || baseUrl === '/') {
    return '/'
  }

  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
}

export function routerBasename(baseUrl: string = import.meta.env.BASE_URL): string {
  const normalized = normalizeBaseUrl(baseUrl)
  return normalized === '/' ? '/' : normalized.slice(0, -1)
}

export function resolvePublicAsset(
  relativePath: string,
  baseUrl: string = import.meta.env.BASE_URL,
  origin: string = typeof window === 'undefined' ? 'http://localhost' : window.location.origin,
): string {
  const cleaned = relativePath.replace(/^\.\//, '').replace(/^\//, '')
  return new URL(cleaned, `${origin}${normalizeBaseUrl(baseUrl)}`).href
}

export function ocrDictionaryPath(): string {
  return resolvePublicAsset('ocr/ingredient-features.json')
}

export function publicWorkerPath(): string {
  return resolvePublicAsset('workers/asset-check.worker.js')
}
