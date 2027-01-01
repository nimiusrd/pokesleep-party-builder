export const PAGES_SCOPE_PATH = '/pokesleep-party-builder/'
export const SHELL_CACHE_PREFIX = 'pokesleep-shell-'
export const OCR_CACHE_PREFIX = 'pokesleep-ocr-'

const OCR_RUNTIME_PREFIXES = ['ocr/models/', 'ocr/ort/'] as const
const OCR_RUNTIME_FILES = new Set(['ocr/paddleocr-worker.js'])

export function normalizeScopePath(scopePath: string): string {
  if (!scopePath || scopePath === '/') {
    return '/'
  }

  const withLeading = scopePath.startsWith('/') ? scopePath : `/${scopePath}`
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`
}

export function relativePathFromScope(pathname: string, scopePath: string): string | null {
  const scope = normalizeScopePath(scopePath)
  if (scope === '/') {
    return pathname.replace(/^\//, '')
  }

  if (pathname === scope.slice(0, -1) || pathname === scope) {
    return ''
  }

  if (!pathname.startsWith(scope)) {
    return null
  }

  return pathname.slice(scope.length)
}

export function isPathInsideScope(pathname: string, scopePath: string): boolean {
  return relativePathFromScope(pathname, scopePath) !== null
}

export function isOcrRuntimePath(relativePath: string): boolean {
  const cleaned = relativePath.replace(/^\.\//, '').replace(/^\//, '')
  if (OCR_RUNTIME_FILES.has(cleaned)) {
    return true
  }

  if (OCR_RUNTIME_PREFIXES.some((prefix) => cleaned.startsWith(prefix))) {
    return true
  }

  return (
    cleaned.startsWith('assets/worker-entry-') ||
    cleaned.startsWith('assets/ort-wasm-') ||
    cleaned.startsWith('assets/ort.bundle') ||
    /^assets\/dist-[^/]+\.js$/.test(cleaned)
  )
}

export function cacheRequestUrl(request: string | URL | { url: string }): string {
  if (typeof request === 'string') {
    return request
  }

  if (request instanceof URL) {
    return request.href
  }

  return request.url
}

export function cacheRequestPathname(
  request: string | URL | { url: string },
  origin = 'https://nimiusrd.github.io',
): string {
  return new URL(cacheRequestUrl(request), origin).pathname
}

export function isBackupDownloadPath(relativePath: string): boolean {
  const cleaned = relativePath.replace(/^\.\//, '').replace(/^\//, '').toLowerCase()
  return cleaned.endsWith('.json') && cleaned.includes('backup')
}

export function isNeverCachePath(relativePath: string): boolean {
  const cleaned = relativePath.replace(/^\.\//, '').replace(/^\//, '').toLowerCase()
  if (!cleaned) {
    return false
  }

  return (
    cleaned.startsWith('blob:') ||
    cleaned.startsWith('data:') ||
    isBackupDownloadPath(cleaned) ||
    cleaned.endsWith('.png.jpg') ||
    cleaned.startsWith('uploads/') ||
    cleaned.startsWith('user/')
  )
}

export function shouldHandleNavigationFirst(mode: string): boolean {
  return mode === 'navigate'
}

export function isContentHashedAssetPath(relativeOrAbsolutePath: string): boolean {
  const cleaned = relativeOrAbsolutePath.split('?')[0] ?? ''
  return /(?:^|\/)assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(?:js|css|wasm|mjs)$/.test(cleaned)
}

export function canUsePreviousCacheFallback(relativeOrAbsolutePath: string): boolean {
  return isContentHashedAssetPath(relativeOrAbsolutePath)
}

export function isShellReadyFromCache(cacheHasRequiredAssets: boolean): boolean {
  return cacheHasRequiredAssets
}

export function canPrepareOcrAssets(options: {
  supported: boolean
  online: boolean
  ocrReady: boolean
  controlled: boolean
}): boolean {
  return options.supported && options.online && !options.ocrReady && options.controlled
}

export function hasPendingWorkerInstall(registration: {
  installing?: unknown
  waiting?: unknown
} | null | undefined): boolean {
  return Boolean(registration?.installing || registration?.waiting)
}

export function obsoleteAppCaches(
  cacheNames: string[],
  neededCaches: Iterable<string>,
  livingClientsReported: boolean,
  pendingInstall = false,
): string[] {
  if (!livingClientsReported || pendingInstall) {
    return []
  }

  const needed = new Set(neededCaches)
  return cacheNames.filter((name) => isAppCacheName(name) && !needed.has(name))
}

export function shouldCacheDistributedAsset(relativePath: string): boolean {
  if (isNeverCachePath(relativePath)) {
    return false
  }

  const cleaned = relativePath.replace(/^\.\//, '').replace(/^\//, '')
  if (!cleaned || cleaned.endsWith('.map')) {
    return false
  }

  return true
}

export function isShellPrecachePath(relativePath: string): boolean {
  const cleaned = relativePath.replace(/^\.\//, '').replace(/^\//, '')
  if (!cleaned || cleaned.split('/').some((part) => part.startsWith('.')) ||
      cleaned === 'sw.js' || cleaned === 'precache-manifest.json') {
    return false
  }

  if (cleaned.endsWith('.map') || cleaned.endsWith('-partial-features.json') || isOcrRuntimePath(cleaned) || isNeverCachePath(cleaned)) {
    return false
  }

  return true
}

export function shellCacheIdentity(shellVersion: string, ocrVersion: string): string {
  return `${shellVersion}-${ocrVersion}`
}

export function shellCacheName(version: string): string {
  return `${SHELL_CACHE_PREFIX}${version}`
}

export function ocrCacheName(version: string): string {
  return `${OCR_CACHE_PREFIX}${version}`
}

export function isAppCacheName(cacheName: string): boolean {
  return cacheName.startsWith(SHELL_CACHE_PREFIX) || cacheName.startsWith(OCR_CACHE_PREFIX)
}

export function serviceWorkerUrls(baseUrl: string, origin: string): { scriptUrl: string; scope: string } {
  const scope = normalizeScopePath(baseUrl)
  return {
    scriptUrl: new URL('sw.js', `${origin}${scope}`).href,
    scope,
  }
}
