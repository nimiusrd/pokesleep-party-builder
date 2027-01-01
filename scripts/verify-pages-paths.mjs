import { deepStrictEqual } from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'vite'
import { buildIngredientDictionary } from './ingredient-dictionary.mjs'

const port = 4179
const origin = `http://127.0.0.1:${port}`
const base = `${origin}/pokesleep-party-builder`

function wait(ms) {
  return new Promise((resolveWait) => {
    setTimeout(resolveWait, ms)
  })
}

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`${base}/`)
      if (response.ok) {
        return
      }
    } catch {
      // The preview server may still be starting.
    }
    await wait(100)
  }
  throw new Error('Pages preview server did not start')
}

async function expectOk(path, includes) {
  const response = await fetch(`${base}${path}`)
  const body = await response.text()
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}`)
  }
  if (includes && !body.includes(includes)) {
    throw new Error(`${path} did not include ${includes}`)
  }
  return body
}

// 更新を保留した画面から初めて OCR を使う場合を検査する。
// 画面の JS と CSS だけを変えた次の配信をメモリ上で作り、公開用の dist は書き換えない。
async function verifyOcrAssetStability(precache) {
  const { output } = await build({
    logLevel: 'error',
    build: { write: false },
    plugins: [{
      name: 'simulate-ui-update',
      transform(code, id) {
        if (id.endsWith('/src/main.tsx')) return code + '\ndocument.title += " test"'
        if (id.endsWith('/src/index.css')) return code + '\nbody { --test-build: 1; }'
      },
    }],
  })

  const nextUrls = new Set(output.map((file) => precache.scope + file.fileName))
  for (const extension of ['js', 'css']) {
    const entry = precache.shell.find((url) => url.includes('/assets/index-') && url.endsWith('.' + extension))
    if (!entry || nextUrls.has(entry)) throw new Error(`Expected the app ${extension} URL to change`)
  }
  for (const url of precache.ocr) {
    if (url.startsWith(precache.scope + 'assets/') && !nextUrls.has(url)) {
      throw new Error(`UI-only update invalidated OCR asset: ${url}`)
    }
  }
}

const server = spawn(process.execPath, ['scripts/serve-pages.mjs'], {
  env: { ...process.env, PORT: String(port) },
  stdio: 'inherit',
})

try {
  await waitForServer()

  const appName = 'ポケスリパーティービルダー'
  const indexHtml = await expectOk('/', `<title>${appName}</title>`)
  if (!indexHtml.includes(`name="apple-mobile-web-app-title" content="${appName}"`)) {
    throw new Error('Apple home screen title does not match the app name')
  }
  if (!indexHtml.includes('/pokesleep-party-builder/')) {
    throw new Error('Built index.html is missing the GitHub Pages base path')
  }

  const nested = await fetch(`${base}/party`)
  const nestedHtml = await nested.text()
  if (!nestedHtml.includes('id="root"')) {
    throw new Error('Reloading /party did not return the SPA shell')
  }

  const fallbackFile = await fetch(`${base}/404.html`)
  if (!fallbackFile.ok) {
    throw new Error('404.html must be served with HTTP 200 so the service worker can precache it')
  }

  await expectOk('/ocr/placeholder-dict.txt', 'placeholder-dictionary')
  const dictionary = JSON.parse(await expectOk('/ocr/ingredient-features.json'))
  deepStrictEqual(dictionary, await buildIngredientDictionary(), 'Served OCR dictionary differs from validated source')
  for (const name of ['berry', 'ribbon', 'ingredient-partial', 'ribbon-partial']) {
    const path = `/ocr/${name}-features.json`
    deepStrictEqual(JSON.parse(await expectOk(path)), JSON.parse(await readFile(`public${path}`, 'utf8')))
  }
  await expectOk('/ocr/NOTICE.txt', 'SHA-256')
  await expectOk('/ocr/paddleocr-worker.js', 'worker-transport-request')
  await expectOk('/workers/asset-check.worker.js', 'asset-check-worker')

  const detModel = await fetch(`${base}/ocr/models/PP-OCRv6_small_det_onnx_infer.tar`)
  const recModel = await fetch(`${base}/ocr/models/PP-OCRv6_small_rec_onnx_infer.tar`)
  if (!detModel.ok || !recModel.ok) {
    throw new Error('OCR models were not served from the Pages base path')
  }

  const wasm = await fetch(`${base}/ocr/ort/ort-wasm-simd-threaded.wasm`)
  if (!wasm.ok) {
    throw new Error('OCR WASM was not served from the Pages base path')
  }

  const outside = await fetch(`${origin}/ocr/placeholder-dict.txt`)
  if (outside.ok) {
    throw new Error('Dictionary was reachable outside the Pages base path')
  }

  const outsideModel = await fetch(`${origin}/ocr/models/PP-OCRv6_small_det_onnx_infer.tar`)
  if (outsideModel.ok) {
    throw new Error('OCR model was reachable outside the Pages base path')
  }

  const builtIndex = await readFile(resolve('dist/index.html'), 'utf8')
  if (builtIndex.includes('src="/assets/') || builtIndex.includes('href="/assets/')) {
    throw new Error('Built assets used a root-absolute path instead of the Pages base path')
  }
  if (!builtIndex.includes(".register('/pokesleep-party-builder/sw.js'") || builtIndex.includes('rel="manifest"')) {
    throw new Error('Start the worker before advertising Android sharing')
  }

  const webManifest = JSON.parse(await expectOk('/manifest.webmanifest', '"scope": "./"'))
  if (webManifest.name !== appName || webManifest.short_name !== appName) {
    throw new Error('Web app manifest names do not match the app title')
  }
  if (webManifest.start_url !== './' || webManifest.scope !== './') {
    throw new Error('Web app manifest start_url or scope is not relative to the project path')
  }
  if (webManifest.share_target?.action !== './share-target' || webManifest.share_target.method !== 'POST') {
    throw new Error('Android sharing must use the in-scope share target')
  }

  const icon = await fetch(`${base}/icons/icon-192.png`)
  if (!icon.ok) {
    throw new Error('PWA icon was not served from the Pages base path')
  }

  const precache = JSON.parse(await expectOk('/precache-manifest.json', 'pokesleep-shell-'))
  if ([...precache.shell, ...precache.ocr].some((url) => url.endsWith('-partial-features.json'))) {
    throw new Error('Partial dictionaries must be loaded on demand')
  }
  for (const path of precache.shell) {
    if (!path.startsWith('/pokesleep-party-builder/') || path.split('/').some((part) => part.startsWith('.'))) {
      throw new Error(`Invalid Pages precache path: ${path}`)
    }
    const response = await fetch(origin + path, { method: 'HEAD', redirect: 'error' })
    if (!response.ok) throw new Error(`Shell asset ${path} returned ${response.status}`)
  }
  for (const name of ['berry', 'ingredient', 'ribbon']) {
    if (!precache.shell.includes(`/pokesleep-party-builder/ocr/${name}-features.json`)) {
      throw new Error(`${name} dictionary is missing from the versioned shell`)
    }
  }
  if (precache.scope !== '/pokesleep-party-builder/') {
    throw new Error('Precache manifest scope is not limited to the project path')
  }
  if (
    precache.shell.some(
      (url) =>
        url.includes('/ocr/models/') ||
        url.includes('/ocr/ort/') ||
        url.includes('/assets/worker-entry-') ||
        url.includes('/assets/ort-wasm-') ||
        url.includes('/assets/dist-'),
    )
  ) {
    throw new Error('OCR runtime assets were included in the shell precache list')
  }
  if (!precache.ocr.some((url) => url.includes('/ocr/models/'))) {
    throw new Error('OCR models were missing from the optional runtime cache list')
  }
  if (!precache.ocr.some((url) => url.includes('/assets/dist-'))) {
    throw new Error('OCR runtime bundles were missing from the optional runtime cache list')
  }
  await verifyOcrAssetStability(precache)

  const serviceWorker = await expectOk('/sw.js', "const SCOPE_PATH = '/pokesleep-party-builder/'")
  if (!serviceWorker.includes(`<title>${appName}</title>`)) {
    throw new Error('Offline fallback title does not match the app name')
  }
  if (!serviceWorker.includes('pokesleep-shell-') || serviceWorker.includes('ocr/models/') === false) {
    throw new Error('Service worker is missing cache names or OCR runtime handling')
  }

  const outsideManifest = await fetch(`${origin}/manifest.webmanifest`)
  if (outsideManifest.ok) {
    throw new Error('Manifest was reachable outside the Pages base path')
  }

  const outsideWorker = await fetch(`${origin}/sw.js`)
  if (outsideWorker.ok) {
    throw new Error('Service worker was reachable outside the Pages base path')
  }

  console.log('Pages base path, reload fallback, worker, dictionary, OCR asset stability, and PWA checks passed')
} finally {
  server.kill('SIGTERM')
}
