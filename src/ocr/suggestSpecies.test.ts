import { describe, expect, it } from 'vitest'
import { inferSpecialty } from './specialty.ts'
import {
  hasSpeciesEvidence, leadingSpecies, orderSpeciesSuggestions, selectedSpecies, speciesTieHints, speciesToPrefill,
  suggestSpeciesForms, trainingCandidateIds, type SpeciesEvidence,
} from './suggestSpecies.ts'

const empty: SpeciesEvidence = { displayName: '', mainSkill: '', type: '', specialty: '', ingredients: [] }
const wooper = {
  ...empty,
  displayName: 'ウパー',
  mainSkill: 'げんきチャージS',
  ingredients: [2, 5, 7].map((count) => ({ count, name: null })),
}

describe('evidence for species suggestions', () => {
  it('leaves missing observations and inventory alone without candidates or a prefill', () => {
    const inventory = { observedInventory: 10, level: 5, subskills: [], ribbonBonus: 0 }
    for (const input of [empty, { ...empty, inventory }]) {
      expect(hasSpeciesEvidence(input)).toBe(false)
      const ranked = suggestSpeciesForms(input)
      expect(ranked).toEqual([])
      expect(speciesToPrefill(ranked, false)).toBeUndefined()
    }
  })

  it('uses a berry type or a count that narrows the possible specialties', () => {
    const counts = { subskills: [], displayed: 2, first: null }
    const input = { ...empty, displayName: '　', inferredSpecialty: inferSpecialty({ ...counts, level: null }) }
    expect(hasSpeciesEvidence(input)).toBe(false)
    expect(suggestSpeciesForms(input)).toEqual([])
    expect(hasSpeciesEvidence({ ...input, berryType: 'みず' })).toBe(true)
    expect(hasSpeciesEvidence({ ...input, inferredSpecialty: inferSpecialty({ ...counts, level: 5 }) })).toBe(true)
  })

  it('ignores an unaccepted image without a count and respects a cleared ingredient name', () => {
    const image = {
      candidates: [{ name: 'あじわいキノコ', score: 0.99 }],
      accepted: false, state: 'locked' as const, clipped: false, visibleRatio: 1, margin: null,
    }
    expect(hasSpeciesEvidence({ ...empty, ingredients: [{ name: null, count: null, image }] })).toBe(false)
    const accepted = { ...image, accepted: true, state: 'unlocked' as const }
    expect(hasSpeciesEvidence({ ...empty, ingredients: [{ name: null, count: null, image: accepted }] })).toBe(true)
    expect(hasSpeciesEvidence({ ...empty, ingredients: [{ name: '', count: null, image: accepted }] })).toBe(false)
  })

  it('recognizes a count as evidence even when no candidate fits that slot', () => {
    const unmatched = { ...empty, ingredients: [{ name: null, count: null }, { name: null, count: 10 }] }
    expect(hasSpeciesEvidence(unmatched)).toBe(true)
    expect(suggestSpeciesForms(unmatched)).toEqual([])
  })
})

describe('checks for tied species', () => {
  const input = { ...wooper, ingredients: [{ name: null, count: 2 }] }
  const leaders = leadingSpecies(suggestSpeciesForms(input))

  it('shows only unread differences, keeping the original scores and both forms', () => {
    const { fields, details } = speciesTieHints(leaders, input)
    expect(fields).toEqual(['タイプ', '初期食材名', 'Lv.30の食材名・個数', 'Lv.60の食材名・個数', '最大所持数'])
    expect(details.get('0194')).toEqual(['タイプ　みず', '初期食材名　あじわいキノコ'])
    expect(details.get('0194-paldea')).toEqual(['タイプ　どく', '初期食材名　リラックスカカオ'])
    expect(leaders.map(({ score }) => score)).toEqual([6, 6])
    expect(speciesToPrefill(leaders, false)).toBeUndefined()
    for (const [type, first] of [['みず', '0194'], ['どく', '0194-paldea']]) {
      const corrected = { ...input, type }
      const ranked = suggestSpeciesForms(corrected)
      expect(ranked.filter((item) => item.sameName).map(({ score }) => score)).toEqual([9, 3])
      expect(speciesToPrefill(ranked, false)?.id).toBe(first)
      expect(speciesTieHints(leadingSpecies(ranked), corrected).fields).toEqual([])
    }
  })

  it('does not suggest re-reading an inferred type or accepted food when they disagree', () => {
    const image = {
      candidates: [{ name: 'リラックスカカオ', score: 1 }],
      accepted: true, state: 'unlocked' as const, clipped: false, visibleRatio: 1, margin: null,
    }
    const scan = { ...input, berryType: 'みず', ingredients: [{ name: null, count: null, image }] }
    const tied = leadingSpecies(suggestSpeciesForms(scan))
    expect(tied).toHaveLength(2)
    expect(speciesTieHints(tied, scan).fields).toEqual(['Lv.30の食材名・個数', 'Lv.60の食材名・個数', '最大所持数'])
  })

  it('restricts each fixed slot to the observed part of the pair and ignores option order', () => {
    const a = leaders[0]
    const options = a.entry.slots[1].known
    const second = (known: typeof options, name: string | null = null, count: number | null = null) => {
      const slots = a.entry.slots.map((slot, i) => i === 1 ? { ...slot, known } : slot)
      const b = { ...a, entry: { ...a.entry, id: 'other', slots } }
      return speciesTieHints([a, b], { ...input, ingredients: [...input.ingredients, { name, count }] }).fields
    }
    const swapped = [{ ...options[0], count: 6 }, { ...options[1], count: 5 }]
    expect(second([...options].reverse())).toEqual([])
    expect(second(swapped)).toEqual(['Lv.30の食材名と個数の組み合わせ'])
    expect(second(swapped, null, 5)).toEqual(['Lv.30の食材名'])
    expect(second(swapped, options[0].name)).toEqual(['Lv.30の食材の個数'])
    expect(second(swapped, options[0].name, 5)).toEqual([])
    expect(second(swapped, null, 7)).toEqual([])
    expect(second([])).toEqual([])
  })

  it('skips unregistered or customizable slots and changeable or equivalent skills', () => {
    const all = { ...empty, specialty: 'オール' }
    expect(speciesTieHints(leadingSpecies(suggestSpeciesForms(all)), all).fields).toEqual(['タイプ', '最大所持数'])
    const [first, second] = leaders
    const common = { ...first, entry: { ...first.entry, mainSkill: '食材ゲットS' } }
    for (const skill of [null, 'ゆびをふる', 'プラス(食材ゲットS)']) {
      const other = { ...second, entry: { ...second.entry, mainSkill: skill } }
      const hints = speciesTieHints([common, other], empty)
      expect(hints.fields).not.toContain('メインスキル')
    }
    const variable = { ...second, entry: { ...second.entry, baseInventory: null,
      slots: second.entry.slots.map((slot) => ({ ...slot, customizable: true })) } }
    expect(speciesTieHints([first, variable], input).fields).toEqual(['タイプ'])
  })
})

describe('display order of tied species suggestions', () => {
  const grass = { ...empty, type: 'くさ', mainSkill: 'エナジーチャージS' }
  const [first, middle, final] = suggestSpeciesForms(grass)

  it('changes only the display order, leaving the original candidates available for inference', () => {
    const ranked = Object.freeze([final, middle, first])
    expect(orderSpeciesSuggestions(ranked, 'none')).toEqual([final, middle, first])
    expect(orderSpeciesSuggestions(ranked, 'training')).toEqual([first, middle, final])
    expect(orderSpeciesSuggestions(ranked, 'trained')).toEqual([final, middle, first])
    expect(orderSpeciesSuggestions([middle, first, final], 'trained')).toEqual([final, middle, first])
    expect(orderSpeciesSuggestions([], 'training')).toEqual([])
  })

  it.each(['training', 'trained'] as const)('keeps the original order within each stage for %s', (purpose) => {
    const ranked = suggestSpeciesForms({ ...empty, type: 'みず' })
    const names = orderSpeciesSuggestions(ranked, purpose).map(({ entry }) => entry.species)
    expect(names.filter((s) => s === 'コダック' || s === 'ワニノコ')).toEqual(['コダック', 'ワニノコ'])
    expect(names.filter((s) => s === 'ヤドラン' || s === 'ヤドキング')).toEqual(['ヤドラン', 'ヤドキング'])
    const forms = suggestSpeciesForms({ ...empty, displayName: 'ピカチュウ' })
    const ordered = orderSpeciesSuggestions(forms, purpose)
    expect(ordered.map(({ entry }) => entry.form)).toEqual([
      'ハロウィン・オレンジ', 'ハロウィン・パープル', 'ホリデー', 'キャプテン', null,
    ])
  })

  it('respects score, conflict and inventory boundaries and retains every candidate', () => {
    const ranked = suggestSpeciesForms({
      ...grass, inventory: { observedInventory: 30, level: 5, subskills: [], ribbonBonus: null },
    })
    const ordered = orderSpeciesSuggestions(ranked, 'trained')
    expect(ordered.slice(0, 3).map(({ entry, inventoryRank }) => [entry.species, inventoryRank])).toEqual([
      ['メガニウム', 'match'], ['ベイリーフ', 'match'], ['チコリータ', 'mismatch'],
    ])
    expect(orderSpeciesSuggestions(ranked, 'training').slice(0, 3)).toEqual(ranked.slice(0, 3))
    expect(new Set(ordered)).toEqual(new Set(ranked))
    expect(ordered).toHaveLength(ranked.length)
    for (const lower of [{ ...final, conflicts: ['要確認'] }, { ...final, score: first.score - 1 }]) {
      expect(orderSpeciesSuggestions([first, lower], 'trained')).toEqual([first, lower])
    }
  })

  it('holds the entire group with an unknown stage without blocking a different tie', () => {
    const unknown = { ...middle, entry: { ...middle.entry, id: 'missing' } }
    const lower = [first, final].map((item) => ({ ...item, score: first.score - 1 }))
    const ranked = [first, unknown, final, ...lower]
    expect(orderSpeciesSuggestions(ranked, 'trained')).toEqual([first, unknown, final, lower[1], lower[0]])
  })
})

describe('species and form suggestions', () => {
  it.each([
    ['みず', 'リラックスカカオ', '0194-paldea', '0194'],
    ['どく', 'あじわいキノコ', '0194', '0194-paldea'],
  ])('retains the score order but holds conflicting %s and %s', (berryType, name, first, second) => {
    const ranked = suggestSpeciesForms({ ...wooper, berryType, ingredients: [{ name, count: 2 }] })
    expect(ranked.filter((item) => item.sameName).map(({ entry, score }) => [entry.id, score]))
      .toEqual([[first, 6], [second, 4]])
    expect(ranked[0].entry.id).toBe(first)
    expect(ranked[0].typeFoodConflict).toEqual({ type: berryType, food: name })
    expect(speciesToPrefill(ranked, false)).toBeUndefined()
  })

  it('keeps the accepted image leader for the hold even when a runner-up earns points', () => {
    const image = {
      candidates: [{ name: 'リラックスカカオ', score: 1 }, { name: 'あじわいキノコ', score: 0.9 }],
      accepted: true, state: 'unlocked' as const, clipped: false, visibleRatio: 1, margin: 0.1,
    }
    const scan = (accepted: boolean) => suggestSpeciesForms({
      ...wooper, berryType: 'みず', ingredients: [{ name: null, count: 2, image: { ...image, accepted } }],
    })
    const ranked = scan(true)
    expect(ranked[0]).toMatchObject({ entry: { id: '0194' }, score: 9.9, conflicts: [] })
    expect(speciesToPrefill(ranked, false)).toBeUndefined()
    expect(trainingCandidateIds([ranked[0]])).toEqual([])
    expect(speciesToPrefill(scan(false), true)?.id).toBe('0194')
  })

  it('compares known initial names even without a count, skipping missing and customizable slots', () => {
    const scan = (name: string | null) => suggestSpeciesForms({
      ...wooper, type: 'みず', ingredients: [{ name, count: null }],
    })
    expect(scan('リラックスカカオ').filter((item) => item.sameName).map((item) => item.typeFoodConflict))
      .toEqual(Array(2).fill({ type: 'みず', food: 'リラックスカカオ' }))
    for (const name of [null, '', '未収録', 'あじわいキノコ']) {
      expect(speciesToPrefill(scan(name), false)?.id).toBe('0194')
    }
    expect(suggestSpeciesForms({
      ...wooper, displayName: 'ダークライ', type: 'みず', ingredients: [{ name: 'リラックスカカオ', count: 2 }],
    }).find((item) => item.sameName)?.typeFoodConflict).toBeNull()
  })

  it.each([
    ['ピカチュウ', 'ハロウィン', 2],
    ['イーブイ', 'ハロウィン', 2],
    ['バケッチャ', '', 4],
    ['パンプジン', '', 4],
  ] as const)('keeps all %s variants available when the color or size is unknown', (displayName, form, count) => {
    const choices = suggestSpeciesForms({ ...empty, displayName, mainSkill: 'エナジーチャージS' })
      .filter(({ sameName, entry }) => sameName && entry.form?.startsWith(form))
    expect(choices).toHaveLength(count)
    expect(selectedSpecies(displayName, form)).toBeUndefined()
    expect(new Set(choices.map(({ score }) => score)).size).toBe(1)
  })

  it('retains both forms when a common skill and quantities cannot distinguish them', () => {
    const choices = suggestSpeciesForms(wooper).filter((c) => c.sameName)
    expect(choices.map((c) => c.entry.form)).toEqual(expect.arrayContaining([null, 'パルデア']))
    for (const choice of choices) {
      expect(choice.matches).toContain('Lv.30の個数が一致')
      expect(choice.conflicts).toEqual([])
    }
    expect(selectedSpecies('ウパー', 'パルデア')?.slots[2].known.filter((option) => option.count === 7)
      .map((item) => item.name)).toEqual(['リラックスカカオ', 'めざましコーヒー'])
  })

  it('uses published values as hints without assigning the old observation to any size', () => {
    const choices = suggestSpeciesForms({
      ...empty,
      type: 'ゴースト',
      specialty: '食材',
      mainSkill: 'エナジーチャージS',
      ingredients: [{ name: 'ずっしりカボチャ', count: 2 }],
    }).filter(({ entry }) => entry.species === 'バケッチャ')
    expect(choices).toHaveLength(4)
    expect(new Set(choices.map(({ score }) => score)).size).toBe(1)
    for (const choice of choices) {
      expect(choice.matches).toEqual(['メインスキルが一致', 'タイプが一致', '得意が一致', '初期の食材と個数が一致'])
      expect(choice.conflicts).toEqual([])
    }
  })

  it.each(['', 'おとも', 'ピカチュウ', 'ウパー'])('uses the same record for all three pairs even with display name "%s"', (displayName) => {
    const choices = suggestSpeciesForms({
      ...wooper, displayName, type: 'みず', specialty: '食材',
      ingredients: wooper.ingredients.map(({ count }) => ({ count, name: 'あじわいキノコ' })),
    })
    const regular = choices.find((c) => c.entry.species === 'ウパー' && !c.entry.form)!
    const regional = choices.find((c) => c.entry.species === 'ウパー' && c.entry.form === 'パルデア')!
    expect(regular.matches).toContain('Lv.30の食材と個数が一致')
    expect(regular.conflicts).toEqual([])
    expect(regular.score).toBeGreaterThan(regional.score)
    expect(regional.conflicts).toContain('初期の食材と個数が不一致')
    if (displayName === 'ピカチュウ') {
      expect(choices.some((choice) => choice.sameName)).toBe(true)
      expect(choices[0].entry.species).not.toBe(displayName)
    }
  })

  it('matches ingredient pairs independently of changeable skills and customizable slots', () => {
    const choices = suggestSpeciesForms({
      ...wooper, ingredients: [wooper.ingredients[0], { name: 'ほっこりポテト', count: 5 }],
    })
    const regular = choices.find((c) => c.sameName && !c.entry.form)!
    expect(regular.conflicts).toEqual(['Lv.30の食材と個数が不一致'])
    const changeable = suggestSpeciesForms({ ...empty, displayName: 'リザードン', mainSkill: 'ゆびをふる' })
    expect(changeable.find((c) => c.sameName)?.conflicts).toEqual([])
    const customizable = suggestSpeciesForms({ ...wooper, displayName: 'ダークライ' })
    // 食材はカスタマイズ可能だが、マスターに反映済みのメインスキルとは矛盾する。
    expect(customizable.find((c) => c.sameName)?.conflicts).toEqual(['メインスキルが不一致'])
  })

  it('retains all species sharing a skill and leaves unsupported observations undecided', () => {
    expect(suggestSpeciesForms({ ...empty, mainSkill: '食材ゲットS' }).length).toBeGreaterThan(1)
    expect(suggestSpeciesForms({ ...empty, displayName: '未収録', mainSkill: '未確認' })).toEqual([])
    expect(suggestSpeciesForms(empty)).toEqual([])
    expect(selectedSpecies('ウパー', '未収録')).toBeUndefined()
  })

  it('shows Mew’s configurable foods without using them as species evidence', () => {
    const ingredients = [{ name: 'とくせんエッグ', count: 2 }, { name: 'あまいミツ', count: 20 }]
    const result = suggestSpeciesForms({ ...empty, mainSkill: 'オールマイティー(食材ゲットS)', ingredients })
    const mew = result.find(({ entry }) => entry.id === '0151')!
    expect(mew.matches).toEqual(['メインスキルが一致'])
    expect(mew.conflicts).toEqual([])
    expect(mew.entry.slots[0].known).toContainEqual(expect.objectContaining(ingredients[0]))
    expect(suggestSpeciesForms({ ...empty, ingredients }).some(({ entry }) => entry.id === '0151')).toBe(false)
  })
})
