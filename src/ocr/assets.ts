import { resolvePublicAsset } from '../lib/assetPaths.ts'

export const OCR_LANG = 'japan'
export const OCR_VERSION = 'PP-OCRv6'
export const OCR_DET_MODEL = 'PP-OCRv6_small_det'
export const OCR_REC_MODEL = 'PP-OCRv6_small_rec'
export const OCR_SDK_VERSION = '0.4.2'
export const OCR_RUNTIME_VERSION = '1.22.0'

export function ocrModelUrl(fileName: string): string {
  return resolvePublicAsset(`ocr/models/${fileName}`)
}

export function ocrOrtWasmPath(): string {
  return resolvePublicAsset('ocr/ort/')
}

export function ocrWorkerUrl(): string {
  return resolvePublicAsset('ocr/paddleocr-worker.js')
}

export function ingredientDictionaryUrl(): string {
  return resolvePublicAsset('ocr/ingredient-features.json')
}

export function ingredientPartialDictionaryUrl(): string {
  return resolvePublicAsset('ocr/ingredient-partial-features.json')
}

export function berryDictionaryUrl(): string {
  return resolvePublicAsset('ocr/berry-features.json')
}

export function ribbonDictionaryUrl(): string {
  return resolvePublicAsset('ocr/ribbon-features.json')
}

export function ribbonPartialDictionaryUrl(): string {
  return resolvePublicAsset('ocr/ribbon-partial-features.json')
}

export function ocrNoticeUrl(): string {
  return resolvePublicAsset('ocr/NOTICE.txt')
}

export const OCR_MODEL_FILES = {
  det: 'PP-OCRv6_small_det_onnx_infer.tar',
  rec: 'PP-OCRv6_small_rec_onnx_infer.tar',
} as const
