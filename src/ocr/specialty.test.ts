import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { extractDetail } from './extractDetail.ts'
import { estimateBerryCount, inferSpecialty, specialtyAgreement } from './specialty.ts'
import { selectedSpecies, suggestSpeciesForms, type SpeciesEvidence } from './suggestSpecies.ts'

const base = { level: 9, subskills: [], displayed: 2, first: 1 }
const levels = [10, 25, 50, 70, 80]
const skill = 'きのみの数S'
const other = '最大所持数アップS'
const empty: SpeciesEvidence = { type: '', specialty: '', mainSkill: '', displayName: '', ingredients: [] }

describe('estimated berry count', () => {
  it.each([['きのみ', 2], ['食材', 1], ['スキル', 1], ['オール', 2]] as const)(
    'uses the base count for %s and adds one only at the unlock level', (specialty, count) => {
      for (const unlock of levels) {
        const subskills = levels.map((lv) => lv === unlock ? skill : other)
        expect(estimateBerryCount(specialty, { level: unlock - 1, subskills })?.count).toBe(count)
        expect(estimateBerryCount(specialty, { level: unlock, subskills })?.count).toBe(count + 1)
      }
    },
  )

  it('can rule out the bonus without a level or confirm it from explicit unlocks', () => {
    const cropped = { level: null, subskills: levels.map(() => other) }
    expect(estimateBerryCount('食材', cropped)?.count).toBe(1)
    const partial = { level: null, subskills: [other, skill] }
    expect(estimateBerryCount('食材', partial)).toBeNull()
    expect(estimateBerryCount('食材', { ...partial, locks: [null, true] })?.count).toBe(1)
    expect(estimateBerryCount('食材', { ...partial, locks: [null, false] })?.count).toBe(2)
    expect(estimateBerryCount('食材', { ...partial, locks: [true, false] })).toBeNull()
  })

  it('holds an unknown specialty, a possibly active unread slot or contradictory unlocks', () => {
    expect(estimateBerryCount('', { level: 9, subskills: [] })).toBeNull()
    expect(estimateBerryCount('きのみ', { level: 10, subskills: [null] })).toBeNull()
    expect(estimateBerryCount('きのみ', { level: 25, subskills: [skill], locks: [false, true] })).toBeNull()
    expect(estimateBerryCount('きのみ', { level: 25, subskills: [null, skill] })?.count).toBe(3)
  })

  it('normalizes lower-case skill grades while retaining the original reading', () => {
    const boxes = ['きのみの数s', 'おてつだいスピードs'].map((text, i) =>
      ({ text, x: 60 + i * 500, y: 200, width: 300, height: 30, score: 0.96 }))
    const result = extractDetail(boxes, { width: 1000, height: 600 })
    expect(result.subskills[0]).toMatchObject({ raw: boxes[0].text, value: skill, status: 'corrected' })
    expect(result.subskills[1]).toMatchObject({ raw: boxes[1].text, value: 'おてつだいスピードS', status: 'corrected' })
  })
})

describe('specialty evidence from observed counts', () => {
  it.each([
    [2, 1, ['きのみ']], [1, 2, ['食材']], [1, 1, ['スキル']], [2, 2, ['オール']],
    [2, null, ['きのみ', 'オール']], [1, null, ['食材', 'スキル']],
    [null, 1, ['きのみ', 'スキル']], [null, 2, ['食材', 'オール']],
    [0, 1, ['きのみ', 'スキル']], [1, 3, ['食材', 'スキル']],
    [null, null, ['きのみ', '食材', 'スキル', 'オール']],
  ] as const)('uses displayed %s with first slot %s', (displayed, first, candidates) => {
    expect(inferSpecialty({ ...base, displayed, first }).candidates).toEqual(candidates)
  })

  it.each(levels)('corrects only at and after Lv.%i', (unlock) => {
    const subskills = levels.map((lv) => lv === unlock ? skill : other)
    for (const level of [unlock - 1, unlock, unlock + 1]) {
      const result = inferSpecialty({ ...base, level, subskills })
      expect(result.corrected).toEqual(level < unlock ? [2] : [1])
      expect(result.candidates).toEqual(level < unlock ? ['きのみ'] : ['スキル'])
    }
  })

  it('uses only feasible corrections with unread skills or level, preserving independent food evidence', () => {
    for (const [displayed, corrected] of [[1, [1]], [2, [2, 1]], [3, [2]]] as const) {
      for (const level of [10, null, 101]) {
        expect(inferSpecialty({ ...base, displayed, level }).corrected).toEqual(corrected)
      }
    }
    expect(inferSpecialty({ ...base, level: 25, subskills: [null, skill] }).corrected).toEqual([1])
    for (const input of [
      { displayed: 3 }, { displayed: 1, level: 10, subskills: [skill] },
      { level: 10, subskills: [skill], locks: [true] }, { locks: [false] },
    ]) {
      expect(inferSpecialty({ ...base, ...input })).toMatchObject({ corrected: [], candidates: ['きのみ', 'スキル'] })
    }
  })

  it('never unlocks a skill from a simulation target', () => {
    const input = { ...base, subskills: [skill], targetLevel: 9 }
    const simulated = { ...input, targetLevel: 100 }
    expect(inferSpecialty(simulated)).toEqual(inferSpecialty(input))
    expect(inferSpecialty(simulated).corrected).toEqual([2])
  })

  it('keeps the generated specialty through arbitrary missing fields and skill boundaries', () => {
    fc.assert(fc.property(fc.constantFrom('きのみ', 'スキル', '食材', 'オール'), fc.integer({ min: 1, max: 100 }),
      fc.integer({ min: -1, max: 4 }), fc.integer({ min: 0, max: 255 }), (name, level, slot, mask) => {
        const bonus = slot >= 0 && levels[slot] <= level ? 1 : 0
        const displayed = (name === 'きのみ' || name === 'オール' ? 2 : 1) + bonus
        const first = name === '食材' || name === 'オール' ? 2 : 1
        const subskills = levels.map((_, i) => mask & (1 << i) ? null : i === slot ? skill : other)
        const result = inferSpecialty({ level: mask & 32 ? null : level, subskills,
          displayed: mask & 64 ? null : displayed, first: mask & 128 ? null : first })
        expect(result.candidates).toContain(name)
        expect(specialtyAgreement(result, name, true)).not.toBe(false)
      }), { numRuns: 800 })
  })
})

describe('berry and ingredient rows', () => {
  const size = { width: 1000, height: 1600 }
  const box = (text: string, x: number, y: number, score = 1) => ({ text, x, y, width: 40, height: 30, score })
  const labels = [box('きのみ', 160, 300), box('食材', 160, 460)]
  it.each(['xl', '×1', 'Ｘ１'])('keeps %s separate from the three food columns', (text) => {
    const result = extractDetail([...labels, box(text, 525, 350), box('×2', 525, 510),
      box('×5', 689, 510), box('×7', 853, 510), box('Lv.10ロック', 120, 1170),
      box('Lv.25', 600, 1170), box('解放済み', 650, 1170)], size)
    expect(result.berryCount).toMatchObject({ value: 1, status: 'ok', raw: text })
    expect(result.ingredients.map((item) => item.count.value)).toEqual([2, 5, 7])
    expect(result.subskillLocks).toEqual([true, false, null, null, null])
  })
  it('recognizes a split quantity, preserves missing first slot and rejects an ambiguous row', () => {
    const result = extractDetail([...labels, box('×', 490, 350), box('l', 534, 350),
      box('x1', 689, 510), box('×2', 853, 510)], size)
    expect(result.berryCount?.value).toBe(1)
    expect(result.ingredients.map((item) => item.count.value)).toEqual([null, 1, 2])
    expect(extractDetail([...labels, box('×2', 525, 510)], size).ingredients[0].count.value).toBe(2)
    const ambiguous = extractDetail([box('×2', 525, 350), box('×5', 689, 350),
      box('xl', 525, 510), box('×4', 689, 510)], size)
    expect(ambiguous.ingredients[0].count.value).toBeNull()
    for (const boxes of [
      [box('×2', 525, 350)], [...labels, box('×2', 525, 510)], [...labels, box('×2', 689, 350)],
      [...labels, box('×2', 525, 350), box('xl', 525, 350)],
      [...labels, box('×2', 525, 350), box('xl', 689, 350)],
      [...labels, box('×2', 525, 350, 0.3)], [...labels, box('×9', 525, 350)],
    ]) expect(extractDetail(boxes, size).berryCount?.status).not.toBe('ok')
  })
})

describe('ranking independent observations', () => {
  const wooper = { ...empty, displayName: 'ウパー', ingredients: [{ name: null, count: 2 }] }
  const find = (evidence: SpeciesEvidence) => suggestSpeciesForms(evidence)
    .find(({ entry }) => entry.species === 'ウパー' && entry.form === null)!
  it('counts manual overrides and observations once, including nickname and conflicting species names', () => {
    const inferredSpecialty = inferSpecialty({ ...base, displayed: 1, first: 2 })
    const guessed = { ...wooper, berryType: 'みず', inferredSpecialty }
    const original = find(wooper)
    expect(find(guessed).score).toBe(original.score + 5)
    expect(find({ ...guessed, type: 'どく', specialty: 'スキル' }).score).toBe(original.score - 5)
    expect(find({ ...guessed, type: 'みず', specialty: '食材' }).score).toBe(original.score + 5)
    expect(find({ ...wooper, inferredSpecialty: inferSpecialty({ ...base, displayed: null, first: 2 }) })).toEqual(original)
    expect(find({ ...guessed, inferredSpecialty: inferSpecialty({ ...base, first: 2 }) }).conflicts)
      .toContain('得意ときのみ個数が不一致')
    for (const displayName of ['ピカチュウ', 'ニックネーム', '未収録']) {
      const input = { ...guessed, displayName }
      expect(find(input).score).toBe(original.score + 3)
      expect(suggestSpeciesForms(input)).toEqual(suggestSpeciesForms(input))
      expect(suggestSpeciesForms(input).some((item) => item.sameName)).toBe(displayName === 'ピカチュウ')
    }
  })
  it('compares the registered specialty equally across forms before breaking ties by inventory', () => {
    const form = suggestSpeciesForms({ ...empty, displayName: 'ピカチュウ' })
      .find(({ entry }) => entry.id === '0025-halloween-orange')!.entry
    const observed = {
      ...empty, berryType: form.type, mainSkill: form.mainSkill!, ingredients: form.slots.map((slot) => slot.known[0]),
      inventory: { observedInventory: form.baseInventory, level: 9, ribbonBonus: 0, subskills: [] },
    }
    const ranked = suggestSpeciesForms({ ...observed, inferredSpecialty: inferSpecialty(base) })
    const sameForm = ranked.find((candidate) => candidate.entry.id === form.id)!
    const regular = ranked.find((candidate) => candidate.entry === selectedSpecies('ピカチュウ', ''))!
    for (const item of [sameForm, regular]) {
      expect(item.matches).toContain('得意ときのみ個数が一致')
    }
    expect(sameForm.score).toBe(regular.score)
    expect(sameForm.inventoryRank).toBe('match')
    expect(ranked.slice(0, 3).map(({ entry }) => entry.id)).toContain(form.id)
  })

  it('does not change order without evidence or reject flexible and unregistered initial slots', () => {
    const inferredSpecialty = inferSpecialty({ ...base, first: null, displayed: null })
    expect(suggestSpeciesForms({ ...wooper, berryType: null, inferredSpecialty })).toEqual(suggestSpeciesForms(wooper))
    expect(specialtyAgreement(inferSpecialty(base), '不明', false)).toBeNull()
    for (const displayName of ['ミュウ', 'ダークライ']) {
      const item = suggestSpeciesForms({ ...empty, displayName, inferredSpecialty: inferSpecialty(base),
        ingredients: [{ name: 'マメミート', count: 1 }] }).find((item) => item.sameName)!
      expect(item.conflicts).toEqual([])
      expect(item.score).toBe(4)
    }
  })
})
