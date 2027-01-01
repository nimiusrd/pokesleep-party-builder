import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import master from '../data/pokemon-master.json'
import { resolveSpeciesTraits, type SpeciesFields } from './speciesTraits.ts'

const slots = master.pokemon.flatMap(({ species, form, ingredientSlots }) =>
  ingredientSlots.map(({ candidates }, index) => ({ species, form: form ?? '', index, candidates })))

function resolveSlot(slot: typeof slots[number], count: string | null, ranked: string[]) {
  const ingredientCounts: SpeciesFields['ingredientCounts'] = [null, null, null]
  ingredientCounts[slot.index] = count
  const ingredientCandidates: string[][] = [[], [], []]
  ingredientCandidates[slot.index] = ranked
  return resolveSpeciesTraits({
    species: slot.species,
    form: slot.form,
    ingredientNames: [null, null, null],
    ingredientCounts,
    ingredientCandidates,
  }).ingredientSlots[slot.index]
}

describe('ingredient patterns', () => {
  function pattern(species: string, names: SpeciesFields['ingredientNames'], form = '') {
    return resolveSpeciesTraits({
      species, form, ingredientNames: names, ingredientCounts: [null, null, null],
    }).ingredientPattern
  }

  it('uses the first eligible level in the selected form, even if the middle slot skips B', () => {
    const names: SpeciesFields['ingredientNames'] = ['あじわいキノコ', 'あじわいキノコ', 'ほっこりポテト']
    expect(pattern('ウパー', names)).toBe('AAB')
    expect(pattern('ウパー', names, 'パルデア')).toBe('??C')
    expect(pattern('ウパー', ['リラックスカカオ', 'リラックスカカオ', 'ほっこりポテト'], 'パルデア')).toBe('AAC')
    expect(pattern('ニャース', ['モーモーミルク', 'マメミート', 'モーモーミルク'])).toBe('ABA')
  })

  it('omits the pattern without fixed candidates or any recognized slots', () => {
    expect(pattern('', ['あまいミツ', 'あまいミツ', 'あまいミツ'])).toBeNull()
    expect(pattern('ミュウ', ['とくせんエッグ', 'とくせんエッグ', 'おいしいシッポ'])).toBeNull()
    expect(pattern('ダークライ', [null, null, null])).toBeNull()
    expect(pattern('ウパー', ['', '', ''])).toBeNull()
  })
})

describe('image suggestions by species, form, slot and quantity', () => {
  it('skips every higher-ranked wrong quantity and keeps the first tie in each published slot', () => {
    for (const slot of slots) {
      const label = `${slot.species}（${slot.form}）食材${slot.index + 1}`
      const names = slot.candidates.map((item) => item.name)
      const absent = 1 + Math.max(0, ...slot.candidates.map((item) => item.count))
      expect(resolveSlot(slot, String(absent), ['枠外', ...names]).imageCandidate, label).toBeNull()
      for (const { name, count } of slot.candidates) {
        const otherCounts = slot.candidates.filter((item) => item.count !== count)
        const ties = slot.candidates.filter((item) => item.count === count && item.name !== name)
        const ranked = ['枠外', ...otherCounts.map((item) => item.name), name, ...ties.map((item) => item.name)]
        const result = resolveSlot(slot, String(count), ranked)
        expect(result.imageCandidate, label).toBe(name)
        expect(result.name, label).toBe(name)
      }
    }
  })

  it('selects the minimum image rank among eligible names even with incomplete image results', () => {
    const cases = fc.constantFrom(...slots).chain((slot) => fc.record({
      slot: fc.constant(slot),
      count: fc.constantFrom(null, '', '0', '99', ...slot.candidates.map((item) => String(item.count))),
      ranked: fc.shuffledSubarray(['枠外', ...slot.candidates.map((item) => item.name)]),
    }))
    fc.assert(fc.property(cases, ({ slot, count, ranked }) => {
      // 参照計算ではマスター側から各食材の画像順位を引く。
      const ranks = slot.candidates
        .filter((item) => !count || String(item.count) === count)
        .map((item) => ranked.indexOf(item.name))
        .filter((rank) => rank >= 0)
      const expected = ranks.length ? ranked[Math.min(...ranks)] : null
      const result = resolveSlot(slot, count, ranked)
      expect(result.imageCandidate).toBe(expected)
      if (count !== null) expect(result.count).toBe(count)
    }))
  })
})
