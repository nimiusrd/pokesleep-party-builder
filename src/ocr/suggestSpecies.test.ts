import { describe, expect, it } from 'vitest'
import { selectedSpecies, suggestSpeciesForms, type SpeciesEvidence } from './suggestSpecies.ts'

const empty: SpeciesEvidence = { displayName: '', mainSkill: '', type: '', specialty: '', ingredients: [] }
const wooper = {
  ...empty,
  displayName: 'ウパー',
  mainSkill: 'げんきチャージS',
  ingredients: [2, 5, 7].map((count) => ({ count, name: null })),
}

describe('species and form suggestions', () => {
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
