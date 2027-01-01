import { useEffect, useMemo, useRef, useState } from 'react'
import { EvaluationSettingsPanel } from '../components/EvaluationSettingsPanel.tsx'
import { FieldConditionsPanel } from '../components/FieldConditionsPanel.tsx'
import { PartyMemberLabel, PartyMemberList } from '../components/PartyMembers.tsx'
import { SearchSelect } from '../components/SearchSelect.tsx'
import { SPECIALTY_OPTIONS, TYPE_OPTIONS } from '../domain/individualOptions.ts'
import { FieldMatchSummary } from '../components/FieldMatchSummary.tsx'
import {
  evaluateRoster,
  evaluatedAsIndividual,
  evaluatedCandidateSummary,
  formatAssumedState,
} from '../domain/evaluation.ts'
import {
  copyFieldConditions,
  fieldConditionsEqual,
  formatFieldConditionsSummary,
} from '../domain/fieldConditions.ts'
import { createId, displayName, displaySpecies, shortId } from '../domain/individual.ts'
import {
  alternativePartyName,
  clearSlot,
  cloneParty,
  copySlots,
  createParty,
  displayPartyName,
  duplicatePartyName,
  hasDuplicateSlots,
  moveSlot,
  placeIndividual,
  slotIndexOf,
} from '../domain/party.ts'
import {
  formatCountEntries,
  formatMemberLine,
  formatUnknownIngredientEntries,
  summarizeParty,
} from '../domain/partySummary.ts'
import { EMPTY_ROSTER_FILTER, filterRoster, type RosterFilter } from '../domain/rosterFilter.ts'
import type { Individual, Party, PartyFieldConditions, PartyPurpose, PartySlots } from '../domain/types.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { useStorage } from '../storage/StorageContext.tsx'

type EditorState = {
  partyId: string
  persisted: boolean
  name: string
  slots: PartySlots
  purpose: PartyPurpose | null
  fieldConditions: PartyFieldConditions
  sourcePartyId: string | null
}

type DeleteState = {
  party: Party
}

function slotsEqual(left: PartySlots, right: PartySlots): boolean {
  return left.every((slot, index) => slot === right[index])
}

function editorFromParty(party: Party, persisted: boolean, sourcePartyId: string | null = null): EditorState {
  return {
    partyId: party.id,
    persisted,
    name: party.name,
    slots: copySlots(party.slots),
    purpose: party.purpose,
    fieldConditions: copyFieldConditions(party.fieldConditions),
    sourcePartyId,
  }
}

function editorMatchesSnapshot(
  editor: EditorState | null,
  snapshot: {
    partyId: string
    name: string
    slots: PartySlots
    purpose: PartyPurpose | null
    fieldConditions: PartyFieldConditions
  },
): boolean {
  return Boolean(
    editor &&
      editor.partyId === snapshot.partyId &&
      editor.name.trim() === snapshot.name &&
      slotsEqual(editor.slots, snapshot.slots) &&
      editor.purpose === snapshot.purpose &&
      fieldConditionsEqual(editor.fieldConditions, snapshot.fieldConditions),
  )
}

function partyFromEditor(editor: EditorState, name = editor.name.trim() || '編集中の編成'): Party {
  return {
    id: editor.partyId,
    name,
    slots: editor.slots,
    purpose: editor.purpose,
    fieldConditions: editor.fieldConditions,
  }
}

function SummaryBlock({
  title,
  party,
  recordedById,
  viewsById,
}: {
  title: string
  party: Party
  recordedById: Map<string, Individual>
  viewsById: Map<string, Individual>
}) {
  const summary = summarizeParty(party, viewsById)

  return (
    <section className="summary-block" aria-label={title}>
      <h4>{title}</h4>
      <p>
        配置 {summary.filledCount} / 空き {summary.emptyCount}
      </p>
      <p>タイプ構成: {formatCountEntries(summary.types, 'なし')}</p>
      <p>食材: {formatCountEntries(summary.ingredients, 'なし')}</p>
      {summary.ingredientsUnknown.length > 0 ? (
        <p>数量不明の食材: {formatUnknownIngredientEntries(summary.ingredientsUnknown)}</p>
      ) : null}
      <p>解放済みおてつだいボーナス: {summary.helpingBonusCount}</p>
      {summary.helpingBonusUnknownCount > 0 ? (
        <p>解放不明のおてつだいボーナス: {summary.helpingBonusUnknownCount}</p>
      ) : null}
      <FieldMatchSummary party={party} individualsById={viewsById} title={`${title}のフィールド照合`} />
      <PartyMemberList slots={party.slots} recordedById={recordedById} viewsById={viewsById} />
    </section>
  )
}

export function PartyPage() {
  const storage = useStorage()
  const { settings } = useEvaluation()
  const [parties, setParties] = useState<Party[]>([])
  const [individuals, setIndividuals] = useState<Individual[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [pickerSlot, setPickerSlot] = useState<number | null>(null)
  const [filter, setFilter] = useState<RosterFilter>(EMPTY_ROSTER_FILTER)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const editorRef = useRef<EditorState | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [deleteState, setDeleteState] = useState<DeleteState | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [compareLeftId, setCompareLeftId] = useState('')
  const [compareRightId, setCompareRightId] = useState('')
  const [includeEditorInCompare, setIncludeEditorInCompare] = useState(false)

  async function reload() {
    setLoading(true)
    setError(null)
    try {
      const [nextParties, nextIndividuals] = await Promise.all([
        storage.listParties(),
        storage.listIndividuals(),
      ])
      setParties(nextParties)
      setIndividuals(nextIndividuals)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '編成を読み込めませんでした。')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [storage])

  editorRef.current = editor

  const evaluatedById = useMemo(() => evaluateRoster(individuals, settings), [individuals, settings])
  const individualsById = useMemo(
    () => new Map(individuals.map((individual) => [individual.id, individual])),
    [individuals],
  )
  const evaluatedViewsById = useMemo(() => {
    const views = new Map<string, Individual>()
    for (const individual of individuals) {
      const evaluated = evaluatedById.get(individual.id)
      views.set(individual.id, evaluated ? evaluatedAsIndividual(individual, evaluated) : individual)
    }
    return views
  }, [evaluatedById, individuals])
  const filteredIndividuals = useMemo(() => {
    const views = individuals.map((individual) => evaluatedViewsById.get(individual.id) ?? individual)
    const matchedIds = new Set(filterRoster(views, filter).map((individual) => individual.id))
    return individuals.filter((individual) => matchedIds.has(individual.id))
  }, [evaluatedViewsById, filter, individuals])

  function startCreate() {
    if (savingRef.current) {
      return
    }
    setSaveError(null)
    setActionError(null)
    setPickerSlot(null)
    setFilter(EMPTY_ROSTER_FILTER)
    setEditor(editorFromParty(createParty(''), false))
  }

  function startEdit(party: Party) {
    if (savingRef.current) {
      return
    }
    setSaveError(null)
    setActionError(null)
    setPickerSlot(null)
    setFilter(EMPTY_ROSTER_FILTER)
    setEditor(editorFromParty(party, true))
  }

  function startDuplicate(party: Party) {
    if (savingRef.current) {
      return
    }
    setSaveError(null)
    setActionError(null)
    setPickerSlot(null)
    setFilter(EMPTY_ROSTER_FILTER)
    setEditor(
      editorFromParty(
        cloneParty(party, {
          id: createId(),
          name: duplicatePartyName(party.name),
          slots: copySlots(party.slots),
        }),
        false,
        party.id,
      ),
    )
  }

  function startAlternative() {
    if (!editor || savingRef.current) {
      return
    }
    setSaveError(null)
    setActionError(null)
    setPickerSlot(null)
    setEditor({
      partyId: createId(),
      persisted: false,
      name: alternativePartyName(editor.name),
      slots: copySlots(editor.slots),
      purpose: editor.purpose,
      fieldConditions: copyFieldConditions(editor.fieldConditions),
      sourcePartyId: editor.persisted ? editor.partyId : editor.sourcePartyId,
    })
  }

  function updateSlots(nextSlots: PartySlots) {
    if (savingRef.current) {
      return
    }
    setEditor((current) => (current ? { ...current, slots: nextSlots } : current))
    setActionError(null)
  }

  function openPicker(slotIndex: number) {
    if (savingRef.current) {
      return
    }
    setPickerSlot(slotIndex)
    setActionError(null)
  }

  function assignCandidate(individualId: string) {
    if (!editor || pickerSlot == null || savingRef.current) {
      return
    }
    try {
      updateSlots(placeIndividual(editor.slots, pickerSlot, individualId))
      setPickerSlot(null)
    } catch (assignError) {
      setActionError(assignError instanceof Error ? assignError.message : '枠に入れられませんでした。')
    }
  }

  async function persistEditor() {
    if (!editor || savingRef.current) {
      return
    }

    const name = editor.name.trim()
    if (!name) {
      setSaveError('編成名を入力してください。')
      return
    }
    if (hasDuplicateSlots(editor.slots)) {
      setSaveError('同じ個体は複数の枠に置けません。')
      return
    }

    const snapshot = {
      partyId: editor.partyId,
      name,
      slots: copySlots(editor.slots),
      purpose: editor.purpose,
      fieldConditions: copyFieldConditions(editor.fieldConditions),
      sourcePartyId: editor.sourcePartyId,
    }

    savingRef.current = true
    setSaving(true)
    setSaveError(null)
    try {
      const saved = await storage.saveParty({
        id: snapshot.partyId,
        name: snapshot.name,
        slots: snapshot.slots,
        purpose: snapshot.purpose,
        fieldConditions: snapshot.fieldConditions,
      })
      if (editorMatchesSnapshot(editorRef.current, snapshot)) {
        setEditor(editorFromParty(saved, true, snapshot.sourcePartyId))
        setPickerSlot(null)
      }
      await reload()
    } catch (persistError) {
      setSaveError(persistError instanceof Error ? persistError.message : '編成を保存できませんでした。')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  async function confirmDelete() {
    if (!deleteState) {
      return
    }
    setDeleting(true)
    setError(null)
    try {
      await storage.deleteParty(deleteState.party.id)
      if (editor?.partyId === deleteState.party.id) {
        setEditor(null)
        setPickerSlot(null)
      }
      setDeleteState(null)
      if (compareLeftId === deleteState.party.id) {
        setCompareLeftId('')
      }
      if (compareRightId === deleteState.party.id) {
        setCompareRightId('')
      }
      await reload()
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : '編成を削除できませんでした。')
    } finally {
      setDeleting(false)
    }
  }

  const sourceParty = editor?.sourcePartyId
    ? parties.find((party) => party.id === editor.sourcePartyId)
    : undefined
  const compareLeft = parties.find((party) => party.id === compareLeftId)
  const compareRight = parties.find((party) => party.id === compareRightId)
  const editorParty: Party | null = editor ? partyFromEditor(editor) : null

  return (
    <section className="panel">
      <h2>編成</h2>
      <p>
        手持ちから5枠を選び、名前を付けて保存します。追加・交代・並べ替え・解除はボタンで操作できます。表示には手持ちと同じ評価設定を使います。フィールド、通常／EX、今週の好物のきのみは編成ごとに保存できます。
      </p>
      <EvaluationSettingsPanel />

      {error ? (
        <div className="error-banner" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary-button" onClick={() => void reload()}>
            再読み込み
          </button>
        </div>
      ) : null}

      {loading ? <p>編成を読み込んでいます…</p> : null}

      {!loading && !editor ? (
        <button type="button" className="primary-button" onClick={startCreate}>
          新しい編成
        </button>
      ) : null}

      {!loading && individuals.length === 0 ? (
        <p className="empty-state">手持ちが空です。先に手持ち画面で個体を登録してください。</p>
      ) : null}

      {!loading && parties.length === 0 && !editor ? (
        <p className="empty-state">保存された編成はまだありません。</p>
      ) : null}

      {!loading && parties.length > 0 ? (
        <ul className="party-list">
          {parties.map((party) => (
            <li key={party.id}>
              <article className="party-card">
                <h3>{displayPartyName(party)}</h3>
                <p className="roster-meta">{formatFieldConditionsSummary(party)}</p>
                <p className="roster-id">ID: {shortId(party.id)}</p>
                <ol className="slot-list compact-slots">
                  {party.slots.map((slot, index) => {
                    const individual = slot ? individualsById.get(slot) : undefined
                    const evaluated = slot ? evaluatedById.get(slot) : undefined
                    return (
                      <li key={`${party.id}-${index}`}>
                        <span>{index + 1}枠</span>
                        <PartyMemberLabel individual={individual}>
                          {individual ? (
                            <span className="party-member-info">
                              {formatMemberLine(individual, slot)}
                              <span className="roster-meta">
                                {evaluated ? formatAssumedState(evaluated, 'compact') : shortId(individual.id)}
                              </span>
                            </span>
                          ) : slot ? `参照切れ（${shortId(slot)}）` : '空き'}
                        </PartyMemberLabel>
                      </li>
                    )
                  })}
                </ol>
                <div className="button-row compact">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => startEdit(party)}
                    disabled={saving}
                  >
                    編集
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => startDuplicate(party)}
                    disabled={saving}
                  >
                    複製
                  </button>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => setDeleteState({ party })}
                    disabled={saving}
                  >
                    削除
                  </button>
                </div>
              </article>
            </li>
          ))}
        </ul>
      ) : null}

      {editor ? (
        <section className="editor-block" aria-labelledby="editor-title">
          <h3 id="editor-title">{editor.persisted ? '編成を編集' : '編成を作成'}</h3>
          {editor.sourcePartyId ? (
            <p className="hint">
              元の編成
              {sourceParty ? `「${displayPartyName(sourceParty)}」` : ''}
              の並びとフィールド条件を保持した別案です。保存しても元の編成は残ります。条件を変えても元の編成は独立したままです。
            </p>
          ) : null}

          <label className="stack-label">
            編成名
            <input
              value={editor.name}
              onChange={(event) => {
                if (savingRef.current) {
                  return
                }
                setEditor((current) => (current ? { ...current, name: event.target.value } : current))
              }}
              autoComplete="off"
              disabled={saving}
            />
          </label>

          {hasDuplicateSlots(editor.slots) ? (
            <div className="error-banner" role="alert">
              <p>同じ個体が複数の枠に入っています。どれかの枠を交代または解除してください。</p>
            </div>
          ) : null}

          <ol className="editor-slots">
            {editor.slots.map((slot, index) => {
              const individual = slot ? individualsById.get(slot) : undefined
              return (
                <li key={`editor-slot-${index}`}>
                  <div>
                    <PartyMemberLabel individual={individual}>
                      {index + 1}枠: {formatMemberLine(individual, slot)}
                    </PartyMemberLabel>
                    {individual ? (
                      <>
                        <p className="roster-meta">
                          {evaluatedById.get(individual.id)
                            ? evaluatedCandidateSummary(evaluatedById.get(individual.id)!)
                            : displaySpecies(individual)}
                        </p>
                        <p className="roster-id">ID: {shortId(individual.id)}</p>
                      </>
                    ) : null}
                  </div>
                  <div className="slot-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => openPicker(index)}
                      disabled={saving}
                    >
                      {slot ? `${index + 1}枠を交代` : `${index + 1}枠に追加`}
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => updateSlots(moveSlot(editor.slots, index, -1))}
                      disabled={saving || index === 0}
                    >
                      {index + 1}枠を上へ
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => updateSlots(moveSlot(editor.slots, index, 1))}
                      disabled={saving || index === editor.slots.length - 1}
                    >
                      {index + 1}枠を下へ
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => updateSlots(clearSlot(editor.slots, index))}
                      disabled={saving || !slot}
                    >
                      {index + 1}枠を解除
                    </button>
                  </div>
                </li>
              )
            })}
          </ol>

          {pickerSlot != null ? (
            <section className="picker-block" aria-labelledby="picker-title">
              <h4 id="picker-title">{pickerSlot + 1}枠の候補</h4>
              <div className="field-grid">
                <label>
                  名前で絞り込み
                  <input
                    value={filter.name}
                    onChange={(event) => setFilter((current) => ({ ...current, name: event.target.value }))}
                    autoComplete="off"
                    disabled={saving}
                  />
                </label>
                <SearchSelect
                  label="タイプで絞り込み"
                  options={TYPE_OPTIONS}
                  value={filter.type}
                  onChange={(type) => setFilter((current) => ({ ...current, type }))}
                  disabled={saving}
                />
                <SearchSelect
                  label="得意で絞り込み"
                  options={SPECIALTY_OPTIONS}
                  value={filter.specialty}
                  onChange={(specialty) => setFilter((current) => ({ ...current, specialty }))}
                  disabled={saving}
                />
              </div>

              {actionError ? (
                <div className="error-banner" role="alert">
                  <p>{actionError}</p>
                </div>
              ) : null}

              {filteredIndividuals.length === 0 ? (
                <p className="empty-state">条件に合う個体はありません。</p>
              ) : (
                <ul className="candidate-list">
                  {filteredIndividuals.map((individual) => {
                    const placedIndex = slotIndexOf(editor.slots, individual.id)
                    const placedElsewhere = placedIndex !== -1 && placedIndex !== pickerSlot
                    return (
                      <li key={individual.id}>
                        <div>
                          <PartyMemberLabel individual={individual}>
                            {displayName(individual)} / {displaySpecies(individual)}
                          </PartyMemberLabel>
                          <p className="roster-meta">
                            {(evaluatedViewsById.get(individual.id)?.type ?? individual.type) ?? 'タイプ未入力'} /{' '}
                            {(evaluatedViewsById.get(individual.id)?.specialty ?? individual.specialty) ??
                              '得意未入力'}
                          </p>
                          <p className="roster-meta">
                            {evaluatedById.get(individual.id)
                              ? evaluatedCandidateSummary(evaluatedById.get(individual.id)!)
                              : displaySpecies(individual)}
                          </p>
                          <p className="roster-id">ID: {shortId(individual.id)}</p>
                          {placedElsewhere ? (
                            <p className="status">配置済み（{placedIndex + 1}枠）</p>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => assignCandidate(individual.id)}
                          disabled={saving || placedElsewhere}
                        >
                          {placedElsewhere
                            ? `${displayName(individual)}は配置済み`
                            : `${displayName(individual)}を${pickerSlot + 1}枠に入れる`}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}

              <button
                type="button"
                className="secondary-button"
                onClick={() => setPickerSlot(null)}
                disabled={saving}
              >
                候補を閉じる
              </button>
            </section>
          ) : null}

          <FieldConditionsPanel
            purpose={editor.purpose}
            conditions={editor.fieldConditions}
            disabled={saving}
            onPurposeChange={(purpose) => {
              if (savingRef.current) {
                return
              }
              setEditor((current) => (current ? { ...current, purpose } : current))
            }}
            onConditionsChange={(fieldConditions) => {
              if (savingRef.current) {
                return
              }
              setEditor((current) => (current ? { ...current, fieldConditions } : current))
            }}
          />

          <SummaryBlock
            title="編集中の編成の確認"
            party={editorParty ?? createParty('')}
            recordedById={individualsById}
            viewsById={evaluatedViewsById}
          />

          {saveError ? (
            <div className="error-banner" role="alert">
              <p>{saveError}</p>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void persistEditor()}
                disabled={saving}
              >
                再試行
              </button>
            </div>
          ) : null}

          <div className="button-row">
            <button
              type="button"
              className="primary-button"
              onClick={() => void persistEditor()}
              disabled={saving}
            >
              {saving ? '保存しています…' : '編成を保存'}
            </button>
            <button type="button" className="secondary-button" onClick={startAlternative} disabled={saving}>
              4匹維持の別案を作る
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                if (savingRef.current) {
                  return
                }
                setEditor(null)
                setPickerSlot(null)
                setSaveError(null)
                setActionError(null)
              }}
              disabled={saving}
            >
              編集を閉じる
            </button>
          </div>
        </section>
      ) : null}

      {!loading && (parties.length > 0 || editor) ? (
        <section className="compare-block" aria-labelledby="compare-title">
          <h3 id="compare-title">編成の比較</h3>
          <p>保存済みの編成を2つ選ぶか、編集中の編成と保存済み編成を比べられます。</p>
          <div className="field-grid">
            <label>
              比較する編成1
              <select
                value={compareLeftId}
                onChange={(event) => setCompareLeftId(event.target.value)}
              >
                <option value="">選んでください</option>
                {parties.map((party) => (
                  <option key={party.id} value={party.id}>
                    {displayPartyName(party)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              比較する編成2
              <select
                value={compareRightId}
                onChange={(event) => setCompareRightId(event.target.value)}
              >
                <option value="">選んでください</option>
                {parties.map((party) => (
                  <option key={party.id} value={party.id}>
                    {displayPartyName(party)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {editor ? (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={includeEditorInCompare}
                onChange={(event) => setIncludeEditorInCompare(event.target.checked)}
              />
              編集中の編成を比較に含める
            </label>
          ) : null}

          <div className="compare-grid">
            {includeEditorInCompare && editorParty ? (
              <SummaryBlock
                title={`編集中: ${editorParty.name}`}
                party={editorParty}
                recordedById={individualsById}
                viewsById={evaluatedViewsById}
              />
            ) : null}
            {compareLeft ? (
              <SummaryBlock
                title={displayPartyName(compareLeft)}
                party={compareLeft}
                recordedById={individualsById}
                viewsById={evaluatedViewsById}
              />
            ) : null}
            {compareRight && compareRight.id !== compareLeft?.id ? (
              <SummaryBlock
                title={displayPartyName(compareRight)}
                party={compareRight}
                recordedById={individualsById}
                viewsById={evaluatedViewsById}
              />
            ) : null}
          </div>
          {compareLeft && compareRight && compareLeft.id === compareRight.id ? (
            <p className="hint">同じ編成が選ばれています。別の編成を選んでください。</p>
          ) : null}
          {sourceParty && editor && !slotsEqual(sourceParty.slots, editor.slots) ? (
            <p className="hint">
              元の編成「{displayPartyName(sourceParty)}」は保存されたまま残っています。比較欄で元の編成と別案を選べます。
            </p>
          ) : null}
        </section>
      ) : null}

      {deleteState ? (
        <div className="dialog-backdrop">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-party-title">
            <h3 id="delete-party-title">編成を削除しますか？</h3>
            <p>
              {displayPartyName(deleteState.party)}（ID: {shortId(deleteState.party.id)}）を削除します。手持ちの個体は残ります。
            </p>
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
