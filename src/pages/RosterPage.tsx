import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import campsite from '../campsite.svg'
import { IndividualForm } from '../components/IndividualForm.tsx'
import { IndividualRecord } from '../components/IndividualRecord.tsx'
import { Icon } from '../components/Icon.tsx'
import { RosterRating } from '../components/RosterRating.tsx'
import { RosterTools } from '../components/RosterTools.tsx'
import { displayName, shortId } from '../domain/individual.ts'
import { compareRanked, rankRoster } from '../domain/rankEvaluation.ts'
import type { Individual, IndividualDraft, PartyReference } from '../domain/types.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { useStorage } from '../storage/StorageContext.tsx'

type EditorState =
  | { mode: 'closed' }
  | { mode: 'edit'; individual: Individual }

type DeleteState = {
  individual: Individual
  references: PartyReference[]
}

export function RosterPage() {
  const storage = useStorage()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const focusId = searchParams.get('individual')
  const { settings } = useEvaluation()
  const [sortByRank, setSortByRank] = useState(false)
  const [individuals, setIndividuals] = useState<Individual[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorState>({ mode: 'closed' })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleteState, setDeleteState] = useState<DeleteState | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const editorHeading = useRef<HTMLHeadingElement>(null)
  const rankedById = useMemo(() => rankRoster(individuals, settings), [individuals, settings])
  const ordered = useMemo(() => sortByRank
    ? [...individuals].sort((a, b) => compareRanked(rankedById.get(a.id)!, rankedById.get(b.id)!))
    : individuals, [individuals, rankedById, sortByRank])

  useEffect(() => {
    editorHeading.current?.focus({ preventScroll: true })
    editorHeading.current?.scrollIntoView?.({ block: 'nearest' })
  }, [editor])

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
    if (editor.mode !== 'edit') return
    setSaving(true)
    setSaveError(null)

    try {
      await storage.saveIndividual({ ...draft, id: editor.individual.id })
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

  const empty = !loading && !loadError && individuals.length === 0
  const addButton = (
    <button type="button" className="primary-button add-individual" onClick={() => navigate('/roster/add')}>
      <Icon name="add" />個体を追加
    </button>
  )

  return (
    <section className="roster-page">
      <div className="roster-heading">
        <h2>手持ち</h2>
        {editor.mode === 'closed' ? (
          <>
            {!loading && !loadError && <span className="roster-count">{individuals.length}匹</span>}
            {!empty && !loading && addButton}
          </>
        ) : (
          <h3 tabIndex={-1} ref={editorHeading}>個体を編集</h3>
        )}
      </div>
      {editor.mode === 'closed' ? (
        empty && (
          <div className="roster-welcome">
            <img className="campsite" src={campsite} alt="" />
            <div className="welcome-body">
              <h3>最初の1匹を登録しましょう</h3>
              <p>個体詳細を見ながら入力するか、スクリーンショットから取り込めます。</p>
              {addButton}
            </div>
          </div>
        )
      ) : (
        <div className="roster-editor">
          <p className="roster-id">個体ID: {editor.individual.id}</p>
          <p className="hint">名前の一部で検索し、タップか Enter で確定できます。</p>
          <IndividualForm
            key={editor.individual.id}
            initial={editor.individual}
            submitLabel="変更を保存"
            busy={saving}
            error={saveError}
            onSubmit={persist}
            onCancel={() => {
              setEditor({ mode: 'closed' })
              setSaveError(null)
            }}
          />
        </div>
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

      {!loading && !loadError && (
        <RosterTools individuals={individuals} rankedById={rankedById}
          sortByRank={sortByRank} onSortChange={setSortByRank} />
      )}

      {!loading && individuals.length > 0 ? (
        <ul className="record-list" aria-label="個体の評価一覧">
          {ordered.map((individual) => (
            <li key={individual.id} id={`individual-${individual.id}`}>
              <IndividualRecord
                individual={individual}
                onEdit={() => {
                  setSaveError(null)
                  setEditor({ mode: 'edit', individual })
                }}
                onDelete={() => void startDelete(individual)}
              />
              <RosterRating individual={individual} ranked={rankedById.get(individual.id)!}
                focused={focusId === individual.id} />
              <Link className="secondary-button record-compare" title="同種を比較"
                to={`/compare?from=${encodeURIComponent(individual.id)}`}
                aria-label={`${displayName(individual)}の同種を比較`}>
                <Icon name="compare" size={18} /><span>比較</span>
              </Link>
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
