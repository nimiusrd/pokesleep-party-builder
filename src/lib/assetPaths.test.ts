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
      resolvePublicAsset('ocr/ingredient-features.json', PAGES_BASE_PATH, 'https://nimiusrd.github.io'),
    ).toBe('https://nimiusrd.github.io/pokesleep-party-builder/ocr/ingredient-features.json')
    expect(
      resolvePublicAsset('/workers/asset-check.worker.js', PAGES_BASE_PATH, 'https://nimiusrd.github.io'),
    ).toBe('https://nimiusrd.github.io/pokesleep-party-builder/workers/asset-check.worker.js')
  })

  it('resolves development assets from the site root', () => {
    expect(routerBasename('/')).toBe('/')
    expect(resolvePublicAsset('ocr/ingredient-features.json', '/', 'http://localhost:5173')).toBe(
      'http://localhost:5173/ocr/ingredient-features.json',
    )
  })

  it('exposes dictionary and worker helpers', () => {
    expect(ocrDictionaryPath()).toContain('ocr/ingredient-features.json')
    expect(publicWorkerPath()).toContain('workers/asset-check.worker.js')
  })
})
