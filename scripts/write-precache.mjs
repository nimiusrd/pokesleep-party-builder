import { createHash } from 'node:crypto'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'

const distDir = resolve('dist')
const scopePath = '/pokesleep-party-builder/'
const templatePath = resolve('src/pwa/sw.template.js')

function isOcrRuntimePath(relativePath) {
  return (
    relativePath === 'ocr/paddleocr-worker.js' ||
    relativePath.startsWith('ocr/models/') ||
    relativePath.startsWith('ocr/ort/') ||
    relativePath.startsWith('assets/worker-entry-') ||
    relativePath.startsWith('assets/ort-wasm-') ||
    relativePath.startsWith('assets/ort.bundle') ||
    /^assets\/dist-[^/]+\.js$/.test(relativePath)
  )
}

function isShellPrecachePath(relativePath) {
  if (
    !relativePath ||
    relativePath === 'sw.js' ||
    relativePath === 'precache-manifest.json' ||
    relativePath.endsWith('.map') ||
    isOcrRuntimePath(relativePath)
  ) {
    return false
  }
  return true
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    // Pages の配布物には .nojekyll などの隠しファイル・ディレクトリが含まれない。
    if (entry.name.startsWith('.')) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await walk(full)))
    } else if (entry.isFile()) {
      files.push(full)
    }
  }
  return files
}

function toUrl(relativePath) {
  return `${scopePath}${relativePath.split('\\').join('/')}`
}

function hashFiles(items) {
  const hash = createHash('sha256')
  for (const item of items) {
    hash.update(item.relativePath)
    hash.update('\0')
    hash.update(item.digest)
    hash.update('\0')
  }
  return hash.digest('hex').slice(0, 12)
}

const files = await walk(distDir)
const classified = []

for (const file of files) {
  const relativePath = relative(distDir, file).split('\\').join('/')
  const info = await stat(file)
  if (!info.isFile()) {
    continue
  }
  const digest = createHash('sha256').update(await readFile(file)).digest('hex')
  classified.push({ relativePath, digest, bytes: info.size })
}

classified.sort((a, b) => a.relativePath.localeCompare(b.relativePath))

const shellFiles = classified.filter((item) => isShellPrecachePath(item.relativePath))
const ocrFiles = classified.filter((item) => isOcrRuntimePath(item.relativePath))

if (!shellFiles.some((item) => item.relativePath === 'index.html')) {
  throw new Error('index.html is missing from the shell precache list')
}

if (shellFiles.some((item) => isOcrRuntimePath(item.relativePath))) {
  throw new Error('OCR runtime assets leaked into the shell precache list')
}

const shellVersion = hashFiles(shellFiles)
const ocrVersion = hashFiles(ocrFiles)
const shellCache = `pokesleep-shell-${shellVersion}-${ocrVersion}`
const ocrCache = `pokesleep-ocr-${ocrVersion}`
const indexUrl = `${scopePath}index.html`
const ocrUrls = ocrFiles.map((item) => toUrl(item.relativePath))
const manifest = {
  version: shellVersion,
  ocrVersion,
  scope: scopePath,
  shellCache,
  ocrCache,
  indexUrl,
  // 部分辞書はバージョンに含め、初回の見切れ時にだけ取得する。
  shell: shellFiles.filter((item) => !item.relativePath.endsWith('-partial-features.json')).map((item) => toUrl(item.relativePath)),
  ocr: ocrUrls,
}

await writeFile(resolve(distDir, 'precache-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)

const shellUrls = [...manifest.shell, `${scopePath}precache-manifest.json`]

let sw = await readFile(templatePath, 'utf8')
sw = sw
  .replaceAll('__SHELL_CACHE__', shellCache)
  .replaceAll('__OCR_CACHE__', ocrCache)
  .replaceAll('__SCOPE_PATH__', scopePath)
  .replaceAll('__INDEX_URL__', indexUrl)
  .replaceAll('__SHELL_URLS__', JSON.stringify(shellUrls))
  .replaceAll('__OCR_URLS__', JSON.stringify(ocrUrls))

if (/__[A-Z0-9_]+__/.test(sw)) {
  throw new Error('Service worker template still has unreplaced placeholders')
}

await writeFile(resolve(distDir, 'sw.js'), sw)
console.log(`Wrote service worker ${shellCache} with ${shellUrls.length} shell assets`)
