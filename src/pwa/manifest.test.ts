import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('web app manifest', () => {
  it('keeps start URL and scope relative so GitHub Pages stays inside the project path', async () => {
    const manifest = JSON.parse(
      await readFile(resolve('public/manifest.webmanifest'), 'utf8'),
    ) as {
      start_url: string
      scope: string
      icons: Array<{ src: string }>
    }

    expect(manifest.start_url).toBe('./')
    expect(manifest.scope).toBe('./')
    expect(manifest.icons.every((icon) => icon.src.startsWith('./icons/'))).toBe(true)
  })
})
