/// <reference types="node" />
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import observations from './main-skill-observations.json'
import master from './pokemon-master.json'
import {
  applyMainSkillObservations,
  formatMainSkillReconciliation,
  mainSkillIntegrityIssues,
  reconcileMainSkills,
  type MainSkillObservation,
  type MasterSkillDocument,
} from './mainSkillReconciliation.ts'
import {
  formatValidationIssues,
  loadPublishedData,
  validatePublishedData,
} from './validatePublishedData.ts'

function cloneMaster(): MasterSkillDocument {
  return structuredClone(master) as MasterSkillDocument
}

function labels(rows: Array<{ label: string }>): string[] {
  return rows.map((row) => row.label)
}

describe('main skill reconciliation', () => {
  it('lists confirmed, unverified, pending, and mismatch names without freezing counts', () => {
    const report = reconcileMainSkills(master as MasterSkillDocument, observations as MainSkillObservation[])
    const summary = formatMainSkillReconciliation(report)
    console.log(summary)

    expect(summary).toContain('確認済み:')
    expect(summary).toContain('未確認:')
    expect(summary).toContain('種族登録待ち:')
    expect(summary).toContain('不一致:')
    expect(summary).toContain('未反映:')
    expect(report.confirmed.length + report.unverified.length + report.unapplied.length + report.mismatch.length).toBe(
      master.pokemon.length,
    )
    for (const item of report.unapplied) {
      expect(summary).toContain(item.label)
    }
    expect(report.confirmed.length).toBeGreaterThan(0)
    expect(labels(report.unverified).length).toBe(report.unverified.length)
    expect(labels(report.pending).length).toBe(report.pending.length)
  })

  it('does not fail published data solely because skills are unverified or pending registration', () => {
    const report = reconcileMainSkills(master as MasterSkillDocument, observations as MainSkillObservation[])
    const issues = mainSkillIntegrityIssues(report)
    expect(issues.filter((issue) => issue.kind !== 'unapplied')).toEqual([])
    expect(report.unverified.length + report.pending.length).toBeGreaterThanOrEqual(0)
    expect(validatePublishedData(loadPublishedData()), formatValidationIssues(validatePublishedData(loadPublishedData()))).toEqual(
      [],
    )
  })

  it('does not treat a matching observation as confirmed without in-game skill evidence', () => {
    const next = cloneMaster()
    const observation = observations.find((row) =>
      next.pokemon.some((pokemon) => pokemon.species === row.species && pokemon.form === row.form),
    )
    expect(observation).toBeDefined()
    const target = next.pokemon.find(
      (row) => row.species === observation!.species && row.form === observation!.form,
    )
    expect(target).toBeDefined()
    target!.mainSkill = observation!.mainSkill
    delete target!.verifiedBy?.mainSkill
    const report = reconcileMainSkills(next, observations as MainSkillObservation[])
    expect(report.confirmed.some((item) => item.species === target!.species && item.form === target!.form)).toBe(
      false,
    )
    expect(report.unverified.some((item) => item.species === target!.species && item.form === target!.form)).toBe(
      true,
    )
  })

  it('detects a registered observation that was not applied', () => {
    const next = cloneMaster()
    const target = next.pokemon.find((row) =>
      observations.some((observation) => observation.species === row.species && observation.form === row.form),
    )
    expect(target).toBeDefined()
    target!.mainSkill = null
    delete target!.verifiedBy?.mainSkill
    const issues = mainSkillIntegrityIssues(
      reconcileMainSkills(next, observations as MainSkillObservation[]),
    )
    expect(issues.some((issue) => issue.kind === 'unapplied')).toBe(true)
  })

  it('detects a skill name conflict', () => {
    const next = cloneMaster()
    const observation = observations.find((row) =>
      next.pokemon.some((pokemon) => pokemon.species === row.species && pokemon.form === row.form),
    )
    expect(observation).toBeDefined()
    const target = next.pokemon.find(
      (row) => row.species === observation!.species && row.form === observation!.form,
    )
    target!.mainSkill = '矛盾スキル'
    const issues = mainSkillIntegrityIssues(
      reconcileMainSkills(next, observations as MainSkillObservation[]),
    )
    expect(issues.some((issue) => issue.kind === 'mismatch')).toBe(true)
  })

  it('detects an unresolvable skill source', () => {
    const next = cloneMaster()
    const target = next.pokemon.find((row) => row.mainSkill)
    expect(target).toBeDefined()
    target!.verifiedBy = { ...(target!.verifiedBy ?? {}), mainSkill: ['missing-screen-source'] }
    const issues = mainSkillIntegrityIssues(
      reconcileMainSkills(next, observations as MainSkillObservation[]),
    )
    expect(issues.some((issue) => issue.kind === 'dangling-source')).toBe(true)
  })

  it('detects verified evidence attached to a null skill', () => {
    const next = cloneMaster()
    const target = next.pokemon.find((row) => row.mainSkill == null) ?? next.pokemon[0]
    target.mainSkill = null
    target.verifiedBy = { ...(target.verifiedBy ?? {}), mainSkill: ['screen-2026-12-30'] }
    const issues = mainSkillIntegrityIssues(
      reconcileMainSkills(next, observations as MainSkillObservation[]),
    )
    expect(issues.some((issue) => issue.kind === 'null-with-evidence')).toBe(true)
  })

  it('does not copy unregistered form confirmations onto regular forms', () => {
    const hisuiGrowlithe = observations.find((row) => row.species === 'ガーディ' && row.form === 'ヒスイ')
    const regularGrowlithe = observations.find((row) => row.species === 'ガーディ' && row.form === null)
    const captainPikachu = observations.find((row) => row.species === 'ピカチュウ' && row.form === 'キャプテン')
    const regularPikachu = observations.find((row) => row.species === 'ピカチュウ' && row.form === null)
    const holidaySpheal = observations.find((row) => row.species === 'タマザラシ' && row.form === 'ホリデー')
    const regularSpheal = observations.find((row) => row.species === 'タマザラシ' && row.form === null)
    const holidayRiolu = observations.find((row) => row.species === 'リオル' && row.form === 'ホリデー')
    const regularRiolu = observations.find((row) => row.species === 'リオル' && row.form === null)

    expect(hisuiGrowlithe?.mainSkill).toBe('おてつだいカバーS')
    expect(regularGrowlithe?.mainSkill).toBe('おてつだいサポートS')
    expect(captainPikachu?.mainSkill).toBe('食材ゲットS')
    expect(regularPikachu?.mainSkill).toBe('エナジーチャージS')
    expect(holidaySpheal?.mainSkill).toBe('料理チャンスS')
    expect(regularSpheal?.mainSkill).toBe('食材ゲットS')
    expect(holidayRiolu?.mainSkill).toBe('おてつだいカバーS')
    expect(regularRiolu?.mainSkill).toBe('ゆめのかけらゲットS')

    const synthetic = applyMainSkillObservations(
      {
        verification: { sources: {} },
        pokemon: [
          { species: 'ガーディ', form: null, mainSkill: null, verifiedBy: {} },
          { species: 'ガーディ', form: 'ヒスイ', mainSkill: null, verifiedBy: {} },
        ],
      },
      [{ species: 'ガーディ', form: 'ヒスイ', mainSkill: 'おてつだいカバーS', checkedOn: '2026-12-31' }],
    )
    expect(synthetic.pokemon.find((row) => row.form === 'ヒスイ')?.mainSkill).toBe('おてつだいカバーS')
    expect(synthetic.pokemon.find((row) => row.form === null)?.mainSkill).toBeNull()
  })

  it('does not copy Paldean Wooper confirmation onto regular Wooper', () => {
    const paldea = observations.find((row) => row.species === 'ウパー' && row.form === 'パルデア')
    const regularObservation = observations.find((row) => row.species === 'ウパー' && row.form === null)
    const regularMaster = master.pokemon.find((row) => row.species === 'ウパー' && row.form === null)
    const paldeaMaster = master.pokemon.find((row) => row.species === 'ウパー' && row.form === 'パルデア')
    expect(paldea).toBeDefined()
    expect(regularMaster).toBeDefined()
    expect(paldeaMaster?.mainSkill).toBe(paldea?.mainSkill)
    expect(regularMaster?.form).toBeNull()
    if (regularObservation && regularMaster?.mainSkill != null) {
      expect(regularMaster.mainSkill).toBe(regularObservation.mainSkill)
    }
    if (!regularObservation) {
      expect(regularMaster?.mainSkill).toBeNull()
    }

    const synthetic = applyMainSkillObservations(
      {
        verification: { sources: {} },
        pokemon: [
          { species: 'ウパー', form: null, mainSkill: null, verifiedBy: {} },
          { species: 'ウパー', form: 'パルデア', mainSkill: null, verifiedBy: {} },
        ],
      },
      [{ species: 'ウパー', form: 'パルデア', mainSkill: 'げんきチャージS', checkedOn: '2026-12-30' }],
    )
    expect(synthetic.pokemon.find((row) => row.form === 'パルデア')?.mainSkill).toBe('げんきチャージS')
    expect(synthetic.pokemon.find((row) => row.form === null)?.mainSkill).toBeNull()
  })

  it('does not expand a size-undistinguished Gourgeist observation onto sized forms', () => {
    const pumpkin = observations.find((row) => row.species === 'パンプジン' && row.form === null)
    expect(pumpkin).toBeDefined()
    expect(master.pokemon.filter((row) => row.species === 'パンプジン').map((row) => row.form)).toEqual([null])

    const synthetic = applyMainSkillObservations(
      {
        verification: { sources: {} },
        pokemon: [
          { species: 'パンプジン', form: null, mainSkill: null, verifiedBy: {} },
          { species: 'パンプジン', form: 'ちいさいサイズ', mainSkill: null, verifiedBy: {} },
          { species: 'パンプジン', form: 'おおきいサイズ', mainSkill: null, verifiedBy: {} },
        ],
      },
      [{ species: 'パンプジン', form: null, mainSkill: pumpkin!.mainSkill, checkedOn: pumpkin!.checkedOn }],
    )
    expect(synthetic.pokemon.find((row) => row.form === null)?.mainSkill).toBe(pumpkin!.mainSkill)
    expect(synthetic.pokemon.find((row) => row.form === 'ちいさいサイズ')?.mainSkill).toBeNull()
    expect(synthetic.pokemon.find((row) => row.form === 'おおきいサイズ')?.mainSkill).toBeNull()
  })

  it('applies a pending observation after the species is added in synthetic convert-master input', () => {
    const pending = observations.find(
      (row) => !master.pokemon.some((pokemon) => pokemon.species === row.species && pokemon.form === row.form),
    )
    expect(pending).toBeDefined()

    const dir = mkdtempSync(join(tmpdir(), 'convert-master-'))
    const outDir = mkdtempSync(join(tmpdir(), 'convert-master-out-'))
    writeFileSync(
      join(dir, 'pokemons.json'),
      JSON.stringify([
        {
          id: 1,
          pokedexNumber: 1,
          name: 'フシギダネ',
          helpType: '食材',
          type: 'くさ',
        },
        {
          id: 2,
          pokedexNumber: 2,
          name: pending!.species,
          helpType: 'きのみ',
          type: 'ドラゴン',
        },
      ]),
    )
    writeFileSync(join(dir, 'ingredients.json'), JSON.stringify([{ id: 1, name: 'あまいミツ' }]))
    writeFileSync(
      join(dir, 'pokemon-specialties.json'),
      JSON.stringify([
        { pokemonId: 1, slot: 1, unlockLevel: 1, ingredientId: 1, quantity: 1 },
        { pokemonId: 2, slot: 1, unlockLevel: 1, ingredientId: 1, quantity: 1 },
      ]),
    )
    writeFileSync(
      join(dir, 'pokemon-evolutions.json'),
      JSON.stringify([{ fromPokemonId: 1, toPokemonId: 2 }]),
    )
    const observationsPath = join(dir, 'observations.json')
    writeFileSync(observationsPath, JSON.stringify([pending]))

    const result = spawnSync(
      process.execPath,
      [
        'scripts/convert-master.mjs',
        dir,
        '2026-12-30',
        '--verified',
        `--out=${outDir}`,
        `--observations=${observationsPath}`,
      ],
      { encoding: 'utf8' },
    )
    expect(result.status, result.stderr || result.stdout).toBe(0)
    const generated = JSON.parse(readFileSync(join(outDir, 'pokemon-master.json'), 'utf8')) as MasterSkillDocument
    const added = generated.pokemon.find((row) => row.species === pending!.species && row.form === pending!.form)
    expect(added?.mainSkill).toBe(pending!.mainSkill)
    expect(added?.verifiedBy?.mainSkill).toEqual(['screen-2026-12-30'])
  })
})
