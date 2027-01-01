import { afterEach, describe, expect, it, vi } from 'vitest'
import { PAGES_BASE_PATH } from '../lib/assetPaths.ts'
import { serviceWorkerUrls } from './cachePolicy.ts'
import { canReceiveShare, checkForAppUpdate, registerAppServiceWorker, watchForWaitingWorker } from './register.ts'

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

describe('checkForAppUpdate', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it.each([
    { scope: location.origin + '/other/' },
    { active: null },
    { installing: {} },
    { waiting: {} },
  ])('skips an unrelated or pending registration %o', async (overrides) => {
    const update = vi.fn()
    const registration = { scope: location.origin + '/', active: {}, update, ...overrides }
    vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => registration } })
    await checkForAppUpdate()
    expect(update).not.toHaveBeenCalled()
  })

  it('checks the active app and tolerates a network failure', async () => {
    const scope = location.origin + '/'
    const update = vi.fn().mockRejectedValue(new TypeError('offline'))
    const getRegistration = vi.fn().mockResolvedValue({ scope, active: {}, update })
    vi.stubGlobal('navigator', { serviceWorker: { getRegistration } })
    await checkForAppUpdate()
    expect(getRegistration).toHaveBeenCalledWith(scope)
    expect(update).toHaveBeenCalledOnce()
  })
})

describe('canReceiveShare', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  function installController() {
    const controller = { state: 'activated', postMessage: vi.fn() }
    const getRegistration = vi.fn().mockResolvedValue({ active: controller })
    const workers = { controller, getRegistration }
    vi.stubGlobal('navigator', { serviceWorker: workers })
    const close = vi.fn()
    vi.stubGlobal('MessageChannel', class {
      port1 = { close, onmessage: (_event: { data: string }) => {} }
      port2 = { postMessage: (data: string) => this.port1.onmessage({ data }) }
    })
    return { workers, controller, close }
  }

  it('requires the exact action and an unchanged controller', async () => {
    const { workers, controller, close } = installController()
    const action = location.origin + '/share-target'
    controller.postMessage.mockImplementationOnce((message, ports) => {
      expect(message).toEqual({ type: 'CHECK_SHARE_TARGET' })
      ports[0].postMessage(action)
    })
    expect(await canReceiveShare()).toBe(true)
    expect(workers.getRegistration).toHaveBeenCalledWith(action)
    controller.postMessage.mockImplementationOnce((_, ports) => ports[0].postMessage(action + '-other'))
    expect(await canReceiveShare()).toBe(false)
    controller.postMessage.mockImplementationOnce((_, ports) => {
      ports[0].postMessage(action)
      workers.controller = { ...controller }
    })
    expect(await canReceiveShare()).toBe(false)
    expect(await canReceiveShare()).toBe(false)
    expect(controller.postMessage).toHaveBeenCalledTimes(3)
    expect(close).toHaveBeenCalledTimes(4)
  })

  it('fails closed if there is no worker or an old worker never responds', async () => {
    stubController(null)
    expect(await canReceiveShare()).toBe(false)
    vi.useFakeTimers()
    const { close } = installController()
    const check = canReceiveShare()
    await vi.advanceTimersByTimeAsync(3000)
    expect(await check).toBe(false)
    expect(close).toHaveBeenCalledOnce()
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
