import { describe, expect, it, vi } from 'vitest'
import { createEmptyDraft } from '../domain/individual.ts'
import { createIndexedDbRepository } from '../storage/repository.ts'
import type { RecognitionOutput } from '../ocr/pipeline.ts'
import type { DetailExtraction } from '../ocr/types.ts'
import {
  applyRecognitionFailure,
  applyRecognitionSuccess,
  confirmItem,
  createQueueItems,
  findIndividualUpdateConflicts,
  mergeProcessedQueue,
  processQueueSequentially,
  saveQueueItem,
  skipItem,
  type ImportQueueItem,
} from './importQueue.ts'

function detailExtraction(nickname: string): DetailExtraction {
  return {
    kind: 'detail',
    nickname: { raw: nickname, value: nickname, status: 'ok', score: 0.9 },
    speciesHint: { raw: null, value: null, status: 'unread', score: null },
    level: { raw: '10', value: 10, status: 'ok', score: 0.9 },
    sp: { raw: '1', value: 1, status: 'ok', score: 0.9 },
    nature: { raw: null, value: null, status: 'unread', score: null },
    mainSkill: { raw: null, value: null, status: 'unread', score: null },
    mainSkillLevel: { raw: null, value: null, status: 'unread', score: null },
    ingredients: [
      {
        name: { raw: null, value: null, status: 'needs-review', score: null },
        count: { raw: null, value: null, status: 'unread', score: null },
        candidate: null,
        candidateScore: null,
      },
      {
        name: { raw: null, value: null, status: 'needs-review', score: null },
        count: { raw: null, value: null, status: 'unread', score: null },
        candidate: null,
        candidateScore: null,
      },
      {
        name: { raw: null, value: null, status: 'needs-review', score: null },
        count: { raw: null, value: null, status: 'unread', score: null },
        candidate: null,
        candidateScore: null,
      },
    ],
    subskills: [
      { raw: null, value: null, status: 'unread', score: null },
      { raw: null, value: null, status: 'unread', score: null },
      { raw: null, value: null, status: 'unread', score: null },
      { raw: null, value: null, status: 'unread', score: null },
      { raw: null, value: null, status: 'unread', score: null },
    ],
  }
}

function detailResult(nickname: string): RecognitionOutput {
  return {
    kind: 'detail',
    backend: 'wasm',
    elapsedMs: 8,
    width: 100,
    height: 200,
    features: [],
    detail: detailExtraction(nickname),
  }
}

function filesFor(items: ImportQueueItem[], names: string[]): Map<string, File> {
  return new Map(items.map((item, index) => [item.id, new File([names[index] ?? 'x'], names[index] ?? 'x.png', { type: 'image/png' })]))
}

describe('import queue', () => {
  it('processes mixed valid and corrupt images sequentially and retries only failures', async () => {
    const files = [
      new File(['ok-a'], 'ok-a.png', { type: 'image/png' }),
      new File(['bad'], 'bad.png', { type: 'image/png' }),
      new File(['ok-b'], 'ok-b.png', { type: 'image/png' }),
    ]
    const items = createQueueItems(files, 'detail')
    const fileMap = filesFor(items, files.map((file) => file.name))
    let concurrent = 0
    let maxConcurrent = 0
    const recognize = vi.fn(async (file: File) => {
      concurrent += 1
      maxConcurrent = Math.max(maxConcurrent, concurrent)
      await Promise.resolve()
      concurrent -= 1
      if (file.name === 'bad.png') {
        throw new Error('画像を展開できませんでした。')
      }
      return detailResult(file.name)
    })

    const first = await processQueueSequentially({
      items,
      files: fileMap,
      mode: 'all-pending',
      recognize,
      signal: new AbortController().signal,
    })

    expect(maxConcurrent).toBe(1)
    expect(first.map((item) => item.status)).toEqual(['ready', 'failed', 'ready'])
    expect(recognize).toHaveBeenCalledTimes(3)

    recognize.mockImplementation(async (file: File) => detailResult(`retry-${file.name}`))
    const retried = await processQueueSequentially({
      items: first,
      files: fileMap,
      mode: 'failed-only',
      recognize,
      signal: new AbortController().signal,
    })

    expect(retried.map((item) => item.status)).toEqual(['ready', 'ready', 'ready'])
    expect(retried[0]?.detailForm?.nickname).toBe('ok-a.png')
    expect(retried[1]?.detailForm?.nickname).toBe('retry-bad.png')
    expect(retried[2]?.detailForm?.nickname).toBe('ok-b.png')
    expect(recognize.mock.calls.filter((call) => (call[0] as File).name === 'ok-a.png')).toHaveLength(1)
  })

  it('keeps confirmed edits when a mid-run cancel stops later images', async () => {
    const files = [
      new File(['one'], 'one.png', { type: 'image/png' }),
      new File(['two'], 'two.png', { type: 'image/png' }),
      new File(['three'], 'three.png', { type: 'image/png' }),
    ]
    const items = createQueueItems(files, 'detail')
    const fileMap = filesFor(items, files.map((file) => file.name))
    const controller = new AbortController()
    const recognize = vi.fn(async (file: File) => {
      if (file.name === 'two.png') {
        controller.abort()
        throw new DOMException('読み取りを中止しました。', 'AbortError')
      }
      return detailResult(file.name)
    })

    const processed = await processQueueSequentially({
      items,
      files: fileMap,
      mode: 'all-pending',
      recognize,
      signal: controller.signal,
    })

    const confirmed = confirmItem({
      ...processed[0]!,
      detailForm: { ...processed[0]!.detailForm!, nickname: '確認済み' },
    })
    expect(processed[0]?.status).toBe('ready')
    expect(processed[1]?.status).toBe('queued')
    expect(processed[2]?.status).toBe('queued')
    expect(confirmed.detailForm?.nickname).toBe('確認済み')
    expect(confirmed.confirmed).toBe(true)
  })

  it('does not double-register a saved item when save is retried', async () => {
    const repository = createIndexedDbRepository()
    const item = applyRecognitionSuccess(createQueueItems([new File(['a'], 'a.png', { type: 'image/png' })], 'detail')[0]!, detailResult('すず'))
    const saved = await saveQueueItem(repository, item)
    const again = await saveQueueItem(repository, saved)

    expect(saved.status).toBe('saved')
    expect(again.savedIndividualId).toBe(saved.savedIndividualId)
    expect(await repository.listIndividuals()).toHaveLength(1)
  })

  it('warns when two confirmed updates target the same individual', async () => {
    const repository = createIndexedDbRepository()
    const existing = await repository.createIndividual({
      ...createEmptyDraft(),
      nickname: '共有',
    })
    const files = [
      new File(['a'], 'a.png', { type: 'image/png' }),
      new File(['b'], 'b.png', { type: 'image/png' }),
    ]
    const items = createQueueItems(files, 'detail').map((item, index) =>
      confirmItem({
        ...applyRecognitionSuccess(item, detailResult(index === 0 ? 'いち' : 'に')),
        detailForm: {
          ...applyRecognitionSuccess(item, detailResult(index === 0 ? 'いち' : 'に')).detailForm!,
          action: 'link',
          linkedId: existing.id,
        },
      }),
    )

    expect(findIndividualUpdateConflicts(items)).toEqual([
      {
        individualId: existing.id,
        itemIds: items.map((item) => item.id),
        fileNames: ['a.png', 'b.png'],
      },
    ])
  })

  it('retries only the requested failed image when onlyIds is set', async () => {
    const files = [
      new File(['bad-a'], 'bad-a.png', { type: 'image/png' }),
      new File(['bad-b'], 'bad-b.png', { type: 'image/png' }),
    ]
    const items = createQueueItems(files, 'detail').map((item) =>
      applyRecognitionFailure(item, new Error('画像を展開できませんでした。')),
    )
    const fileMap = filesFor(items, files.map((file) => file.name))
    const recognize = vi.fn(async (file: File) => detailResult(file.name))

    const retried = await processQueueSequentially({
      items,
      files: fileMap,
      mode: 'failed-only',
      onlyIds: [items[0]!.id],
      recognize,
      signal: new AbortController().signal,
    })

    expect(recognize).toHaveBeenCalledTimes(1)
    expect((recognize.mock.calls[0]?.[0] as File).name).toBe('bad-a.png')
    expect(retried.map((item) => item.status)).toEqual(['ready', 'failed'])
  })

  it('keeps confirmed edits and saved items when merging a stale processing snapshot', () => {
    const items = createQueueItems(
      [new File(['a'], 'a.png', { type: 'image/png' }), new File(['b'], 'b.png', { type: 'image/png' })],
      'detail',
    )
    const ready = applyRecognitionSuccess(items[0]!, detailResult('元の名前'))
    const confirmed = confirmItem({
      ...ready,
      detailForm: { ...ready.detailForm!, nickname: '編集済み' },
    })
    const saved = {
      ...applyRecognitionSuccess(items[1]!, detailResult('保存済み')),
      status: 'saved' as const,
      savedIndividualId: 'saved-id',
      confirmed: true,
    }
    const stale = [
      applyRecognitionSuccess(items[0]!, detailResult('元の名前')),
      applyRecognitionSuccess(items[1]!, detailResult('保存済み')),
    ]

    const merged = mergeProcessedQueue([confirmed, saved], stale)
    expect(merged[0]?.detailForm?.nickname).toBe('編集済み')
    expect(merged[0]?.confirmed).toBe(true)
    expect(merged[1]?.status).toBe('saved')
    expect(merged[1]?.savedIndividualId).toBe('saved-id')
  })

  it('skips an image without treating it as a save target', () => {
    const item = applyRecognitionFailure(
      createQueueItems([new File(['bad'], 'bad.png', { type: 'image/png' })], 'detail')[0]!,
      new Error('破損'),
    )
    expect(skipItem(item).status).toBe('skipped')
    expect(skipItem(item).selected).toBe(false)
  })
})
