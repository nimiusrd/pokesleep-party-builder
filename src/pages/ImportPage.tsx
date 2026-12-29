import { useState } from 'react'
import { verifyLocalAssetPaths, type AssetCheckResult } from '../lib/localAssets.ts'

export function ImportPage() {
  const [status, setStatus] = useState<'idle' | 'running' | 'ok' | 'error'>('idle')
  const [message, setMessage] = useState('Worker と OCR 辞書の相対パスをこの画面で確認できます。')
  const [result, setResult] = useState<AssetCheckResult | null>(null)

  async function onCheckPaths() {
    setStatus('running')
    setMessage('相対パスを確認しています…')
    setResult(null)

    try {
      const next = await verifyLocalAssetPaths()
      const ok = next.dictionaryOk && next.publicWorkerOk && next.bundledWorkerOk
      setResult(next)
      setStatus(ok ? 'ok' : 'error')
      setMessage(
        ok
          ? '辞書と Worker を、この配信パスから読み込めました。画像の読み取り機能はまだありません。'
          : '一部のファイルを読み込めませんでした。',
      )
    } catch (error) {
      setStatus('error')
      setMessage(error instanceof Error ? error.message : '相対パスの確認に失敗しました。')
    }
  }

  return (
    <section className="panel">
      <h2>取り込み</h2>
      <p>
        編成画面や個体詳細のスクリーンショットを端末内で読み取る機能は、この画面に追加します。画像は外部へ送りません。
      </p>
      <button type="button" className="primary-button" onClick={onCheckPaths} disabled={status === 'running'}>
        相対パスを確認
      </button>
      <p className={`status status-${status}`} role="status">
        {message}
      </p>
      {result ? (
        <ul className="check-list">
          <li>辞書: {result.dictionaryOk ? '取得できた' : '取得できない'}（{result.dictionaryPreview}）</li>
          <li>公開 Worker: {result.publicWorkerOk ? '応答した' : '応答しない'}</li>
          <li>バンドル Worker: {result.bundledWorkerOk ? '応答した' : '応答しない'}</li>
        </ul>
      ) : null}
    </section>
  )
}
