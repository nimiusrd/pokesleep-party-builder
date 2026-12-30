import { describe, expect, it } from 'vitest'
import { PAGES_BASE_PATH } from '../lib/assetPaths.ts'
import { serviceWorkerUrls } from './cachePolicy.ts'
import { registerAppServiceWorker } from './register.ts'

describe('registerAppServiceWorker', () => {
  it('registers the worker under the project path', () => {
    expect(serviceWorkerUrls(PAGES_BASE_PATH, 'https://nimiusrd.github.io')).toEqual({
      scriptUrl: 'https://nimiusrd.github.io/pokesleep-party-builder/sw.js',
      scope: '/pokesleep-party-builder/',
    })
  })

  it('does not register a worker outside production builds', async () => {
    await expect(registerAppServiceWorker('/')).resolves.toEqual({
      registration: null,
      error: null,
    })
  })
})
