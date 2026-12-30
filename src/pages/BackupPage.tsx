import { useEffect, useState } from 'react'
import {
  BackupError,
  backupFileName,
  backupPreview,
  parseBackupText,
  serializeBackup,
  type BackupDocument,
} from '../domain/backup.ts'
import { downloadJsonFile } from '../lib/downloadJson.ts'
import { useStorage } from '../storage/StorageContext.tsx'

type CurrentCounts = {
  individualCount: number
  partyCount: number
}

type PendingRestore = {
  document: BackupDocument
  fileName: string
}

export function BackupPage() {
  const storage = useStorage()
  const [counts, setCounts] = useState<CurrentCounts | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [pending, setPending] = useState<PendingRestore | null>(null)

  async function reloadCounts() {
    setLoadError(null)
    try {
      const [individuals, parties] = await Promise.all([
        storage.listIndividuals(),
        storage.listParties(),
      ])
      setCounts({
        individualCount: individuals.length,
        partyCount: parties.length,
      })
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '保存データを読めませんでした。')
    }
  }

  useEffect(() => {
    void reloadCounts()
  }, [storage])

  async function exportBackup() {
    setExporting(true)
    setExportError(null)
    setStatus(null)
    try {
      const document = await storage.exportBackup()
      downloadJsonFile(backupFileName(document.exportedAt), serializeBackup(document))
      setStatus(
        `個体 ${document.individuals.length} 件、編成 ${document.parties.length} 件を書き出しました。`,
      )
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'バックアップを書き出せませんでした。')
    } finally {
      setExporting(false)
    }
  }

  async function onFileSelected(file: File | undefined) {
    setImportError(null)
    setStatus(null)
    setPending(null)
    if (!file) {
      return
    }

    try {
      const text = await file.text()
      const document = parseBackupText(text)
      setPending({ document, fileName: file.name })
    } catch (error) {
      const reason =
        error instanceof BackupError || error instanceof Error
          ? error.message
          : 'バックアップを読めませんでした。'
      setImportError(`${reason} 既存のデータは変更していません。`)
    }
  }

  async function confirmRestore() {
    if (!pending) {
      return
    }

    setRestoring(true)
    setImportError(null)
    try {
      await storage.replaceAll(pending.document)
      const preview = backupPreview(pending.document)
      setPending(null)
      setStatus(
        `個体 ${preview.individualCount} 件、編成 ${preview.partyCount} 件を復元しました。`,
      )
      await reloadCounts()
    } catch (error) {
      setImportError(
        `${error instanceof Error ? error.message : 'バックアップを復元できませんでした。'} 既存のデータは変更していません。`,
      )
    } finally {
      setRestoring(false)
    }
  }

  function cancelRestore() {
    setPending(null)
    setImportError(null)
    setStatus('復元をキャンセルしました。既存のデータは変更していません。')
  }

  const preview = pending ? backupPreview(pending.document) : null

  return (
    <section className="panel">
      <h2>バックアップ</h2>
      <p>
        手持ちと編成はこの端末のブラウザ内にだけ保存します。別の端末や別のブラウザへ自動では同期しません。
      </p>
      <p>
        ブラウザのサイトデータを削除すると、保存した手持ちと編成は消えます。ホーム画面から使う場合も、機種変更やデータ削除の前に、この画面で
        JSON を書き出して保管してください。
      </p>
      <p>
        復元するときは、保管した JSON を選び、件数を確認してから一括で置き換えます。書き出したファイルに画像と読み取り原文は含めません。編成のフィールド条件と用途も含めます。
      </p>

      {counts ? (
        <p className="hint">
          現在の保存: 個体 {counts.individualCount} 件、編成 {counts.partyCount} 件
        </p>
      ) : null}

      {loadError ? (
        <div className="error-banner" role="alert">
          <p>{loadError}</p>
          <button type="button" className="secondary-button" onClick={() => void reloadCounts()}>
            再読み込み
          </button>
        </div>
      ) : null}

      <div className="backup-block">
        <h3>書き出し</h3>
        <p>全個体と全編成、枠の順番、参照している個体ID、形式バージョン、出力日時を UTF-8 の JSON で保存します。</p>
        <button
          type="button"
          className="primary-button"
          onClick={() => void exportBackup()}
          disabled={exporting || restoring}
        >
          {exporting ? '書き出しています…' : 'JSONを書き出す'}
        </button>
        {exportError ? (
          <div className="error-banner" role="alert">
            <p>{exportError}</p>
          </div>
        ) : null}
      </div>

      <div className="backup-block">
        <h3>読み込み</h3>
        <div className="file-field">
          <input
            id="backup-file"
            className="visually-hidden"
            type="file"
            accept="application/json,.json"
            disabled={restoring}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              void onFileSelected(file)
            }}
          />
          <label className="secondary-button file-button" htmlFor="backup-file">
            JSONファイルを選ぶ
          </label>
        </div>
        {importError ? (
          <div className="error-banner" role="alert">
            <p>{importError}</p>
          </div>
        ) : null}
      </div>

      {status ? <p className="status status-ok">{status}</p> : null}

      {pending && preview ? (
        <div className="dialog-backdrop">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="restore-title">
            <h3 id="restore-title">バックアップを復元しますか？</h3>
            <p>
              {pending.fileName} を読み込みました。確認すると、このブラウザの手持ちと編成をすべて置き換えます。
            </p>
            <ul className="check-list">
              <li>
                <span>ファイルの個体</span>
                <span>{preview.individualCount} 件</span>
              </li>
              <li>
                <span>ファイルの編成</span>
                <span>{preview.partyCount} 件</span>
              </li>
              <li>
                <span>置き換える現在の個体</span>
                <span>{counts?.individualCount ?? 0} 件</span>
              </li>
              <li>
                <span>置き換える現在の編成</span>
                <span>{counts?.partyCount ?? 0} 件</span>
              </li>
              <li>
                <span>出力日時</span>
                <span>{preview.exportedAt}</span>
              </li>
            </ul>
            <div className="button-row">
              <button
                type="button"
                className="primary-button"
                onClick={() => void confirmRestore()}
                disabled={restoring}
              >
                {restoring ? '復元しています…' : '復元する'}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={cancelRestore}
                disabled={restoring}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
