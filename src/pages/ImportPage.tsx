import { useEffect, useMemo, useRef, useState } from 'react'
import type { Individual } from '../domain/types.ts'
import { matchMainSkillAgainstMaster } from '../ocr/matchMainSkill.ts'
import { recognizeScreenshot } from '../ocr/pipeline.ts'
import type { ScreenKind } from '../ocr/types.ts'
import { useStorage } from '../storage/StorageContext.tsx'
import {
  applyLinkedIndividual,
  clearLinkedAutofill,
  individualOptionLabel,
  similarIndividuals,
  statusLabel,
  type DetailForm,
  type PartySlotForm,
} from './importForms.ts'
import {
  applyManualReview,
  clearQueueFiles,
  confirmItem,
  createQueueItems,
  findIndividualUpdateConflicts,
  isQueueActive,
  itemStatusLabel,
  mergeProcessedQueue,
  processQueueSequentially,
  progressSummary,
  releaseSettledFiles,
  requeueItem,
  saveQueueItem,
  savableItems,
  screenKindLabel,
  skipItem,
  unconfirmItem,
  type ImportQueueItem,
} from './importQueue.ts'

type ProcessState = 'idle' | 'running' | 'review' | 'error'

function IndividualSelectOptions({
  individuals,
  matches,
}: {
  individuals: Individual[]
  matches: Individual[]
}) {
  const matchIds = new Set(matches.map((individual) => individual.id))
  const others = individuals.filter((individual) => !matchIds.has(individual.id))

  if (matches.length === 0) {
    return (
      <>
        {individuals.map((individual) => (
          <option key={individual.id} value={individual.id}>
            {individualOptionLabel(individual)}
          </option>
        ))}
      </>
    )
  }

  return (
    <>
      <optgroup label="候補">
        {matches.map((individual) => (
          <option key={individual.id} value={individual.id}>
            {individualOptionLabel(individual)}
          </option>
        ))}
      </optgroup>
      {others.length > 0 ? (
        <optgroup label="すべての個体">
          {others.map((individual) => (
            <option key={individual.id} value={individual.id}>
              {individualOptionLabel(individual)}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  )
}

function firstReviewableId(items: ImportQueueItem[]): string | null {
  return items.find((item) => item.status === 'ready' || item.status === 'failed')?.id ?? items[0]?.id ?? null
}

export function ImportPage() {
  const storage = useStorage()
  const abortRef = useRef<AbortController | null>(null)
  const generationRef = useRef(0)
  const filesRef = useRef<Map<string, File>>(new Map())
  const itemsRef = useRef<ImportQueueItem[]>([])
  const skippedRef = useRef<Set<string>>(new Set())
  const processingRef = useRef(false)
  const savingRef = useRef(false)
  const [kind, setKind] = useState<ScreenKind>('party')
  const [items, setItems] = useState<ImportQueueItem[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [state, setState] = useState<ProcessState>('idle')
  const [message, setMessage] = useState(
    '編成画面または個体詳細のPNG/JPEGを選んでください。複数枚も選べます。画像は端末内で処理し、処理後に破棄します。',
  )
  const [individuals, setIndividuals] = useState<Individual[]>([])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [conflictAcknowledged, setConflictAcknowledged] = useState(false)

  itemsRef.current = items

  useEffect(() => {
    void storage.listIndividuals().then(setIndividuals).catch(() => {
      setIndividuals([])
    })
  }, [storage])

  const activeItem = items.find((item) => item.id === activeId) ?? null
  const fileName = items.length === 1 ? items[0]?.fileName ?? '' : activeItem?.fileName ?? ''
  const partySlots = activeItem?.partySlots ?? null
  const detailForm = activeItem?.detailForm ?? null
  const meta = activeItem?.meta ?? null
  const progress = progressSummary(items)
  const failedCount = items.filter((item) => item.status === 'failed').length
  const queuedCount = items.filter((item) => item.status === 'queued').length
  const singleImage = items.length === 1
  const conflicts = useMemo(() => findIndividualUpdateConflicts(items), [items])
  const canRetry = state === 'error' && singleImage && activeItem != null && filesRef.current.has(activeItem.id)

  function replaceItems(next: ImportQueueItem[]) {
    itemsRef.current = next
    setItems(next)
  }

  function updateItem(id: string, updater: (item: ImportQueueItem) => ImportQueueItem) {
    replaceItems(itemsRef.current.map((item) => (item.id === id ? updater(item) : item)))
  }

  async function refreshIndividualsAfterSave() {
    try {
      setIndividuals(await storage.listIndividuals())
    } catch {
      // 書き込みは完了済み。再読込の失敗で保存済みフォームを残さない。
    }
  }

  function resetSession(nextMessage: string) {
    abortRef.current?.abort()
    generationRef.current += 1
    processingRef.current = false
    clearQueueFiles(filesRef.current)
    skippedRef.current = new Set()
    replaceItems([])
    setActiveId(null)
    setSaveError(null)
    setConflictAcknowledged(false)
    setState('idle')
    setMessage(nextMessage)
  }

  async function runQueue(
    mode: 'all-pending' | 'failed-only',
    sourceItems = itemsRef.current,
    onlyIds?: string[],
  ) {
    if (savingRef.current) {
      return
    }
    if (processingRef.current) {
      return
    }
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const generation = generationRef.current + 1
    generationRef.current = generation
    processingRef.current = true
    setState('running')
    setSaveError(null)
    setConflictAcknowledged(false)
    setMessage('端末内で読み取っています…')

    try {
      const processed = await processQueueSequentially({
        items: sourceItems,
        files: filesRef.current,
        mode,
        onlyIds,
        recognize: (file, screenKind, options) => recognizeScreenshot(file, screenKind, options),
        signal: controller.signal,
        isSkipped: (id) => skippedRef.current.has(id),
        onItemStart: (item) => {
          if (generation !== generationRef.current) {
            return
          }
          updateItem(item.id, () => item)
          setActiveId((current) => {
            const currentItem = itemsRef.current.find((entry) => entry.id === current)
            if (currentItem && (currentItem.status === 'ready' || currentItem.confirmed)) {
              return current
            }
            return item.id
          })
          setMessage(
            sourceItems.length > 1
              ? `${item.order} / ${sourceItems.length} 枚目を端末内で読み取っています…`
              : '端末内で読み取っています…',
          )
        },
        onItemDone: (item) => {
          if (generation !== generationRef.current) {
            return
          }
          updateItem(item.id, () => item)
        },
      })

      if (generation !== generationRef.current) {
        return
      }

      const merged = mergeProcessedQueue(itemsRef.current, processed)
      replaceItems(merged)
      releaseSettledFiles(filesRef.current, merged)

      if (controller.signal.aborted) {
        const kept = merged.some((item) => item.status === 'ready' || item.confirmed || item.status === 'saved')
        if (!kept) {
          resetSession(
            sourceItems.length > 1
              ? '読み取りを中止しました。保存データは変更していません。'
              : '取り込みをキャンセルしました。保存データは変更していません。',
          )
          return
        }
        setState('review')
        setActiveId(firstReviewableId(merged))
        setMessage('読み取りを中止しました。確認済みの編集は保持しています。保存データは変更していません。')
        return
      }

      const ready = merged.filter((item) => item.status === 'ready')
      const failed = merged.filter((item) => item.status === 'failed')
      setActiveId((current) => {
        const currentItem = merged.find((item) => item.id === current)
        if (currentItem && (currentItem.status === 'ready' || currentItem.confirmed || currentItem.status === 'saved')) {
          return current
        }
        return firstReviewableId(merged)
      })
      if (ready.length === 0 && failed.length > 0 && merged.length === 1) {
        setState('error')
        setMessage(failed[0]?.error ?? '読み取りに失敗しました。手入力で続けられます。')
        return
      }
      if (ready.length === 0 && failed.length > 0) {
        setState('review')
        setMessage('読み取りに失敗した画像があります。再試行するか、手入力やスキップで続けられます。')
        return
      }
      setState('review')
      setMessage(
        merged.length > 1
          ? '画像ごとに結果を確認し、必要な項目を直してから確認済みにしてください。'
          : '読み取り結果を確認し、必要な項目を直してから保存してください。',
      )
    } finally {
      if (generation === generationRef.current) {
        processingRef.current = false
      }
    }
  }

  function startBatch(files: File[]) {
    if (savingRef.current || files.length === 0) {
      return
    }
    const supported = files.filter((file) => file.type === 'image/png' || file.type === 'image/jpeg' || file.type === '')
    if (supported.length === 0) {
      setMessage('PNG または JPEG を選んでください。')
      return
    }
    abortRef.current?.abort()
    generationRef.current += 1
    processingRef.current = false
    clearQueueFiles(filesRef.current)
    skippedRef.current = new Set()
    const nextItems = createQueueItems(supported, kind)
    nextItems.forEach((item, index) => {
      const file = supported[index]
      if (file) {
        filesRef.current.set(item.id, file)
      }
    })
    replaceItems(nextItems)
    setActiveId(nextItems[0]?.id ?? null)
    void runQueue('all-pending', nextItems)
  }

  function onCancel() {
    resetSession('取り込みをキャンセルしました。保存データは変更していません。')
  }

  function onStop() {
    abortRef.current?.abort()
    generationRef.current += 1
    processingRef.current = false
    const nextItems = itemsRef.current.map((item) =>
      item.status === 'running' ? { ...item, status: item.error ? ('failed' as const) : ('queued' as const) } : item,
    )
    replaceItems(nextItems)
    const kept = nextItems.some((item) => item.status === 'ready' || item.confirmed || item.status === 'saved')
    if (!kept) {
      resetSession(
        nextItems.length > 1
          ? '読み取りを中止しました。保存データは変更していません。'
          : '取り込みをキャンセルしました。保存データは変更していません。',
      )
      return
    }
    setState('review')
    setActiveId(firstReviewableId(nextItems))
    setMessage('読み取りを中止しました。確認済みの編集は保持しています。保存データは変更していません。')
  }

  function startManual(itemId?: string) {
    const targetId = itemId ?? activeItem?.id
    if (!targetId) {
      return
    }
    updateItem(targetId, applyManualReview)
    setActiveId(targetId)
    if (processingRef.current || isQueueActive(itemsRef.current)) {
      setState('running')
      setMessage('手入力で項目を埋められます。残りの画像は端末内で読み取り中です。')
      return
    }
    setState('review')
    setMessage('手入力で項目を埋めて保存できます。')
  }

  async function saveCurrent() {
    if (savingRef.current) {
      return
    }
    const targets = savableItems(itemsRef.current, true)
    if (targets.length === 0) {
      setSaveError(
        itemsRef.current.length > 1
          ? '保存する画像を選び、確認済みにしてください。'
          : '保存できる読み取り結果がありません。',
      )
      return
    }
    const currentConflicts = findIndividualUpdateConflicts(
      itemsRef.current.map((item) =>
        itemsRef.current.length === 1 && item.status === 'ready' ? { ...item, confirmed: true, selected: true } : item,
      ),
    )
    if (currentConflicts.length > 0 && !conflictAcknowledged) {
      setSaveError('同じ個体への更新が複数あります。内容を確認してから保存してください。')
      return
    }

    const generation = generationRef.current
    savingRef.current = true
    setSaving(true)
    setSaveError(null)
    try {
      for (const target of targets) {
        const latest = itemsRef.current.find((item) => item.id === target.id)
        if (!latest || latest.status === 'saved') {
          continue
        }
        const saved = await saveQueueItem(storage, latest)
        replaceItems(itemsRef.current.map((item) => (item.id === saved.id ? saved : item)))
      }
      releaseSettledFiles(filesRef.current, itemsRef.current)
      await refreshIndividualsAfterSave()
      if (generation !== generationRef.current) {
        return
      }
      const remaining = itemsRef.current.filter((item) => item.status !== 'saved' && item.status !== 'skipped')
      if (remaining.length === 0) {
        const savedKinds = new Set(itemsRef.current.filter((item) => item.status === 'saved').map((item) => item.kind))
        resetSession(
          itemsRef.current.length === 1
            ? savedKinds.has('party')
              ? '編成を保存しました。'
              : '個体を保存しました。'
            : '選択した内容を保存しました。',
        )
        return
      }
      if (processingRef.current || isQueueActive(itemsRef.current)) {
        setState('running')
        setMessage('選択した内容を保存しました。残りの画像は端末内で読み取り中です。')
        return
      }
      setState('review')
      setActiveId(firstReviewableId(remaining) ?? remaining[0]?.id ?? null)
      setMessage('選択した内容を保存しました。残りの画像を確認できます。')
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '保存できませんでした。')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const detailMatches = useMemo(
    () => (detailForm ? similarIndividuals(individuals, detailForm.nickname, detailForm.level) : []),
    [detailForm, individuals],
  )

  function setPartySlots(nextSlots: PartySlotForm[]) {
    if (!activeItem) {
      return
    }
    updateItem(activeItem.id, (item) => ({ ...unconfirmItem(item), partySlots: nextSlots }))
  }

  function setDetailForm(nextForm: DetailForm) {
    if (!activeItem) {
      return
    }
    updateItem(activeItem.id, (item) => ({ ...unconfirmItem(item), detailForm: nextForm }))
  }

  function setPartyName(nextName: string) {
    if (!activeItem) {
      return
    }
    updateItem(activeItem.id, (item) => ({ ...unconfirmItem(item), partyName: nextName }))
  }

  return (
    <section className="panel">
      <h2>取り込み</h2>
      <p>
        編成画面や個体詳細のスクリーンショットを端末内で読み取ります。複数枚をまとめて選び、画像ごとに確認できます。画像は外部へ送らず、処理後に破棄します。ゲーム画像は画面に表示しません。
      </p>

      <fieldset className="choice-set">
        <legend>画面の種類</legend>
        <label className="choice">
          <input
            type="radio"
            name="screen-kind"
            checked={kind === 'party'}
            onChange={() => setKind('party')}
            disabled={state === 'running' || saving}
          />
          編成画面
        </label>
        <label className="choice">
          <input
            type="radio"
            name="screen-kind"
            checked={kind === 'detail'}
            onChange={() => setKind('detail')}
            disabled={state === 'running' || saving}
          />
          個体詳細
        </label>
      </fieldset>

      <div className="file-field">
        <input
          id="import-file"
          className="visually-hidden"
          type="file"
          accept="image/png,image/jpeg"
          multiple
          disabled={state === 'running' || saving}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? [])
            event.target.value = ''
            if (files.length > 0) {
              startBatch(files)
            }
          }}
        />
        <label className="secondary-button file-button" htmlFor="import-file">
          PNG / JPEG を選ぶ
        </label>
      </div>
      {fileName ? <p className="hint">選択中: {fileName}</p> : null}

      {items.length > 0 ? (
        <div className="import-queue">
          <p className="hint">進捗 {progress.label}</p>
          <ol className="import-queue-list">
            {items.map((item) => (
              <li key={item.id} className={item.id === activeId ? 'is-active' : undefined}>
                <button
                  type="button"
                  className="import-queue-select"
                  onClick={() => setActiveId(item.id)}
                  disabled={saving}
                >
                  {item.order}. {item.fileName}
                </button>
                <p className="hint">
                  順番 {item.order} / {screenKindLabel(item.kind)} / {itemStatusLabel(item.status)}
                  {item.confirmed ? ' / 確認済み' : ''}
                </p>
                <label>
                  画面種別
                  <select
                    aria-label={`画面種別 ${item.order}`}
                    value={item.kind}
                    disabled={state === 'running' || saving || item.status === 'saved'}
                    onChange={(event) => {
                      const nextKind = event.target.value as ScreenKind
                      const file = filesRef.current.get(item.id)
                      updateItem(item.id, (current) => requeueItem(current, nextKind))
                      if (file && item.status !== 'running') {
                        const nextItems = itemsRef.current.map((current) =>
                          current.id === item.id ? requeueItem(current, nextKind) : current,
                        )
                        replaceItems(nextItems)
                        void runQueue('all-pending', nextItems)
                      }
                    }}
                  >
                    <option value="party">編成画面</option>
                    <option value="detail">個体詳細</option>
                  </select>
                </label>
                {item.error ? <p className="hint">{item.error}</p> : null}
                <div className="button-row compact">
                  {item.status === 'ready' && items.length > 1 ? (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={saving}
                      onClick={() => updateItem(item.id, item.confirmed ? unconfirmItem : confirmItem)}
                    >
                      {item.confirmed ? '確認を外す' : '確認済みにする'}
                    </button>
                  ) : null}
                  {item.status === 'failed' && items.length > 1 ? (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={state === 'running' || saving || !filesRef.current.has(item.id)}
                      onClick={() => {
                        void runQueue('failed-only', itemsRef.current, [item.id])
                      }}
                    >
                      この画像を再試行
                    </button>
                  ) : null}
                  {item.status !== 'saved' && item.status !== 'skipped' && item.status !== 'running' ? (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={saving}
                      onClick={() => {
                        skippedRef.current.add(item.id)
                        updateItem(item.id, skipItem)
                        filesRef.current.delete(item.id)
                      }}
                    >
                      スキップ
                    </button>
                  ) : null}
                  {item.status === 'failed' && items.length > 1 ? (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={saving}
                      onClick={() => startManual(item.id)}
                    >
                      手入力で続ける
                    </button>
                  ) : null}
                </div>
                {items.length > 1 && item.status === 'ready' ? (
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={item.selected}
                      disabled={saving}
                      onChange={(event) =>
                        updateItem(item.id, (current) => ({ ...current, selected: event.target.checked }))
                      }
                    />
                    保存する
                  </label>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <p className={`status status-${state === 'error' ? 'error' : state === 'review' ? 'ok' : 'idle'}`} role="status">
        {message}
      </p>
      {meta ? (
        <p className="hint">
          {meta.width}×{meta.height} / {meta.backend} / {Math.round(meta.elapsedMs)} ms
        </p>
      ) : null}

      {state === 'running' ? (
        <button type="button" className="secondary-button" onClick={onStop}>
          中止
        </button>
      ) : null}

      {state === 'error' ? (
        <div className="button-row">
          {canRetry ? (
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                void runQueue('failed-only')
              }}
            >
              再試行
            </button>
          ) : null}
          <button type="button" className="secondary-button" onClick={() => startManual()}>
            手入力で続ける
          </button>
        </div>
      ) : null}

      {queuedCount > 0 && state !== 'running' ? (
        <button
          type="button"
          className="secondary-button"
          disabled={saving}
          onClick={() => {
            void runQueue('all-pending')
          }}
        >
          残りの画像を読み取る
        </button>
      ) : null}

      {failedCount > 0 && state !== 'running' && items.length > 1 ? (
        <button
          type="button"
          className="secondary-button"
          disabled={saving}
          onClick={() => {
            void runQueue('failed-only')
          }}
        >
          失敗した画像だけ再試行
        </button>
      ) : null}

      {partySlots && activeItem ? (
        <div className="stack-form">
          <label>
            編成名
            <input value={activeItem.partyName} onChange={(event) => setPartyName(event.target.value)} />
          </label>
          {partySlots.map((slot, index) => {
            const matches = similarIndividuals(individuals, slot.displayName, slot.level)
            return (
              <fieldset key={`party-slot-${index + 1}`}>
                <legend>
                  {index + 1}枠（
                  {slot.occupancy === 'empty' ? '空き' : slot.occupancy === 'unread' ? '読み取り失敗' : '検出'}）
                </legend>
                <p className="hint">
                  名前: {statusLabel(slot.nameStatus)}
                  {slot.rawName ? ` / 読取「${slot.rawName}」` : ''}
                  {' / '}
                  Lv: {statusLabel(slot.levelStatus)}
                  {slot.rawLevel ? ` / 読取「${slot.rawLevel}」` : ''}
                </p>
                <label>
                  表示名
                  <input
                    value={slot.displayName}
                    onChange={(event) => {
                      const next = [...partySlots]
                      next[index] = { ...slot, displayName: event.target.value }
                      setPartySlots(next)
                    }}
                  />
                </label>
                <label>
                  Lv
                  <input
                    inputMode="decimal"
                    value={slot.level}
                    onChange={(event) => {
                      const next = [...partySlots]
                      next[index] = { ...slot, level: event.target.value }
                      setPartySlots(next)
                    }}
                  />
                </label>
                <label>
                  保存方法
                  <select
                    value={slot.action}
                    onChange={(event) => {
                      const next = [...partySlots]
                      next[index] = {
                        ...slot,
                        action: event.target.value as PartySlotForm['action'],
                      }
                      setPartySlots(next)
                    }}
                  >
                    <option value="create">新規作成</option>
                    <option value="link">既存個体に紐付け</option>
                    <option value="empty">空き枠</option>
                  </select>
                </label>
                {slot.action === 'link' ? (
                  <label>
                    既存個体
                    <select
                      value={slot.linkedId}
                      onChange={(event) => {
                        const next = [...partySlots]
                        next[index] = { ...slot, linkedId: event.target.value }
                        setPartySlots(next)
                      }}
                    >
                      <option value="">選択してください</option>
                      <IndividualSelectOptions individuals={individuals} matches={matches} />
                    </select>
                  </label>
                ) : null}
                {matches.length > 0 ? (
                  <p className="hint">同名だけで上書きしません。紐付ける場合は個体IDを選んでください。</p>
                ) : null}
              </fieldset>
            )
          })}
        </div>
      ) : null}

      {detailForm && activeItem ? (
        <div className="stack-form">
          {detailForm.notes.map((note) => (
            <p className="hint" key={note}>
              {note}
            </p>
          ))}
          {matchMainSkillAgainstMaster({
            ocrRaw: detailForm.ocrMainSkillRaw,
            ocrValue: detailForm.ocrMainSkillValue ?? (detailForm.mainSkill || null),
            species: detailForm.species,
            form: detailForm.form,
            nickname: detailForm.nickname,
          }).notes.map((note) => (
            <p className="hint" key={`skill-match-${note}`}>
              {note}
            </p>
          ))}
          <div className="field-grid">
            <label>
              種族
              <input
                value={detailForm.species}
                onChange={(event) => setDetailForm({ ...detailForm, species: event.target.value })}
              />
            </label>
            <label>
              フォルム
              <input
                value={detailForm.form}
                onChange={(event) => setDetailForm({ ...detailForm, form: event.target.value })}
              />
            </label>
            <label>
              ニックネーム
              <input
                value={detailForm.nickname}
                onChange={(event) => setDetailForm({ ...detailForm, nickname: event.target.value })}
              />
            </label>
            <label>
              Lv
              <input
                inputMode="decimal"
                value={detailForm.level}
                onChange={(event) => setDetailForm({ ...detailForm, level: event.target.value })}
              />
            </label>
            <label>
              SP
              <input
                inputMode="decimal"
                value={detailForm.sp}
                onChange={(event) => setDetailForm({ ...detailForm, sp: event.target.value })}
              />
            </label>
            <label>
              タイプ
              <input
                value={detailForm.type}
                onChange={(event) => setDetailForm({ ...detailForm, type: event.target.value })}
              />
            </label>
            <label>
              得意
              <input
                value={detailForm.specialty}
                onChange={(event) => setDetailForm({ ...detailForm, specialty: event.target.value })}
              />
            </label>
            <label>
              性格
              <input
                value={detailForm.nature}
                onChange={(event) => setDetailForm({ ...detailForm, nature: event.target.value })}
              />
            </label>
          </div>
          <fieldset>
            <legend>食材</legend>
            {detailForm.ingredientNames.map((name, index) => (
              <div className="ingredient-row" key={`import-ingredient-${index + 1}`}>
                <label>
                  食材{index + 1}
                  <input
                    value={name}
                    onChange={(event) => {
                      const next = [...detailForm.ingredientNames] as DetailForm['ingredientNames']
                      next[index] = event.target.value
                      setDetailForm({ ...detailForm, ingredientNames: next })
                    }}
                  />
                </label>
                <label>
                  個数
                  <input
                    inputMode="decimal"
                    value={detailForm.ingredientCounts[index]}
                    onChange={(event) => {
                      const next = [...detailForm.ingredientCounts] as DetailForm['ingredientCounts']
                      next[index] = event.target.value
                      setDetailForm({ ...detailForm, ingredientCounts: next })
                    }}
                  />
                </label>
                {detailForm.ingredientCandidates[index] ? (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      const next = [...detailForm.ingredientNames] as DetailForm['ingredientNames']
                      next[index] = detailForm.ingredientCandidates[index] ?? ''
                      setDetailForm({ ...detailForm, ingredientNames: next })
                    }}
                  >
                    候補「{detailForm.ingredientCandidates[index]}」を使う
                  </button>
                ) : (
                  <p className="hint">要確認</p>
                )}
              </div>
            ))}
          </fieldset>
          <div className="field-grid">
            <label>
              メインスキル
              <input
                value={detailForm.mainSkill}
                onChange={(event) => setDetailForm({ ...detailForm, mainSkill: event.target.value })}
              />
            </label>
            {(() => {
              const match = matchMainSkillAgainstMaster({
                ocrRaw: detailForm.ocrMainSkillRaw,
                ocrValue: detailForm.ocrMainSkillValue ?? (detailForm.mainSkill || null),
                species: detailForm.species,
                form: detailForm.form,
                nickname: detailForm.nickname,
              })
              const candidate = match.reason === 'narrowed' ? match.candidates[0] : undefined
              if (!candidate || candidate === detailForm.mainSkill) {
                return <p className="hint">要確認</p>
              }
              return (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setDetailForm({ ...detailForm, mainSkill: candidate })}
                >
                  候補「{candidate}」を使う
                </button>
              )
            })()}
            <label>
              メインスキルLv
              <input
                inputMode="decimal"
                value={detailForm.mainSkillLevel}
                onChange={(event) => setDetailForm({ ...detailForm, mainSkillLevel: event.target.value })}
              />
            </label>
          </div>
          <fieldset>
            <legend>サブスキル</legend>
            {detailForm.subskills.map((name, index) => (
              <label key={`import-subskill-${index + 1}`}>
                枠{index + 1}
                <input
                  value={name}
                  onChange={(event) => {
                    const next = [...detailForm.subskills]
                    next[index] = event.target.value
                    setDetailForm({ ...detailForm, subskills: next })
                  }}
                />
              </label>
            ))}
          </fieldset>
          <label>
            保存方法
            <select
              value={detailForm.action}
              onChange={(event) =>
                setDetailForm({
                  ...detailForm,
                  action: event.target.value as DetailForm['action'],
                })
              }
            >
              <option value="create">新規作成</option>
              <option value="link">既存個体を更新</option>
            </select>
          </label>
          {detailForm.action === 'link' ? (
            <label>
              既存個体
              <select
                value={detailForm.linkedId}
                onChange={(event) => {
                  const linkedId = event.target.value
                  const baseline = activeItem.detailBaseline ?? detailForm
                  const previous = individuals.find((individual) => individual.id === activeItem.lastLinkedId) ?? null
                  if (!linkedId) {
                    updateItem(activeItem.id, (item) => ({
                      ...unconfirmItem(item),
                      lastLinkedId: null,
                      detailForm: clearLinkedAutofill(detailForm, baseline, previous),
                    }))
                    return
                  }
                  const existing = individuals.find((individual) => individual.id === linkedId)
                  if (!existing) {
                    setDetailForm({ ...detailForm, linkedId })
                    return
                  }
                  updateItem(activeItem.id, (item) => ({
                    ...unconfirmItem(item),
                    lastLinkedId: existing.id,
                    detailForm: applyLinkedIndividual(detailForm, baseline, existing, previous),
                  }))
                }}
              >
                <option value="">選択してください</option>
                <IndividualSelectOptions individuals={individuals} matches={detailMatches} />
              </select>
            </label>
          ) : null}
          {detailMatches.length > 0 ? (
            <p className="hint">同名だけで上書きしません。紐付ける場合は個体IDを選んでください。</p>
          ) : null}
        </div>
      ) : null}

      {conflicts.length > 0 ? (
        <div className="error-banner" role="alert">
          <p>
            同じ個体への更新が競合しています。
            {conflicts.map((conflict) => conflict.fileNames.join('、')).join(' / ')}
            の内容を確認してください。
          </p>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={conflictAcknowledged}
              onChange={(event) => setConflictAcknowledged(event.target.checked)}
            />
            競合を確認した
          </label>
        </div>
      ) : null}

      {saveError ? (
        <div className="error-banner" role="alert">
          <p>{saveError}</p>
        </div>
      ) : null}

      {partySlots || detailForm || items.some((item) => item.status === 'ready') ? (
        <div className="button-row">
          <button type="button" className="primary-button" disabled={saving} onClick={() => void saveCurrent()}>
            {saving ? '保存しています…' : items.length > 1 ? '選択した確認済みを保存' : '保存'}
          </button>
          <button type="button" className="secondary-button" onClick={onCancel} disabled={saving}>
            キャンセル
          </button>
        </div>
      ) : items.length > 0 && state !== 'running' ? (
        <div className="button-row">
          <button type="button" className="secondary-button" onClick={onCancel} disabled={saving}>
            キャンセル
          </button>
        </div>
      ) : null}
    </section>
  )
}
