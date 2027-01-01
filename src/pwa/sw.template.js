/* Generated at build time. Do not edit dist/sw.js by hand. */
const SHELL_CACHE = '__SHELL_CACHE__'
const OCR_CACHE = '__OCR_CACHE__'
const SCOPE_PATH = '__SCOPE_PATH__'
const INDEX_URL = '__INDEX_URL__'
const SHELL_URLS = __SHELL_URLS__
const OCR_URLS = __OCR_URLS__

const OFFLINE_HTML = `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ポケスリパーティービルダー</title>
  </head>
  <body>
    <p>オフラインで開く準備がまだです。一度オンラインで開いてから、ホーム画面や再起動を試してください。</p>
    <p>手持ちと編成は、準備ができたあと同じ端末のブラウザ内に残ります。大事なデータはバックアップ画面から JSON で書き出してください。</p>
  </body>
</html>`

function scopePrefix() {
  return SCOPE_PATH.endsWith('/') ? SCOPE_PATH : `${SCOPE_PATH}/`
}

function isInsideScope(url) {
  if (url.origin !== self.location.origin) {
    return false
  }
  const scope = scopePrefix()
  return url.pathname === scope.slice(0, -1) || url.pathname.startsWith(scope)
}

function relativePath(url) {
  const scope = scopePrefix()
  if (url.pathname === scope.slice(0, -1) || url.pathname === scope) {
    return ''
  }
  return url.pathname.startsWith(scope) ? url.pathname.slice(scope.length) : null
}

function isOcrRuntime(path, pathname) {
  return (
    OCR_URLS.includes(pathname) ||
    path === 'ocr/paddleocr-worker.js' ||
    path.startsWith('ocr/models/') ||
    path.startsWith('ocr/ort/') ||
    path.startsWith('assets/worker-entry-') ||
    path.startsWith('assets/ort-wasm-') ||
    path.startsWith('assets/ort.bundle') ||
    /^assets\/dist-[^/]+\.js$/.test(path)
  )
}

function cacheRequestUrl(request) {
  if (typeof request === 'string') {
    return request
  }
  if (request && typeof request.url === 'string') {
    return request.url
  }
  return String(request)
}

function isContentHashedAsset(request) {
  const pathname = new URL(cacheRequestUrl(request), self.location.origin).pathname
  return /\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(?:js|css|wasm|mjs)$/.test(pathname)
}

function isNeverCache(path) {
  const cleaned = path.toLowerCase()
  return (
    (cleaned.endsWith('.json') && cleaned.includes('backup')) ||
    cleaned.startsWith('uploads/') ||
    cleaned.startsWith('user/')
  )
}

async function precacheShell() {
  const cache = await caches.open(SHELL_CACHE)
  await Promise.all(
    SHELL_URLS.map(async (url) => {
      const response = await fetch(url, { cache: 'reload' })
      if (!response.ok) {
        throw new Error(`shell precache failed: ${url}`)
      }
      await cache.put(url, response)
    }),
  )
}

// 初回はページからの通知で保存する。複数のタブからの要求はまとめ、失敗後も再試行できる。
let preparingShell
function prepareMissingShell() {
  if (!preparingShell) {
    preparingShell = precacheShell().finally(() => { preparingShell = undefined })
  }
  return preparingShell
}

async function matchInCache(cacheName, request) {
  const cache = await caches.open(cacheName)
  const direct = await cache.match(request, { ignoreSearch: true })
  if (direct) {
    return direct
  }
  return cache.match(new URL(cacheRequestUrl(request), self.location.origin).pathname, {
    ignoreSearch: true,
  })
}

async function matchFromCache(cacheName, request) {
  const current = await matchInCache(cacheName, request)
  if (current) {
    return current
  }

  if (!isContentHashedAsset(request)) {
    return undefined
  }

  const prefix = cacheName.startsWith('pokesleep-ocr-') ? 'pokesleep-ocr-' : 'pokesleep-shell-'
  const keys = await caches.keys()
  for (const key of keys) {
    if (key === cacheName || !key.startsWith(prefix)) {
      continue
    }
    const previous = await matchInCache(key, request)
    if (previous) {
      return previous
    }
  }
  return undefined
}

async function putIfOk(cacheName, request, response) {
  if (!response || !response.ok) {
    return
  }
  try {
    const cache = await caches.open(cacheName)
    await cache.put(request, response.clone())
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) {
      throw error
    }
  }
}

const clientCaches = new Map()

// 共有のたびに別のキーを発行し、起動した追加画面にだけ一度渡す。
// 画像はキャッシュや IndexedDB に書かず、画面が開かなかった場合も破棄する。
const sharedScreenshots = new Map()

async function receiveScreenshot(request) {
  const target = new URL(`${scopePrefix()}roster/add`, self.location.origin)
  target.hash = 'share=invalid'
  try {
    const form = await request.formData()
    const files = form.getAll('screenshot')
    const file = files[0]
    if (files.length === 1 && file instanceof File && file.size > 0 &&
        (file.type === 'image/png' || file.type === 'image/jpeg')) {
      const id = crypto.randomUUID()
      target.hash = `share=${id}`
      const consumed = new Promise((resolve) => {
        const release = () => {
          clearTimeout(timer)
          sharedScreenshots.delete(id)
          resolve()
        }
        const timer = setTimeout(release, 60000)
        sharedScreenshots.set(id, { file, release })
      })
      return { target, consumed }
    }
  } catch {
    // 解析できない POST もネットワークへ転送せず、追加画面で選び直せるようにする。
  }
  return { target }
}

async function notifyClientsOfUpdate() {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const client of clients) {
    client.postMessage({ type: 'APP_UPDATED' })
  }
}

function hasPendingWorkerInstall() {
  const registration = self.registration
  return Boolean(registration && (registration.installing || registration.waiting))
}

async function reclaimObsoleteCaches() {
  const living = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const livingIds = new Set(living.map((client) => client.id))
  for (const id of [...clientCaches.keys()]) {
    if (!livingIds.has(id)) {
      clientCaches.delete(id)
    }
  }

  const livingClientsReported = living.every((client) => clientCaches.has(client.id))
  if (!livingClientsReported || hasPendingWorkerInstall()) {
    return
  }

  const needed = new Set([SHELL_CACHE, OCR_CACHE])
  for (const info of clientCaches.values()) {
    if (info.shellCache) {
      needed.add(info.shellCache)
    }
    if (info.ocrCache) {
      needed.add(info.ocrCache)
    }
  }

  const keys = await caches.keys()
  if (hasPendingWorkerInstall()) {
    return
  }
  await Promise.all(
    keys.map((key) => {
      if ((key.startsWith('pokesleep-shell-') || key.startsWith('pokesleep-ocr-')) && !needed.has(key)) {
        return caches.delete(key)
      }
      return undefined
    }),
  )
}

self.addEventListener('install', (event) => {
  // 初回は共有の受付を優先する。更新時は新しい画面一式が揃うまで旧版の受付を止めない。
  if (self.registration.active) event.waitUntil(precacheShell())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim()
      await notifyClientsOfUpdate()
      await reclaimObsoleteCaches()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'CHECK_SHARE_TARGET') {
    event.ports[0]?.postMessage(new URL(`${scopePrefix()}share-target`, self.location.origin).href)
    return
  }
  if (event.data?.type === 'PREPARE_SHELL') {
    event.waitUntil(prepareMissingShell().then(
      () => event.source?.postMessage({ type: 'SHELL_READY' }),
      () => event.source?.postMessage({ type: 'SHELL_UNAVAILABLE' }),
    ))
    return
  }
  if (event.data?.type === 'TAKE_SCREENSHOT' && event.ports[0]) {
    const url = event.source?.url && new URL(event.source.url)
    const share = url && isInsideScope(url) && relativePath(url) === 'roster/add'
      ? sharedScreenshots.get(event.data.id) : undefined
    share?.release()
    event.ports[0].postMessage(share?.file ?? null)
    return
  }
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
  if (event.data && event.data.type === 'CLIENT_CACHE' && event.source && event.source.id) {
    clientCaches.set(event.source.id, {
      shellCache: event.data.shellCache,
      ocrCache: event.data.ocrCache,
    })
    event.waitUntil(reclaimObsoleteCaches())
  }
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (!isInsideScope(url)) {
    return
  }

  const path = relativePath(url) ?? ''
  // 共有は解析失敗時も必ず端末内で応答し、通常のナビゲーションへ渡さない。
  if (request.method === 'POST' && (path === 'share-target' || path === 'share-target/')) {
    const share = receiveScreenshot(request)
    event.respondWith(share.then(({ target }) => Response.redirect(target.href, 303)))
    event.waitUntil(share.then(({ consumed }) => consumed))
    return
  }
  if (request.method !== 'GET' || url.protocol === 'blob:' || url.protocol === 'data:') {
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const cached = await matchFromCache(SHELL_CACHE, INDEX_URL)
          if (cached) {
            return cached
          }
          const response = await fetch(INDEX_URL)
          await putIfOk(SHELL_CACHE, INDEX_URL, response)
          return response
        } catch {
          try {
            return await fetch(INDEX_URL)
          } catch {
            return new Response(OFFLINE_HTML, {
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            })
          }
        }
      })(),
    )
    return
  }

  if (isNeverCache(path)) {
    return
  }

  if (isOcrRuntime(path, url.pathname)) {
    event.respondWith(
      (async () => {
        const cached = await matchFromCache(OCR_CACHE, request)
        if (cached) {
          return cached
        }
        const response = await fetch(request)
        await putIfOk(OCR_CACHE, request, response)
        return response
      })(),
    )
    return
  }

  event.respondWith(
    (async () => {
      const partial = path === 'ocr/ingredient-partial-features.json' || path === 'ocr/ribbon-partial-features.json'
      const reloadDictionary = (partial || path === 'ocr/ingredient-features.json') && request.cache === 'reload'
      const cached = !reloadDictionary && await matchFromCache(SHELL_CACHE, request)
      if (cached) {
        return cached
      }
      const response = await fetch(request)
      if (partial || SHELL_URLS.includes(url.pathname) || SHELL_URLS.includes(request.url)) {
        await putIfOk(SHELL_CACHE, request, response)
      }
      return response
    })(),
  )
})
