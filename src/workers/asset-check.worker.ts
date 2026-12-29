const workerScope = self as unknown as {
  addEventListener: (type: 'message', listener: () => void) => void
  postMessage: (message: { ok: true; source: string }) => void
}

workerScope.addEventListener('message', () => {
  workerScope.postMessage({ ok: true, source: 'bundled-asset-check-worker' })
})
