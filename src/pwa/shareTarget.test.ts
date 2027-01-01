import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PAGES_BASE_PATH } from '../lib/assetPaths.ts'

const origin = 'https://example.test'
const base = origin + PAGES_BASE_PATH

async function setupWorker() {
  const { share_target: target } = JSON.parse(await readFile('public/manifest.webmanifest', 'utf8'))
  const action = new URL(target.action, base + 'manifest.webmanifest').href
  const handlers: Record<string, (event: unknown) => void> = {}
  const fetch = vi.fn()
  const open = vi.fn()
  const source = (await readFile('src/pwa/sw.template.js', 'utf8'))
    .replaceAll('__SCOPE_PATH__', PAGES_BASE_PATH)
    .replaceAll('__SHELL_URLS__', '[]')
    .replaceAll('__OCR_URLS__', '[]')
  runInNewContext(source, {
    URL, Response, File, crypto, fetch, caches: { open }, setTimeout, clearTimeout,
    self: {
      location: { origin },
      addEventListener: (type: string, handler: (event: unknown) => void) => { handlers[type] = handler },
    },
  })

  async function share(...files: File[]) {
    const form = new FormData()
    for (const file of files) form.append(target.params.files[0].name, file)
    const request = { method: target.method, url: action, formData: async () => form }
    const waitUntil = vi.fn()
    const response = await new Promise<Response>((respondWith) => handlers.fetch({ request, respondWith, waitUntil }))
    expect(response.status).toBe(303)
    const url = new URL(response.headers.get('location')!)
    expect(url.pathname).toBe(PAGES_BASE_PATH + 'roster/add')
    expect(url.search).toBe('')
    expect(url.hash).toMatch(/^#share=/)
    expect(fetch).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
    return { id: url.hash.slice('#share='.length), done: waitUntil.mock.calls[0][0] }
  }

  function take(id: string, url = base + 'roster/add') {
    const postMessage = vi.fn()
    handlers.message({ data: { type: 'TAKE_SCREENSHOT', id }, source: { url }, ports: [{ postMessage }] })
    return postMessage.mock.calls[0][0]
  }
  return { target, action, handlers, share, take }
}

describe('installed screenshot share target', () => {
  afterEach(() => { vi.useRealTimers() })

  it('receives the manifest POST and hands each image to the add page exactly once', async () => {
    const { target, action, share, take } = await setupWorker()
    expect(action).toBe(base + 'share-target')
    expect(target).toMatchObject({ method: 'POST', enctype: 'multipart/form-data' })
    expect(target.params.files[0].accept).toEqual(expect.arrayContaining(['image/png', 'image/jpeg']))
    const png = new File(['one'], 'private.png', { type: 'image/png' })
    const jpeg = new File(['two'], 'other.jpg', { type: 'image/jpeg' })
    const first = await share(png)
    const second = await share(jpeg)
    expect(first.id).not.toContain('private')
    expect(first.id).not.toBe(second.id)
    expect(take(first.id, origin + '/roster/add')).toBeNull()
    expect(take(second.id)).toBe(jpeg)
    expect(take(first.id)).toBe(png)
    expect(take(first.id)).toBeNull()
    await Promise.all([first.done, second.done])
  })

  it('discards unclaimed images and rejects missing, empty, multiple or unsupported files', async () => {
    vi.useFakeTimers()
    const { share, take } = await setupWorker()
    const png = new File(['image'], 'a.png', { type: 'image/png' })
    const pending = await share(png)
    vi.advanceTimersByTime(60000)
    await pending.done
    expect(take(pending.id)).toBeNull()
    expect((await share()).id).toBe('invalid')
    expect((await share(png, png)).id).toBe('invalid')
    expect((await share(new File([], 'a.png', { type: 'image/png' }))).id).toBe('invalid')
    expect((await share(new File(['text'], 'a.png', { type: 'text/plain' }))).id).toBe('invalid')
  })

  it('ignores unrelated or out-of-scope POSTs', async () => {
    const { handlers } = await setupWorker()
    const respondWith = vi.fn()
    for (const url of [base + 'backup', origin + '/share-target', 'https://other.test' + PAGES_BASE_PATH + 'share-target']) {
      handlers.fetch({ request: { method: 'POST', url }, respondWith })
    }
    expect(respondWith).not.toHaveBeenCalled()
  })
})
