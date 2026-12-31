// ゲーム上で確認できる情報をまとめた原本4表と、メインスキルの目視記録を読み込む。
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import formIds from './master-forms.json' with { type: 'json' }

const args = process.argv.slice(2)
const flags = new Set(args.filter((arg) => arg.startsWith('--')))
const positional = args.filter((arg) => !arg.startsWith('--'))
const [dir, date] = positional
const outDir = [...flags].find((flag) => flag.startsWith('--out='))?.slice('--out='.length)
const observationsPath = [...flags].find((flag) => flag.startsWith('--observations='))?.slice('--observations='.length)
const allVerified = flags.has('--verified')
assert(dir && allVerified !== flags.has('--game-visible'),
  '入力ディレクトリと照合日を指定し、--game-visible または全項目を実機確認した場合のみ --verified を付けてください')
assert(/^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(date).toISOString().startsWith(date))
function read(file) {
  const rows = JSON.parse(readFileSync(join(dir, file), 'utf8'))
  assert(Array.isArray(rows) && rows.length, file)
  return rows
}
function positive(n) {
  assert(Number.isSafeInteger(n) && n > 0)
  return n
}
function label(value) {
  assert(typeof value === 'string' && /^[ぁ-んァ-ヶー一-龠々Ａ-ＺA-Z0-9（）()・]+$/u.test(value), '表示名を確認してください')
  return value
}
const forms = new Map(Object.entries(formIds))
const manualId = 'manual-' + date
const masterSources = {}
const evolutionSources = {}
function evidence(sources, confirmed) {
  if (!confirmed) return []
  sources[manualId] ??= { kind: 'in_game', checkedOn: date, description: '目視記録の取込・照合' }
  return [manualId]
}
function rowEvidence(sources, row) {
  assert(row.inGame === undefined || typeof row.inGame === 'boolean', 'inGame は真偽値で指定してください')
  assert(!allVerified || row.inGame === undefined, 'inGame を指定した原本には --game-visible を使ってください')
  return evidence(sources, allVerified || row.inGame === true)
}

const byId = new Map()
for (const x of read('pokemons.json')) {
  const name = label(x.name)
    .replace(/^パルデアウパー$/, 'ウパー（パルデア）')
    .replace(/^([^()]+)\(([^()]+)\)$/, '$1（$2）')
  assert(!name.includes('ナイトキャップ'))
  const match = /^([^（）]+)(?:（([^（）]+)）)?$/.exec(name)
  assert(match)
  const species = match[1]
  const form = match[2]?.replace(/^(アローラ|ヒスイ)のすがた$/, '$1') ?? null
  assert(!form || forms.has(form), 'すがたの対応表を更新してください')
  const dexNo = positive(x.pokedexNumber)
  const id = String(dexNo).padStart(4, '0') + (form ? '-' + forms.get(form) : '')
  const mainSkill = x.mainSkill == null ? null : label(x.mainSkill)
  const fields = ['species', 'type', 'specialty']
  if (form || !['バケッチャ', 'パンプジン'].includes(species)) fields.push('form')
  if (mainSkill) fields.push('mainSkill')
  const confirmed = x.inGameFields === undefined ? [] : x.inGameFields
  assert(Array.isArray(confirmed) && confirmed.every(field => fields.includes(field)),
    'inGameFields には実機確認した項目名だけを指定してください')
  assert(!allVerified || x.inGameFields === undefined, 'inGameFields を指定した原本には --game-visible を使ってください')
  const verifiedBy = Object.fromEntries(fields.map(field =>
    [field, evidence(masterSources, allVerified || confirmed.includes(field))]))
  assert(!byId.has(positive(x.id)))
  byId.set(x.id, {
    id, dexNo, species, form, type: label(x.type), specialty: label(x.helpType),
    mainSkill, baseInventory: x.baseInventory == null ? null : positive(x.baseInventory), verifiedBy,
    ingredientSlots: [1, 30, 60].map(unlockLevel => (
      species === 'ミュウ' && form === null
        ? { unlockLevel, customizable: true, candidates: [] }
        : { unlockLevel, candidates: [] }
    )),
  })
}

const ingredients = new Map()
for (const x of read('ingredients.json')) {
  assert(!ingredients.has(positive(x.id)))
  ingredients.set(x.id, label(x.name))
}
for (const x of read('pokemon-specialties.json')) {
  const pokemon = byId.get(x.pokemonId)
  assert(pokemon, '食材の種族が不明です')
  const slot = pokemon.ingredientSlots[positive(x.slot) - 1]
  const name = ingredients.get(x.ingredientId)
  assert(slot && slot.unlockLevel === x.unlockLevel && name)
  if (['ダークライ', 'ミュウ'].includes(pokemon.species)) {
    assert(slot.customizable && x.customizable === true, 'カスタマイズ可能な食材枠に固定値を登録できません')
  } else {
    assert(x.customizable == null || x.customizable === false, '通常の食材枠に変更可能な候補を登録できません')
  }
  assert(!slot.candidates.some(c => c.name === name), '同一枠に重複した食材があります')
  slot.candidates.push({ name, count: positive(x.quantity), verifiedBy: rowEvidence(masterSources, x) })
}

const unique = new Map()
const duplicateIds = new Set()
for (const row of byId.values()) {
  const previous = unique.get(row.id)
  if (previous) {
    assert.deepEqual(row, previous, '同じ公開IDに異なる値があります')
    duplicateIds.add(row.id)
  }
  unique.set(row.id, row)
}
const pokemon = [...unique.values()]
const parent = new Map()
const evolutions = read('pokemon-evolutions.json').map(x => {
  const from = byId.get(x.fromPokemonId)?.id
  const to = byId.get(x.toPokemonId)?.id
  assert(from && to && !duplicateIds.has(from) && !duplicateIds.has(to), '進化先または進化元が不明です')
  assert(!parent.has(to), '進化元が重複しています')
  parent.set(to, from)
  return { from, to, verifiedBy: rowEvidence(evolutionSources, x) }
})
for (const id of parent.keys()) {
  const path = new Set()
  for (let node = id; node; node = parent.get(node)) {
    assert(!path.has(node), '進化関係に循環があります')
    path.add(node)
  }
}

// 種族が未収録でも目視記録を残す。別のすがたや進化先には転用しない。
const observations = JSON.parse(readFileSync(
  observationsPath ?? new URL('../src/data/main-skill-observations.json', import.meta.url), 'utf8',
))
const seen = new Set()
for (const { species, form, mainSkill, checkedOn } of observations) {
  label(species)
  if (form !== null) label(form)
  label(mainSkill)
  assert(/^\d{4}-\d{2}-\d{2}$/.test(checkedOn) && new Date(checkedOn).toISOString().startsWith(checkedOn))
  const identity = JSON.stringify([species, form])
  assert(!seen.has(identity), 'メインスキルの確認記録が重複しています')
  seen.add(identity)
  const matches = pokemon.filter(row => row.species === species && row.form === form)
  if (!matches.length) continue
  assert(matches.length === 1, '種族とすがたを一意に特定できません')
  const [row] = matches
  assert(!row.mainSkill || row.mainSkill === mainSkill, species + 'のメインスキルが目視記録と異なります')
  const source = 'screen-' + checkedOn
  masterSources[source] = { kind: 'in_game', checkedOn, description: '個体詳細画面のメインスキル名を目視確認' }
  row.mainSkill = mainSkill
  row.verifiedBy.mainSkill = [...(row.verifiedBy.mainSkill ?? []), source]
}

function save(name, data) {
  const rows = data.pokemon ?? data.evolutions
  const field = data.pokemon ? 'pokemon' : 'evolutions'
  const info = {
    schemaVersion: 2,
    asOf: date,
    source: allVerified ? '提供者がゲーム画面で目視確認した記録' : 'ゲーム上で確認できる情報を整理した原本4表',
    verification: {
      defaultStatus: 'unverified',
      sources: data.pokemon ? masterSources : evolutionSources,
    },
  }
  const header = JSON.stringify(info, null, 2).slice(0, -2)
  const lines = rows.map(row => {
    if (!data.pokemon) return '    ' + JSON.stringify(row)
    const { ingredientSlots, verifiedBy, ...fields } = row
    const start = JSON.stringify(fields, null, 2).slice(0, -2).replaceAll('\n', '\n    ')
    const slots = ingredientSlots.map(slot => '        ' + JSON.stringify(slot)).join(',\n')
    return '    ' + start + ',\n      "verifiedBy": ' + JSON.stringify(verifiedBy) +
      ',\n      "ingredientSlots": [\n' + slots + '\n      ]\n    }'
  })
  const json = header + ',\n  "' + field + '": [\n' + lines.join(',\n') + '\n  ]\n}'
  writeFileSync(outDir ? join(outDir, name) : new URL('../src/data/' + name, import.meta.url), json + '\n')
}
save('pokemon-master.json', { pokemon })
save('pokemon-evolutions.json', { evolutions })
