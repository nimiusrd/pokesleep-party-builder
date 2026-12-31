/// <reference types="node" />
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it, onTestFinished } from 'vitest'
import observations from './main-skill-observations.json'
import master from './pokemon-master.json'
import { publishedMasterCatalog } from './masterCatalog.ts'
import {
  applyMainSkillObservations,
  formatMainSkillReconciliation,
  mainSkillIntegrityIssues,
  reconcileMainSkills,
  skillTargetLabel,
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
  it('lists matches, gaps and conflicts without freezing counts', () => {
    const report = reconcileMainSkills(master as MasterSkillDocument, observations as MainSkillObservation[])
    const summary = formatMainSkillReconciliation(report)
    console.log(summary)

    expect(summary).toContain('観測と一致:')
    expect(summary).toContain('マスターのみ:')
    expect(summary).toContain('スキル未登録:')
    expect(summary).toContain('対応する種族・すがたなし:')
    expect(summary).toContain('不一致:')
    expect(summary).toContain('未反映:')
    expect(report.matched.length + report.masterOnly.length + report.missing.length + report.unapplied.length + report.mismatch.length).toBe(
      master.pokemon.length,
    )
    for (const item of report.unapplied) {
      expect(summary).toContain(item.label)
    }
    expect(report.matched.length).toBeGreaterThan(0)
    expect(report.matched.length + report.pending.length + report.unapplied.length + report.mismatch.length).toBe(observations.length)
  })

  it('does not fail published data solely because observations are missing or pending registration', () => {
    const report = reconcileMainSkills(master as MasterSkillDocument, observations as MainSkillObservation[])
    expect(mainSkillIntegrityIssues(report)).toEqual([])
    const issues = validatePublishedData(loadPublishedData())
    expect(issues, formatValidationIssues(issues)).toEqual([])
  })

  it('distinguishes a master-only skill from a missing skill even on the same species', () => {
    const input = { pokemon: [
      { species: 'テスト', form: null, mainSkill: 'スキル' },
      { species: 'テスト', form: 'すがた甲', mainSkill: 'スキル' },
      { species: 'テスト', form: 'すがた乙', mainSkill: null },
    ] }
    const report = reconcileMainSkills(input, [
      { species: 'テスト', form: null, mainSkill: 'スキル', checkedOn: '2026-12-31' },
    ])
    expect(labels(report.matched)).toEqual(['テスト'])
    expect(labels(report.masterOnly)).toEqual(['テスト（すがた甲）'])
    expect(labels(report.missing)).toEqual(['テスト（すがた乙）'])
    expect(mainSkillIntegrityIssues(report)).toEqual([])
  })

  it('detects a registered observation that was not applied', () => {
    const next = cloneMaster()
    const target = next.pokemon.find((row) =>
      observations.some((observation) => observation.species === row.species && observation.form === row.form),
    )
    expect(target).toBeDefined()
    target!.mainSkill = null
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

  it('does not copy form confirmations onto regular forms', () => {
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
        pokemon: [
          { species: 'ガーディ', form: null, mainSkill: null },
          { species: 'ガーディ', form: 'ヒスイ', mainSkill: null },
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
        pokemon: [
          { species: 'ウパー', form: null, mainSkill: null },
          { species: 'ウパー', form: 'パルデア', mainSkill: null },
        ],
      },
      [{ species: 'ウパー', form: 'パルデア', mainSkill: 'げんきチャージS', checkedOn: '2026-12-30' }],
    )
    expect(synthetic.pokemon.find((row) => row.form === 'パルデア')?.mainSkill).toBe('げんきチャージS')
    expect(synthetic.pokemon.find((row) => row.form === null)?.mainSkill).toBeNull()
  })

  it.each([
    ['ピカチュウ', 'ハロウィン'],
    ['イーブイ', 'ハロウィン'],
    ['バケッチャ', null],
    ['パンプジン', null],
  ] as const)('keeps the old %s observation separate from the new forms', (species, form) => {
    const old = observations.find((row) => row.species === species && row.form === form)
    expect(old).toBeDefined()
    const pokemon = master.pokemon.filter((row) => row.species === species)
      .map((row) => ({ species: row.species, form: row.form, mainSkill: null }))
    const input = { pokemon }
    expect(applyMainSkillObservations(input, [old!]).pokemon).toEqual(pokemon)
    expect(labels(reconcileMainSkills(input, [old!]).pending)).toEqual([skillTargetLabel(species, form)])
  })
})

describe('master conversion', () => {
  // #18 の調査対象。登録済みになった後も、同じ種族・すがたの観測が反映されることを検査する。
  const species = [
    'ナックラー', 'ビブラーバ', 'フライゴン', 'タツベイ', 'コモルー', 'ボーマンダ', 'イシズマイ', 'イワパレス',
    'カヌチャン', 'ナカヌチャン', 'デカヌチャン', 'チゴラス', 'ガチゴラス',
    'ナエトル', 'ハヤシガメ', 'ドダイトス', 'ヒコザル', 'モウカザル', 'ゴウカザル',
    'ポッチャマ', 'ポッタイシ', 'エンペルト', 'モンメン', 'エルフーン', 'サンド', 'サンドパン',
    'ムウマ', 'ムウマージ', 'タマゲタケ', 'モロバレル', 'オンバット', 'オンバーン',
    'アブリー', 'アブリボン', 'ユキハミ', 'モスノウ', 'アルクジラ', 'ハルクジラ',
    'ミュウツー', 'ミュウ', 'ラティアス', 'ラティオス', 'ツボツボ', 'ミカルゲ', 'ルチャブル', 'トゲデマル', 'ジジーロン',
  ]
  const forms = [
    ['ガーディ', 'ヒスイ', '0058-hisui'],
    ['ウインディ', 'ヒスイ', '0059-hisui'],
    ['ピカチュウ', 'キャプテン', '0025-captain'],
    ['タマザラシ', 'ホリデー', '0363-holiday'],
    ['リオル', 'ホリデー', '0447-holiday'],
  ]

  it('publishes the observed skills and food slots for the additions in #18', () => {
    const targets = [
      ...species.map((name) => ({ name, form: null })),
      ...forms.map(([name, form]) => ({ name, form })),
    ]
    for (const { name, form } of targets) {
      const row = master.pokemon.find((p) => p.species === name && p.form === form)
      const observation = observations.find((p) => p.species === name && p.form === form)
      const label = skillTargetLabel(name, form)
      expect(observation, label).toBeDefined()
      expect(row, label).toMatchObject({
        mainSkill: observation!.mainSkill,
      })
      expect(row!.ingredientSlots.map((slot) => slot.candidates.length), label)
        .toEqual(name === 'ミュウ' ? [7, 7, 8] : [1, 2, 3])
    }
  })

  it('keeps Hisuian evolutions separate and leaves costumes without evolution links', () => {
    const { evolutionsFrom, evolutionsTo } = publishedMasterCatalog
    expect(evolutionsFrom.get('0058-hisui')).toEqual(['0059-hisui'])
    expect(evolutionsFrom.get('0058')).toEqual(['0059'])
    for (const id of ['0025-captain', '0363-holiday', '0447-holiday']) {
      expect(evolutionsFrom.has(id)).toBe(false)
      expect(evolutionsTo.has(id)).toBe(false)
    }
  })

  it('publishes only the distinct hat colors and sizes with their food choices', () => {
    const hats = { 'halloween-orange': 'ハロウィン・オレンジ', 'halloween-purple': 'ハロウィン・パープル' }
    const sizes = { small: 'こだましゅ', medium: 'ちゅうだましゅ', large: 'おおだましゅ', jumbo: 'ギガだましゅ' }
    const pumpkinFoods = [
      ['ずっしりカボチャ×2'],
      ['ずっしりカボチャ×5', 'ワカクサ大豆×11'],
      ['ずっしりカボチャ×7', 'ワカクサ大豆×18', 'ほっこりポテト×15'],
    ]
    for (const [dex, species, variants, type, specialty, mainSkill, foods] of [
      ['0025', 'ピカチュウ', hats, 'でんき', 'きのみ', 'エナジーチャージS', [
        ['とくせんリンゴ×1'], ['とくせんリンゴ×2', 'あったかジンジャー×2'],
        ['とくせんリンゴ×4', 'あったかジンジャー×3', 'とくせんエッグ×3'],
      ]],
      ['0133', 'イーブイ', hats, 'ノーマル', 'スキル', '食材ゲットS', [
        ['ずっしりカボチャ×1'], ['ずっしりカボチャ×2', 'リラックスカカオ×4'],
        ['ずっしりカボチャ×4', 'リラックスカカオ×6', 'モーモーミルク×9'],
      ]],
      ['0710', 'バケッチャ', sizes, 'ゴースト', '食材', 'エナジーチャージS', pumpkinFoods],
      ['0711', 'パンプジン', sizes, 'ゴースト', '食材', 'エナジーチャージS', pumpkinFoods],
    ] as const) {
      const legacyId = dex === '0025' || dex === '0133' ? `${dex}-halloween` : dex
      expect(publishedMasterCatalog.pokemonById.has(legacyId)).toBe(false)
      for (const [suffix, form] of Object.entries(variants)) {
        const row = publishedMasterCatalog.pokemonById.get(`${dex}-${suffix}`)!
        expect(row).toMatchObject({ species, form, type, specialty, mainSkill })
        expect(observations, row.id).toContainEqual(expect.objectContaining({ species, form, mainSkill }))
        expect(row.ingredientSlots.map((slot) => slot.candidates.map((item) => `${item.name}×${item.count}`)), row.id)
          .toEqual(foods)
      }
    }
  })

  it('links only matching pumpkin sizes and keeps both hat colors out of evolutions', () => {
    const { pokemonById, evolutionsFrom, evolutionsTo } = publishedMasterCatalog
    for (const dex of ['0025', '0133']) {
      for (const color of ['orange', 'purple']) {
        const id = `${dex}-halloween-${color}`
        expect(evolutionsFrom.has(id) || evolutionsTo.has(id)).toBe(false)
      }
    }
    for (const size of ['small', 'medium', 'large', 'jumbo']) {
      const from = `0710-${size}`
      const to = `0711-${size}`
      expect(pokemonById.get(from)?.form).toBe(pokemonById.get(to)?.form)
      expect(evolutionsFrom.get(from)).toEqual([to])
      expect(evolutionsTo.get(to)).toEqual([from])
      expect(evolutionsTo.has(from) || evolutionsFrom.has(to)).toBe(false)
    }
  })

  it('keeps Mew’s options separate from Darkrai and from fixed ingredients', () => {
    const { pokemonById, evolutionsFrom, evolutionsTo } = publishedMasterCatalog
    const mew = pokemonById.get('0151')!
    expect(mew).toMatchObject({
      species: 'ミュウ', form: null, type: 'エスパー', specialty: 'オール', mainSkill: 'オールマイティー',
    })
    expect(mew.ingredientSlots.every((slot) => slot.customizable)).toBe(true)
    expect(mew.ingredientSlots.map((slot) => slot.candidates.find((item) => item.name === 'おいしいシッポ')?.count))
      .toEqual([undefined, undefined, 2])
    expect(pokemonById.get('0491')!.ingredientSlots.every((slot) => !slot.candidates.length)).toBe(true)
    expect(evolutionsFrom.has(mew.id) || evolutionsTo.has(mew.id)).toBe(false)
  })

  function conversionFixture() {
    const dir = mkdtempSync(join(tmpdir(), 'convert-master-'))
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
    const output = join(dir, 'output')
    mkdirSync(output)
    const write = (file: string, data: unknown) => writeFileSync(join(dir, file), JSON.stringify(data))
    function run(...flags: string[]) {
      const result = spawnSync(
        process.execPath,
        ['scripts/convert-master.mjs', dir, '2026-12-31', ...flags, `--out=${output}`],
        { encoding: 'utf8' },
      )
      return { result, output }
    }
    write('ingredients.json', [{ id: 1, name: 'あまいミツ' }])
    return { write, run }
  }

  function convert(ingredientOwner = 'フシギダネ', customizable?: boolean, flags = ['--game-visible']) {
    const { write, run } = conversionFixture()
    // 種族の番号・タイプ・とくいはテスト用の仮値。実際の原本には依存しない。
    const names = [
      { name: 'フシギダネ', pokedexNumber: 1 },
      { name: 'フシギソウ', pokedexNumber: 2 },
      { name: 'ダークライ', pokedexNumber: 491 },
      ...species.map((name, index) => ({ name, pokedexNumber: 8000 + index })),
      ...forms.flatMap(([name, form, id]) => {
        const pokedexNumber = Number(id.slice(0, 4))
        const formName = name === 'ガーディ' ? 'ガーディ(ヒスイのすがた)' : `${name}（${form}）`
        return [{ name, pokedexNumber }, { name: formName, pokedexNumber }]
      }),
    ]
    const rows = names.map((entry, index) => ({ ...entry, id: index + 1, type: '仮', helpType: '仮' }))
    write('pokemons.json', rows)
    const pokemonId = rows.find((entry) => entry.name === ingredientOwner)!.id
    write('pokemon-specialties.json', [{ pokemonId, slot: 1, unlockLevel: 1, ingredientId: 1, quantity: 1, customizable }])
    write('pokemon-evolutions.json', [{ fromPokemonId: 1, toPokemonId: 2 }])
    return run(...flags)
  }

  it('rejects blanket verification and requires game-visible input', () => {
    for (const flags of [[], ['--verified'], ['--verified', '--game-visible']]) {
      const { result } = convert('フシギダネ', false, flags)
      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain('--game-visible')
    }
  })

  it('regenerates identical facts from legacy input without publishing verification flags', () => {
    const { write, run } = conversionFixture()
    const row = { type: '仮', helpType: '仮', mainSkill: '仮スキル' }
    const species = [
      { ...row, id: 1, pokedexNumber: 1, name: 'テスト甲' },
      { ...row, id: 2, pokedexNumber: 2, name: 'テスト乙', baseInventory: 19 },
    ]
    const food = { pokemonId: 1, slot: 1, unlockLevel: 1, ingredientId: 1, quantity: 1 }
    const edge = { fromPokemonId: 1, toPokemonId: 2 }
    function generate(legacy: boolean) {
      write('pokemons.json', legacy ? [{ ...species[0], inGameFields: ['species', 'type'] }, species[1]] : species)
      write('pokemon-specialties.json', [legacy ? { ...food, inGame: true } : food])
      write('pokemon-evolutions.json', [legacy ? { ...edge, inGame: true } : edge])
      const { result, output } = run('--game-visible')
      expect(result.status, result.stderr).toBe(0)
      const read = (file: string) => JSON.parse(readFileSync(join(output, file), 'utf8'))
      return { master: read('pokemon-master.json'), evolutions: read('pokemon-evolutions.json') }
    }
    const generated = generate(true)
    expect(generated).toEqual(generate(false))
    expect(JSON.stringify(generated)).not.toMatch(/verifiedBy|verification|inGame|manual-|screen-|in_game/)
    expect(generated.master.pokemon[0].mainSkill).toBe('仮スキル')
    expect(generated.master.pokemon[0].baseInventory).toBeNull()
    expect(generated.master.pokemon[1].baseInventory).toBe(19)
    expect(generated.master.pokemon[0].ingredientSlots[0].candidates).toEqual([{ name: 'あまいミツ', count: 1 }])
    expect(generated.evolutions.evolutions).toEqual([{ from: '0001', to: '0002' }])
    expect(validatePublishedData({ ...loadPublishedData(), ...generated })).toEqual([])
  })

  it('applies each observed screen name to the right synthetic row, including regional forms', () => {
    const { result, output } = convert()
    expect(result.status, result.stderr || result.stdout).toBe(0)
    const generated = JSON.parse(readFileSync(join(output, 'pokemon-master.json'), 'utf8')) as MasterSkillDocument
    const evolutions = JSON.parse(readFileSync(join(output, 'pokemon-evolutions.json'), 'utf8'))
    const issues = validatePublishedData({ ...loadPublishedData(), master: generated, evolutions })
    expect(issues, formatValidationIssues(issues)).toEqual([])

    function check(name: string, form: string | null, id: string) {
      const observation = observations.find((row) => row.species === name && row.form === form)
      expect(observation, name).toBeDefined()
      const row = generated.pokemon.find((entry) => entry.id === id)
      expect(row, id).toMatchObject({
        species: name, form, mainSkill: observation!.mainSkill,
      })
    }
    species.forEach((name, index) => check(name, null, String(8000 + index)))
    for (const [name, form, id] of forms) {
      check(name, form, id)
      check(name, null, id.slice(0, 4))
    }
  })

  it.each(['ミュウ', 'ダークライ'])('rejects fixed ingredient quantities for %s', (name) => {
    const { result } = convert(name)
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('カスタマイズ可能な食材枠')
  })

  it('accepts explicitly customizable candidates only for Mew', () => {
    const { result, output } = convert('ミュウ', true)
    expect(result.status, result.stderr).toBe(0)
    const generated = JSON.parse(readFileSync(join(output, 'pokemon-master.json'), 'utf8')) as typeof master
    const mew = generated.pokemon.find((entry) => entry.species === 'ミュウ')!
    expect(mew.ingredientSlots[0]).toMatchObject({
      customizable: true, candidates: [{ name: 'あまいミツ', count: 1 }],
    })
    for (const name of ['ダークライ', 'フシギダネ']) {
      expect(convert(name, true).result.status).not.toBe(0)
    }
  })
})
