import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('service worker template', () => {
  it('normalizes string cache keys before reading the pathname', async () => {
    const source = await readFile(resolve('src/pwa/sw.template.js'), 'utf8')
    expect(source).toContain('function cacheRequestUrl(request)')
    expect(source).toContain('new URL(cacheRequestUrl(request), self.location.origin).pathname')
    expect(source).not.toContain('new URL(request.url).pathname')
  })

  it('handles in-scope navigations before skipping backup downloads', async () => {
    const source = await readFile(resolve('src/pwa/sw.template.js'), 'utf8')
    const navigateAt = source.indexOf("if (request.mode === 'navigate')")
    const neverCacheAt = source.indexOf('if (isNeverCache(path))')
    expect(navigateAt).toBeGreaterThan(-1)
    expect(neverCacheAt).toBeGreaterThan(navigateAt)
    expect(source).toContain("cleaned.endsWith('.json') && cleaned.includes('backup')")
    expect(source).not.toContain("cleaned.includes('backup') ||")
  })

  it('keeps previous caches so other tabs can still read the old bundle', async () => {
    const source = await readFile(resolve('src/pwa/sw.template.js'), 'utf8')
    expect(source).toContain('async function matchFromCache(cacheName, request)')
    expect(source).toContain('if (key === cacheName || !key.startsWith(prefix))')
    expect(source).toContain("client.postMessage({ type: 'APP_UPDATED' })")
  })

  it('does not reuse previous caches for unversioned OCR URLs', async () => {
    const source = await readFile(resolve('src/pwa/sw.template.js'), 'utf8')
    expect(source).toContain('function isContentHashedAsset(request)')
    expect(source).toContain('if (!isContentHashedAsset(request))')
  })

  it('routes previous hashed OCR chunks through the OCR cache', async () => {
    const source = await readFile(resolve('src/pwa/sw.template.js'), 'utf8')
    expect(source).toContain("path.startsWith('assets/worker-entry-')")
    expect(source).toContain("path.startsWith('assets/ort-wasm-')")
    expect(source).toContain("path.startsWith('assets/ort.bundle')")
    expect(source).toContain('/^assets\\/dist-[^/]+\\.js$/.test(path)')
    const ocrRuntimeAt = source.indexOf('function isOcrRuntime(path, pathname)')
    const distChunkAt = source.indexOf('/^assets\\/dist-[^/]+\\.js$/.test(path)', ocrRuntimeAt)
    const ocrHandlerAt = source.indexOf('if (isOcrRuntime(path, url.pathname))')
    const ocrMatchAt = source.indexOf('const cached = await matchFromCache(OCR_CACHE, request)', ocrHandlerAt)
    expect(ocrRuntimeAt).toBeGreaterThan(-1)
    expect(distChunkAt).toBeGreaterThan(ocrRuntimeAt)
    expect(ocrHandlerAt).toBeGreaterThan(distChunkAt)
    expect(ocrMatchAt).toBeGreaterThan(ocrHandlerAt)
  })

  it('reclaims obsolete caches after living clients report their versions', async () => {
    const source = await readFile(resolve('src/pwa/sw.template.js'), 'utf8')
    expect(source).toContain('async function reclaimObsoleteCaches()')
    expect(source).toContain("event.data.type === 'CLIENT_CACHE'")
    expect(source).toContain('return caches.delete(key)')
  })

  it('does not reclaim caches while an installing or waiting worker exists', async () => {
    const source = await readFile(resolve('src/pwa/sw.template.js'), 'utf8')
    expect(source).toContain('function hasPendingWorkerInstall()')
    expect(source).toContain('registration.installing || registration.waiting')
    const reclaimAt = source.indexOf('async function reclaimObsoleteCaches()')
    const pendingAt = source.indexOf('if (!livingClientsReported || hasPendingWorkerInstall())', reclaimAt)
    const recheckAt = source.indexOf('if (hasPendingWorkerInstall())', reclaimAt)
    const deleteAt = source.indexOf('return caches.delete(key)', reclaimAt)
    expect(reclaimAt).toBeGreaterThan(-1)
    expect(pendingAt).toBeGreaterThan(reclaimAt)
    expect(recheckAt).toBeGreaterThan(pendingAt)
    expect(deleteAt).toBeGreaterThan(recheckAt)
  })
})
