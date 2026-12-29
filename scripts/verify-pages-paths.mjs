import { spawn } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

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

const server = spawn(process.execPath, ['scripts/serve-pages.mjs'], {
  env: { ...process.env, PORT: String(port) },
  stdio: 'inherit',
})

try {
  await waitForServer()

  const indexHtml = await expectOk('/', 'パーティビルダー')
  if (!indexHtml.includes('/pokesleep-party-builder/')) {
    throw new Error('Built index.html is missing the GitHub Pages base path')
  }

  const nested = await fetch(`${base}/party`)
  const nestedHtml = await nested.text()
  if (!nestedHtml.includes('id="root"')) {
    throw new Error('Reloading /party did not return the SPA shell')
  }

  await expectOk('/ocr/placeholder-dict.txt', 'placeholder-dictionary')
  await expectOk('/workers/asset-check.worker.js', 'asset-check-worker')

  const assets = await readdir(resolve('dist/assets'))
  const bundledWorker = assets.find((name) => name.includes('asset-check.worker'))
  if (!bundledWorker) {
    throw new Error('Bundled worker asset was not emitted')
  }
  await expectOk(`/assets/${bundledWorker}`, 'bundled-asset-check-worker')

  const outside = await fetch(`${origin}/ocr/placeholder-dict.txt`)
  if (outside.ok) {
    throw new Error('Dictionary was reachable outside the Pages base path')
  }

  const builtIndex = await readFile(resolve('dist/index.html'), 'utf8')
  if (builtIndex.includes('src="/assets/') || builtIndex.includes('href="/assets/')) {
    throw new Error('Built assets used a root-absolute path instead of the Pages base path')
  }

  console.log('Pages base path, reload fallback, worker, and dictionary checks passed')
} finally {
  server.kill('SIGTERM')
}
