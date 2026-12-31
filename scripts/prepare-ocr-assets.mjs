import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { buildIngredientDictionary } from './ingredient-dictionary.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(await readFile(resolve(root, 'ocr-assets.manifest.json'), 'utf8'))

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

async function fileExists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function download(url, destination) {
  const response = await fetch(url)
  if (!response.ok || !response.body) {
    throw new Error(`モデルを取得できませんでした (${response.status}): ${url}`)
  }
  await mkdir(dirname(destination), { recursive: true })
  await pipeline(response.body, createWriteStream(destination))
}

async function ensureModel(model) {
  const destination = resolve(root, 'public', manifest.publicPaths.modelsDir, model.file)
  if (await fileExists(destination)) {
    const current = await readFile(destination)
    if (current.byteLength === model.bytes && sha256(current) === model.sha256) {
      return destination
    }
  }

  await download(model.url, destination)
  const downloaded = await readFile(destination)
  if (downloaded.byteLength !== model.bytes) {
    throw new Error(`${model.file} のサイズが固定値と一致しません`)
  }
  const digest = sha256(downloaded)
  if (digest !== model.sha256) {
    throw new Error(`${model.file} の SHA-256 が固定値と一致しません`)
  }
  return destination
}

async function copyOrtRuntime() {
  const sourceDir = resolve(root, 'node_modules/onnxruntime-web/dist')
  const destinationDir = resolve(root, 'public', manifest.publicPaths.ortDir)
  await mkdir(destinationDir, { recursive: true })
  const files = [
    'ort-wasm-simd-threaded.wasm',
    'ort-wasm-simd-threaded.mjs',
    'ort-wasm-simd-threaded.jsep.wasm',
    'ort-wasm-simd-threaded.jsep.mjs',
  ]
  for (const file of files) {
    await copyFile(resolve(sourceDir, file), resolve(destinationDir, file))
  }
}

async function copyWorker() {
  const source = resolve(
    root,
    'node_modules/@paddleocr/paddleocr-js/dist/assets/worker-entry-C9UNuyOJ.js',
  )
  const destination = resolve(root, 'public', manifest.publicPaths.worker)
  await mkdir(dirname(destination), { recursive: true })
  await copyFile(source, destination)
}

async function writeNotice() {
  const notice = `端末内OCRで使う第三者資産

このディレクトリのモデル、Worker、WASM は取り込み時に同一オリジンから読み込みます。
入力画像と読み取り結果は送信しません。

SDK
- 名前: ${manifest.sdk.name}
- 版: ${manifest.sdk.version}
- ライセンス: ${manifest.sdk.license}

推論ランタイム
- 名前: ${manifest.runtime.name}
- 版: ${manifest.runtime.version}
- ライセンス: ${manifest.runtime.license}

画像処理ライブラリ
- 名前: ${manifest.opencv.name}
- 版: ${manifest.opencv.version}
- ライセンス: ${manifest.opencv.license}

検出・認識モデル
${manifest.models
  .map(
    (model) => `- ${model.name}
  ファイル: ${model.file}
  取得元: ${model.url}
  サイズ: ${model.bytes} バイト
  SHA-256: ${model.sha256}
  ライセンス: ${model.license}
  再配布: Apache License 2.0 の条件で、出典とライセンス文を保持して再配布します。`,
  )
  .join('\n')}

Apache License 2.0 の本文は https://www.apache.org/licenses/LICENSE-2.0 を参照してください。
MIT License の本文は各パッケージの配布物に含まれます。

食材候補辞書
- ファイル: ingredient-features.json
- 原本: pokesleep-party-builder の src/data/ingredient-features.json（配信用に形式変換）
- 再配布時はリポジトリの MIT License の著作権表示と許諾文を保持してください。
- 内容: 背景色との差の方向を集計した125次元ヒストグラムのみ
- ゲーム画像、縮小画像、画素座標は含めません。

${await readFile(resolve(root, 'LICENSE'), 'utf8')}
`
  await mkdir(resolve(root, 'public/ocr'), { recursive: true })
  await writeFile(resolve(root, 'public', manifest.publicPaths.notice), notice)
}

async function writeIngredientDictionary() {
  const destination = resolve(root, 'public', manifest.publicPaths.ingredientDictionary)
  const dictionary = await buildIngredientDictionary()
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(destination, `${JSON.stringify(dictionary)}\n`)
}

for (const model of manifest.models) {
  await ensureModel(model)
}
await copyOrtRuntime()
await copyWorker()
await writeNotice()
await writeIngredientDictionary()
console.log('OCR assets are ready under public/ocr')
