/* 相対パス確認用の Worker。OCR 本体は後続の作業で追加します。 */
self.addEventListener('message', () => {
  self.postMessage({ ok: true, source: 'asset-check-worker' })
})
