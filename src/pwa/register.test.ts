import { afterEach, describe, expect, it, vi } from 'vitest'
import { PAGES_BASE_PATH } from '../lib/assetPaths.ts'
import { serviceWorkerUrls } from './cachePolicy.ts'
import { registerAppServiceWorker, watchForWaitingWorker } from './register.ts'

class FakeWorker extends EventTarget {
  state: ServiceWorkerState = 'installing'
}

class FakeRegistration extends EventTarget {
  waiting: FakeWorker | null = null
  installing: FakeWorker | null = null
}

function stubController(controller: object | null) {
  vi.stubGlobal('navigator', {
    ...navigator,
    serviceWorker: {
      controller,
    },
  })
}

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

describe('watchForWaitingWorker', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reports a worker that is already waiting', () => {
    stubController({})
    const waiting = new FakeWorker()
    waiting.state = 'installed'
    const registration = new FakeRegistration()
    registration.waiting = waiting
    const onWaiting = vi.fn()

    watchForWaitingWorker(registration as unknown as ServiceWorkerRegistration, onWaiting)

    expect(onWaiting).toHaveBeenCalledWith(waiting)
  })

  it('watches a worker that is already installing when the page opens', () => {
    stubController({})
    const installing = new FakeWorker()
    const registration = new FakeRegistration()
    registration.installing = installing
    const onWaiting = vi.fn()

    watchForWaitingWorker(registration as unknown as ServiceWorkerRegistration, onWaiting)
    expect(onWaiting).not.toHaveBeenCalled()

    installing.state = 'installed'
    installing.dispatchEvent(new Event('statechange'))

    expect(onWaiting).toHaveBeenCalledWith(installing)
  })

  it('still watches workers discovered by a later updatefound event', () => {
    stubController({})
    const registration = new FakeRegistration()
    const onWaiting = vi.fn()

    watchForWaitingWorker(registration as unknown as ServiceWorkerRegistration, onWaiting)

    const installing = new FakeWorker()
    registration.installing = installing
    registration.dispatchEvent(new Event('updatefound'))
    installing.state = 'installed'
    installing.dispatchEvent(new Event('statechange'))

    expect(onWaiting).toHaveBeenCalledWith(installing)
  })

  it('does not treat the first install as a waiting update', () => {
    stubController(null)
    const installing = new FakeWorker()
    const registration = new FakeRegistration()
    registration.installing = installing
    const onWaiting = vi.fn()

    watchForWaitingWorker(registration as unknown as ServiceWorkerRegistration, onWaiting)
    installing.state = 'installed'
    installing.dispatchEvent(new Event('statechange'))

    expect(onWaiting).not.toHaveBeenCalled()
  })
})
