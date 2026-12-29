import { describe, expect, it } from 'vitest'
import {
  PAGES_BASE_PATH,
  normalizeBaseUrl,
  ocrDictionaryPath,
  publicWorkerPath,
  resolvePublicAsset,
  routerBasename,
} from './assetPaths.ts'

describe('assetPaths', () => {
  it('keeps GitHub Pages assets under the repository base path', () => {
    expect(normalizeBaseUrl(PAGES_BASE_PATH)).toBe('/pokesleep-party-builder/')
    expect(routerBasename(PAGES_BASE_PATH)).toBe('/pokesleep-party-builder')
    expect(
      resolvePublicAsset('ocr/placeholder-dict.txt', PAGES_BASE_PATH, 'https://nimiusrd.github.io'),
    ).toBe('https://nimiusrd.github.io/pokesleep-party-builder/ocr/placeholder-dict.txt')
    expect(
      resolvePublicAsset('/workers/asset-check.worker.js', PAGES_BASE_PATH, 'https://nimiusrd.github.io'),
    ).toBe('https://nimiusrd.github.io/pokesleep-party-builder/workers/asset-check.worker.js')
  })

  it('resolves development assets from the site root', () => {
    expect(routerBasename('/')).toBe('/')
    expect(resolvePublicAsset('ocr/placeholder-dict.txt', '/', 'http://localhost:5173')).toBe(
      'http://localhost:5173/ocr/placeholder-dict.txt',
    )
  })

  it('exposes dictionary and worker helpers', () => {
    expect(ocrDictionaryPath()).toContain('ocr/placeholder-dict.txt')
    expect(publicWorkerPath()).toContain('workers/asset-check.worker.js')
  })
})
