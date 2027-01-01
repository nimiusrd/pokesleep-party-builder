import { describe, expect, it } from 'vitest'
import {
  PAGES_SCOPE_PATH,
  isAppCacheName,
  isOcrRuntimePath,
  isPathInsideScope,
  isShellPrecachePath,
  ocrCacheName,
  relativePathFromScope,
  serviceWorkerUrls,
  shellCacheIdentity,
  shellCacheName,
  shouldCacheDistributedAsset,
  cacheRequestPathname,
  cacheRequestUrl,
  isBackupDownloadPath,
  isNeverCachePath,
  shouldHandleNavigationFirst,
  canUsePreviousCacheFallback,
  isContentHashedAssetPath,
  isShellReadyFromCache,
  canPrepareOcrAssets,
  hasPendingWorkerInstall,
  obsoleteAppCaches,
} from './cachePolicy.ts'

describe('cachePolicy', () => {
  it('keeps the service worker inside the GitHub Pages project path', () => {
    expect(serviceWorkerUrls(PAGES_SCOPE_PATH, 'https://nimiusrd.github.io')).toEqual({
      scriptUrl: 'https://nimiusrd.github.io/pokesleep-party-builder/sw.js',
      scope: '/pokesleep-party-builder/',
    })
    expect(isPathInsideScope('/pokesleep-party-builder/party', PAGES_SCOPE_PATH)).toBe(true)
    expect(isPathInsideScope('/other-app/', PAGES_SCOPE_PATH)).toBe(false)
    expect(isPathInsideScope('/pokesleep-party-builder-extra/', PAGES_SCOPE_PATH)).toBe(false)
    expect(relativePathFromScope('/pokesleep-party-builder/ocr/models/a.tar', PAGES_SCOPE_PATH)).toBe(
      'ocr/models/a.tar',
    )
  })

  it('precaches shell assets and leaves OCR models for later', () => {
    expect(isShellPrecachePath('index.html')).toBe(true)
    expect(isShellPrecachePath('.nojekyll')).toBe(false)
    expect(isShellPrecachePath('assets/.hidden/file.js')).toBe(false)
    expect(isShellPrecachePath('assets/index-abc.js')).toBe(true)
    expect(isShellPrecachePath('ocr/ingredient-features.json')).toBe(true)
    expect(isShellPrecachePath('ocr/ingredient-partial-features.json')).toBe(false)
    expect(isShellPrecachePath('ocr/ribbon-partial-features.json')).toBe(false)
    expect(isShellPrecachePath('ocr/models/PP-OCRv6_small_det_onnx_infer.tar')).toBe(false)
    expect(isShellPrecachePath('ocr/ort/ort-wasm-simd-threaded.wasm')).toBe(false)
    expect(isShellPrecachePath('ocr/paddleocr-worker.js')).toBe(false)
    expect(isOcrRuntimePath('ocr/models/PP-OCRv6_small_rec_onnx_infer.tar')).toBe(true)
    expect(isOcrRuntimePath('ocr/ingredient-features.json')).toBe(false)
    expect(isOcrRuntimePath('assets/dist-CUQI7IdI.js')).toBe(true)
    expect(isOcrRuntimePath('assets/worker-entry-C9UNuyOJ-EhIzhVdm.js')).toBe(true)
    expect(isOcrRuntimePath('assets/ort-wasm-simd-threaded.jsep-CLPRrI3A.wasm')).toBe(true)
    expect(isShellPrecachePath('assets/index-B8CX67nd.js')).toBe(true)
    expect(isShellPrecachePath('assets/dist-CUQI7IdI.js')).toBe(false)
  })

  it('does not treat user files or backups as cacheable distributed assets', () => {
    expect(shouldCacheDistributedAsset('backup-2026.json')).toBe(false)
    expect(shouldCacheDistributedAsset('uploads/screenshot.png')).toBe(false)
    expect(shouldCacheDistributedAsset('assets/index-abc.js')).toBe(true)
    expect(shellCacheName(shellCacheIdentity('abc', 'ocr1'))).toBe('pokesleep-shell-abc-ocr1')
    expect(shellCacheIdentity('abc', 'ocr1')).not.toBe(shellCacheIdentity('abc', 'ocr2'))
    expect(isAppCacheName(shellCacheName('abc'))).toBe(true)
    expect(isAppCacheName(ocrCacheName('def'))).toBe(true)
    expect(isAppCacheName('other-app-cache')).toBe(false)
  })

  it('reads pathnames from both string URLs and Request-like objects', () => {
    expect(cacheRequestUrl('/pokesleep-party-builder/index.html')).toBe(
      '/pokesleep-party-builder/index.html',
    )
    expect(
      cacheRequestPathname('/pokesleep-party-builder/index.html', 'https://nimiusrd.github.io'),
    ).toBe('/pokesleep-party-builder/index.html')
    expect(
      cacheRequestPathname({ url: 'https://nimiusrd.github.io/pokesleep-party-builder/index.html' }),
    ).toBe('/pokesleep-party-builder/index.html')
  })

  it('treats the backup screen as a navigable route and only skips backup JSON downloads', () => {
    expect(shouldHandleNavigationFirst('navigate')).toBe(true)
    expect(isNeverCachePath('backup')).toBe(false)
    expect(isBackupDownloadPath('backup')).toBe(false)
    expect(isNeverCachePath('pokesleep-party-builder-backup-2026-12-30.json')).toBe(true)
    expect(shouldCacheDistributedAsset('pokesleep-party-builder-backup-2026-12-30.json')).toBe(false)
  })

  it('falls back to a previous cache only for content-hashed assets', () => {
    expect(isContentHashedAssetPath('/pokesleep-party-builder/assets/index-B2kV0616.js')).toBe(true)
    expect(isContentHashedAssetPath('assets/dist-Dy_0a-w4.js')).toBe(true)
    expect(canUsePreviousCacheFallback('/pokesleep-party-builder/ocr/paddleocr-worker.js')).toBe(false)
    expect(canUsePreviousCacheFallback('/pokesleep-party-builder/ocr/models/PP-OCRv6_small_det_onnx_infer.tar')).toBe(
      false,
    )
    expect(canUsePreviousCacheFallback('/pokesleep-party-builder/index.html')).toBe(false)
  })

  it('treats previous hashed OCR chunks as OCR runtime assets that can use retained caches', () => {
    expect(isOcrRuntimePath('assets/dist-OLDHASH1.js')).toBe(true)
    expect(isOcrRuntimePath('assets/worker-entry-OLDHASH1.js')).toBe(true)
    expect(isOcrRuntimePath('assets/ort-wasm-simd-threaded.jsep-OLDHASH1.wasm')).toBe(true)
    expect(isOcrRuntimePath('assets/ort.bundle.min-OLDHASH1.js')).toBe(true)
    expect(canUsePreviousCacheFallback('assets/dist-OLDHASH1.js')).toBe(true)
    expect(isOcrRuntimePath('assets/index-OLDHASH1.js')).toBe(false)
  })

  it('does not treat service worker control as offline readiness', () => {
    expect(isShellReadyFromCache(true)).toBe(true)
    expect(isShellReadyFromCache(false)).toBe(false)
  })

  it('enables OCR preparation only after the page is controlled', () => {
    expect(
      canPrepareOcrAssets({ supported: true, online: true, ocrReady: false, controlled: false }),
    ).toBe(false)
    expect(
      canPrepareOcrAssets({ supported: true, online: true, ocrReady: false, controlled: true }),
    ).toBe(true)
  })

  it('reclaims obsolete caches only after living clients have reported', () => {
    const names = ['pokesleep-shell-old', 'pokesleep-shell-new', 'pokesleep-ocr-old', 'other']
    expect(obsoleteAppCaches(names, ['pokesleep-shell-new', 'pokesleep-ocr-new'], false)).toEqual([])
    expect(
      obsoleteAppCaches(names, ['pokesleep-shell-new', 'pokesleep-ocr-new', 'pokesleep-shell-old'], true),
    ).toEqual(['pokesleep-ocr-old'])
  })

  it('keeps installing and waiting worker caches until that install is replaced or activated', () => {
    const names = [
      'pokesleep-shell-current',
      'pokesleep-ocr-current',
      'pokesleep-shell-waiting',
      'pokesleep-ocr-waiting',
    ]
    expect(hasPendingWorkerInstall({ waiting: {} })).toBe(true)
    expect(hasPendingWorkerInstall({ installing: {} })).toBe(true)
    expect(hasPendingWorkerInstall({ installing: null, waiting: null })).toBe(false)
    expect(
      obsoleteAppCaches(names, ['pokesleep-shell-current', 'pokesleep-ocr-current'], true, true),
    ).toEqual([])
    expect(
      obsoleteAppCaches(names, ['pokesleep-shell-current', 'pokesleep-ocr-current'], true, false),
    ).toEqual(['pokesleep-shell-waiting', 'pokesleep-ocr-waiting'])
  })
})
