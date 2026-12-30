import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('write-precache', () => {
  it('includes OCR metadata in the shell cache identity', async () => {
    const source = await readFile(resolve('scripts/write-precache.mjs'), 'utf8')
    expect(source).toContain('const shellCache = `pokesleep-shell-${shellVersion}-${ocrVersion}`')
    expect(source).toContain('const ocrCache = `pokesleep-ocr-${ocrVersion}`')
  })
})
