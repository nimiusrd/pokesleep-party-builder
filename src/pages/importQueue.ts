import type { RecognitionOutput } from '../ocr/pipeline.ts'
import type { ScreenKind } from '../ocr/types.ts'
import type { AppRepository, ImportedPartySlot } from '../storage/repository.ts'
import { rememberIngredientFeature } from '../ocr/featureStore.ts'
import { blankToNull, parseOptionalNumber } from '../domain/text.ts'
import { createEmptyDraft } from '../domain/individual.ts'
import {
  detailFormFromExtraction,
  emptyDetailForm,
  emptyPartyForms,
  mergeLinkedDraft,
  partyFormsFromExtraction,
  toDraft,
  type DetailForm,
  type PartySlotForm,
} from './importForms.ts'

export type ImportItemStatus = 'queued' | 'running' | 'ready' | 'failed' | 'skipped' | 'saved'

export type ImportItemMeta = Pick<RecognitionOutput, 'backend' | 'elapsedMs' | 'width' | 'height'>

export type ImportQueueItem = {
  id: string
  fileName: string
  order: number
  kind: ScreenKind
  status: ImportItemStatus
  error: string | null
  selected: boolean
  confirmed: boolean
  savedIndividualId: string | null
  savedPartyId: string | null
  partyName: string
  partySlots: PartySlotForm[] | null
  detailForm: DetailForm | null
  detailBaseline: DetailForm | null
  lastLinkedId: string | null
  features: Array<number[] | null>
  meta: ImportItemMeta | null
}

export type ImportConflict = {
  individualId: string
  itemIds: string[]
  fileNames: string[]
}

export function screenKindLabel(kind: ScreenKind): string {
  return kind === 'party' ? '編成画面' : '個体詳細'
}

export function itemStatusLabel(status: ImportItemStatus): string {
  if (status === 'queued') {
    return '待機'
  }
  if (status === 'running') {
    return '処理中'
  }
  if (status === 'ready') {
    return '確認待ち'
  }
  if (status === 'failed') {
    return '失敗'
  }
  if (status === 'skipped') {
    return 'スキップ'
  }
  return '保存済み'
}

export function createQueueItems(files: File[], defaultKind: ScreenKind): ImportQueueItem[] {
  return files.map((file, index) => ({
    id: crypto.randomUUID(),
    fileName: file.name,
    order: index + 1,
    kind: defaultKind,
    status: 'queued',
    error: null,
    selected: true,
    confirmed: false,
    savedIndividualId: null,
    savedPartyId: null,
    partyName: '取り込んだ編成',
    partySlots: null,
    detailForm: null,
    detailBaseline: null,
    lastLinkedId: null,
    features: [],
    meta: null,
  }))
}

export function progressSummary(items: ImportQueueItem[]): { done: number; total: number; label: string } {
  const total = items.length
  const done = items.filter((item) => item.status !== 'queued' && item.status !== 'running').length
  return {
    done,
    total,
    label: total === 0 ? '0 / 0' : `${done} / ${total}`,
  }
}

export function itemsToProcess(
  items: ImportQueueItem[],
  mode: 'all-pending' | 'failed-only',
  onlyIds?: string[],
): ImportQueueItem[] {
  return items.filter((item) => {
    if (onlyIds && !onlyIds.includes(item.id)) {
      return false
    }
    if (item.status === 'saved' || item.status === 'skipped' || item.confirmed) {
      return false
    }
    if (mode === 'failed-only') {
      return item.status === 'failed'
    }
    return item.status === 'queued' || item.status === 'failed'
  })
}

export function isQueueActive(items: ImportQueueItem[]): boolean {
  return items.some((item) => item.status === 'running' || item.status === 'queued')
}

export function mergeProcessedQueue(current: ImportQueueItem[], processed: ImportQueueItem[]): ImportQueueItem[] {
  const processedById = new Map(processed.map((item) => [item.id, item]))
  return current.map((item) => {
    const next = processedById.get(item.id)
    if (!next) {
      return item
    }
    if (item.status === 'saved' || item.status === 'skipped' || item.confirmed) {
      return item
    }
    if (item.status === 'ready' && (item.detailForm || item.partySlots)) {
      return item
    }
    return next
  })
}

export function applyRecognitionSuccess(item: ImportQueueItem, result: RecognitionOutput): ImportQueueItem {
  const next: ImportQueueItem = {
    ...item,
    status: 'ready',
    error: null,
    selected: true,
    confirmed: false,
    features: result.features,
    meta: {
      backend: result.backend,
      elapsedMs: result.elapsedMs,
      width: result.width,
      height: result.height,
    },
    partySlots: null,
    detailForm: null,
    detailBaseline: null,
    lastLinkedId: null,
  }

  if (item.kind === 'party' && result.party) {
    next.partySlots = partyFormsFromExtraction(result.party)
  }
  if (item.kind === 'detail' && result.detail) {
    const form = detailFormFromExtraction(result.detail)
    next.detailForm = form
    next.detailBaseline = form
  }
  return next
}

function recognitionErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (/could not be decoded|decode/i.test(error.message)) {
      return '画像を展開できませんでした。 手入力で続けることもできます。'
    }
    return `${error.message} 手入力で続けることもできます。`
  }
  return '読み取りに失敗しました。手入力で続けられます。'
}

export function applyRecognitionFailure(item: ImportQueueItem, error: unknown): ImportQueueItem {
  const message = recognitionErrorMessage(error)
  return {
    ...item,
    status: 'failed',
    error: message,
    confirmed: false,
    features: [],
    meta: null,
    partySlots: null,
    detailForm: null,
    detailBaseline: null,
    lastLinkedId: null,
  }
}

export function applyManualReview(item: ImportQueueItem): ImportQueueItem {
  if (item.kind === 'party') {
    return {
      ...item,
      status: 'ready',
      error: null,
      selected: true,
      confirmed: false,
      features: [],
      partySlots: emptyPartyForms(),
      detailForm: null,
      detailBaseline: null,
      lastLinkedId: null,
    }
  }
  const form = emptyDetailForm()
  return {
    ...item,
    status: 'ready',
    error: null,
    selected: true,
    confirmed: false,
    features: [],
    partySlots: null,
    detailForm: form,
    detailBaseline: form,
    lastLinkedId: null,
  }
}

export function skipItem(item: ImportQueueItem): ImportQueueItem {
  if (item.status === 'saved') {
    return item
  }
  return {
    ...item,
    status: 'skipped',
    selected: false,
    confirmed: false,
  }
}

export function confirmItem(item: ImportQueueItem): ImportQueueItem {
  if (item.status !== 'ready' || item.savedIndividualId || item.savedPartyId) {
    return item
  }
  return {
    ...item,
    confirmed: true,
    selected: true,
    status: 'ready',
  }
}

export function unconfirmItem(item: ImportQueueItem): ImportQueueItem {
  if (item.status === 'saved') {
    return item
  }
  return {
    ...item,
    confirmed: false,
  }
}

export function findIndividualUpdateConflicts(items: ImportQueueItem[]): ImportConflict[] {
  const groups = new Map<string, ImportQueueItem[]>()
  for (const item of items) {
    if (!item.selected || !item.confirmed || item.status === 'skipped' || item.status === 'saved') {
      continue
    }
    if (item.kind !== 'detail' || !item.detailForm || item.detailForm.action !== 'link' || !item.detailForm.linkedId) {
      continue
    }
    const current = groups.get(item.detailForm.linkedId) ?? []
    current.push(item)
    groups.set(item.detailForm.linkedId, current)
  }

  return [...groups.entries()]
    .filter(([, grouped]) => grouped.length > 1)
    .map(([individualId, grouped]) => ({
      individualId,
      itemIds: grouped.map((item) => item.id),
      fileNames: grouped.map((item) => item.fileName),
    }))
}

export function savableItems(items: ImportQueueItem[], singleImageCompat: boolean): ImportQueueItem[] {
  return items.filter((item) => {
    if (item.status === 'saved' || item.status === 'skipped' || item.status !== 'ready') {
      return false
    }
    if (singleImageCompat && items.length === 1) {
      return item.selected
    }
    return item.selected && item.confirmed
  })
}

function partySlotsFromForms(slots: PartySlotForm[]): [
  ImportedPartySlot,
  ImportedPartySlot,
  ImportedPartySlot,
  ImportedPartySlot,
  ImportedPartySlot,
] {
  return slots.map((slot, index) => {
    if (slot.action === 'empty') {
      return { type: 'empty' } satisfies ImportedPartySlot
    }
    if (slot.action === 'link') {
      if (!slot.linkedId) {
        throw new Error(`${index + 1}枠で紐付ける個体を選んでください。`)
      }
      return { type: 'link', id: slot.linkedId } satisfies ImportedPartySlot
    }
    return {
      type: 'create',
      draft: {
        ...createEmptyDraft(),
        nickname: blankToNull(slot.displayName),
        level: parseOptionalNumber(slot.level),
      },
    } satisfies ImportedPartySlot
  }) as [ImportedPartySlot, ImportedPartySlot, ImportedPartySlot, ImportedPartySlot, ImportedPartySlot]
}

export async function saveQueueItem(
  storage: AppRepository,
  item: ImportQueueItem,
): Promise<ImportQueueItem> {
  if (item.status === 'saved' || item.savedIndividualId || item.savedPartyId) {
    return { ...item, status: 'saved', selected: false }
  }
  if (item.status !== 'ready') {
    throw new Error(`${item.fileName} はまだ保存できる状態ではありません。`)
  }

  if (item.kind === 'party') {
    if (!item.partySlots) {
      throw new Error(`${item.fileName} の編成内容がありません。`)
    }
    const party = await storage.saveImportedParty({
      id: crypto.randomUUID(),
      name: item.partyName,
      slots: partySlotsFromForms(item.partySlots),
    })
    return {
      ...item,
      status: 'saved',
      selected: false,
      confirmed: true,
      savedPartyId: party.id,
    }
  }

  if (!item.detailForm) {
    throw new Error(`${item.fileName} の個体内容がありません。`)
  }
  const draft = toDraft(item.detailForm)
  let savedId: string
  if (item.detailForm.action === 'link') {
    if (!item.detailForm.linkedId) {
      throw new Error('紐付ける個体を選んでください。')
    }
    const existing = await storage.getIndividual(item.detailForm.linkedId)
    if (!existing) {
      throw new Error('紐付ける個体が見つかりません。')
    }
    const saved = await storage.saveIndividual({ ...mergeLinkedDraft(existing, draft), id: existing.id })
    savedId = saved.id
  } else {
    const created = await storage.createIndividual(draft)
    savedId = created.id
  }

  try {
    await Promise.all(
      item.detailForm.ingredientNames.map(async (name, index) => {
        const feature = item.features[index]
        if (name.trim() && feature) {
          await rememberIngredientFeature(name, feature)
        }
      }),
    )
  } catch {
    // 個体保存は完了済み。特徴量学習の失敗で再作成させない。
  }

  return {
    ...item,
    status: 'saved',
    selected: false,
    confirmed: true,
    savedIndividualId: savedId,
    features: [],
  }
}

export function requeueItem(item: ImportQueueItem, kind: ScreenKind = item.kind): ImportQueueItem {
  if (item.status === 'saved') {
    return item
  }
  return {
    ...item,
    kind,
    status: 'queued',
    error: null,
    confirmed: false,
    selected: true,
    partySlots: item.confirmed ? item.partySlots : null,
    detailForm: item.confirmed ? item.detailForm : null,
    detailBaseline: item.confirmed ? item.detailBaseline : null,
    features: item.confirmed ? item.features : [],
    meta: item.confirmed ? item.meta : null,
  }
}

export type SequentialRecognize = (
  file: File,
  kind: ScreenKind,
  options: { signal?: AbortSignal },
) => Promise<RecognitionOutput>

export async function processQueueSequentially(options: {
  items: ImportQueueItem[]
  files: Map<string, File>
  mode: 'all-pending' | 'failed-only'
  onlyIds?: string[]
  recognize: SequentialRecognize
  signal: AbortSignal
  isSkipped?: (id: string) => boolean
  onItemStart?: (item: ImportQueueItem) => void
  onItemDone?: (item: ImportQueueItem) => void
}): Promise<ImportQueueItem[]> {
  const next = options.items.map((item) => ({ ...item }))
  const targets = itemsToProcess(next, options.mode, options.onlyIds)

  for (const target of targets) {
    if (options.signal.aborted) {
      break
    }
    const index = next.findIndex((item) => item.id === target.id)
    if (index < 0) {
      continue
    }
    const current = next[index]
    if (
      !current ||
      current.confirmed ||
      current.status === 'saved' ||
      current.status === 'skipped' ||
      options.isSkipped?.(current.id)
    ) {
      if (current && options.isSkipped?.(current.id)) {
        next[index] = skipItem(current)
      }
      continue
    }
    const file = options.files.get(current.id)
    if (!file) {
      next[index] = applyRecognitionFailure(current, new Error('画像を読み込めませんでした。'))
      options.onItemDone?.(next[index]!)
      continue
    }

    next[index] = { ...current, status: 'running', error: null }
    options.onItemStart?.(next[index]!)

    try {
      const result = await options.recognize(file, current.kind, { signal: options.signal })
      if (options.signal.aborted) {
        next[index] = { ...current, status: current.status === 'failed' ? 'failed' : 'queued' }
        break
      }
      next[index] = applyRecognitionSuccess(current, result)
    } catch (error) {
      if (options.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        next[index] = { ...current, status: current.status === 'failed' ? 'failed' : 'queued' }
        break
      }
      next[index] = applyRecognitionFailure(current, error)
    }

    options.onItemDone?.(next[index]!)
  }

  return next
}

export function releaseSettledFiles(files: Map<string, File>, items: ImportQueueItem[]): void {
  for (const item of items) {
    if (item.status === 'saved' || item.status === 'skipped') {
      files.delete(item.id)
    }
  }
}

export function clearQueueFiles(files: Map<string, File>): void {
  files.clear()
}
