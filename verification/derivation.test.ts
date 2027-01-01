import { describe, expect, it } from 'vitest'
import { publishedMasterCatalog } from '../src/data/masterCatalog.ts'
import { resolveSpeciesTraits, type SpeciesFields } from '../src/domain/speciesTraits.ts'
import { reviewIngredient } from '../src/ocr/ingredientReview.ts'
import { estimateBerryCount, inferSpecialty } from '../src/ocr/specialty.ts'
import {
  leadingSpecies, selectedSpecies, speciesToPrefill, suggestSpeciesForms, type SpeciesEvidence,
} from '../src/ocr/suggestSpecies.ts'
import { typeFoodRanks } from './typeFoodRanking.ts'

const empty: SpeciesEvidence = { displayName: '', type: '', mainSkill: '', specialty: '', ingredients: [] }
const skill = 'げんきチャージS'
const mushroom = 'あじわいキノコ'
const cocoa = 'リラックスカカオ'

describe('OCR derivation model against the application', () => {
  it('resolves every published slot under all four erasures of each pair', () => {
    for (const entry of publishedMasterCatalog.pokemonById.values()) {
      for (const [i, slot] of entry.ingredientSlots.entries()) {
        const options = slot.customizable ? [] : slot.candidates
        const cases = [{ name: null, count: null }, ...slot.candidates.flatMap(({ name, count }) => [
          { name, count }, { name, count: null }, { name: null, count },
        ])]
        for (const { name, count } of cases) {
          const fields: SpeciesFields = {
            species: entry.species, form: entry.form ?? '',
            ingredientNames: [null, null, null], ingredientCounts: [null, null, null],
          }
          fields.ingredientNames[i] = name
          fields.ingredientCounts[i] = count == null ? null : String(count)
          const matches = options.filter((row) => (name == null || name === row.name) &&
            (count == null || count === row.count))
          const only = matches.length === 1 ? matches[0] : null
          const resolved = resolveSpeciesTraits(fields).ingredientSlots[i]
          expect([resolved.name, resolved.count], entry.id + '/' + i)
            .toEqual([name ?? only?.name ?? '', String(count ?? only?.count ?? '')])
        }
      }
    }
  })

  it('matches the clean-mask score for all 1,024 masks of a fixed species', () => {
    const regular = publishedMasterCatalog.pokemonById.get('0194')!
    for (let mask = 0; mask < 1024; mask++) {
      const read = (i: number) => !!(mask & (1 << i))
      const evidence = {
        displayName: read(0) ? regular.species : '', mainSkill: read(1) ? skill : '',
        type: read(2) ? regular.type : '', specialty: read(3) ? regular.specialty : '',
        ingredients: regular.ingredientSlots.map(({ candidates: [row] }, i) => ({
          name: read(4 + i) ? row.name : null, count: read(7 + i) ? row.count : null,
        })),
      }
      const result = suggestSpeciesForms(evidence).find(({ entry }) => entry.id === regular.id)
      const score = [2, 3, 3, 2, 3, 3, 3, 1, 1, 1].reduce((sum, w, i) => sum + (read(i) ? w : 0), 0)
      if (mask) expect(result, String(mask)).toMatchObject({ score, conflicts: [] })
      else expect(result).toBeUndefined()
    }
  })

  it('reproduces the level and inventory example without using the inferred berry as evidence', () => {
    const input = { level: null, subskills: ['最大所持数アップS'], locks: [false, true] }
    const evidence = {
      ...empty, mainSkill: skill, berryType: 'みず', ingredients: [{ name: null, count: 2 }],
      inferredSpecialty: inferSpecialty({ ...input, first: 2, displayed: null }),
    }
    const tied = leadingSpecies(suggestSpeciesForms(evidence))
    expect(tied.map((c) => [c.entry.id, c.score])).toEqual([['0194', 7], ['0195', 7]])
    const inventory = { ...input, observedInventory: 16, ribbonBonus: null }
    const leaders = leadingSpecies(suggestSpeciesForms({ ...evidence, inventory }))
    expect(leaders.map((c) => [c.entry.id, c.score])).toEqual([['0194', 7]])
    expect(estimateBerryCount(leaders[0].entry.specialty, input)?.count).toBe(1)
  })

  it('keeps indistinguishable forms tied when only the shared fields remain', () => {
    const tied = leadingSpecies(suggestSpeciesForms({
      ...empty, displayName: 'ウパー', mainSkill: skill, ingredients: [{ name: null, count: 2 }],
    }))
    expect(tied.map((c) => [c.entry.id, c.score])).toEqual([['0194', 6], ['0194-paldea', 6]])
  })

  it('permits a supported high-confidence image with an ambiguous quantity only when not clipped', () => {
    const selected = selectedSpecies('ピカチュウ', '')!
    const candidates = selected.slots[1].known.filter((row) => row.count === 2)
      .map(({ name }, i) => ({ name, score: 1 - i / 10 }))
    expect(candidates).toHaveLength(2)
    const evidence = { ...empty, ingredients: [{ name: null, count: null }, { name: null, count: 2 }] }
    for (const clipped of [true, false]) {
      const result = reviewIngredient({
        candidates, accepted: !clipped, clipped, state: 'unlocked', visibleRatio: 1, margin: 0.1,
      }, 1, evidence, selected, true)
      expect(result.automatic).toEqual(clipped ? [] : [candidates[0].name])
      expect(result.alternatives).toEqual(clipped ? [] : [candidates[1].name])
    }
  })

  it('replays limit/weights-optimal-for-every-sample with all competing forms and the #101 hold', () => {
    expect(suggestSpeciesForms(empty)).toEqual([])
    const scan = (food: string, berryType: string | null) => typeFoodRanks({
      displayName: 'ウパー', mainSkill: skill, count: 2, berryType, food,
    })
    const correct = scan(mushroom, 'みず').current
    expect(correct.filter((c) => c.sameName).map((c) => [c.entry.id, c.score]))
      .toEqual([['0194', 12], ['0194-paldea', -2]])
    expect(speciesToPrefill(correct, false)?.id).toBe('0194')
    expect(speciesToPrefill(scan(cocoa, 'どく').current, false)?.id).toBe('0194-paldea')
    const { current: wrong, alternative } = scan(cocoa, 'みず')
    expect(leadingSpecies(wrong).map((c) => c.entry.id)).toEqual(['0194-paldea'])
    expect(wrong[0]).toMatchObject({ directMatch: true, score: 6 })
    expect(wrong.find((c) => c.entry.id === '0194')?.score).toBe(4)
    expect(speciesToPrefill(wrong, false)).toBeUndefined()
    expect(leadingSpecies(alternative).map((c) => c.entry.id)).toEqual(['0194'])
    expect(alternative.filter((c) => c.sameName).map((c) => [c.entry.id, c.score]))
      .toEqual([['0194', 6], ['0194-paldea', 4]])
    expect(speciesToPrefill(alternative, false)).toBeUndefined()
    // 逆向きの矛盾では2候補以外も同率首位に残る。
    const reversed = scan(mushroom, 'どく')
    expect(speciesToPrefill(reversed.current, false)).toBeUndefined()
    expect(leadingSpecies(reversed.alternative).map((c) => c.entry.id).sort())
      .toEqual(['0194-paldea', '0590', '0591'])
    expect(speciesToPrefill(reversed.alternative, false)).toBeUndefined()
  })

  it('replays limit/one-error-never-misleads at both weights when the type is missing', () => {
    const { current: missingType, alternative } = typeFoodRanks({
      displayName: 'ウパー', mainSkill: skill, count: 2, berryType: null, food: cocoa,
    })
    expect(missingType.filter((c) => c.sameName).map((c) => [c.entry.id, c.score]))
      .toEqual([['0194-paldea', 9], ['0194', 1]])
    expect(speciesToPrefill(missingType, false)?.id).toBe('0194-paldea')
    expect(alternative).toEqual(missingType)
  })
})
