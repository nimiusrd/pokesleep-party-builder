import { afterEach, describe, expect, it, vi } from 'vitest'
import { inspectOfflineReadiness } from './status.ts'

type CacheStore = Map<string, Map<string, Response>>

function installCacheMock(store: CacheStore) {
  const cachesMock = {
    keys: async () => [...store.keys()],
    open: async (name: string) => {
      if (!store.has(name)) {
        store.set(name, new Map())
      }
      const entries = store.get(name)!
      return {
        match: async (request: string) => entries.get(request) ?? entries.get(new URL(request, 'http://localhost').pathname),
      }
    },
  }
  vi.stubGlobal('caches', cachesMock)
}

describe('inspectOfflineReadiness', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('reports shell readiness only when the current cache still has the required assets', async () => {
    const store: CacheStore = new Map()
    installCacheMock(store)
    vi.stubGlobal('navigator', {
      onLine: true,
      serviceWorker: { controller: {} },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            version: 'new',
            ocrVersion: 'ocr',
            scope: '/',
            shellCache: 'pokesleep-shell-new',
            ocrCache: 'pokesleep-ocr-new',
            indexUrl: '/index.html',
            shell: ['/index.html', '/assets/index-abc123.js'],
            ocr: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    )

    store.set(
      'pokesleep-shell-new',
      new Map([
        ['/index.html', new Response('ok')],
        ['http://localhost/index.html', new Response('ok')],
      ]),
    )

    const missing = await inspectOfflineReadiness()
    expect(missing.controlled).toBe(true)
    expect(missing.shellReady).toBe(false)

    store.get('pokesleep-shell-new')!.set('/assets/index-abc123.js', new Response('js'))
    store.get('pokesleep-shell-new')!.set('http://localhost/assets/index-abc123.js', new Response('js'))
    const ready = await inspectOfflineReadiness()
    expect(ready.shellReady).toBe(true)
  })
})
