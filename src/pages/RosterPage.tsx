import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IndividualForm } from '../components/IndividualForm.tsx'
import { displayName, displaySpecies, shortId } from '../domain/individual.ts'
import type { Individual, IndividualDraft, PartyReference } from '../domain/types.ts'
import { useStorage } from '../storage/StorageContext.tsx'

type EditorState =
  | { mode: 'closed' }
  | { mode: 'create' }
  | { mode: 'edit'; individual: Individual }

type DeleteState = {
  individual: Individual
  references: PartyReference[]
}

export function RosterPage() {
  const storage = useStorage()
  const [individuals, setIndividuals] = useState<Individual[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorState>({ mode: 'closed' })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleteState, setDeleteState] = useState<DeleteState | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  async function reload() {
    setLoading(true)
    setLoadError(null)
    try {
      setIndividuals(await storage.listIndividuals())
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '手持ちを読み込めませんでした。')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [storage])

  async function persist(draft: IndividualDraft) {
    setSaving(true)
    setSaveError(null)

    try {
      if (editor.mode === 'edit') {
        await storage.saveIndividual({ ...draft, id: editor.individual.id })
      } else {
        await storage.createIndividual(draft)
      }
      setEditor({ mode: 'closed' })
      await reload()
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '個体を保存できませんでした。')
    } finally {
      setSaving(false)
    }
  }

  async function startDelete(individual: Individual) {
    setDeleteError(null)
    try {
      const references = await storage.findIndividualReferences(individual.id)
      setDeleteState({ individual, references })
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : '削除前の確認に失敗しました。')
    }
  }

  async function confirmDelete() {
    if (!deleteState) {
      return
    }

    setDeleting(true)
    setDeleteError(null)
    try {
      const deletedId = deleteState.individual.id
      await storage.deleteIndividual(deletedId)
      setDeleteState(null)
      setEditor((current) =>
        current.mode === 'edit' && current.individual.id === deletedId
          ? { mode: 'closed' }
          : current,
      )
      setSaveError(null)
      await reload()
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : '個体を削除できませんでした。')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="panel">
      <h2>手持ち</h2>
      <p>個体を手入力して、このブラウザ内に保存します。未読の項目は空欄のまま残せます。</p>

      {editor.mode === 'closed' ? (
        <button
          type="button"
          className="primary-button"
          onClick={() => {
            setSaveError(null)
            setEditor({ mode: 'create' })
          }}
        >
          個体を追加
        </button>
      ) : (
        <>
          <h3>{editor.mode === 'edit' ? '個体を編集' : '個体を追加'}</h3>
          {editor.mode === 'edit' ? (
            <p className="hint">個体ID: {editor.individual.id}</p>
          ) : null}
          <IndividualForm
            key={editor.mode === 'edit' ? editor.individual.id : 'create'}
            initial={editor.mode === 'edit' ? editor.individual : undefined}
            submitLabel={editor.mode === 'edit' ? '変更を保存' : '保存'}
            busy={saving}
            error={saveError}
            onSubmit={persist}
            onCancel={() => {
              setEditor({ mode: 'closed' })
              setSaveError(null)
            }}
          />
        </>
      )}

      {loadError ? (
        <div className="error-banner" role="alert">
          <p>{loadError}</p>
          <button type="button" className="secondary-button" onClick={() => void reload()}>
            再読み込み
          </button>
        </div>
      ) : null}

      {deleteError ? (
        <div className="error-banner" role="alert">
          <p>{deleteError}</p>
        </div>
      ) : null}

      {loading ? <p>手持ちを読み込んでいます…</p> : null}

      {!loading && individuals.length === 0 ? (
        <p className="empty-state">まだ個体は登録されていません。</p>
      ) : null}

      {!loading && individuals.length > 0 ? (
        <ul className="roster-list">
          {individuals.map((individual) => (
            <li key={individual.id}>
              <div>
                <p className="roster-name">{displayName(individual)}</p>
                <p className="roster-meta">
                  {displaySpecies(individual)}
                  {individual.level != null ? ` / Lv${individual.level}` : ''}
                </p>
                <p className="roster-id">ID: {shortId(individual.id)}</p>
              </div>
              <div className="button-row">
                <Link className="secondary-button roster-link" to={`/evaluate?individual=${individual.id}`}>
                  {displayName(individual)}の詳細
                </Link>
                <Link className="secondary-button roster-link" to={`/compare?from=${individual.id}`}>
                  {displayName(individual)}の同種を比較
                </Link>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setSaveError(null)
                    setEditor({ mode: 'edit', individual })
                  }}
                >
                  編集
                </button>
                <button
                  type="button"
                  className="danger-button"
                  onClick={() => void startDelete(individual)}
                >
                  削除
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {deleteState ? (
        <div className="dialog-backdrop">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title">
            <h3 id="delete-title">個体を削除しますか？</h3>
            <p>
              {displayName(deleteState.individual)}（ID: {shortId(deleteState.individual.id)}）を削除します。
            </p>
            {deleteState.references.length > 0 ? (
              <div>
                <p>この個体は次の編成で使われています。削除すると該当枠は空きになり、参照切れは残しません。</p>
                <ul className="impact-list">
                  {deleteState.references.map((reference) => (
                    <li key={reference.partyId}>
                      {reference.partyName}（
                      {reference.slotIndexes.map((index) => `${index + 1}枠`).join('、')}）
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p>この個体を使っている編成はありません。</p>
            )}
            <div className="button-row">
              <button
                type="button"
                className="danger-button"
                onClick={() => void confirmDelete()}
                disabled={deleting}
              >
                {deleting ? '削除しています…' : '削除する'}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setDeleteState(null)}
                disabled={deleting}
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
