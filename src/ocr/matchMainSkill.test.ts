import { describe, expect, it } from 'vitest'
import type { MasterSkillDocument } from '../data/mainSkillReconciliation.ts'
import { identifyMainSkill } from './mainSkill.ts'
import {
  collectMainSkillCandidates,
  isChangeableMainSkill,
  matchMainSkillAgainstMaster,
} from './matchMainSkill.ts'

const syntheticMaster: MasterSkillDocument = {
  pokemon: [
    {
      species: 'フシギダネ',
      form: null,
      mainSkill: '食材ゲットS',
    },
    {
      species: 'クチート',
      form: null,
      mainSkill: 'かいりきバサミ(食材セレクトS)',
    },
    {
      species: 'ピッピ',
      form: null,
      mainSkill: 'ゆびをふる',
    },
    {
      species: 'ブラッキー',
      form: null,
      mainSkill: null,
    },
    {
      species: 'ウパー',
      form: null,
      mainSkill: 'げんきチャージS',
    },
    {
      species: 'ウパー',
      form: 'パルデア',
      mainSkill: 'どくどく',
    },
    {
      species: 'ピカチュウ',
      form: null,
      mainSkill: 'エナジーチャージS',
    },
    {
      species: 'ライチュウ',
      form: null,
      mainSkill: 'エナジーチャージS',
    },
  ],
}

describe('OCR main skill matching', () => {
  it('suggests the selected size’s registered skill without inferring a size or claiming verification', () => {
    const input = { ocrRaw: 'エナジーチャージS', ocrValue: 'エナジーチャージS', species: 'バケッチャ', form: '', nickname: '' }
    expect(matchMainSkillAgainstMaster(input)).toMatchObject({ reason: 'ambiguous-form', autoConfirm: false })
    const result = matchMainSkillAgainstMaster({ ...input, form: 'こだましゅ' })
    expect(result).toMatchObject({ reason: 'narrowed', autoConfirm: false, candidates: ['エナジーチャージS'] })
    expect(result.notes.join('')).not.toContain('確認済み')
  })

  it('narrows candidates with a registered skill and keeps halfwidth parentheses', () => {
    const result = matchMainSkillAgainstMaster(
      {
        ocrRaw: 'かいりきバサミ(食材セレクトS)',
        ocrValue: '食材セレクトS',
        species: 'クチート',
        form: '',
        nickname: 'クチート',
      },
      syntheticMaster,
    )
    expect(result.reason).toBe('narrowed')
    expect(result.autoConfirm).toBe(false)
    expect(result.candidates).toEqual(['かいりきバサミ(食材セレクトS)'])
    expect(result.candidates[0]).toContain('(')
    expect(result.candidates[0]).not.toContain('（')
    expect(result.notes.some((note) => note.includes('半角'))).toBe(true)
    expect(identifyMainSkill('かいりきバサミ(食材セレクトS)')).toBe('食材セレクトS')
    expect(identifyMainSkill('かいりきバサミ(食材セレクトS)')).not.toMatch(/[（）]/)
  })

  it('does not auto-confirm nicknames, missing skills, conflicts, or changeable skills', () => {
    expect(
      matchMainSkillAgainstMaster(
        {
          ocrRaw: '食材ゲットS',
          ocrValue: '食材ゲットS',
          species: '',
          form: '',
          nickname: 'すず',
        },
        syntheticMaster,
      ).reason,
    ).toBe('nickname')

    expect(
      matchMainSkillAgainstMaster(
        {
          ocrRaw: 'エナジーチャージS',
          ocrValue: 'エナジーチャージS',
          species: 'ブラッキー',
          form: '',
          nickname: 'ブラッキー',
        },
        syntheticMaster,
      ).reason,
    ).toBe('missing-skill')

    expect(
      matchMainSkillAgainstMaster(
        {
          ocrRaw: '料理パワーアップS',
          ocrValue: '料理パワーアップS',
          species: 'フシギダネ',
          form: '',
          nickname: 'フシギダネ',
        },
        syntheticMaster,
      ).reason,
    ).toBe('conflict')
    expect(
      matchMainSkillAgainstMaster(
        {
          ocrRaw: '料理パワーアップSS',
          ocrValue: '料理パワーアップS',
          species: 'フシギダネ',
          form: '',
          nickname: 'フシギダネ',
        },
        syntheticMaster,
      ).candidates[0],
    ).not.toBe('食材ゲットS')

    expect(isChangeableMainSkill('ゆびをふる')).toBe(true)
    expect(
      matchMainSkillAgainstMaster(
        {
          ocrRaw: 'ゆびをふる',
          ocrValue: 'ゆびをふる',
          species: 'ピッピ',
          form: '',
          nickname: 'ピッピ',
        },
        syntheticMaster,
      ).reason,
    ).toBe('changeable')
  })

  it('does not narrow a configurable Mew skill to the observed display name', () => {
    const result = matchMainSkillAgainstMaster(
      { ocrRaw: '食材ゲットS', ocrValue: '食材ゲットS', species: 'ミュウ', form: '', nickname: '' },
    )
    expect(result.reason).toBe('changeable')
    expect(result.autoConfirm).toBe(false)
    expect(result.candidates).toContain('食材ゲットS')
    expect(result.candidates).not.toContain('オールマイティー')
    expect(result.notes.join('')).toContain('食材ゲットS')
    const display = 'オールマイティー(食材ゲットS)'
    expect(isChangeableMainSkill(display)).toBe(true)
    expect(collectMainSkillCandidates(display, display)).toEqual([display])
  })

  it('does not auto-confirm when several OCR candidates share a skill name', () => {
    const candidates = collectMainSkillCandidates('エナジーチャージ', 'エナジーチャージ')
    expect(candidates.length).toBeGreaterThan(1)
    const result = matchMainSkillAgainstMaster(
      {
        ocrRaw: 'エナジーチャージ',
        ocrValue: 'エナジーチャージ',
        species: 'ピカチュウ',
        form: '',
        nickname: 'ピカチュウ',
      },
      syntheticMaster,
    )
    expect(result.autoConfirm).toBe(false)
    expect(['ambiguous-candidates', 'narrowed']).toContain(result.reason)
    if (result.reason === 'narrowed') {
      expect(result.candidates).toEqual(['エナジーチャージS'])
    }
  })

  it('does not apply Paldean Wooper’s skill to regular Wooper', () => {
    const regular = matchMainSkillAgainstMaster(
      {
        ocrRaw: 'げんきチャージS',
        ocrValue: 'げんきチャージS',
        species: 'ウパー',
        form: '',
        nickname: 'ウパー',
      },
      syntheticMaster,
    )
    const paldea = matchMainSkillAgainstMaster(
      {
        ocrRaw: 'どくどく',
        ocrValue: 'どくどく',
        species: 'ウパー',
        form: 'パルデア',
        nickname: 'ウパー',
      },
      syntheticMaster,
    )
    expect(regular.candidates).toEqual(['げんきチャージS'])
    expect(paldea.candidates).toEqual(['どくどく'])
    expect(regular.candidates).not.toEqual(paldea.candidates)
  })
})
