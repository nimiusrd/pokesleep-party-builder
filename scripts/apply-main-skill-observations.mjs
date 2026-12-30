// 既存マスターへ、種族・すがたが一致した目視記録だけを反映する。原本4表は使わない。
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const masterUrl = new URL('../src/data/pokemon-master.json', import.meta.url)
const observationsUrl = new URL('../src/data/main-skill-observations.json', import.meta.url)
const master = JSON.parse(readFileSync(masterUrl, 'utf8'))
const observations = JSON.parse(readFileSync(observationsUrl, 'utf8'))

function key(species, form) {
  return JSON.stringify([species, form])
}

const byKey = new Map(master.pokemon.map((row) => [key(row.species, row.form), row]))
const skillSources = { ...master.verification.sources }

for (const { species, form, mainSkill, checkedOn } of observations) {
  const row = byKey.get(key(species, form))
  if (!row) continue
  assert(!row.mainSkill || row.mainSkill === mainSkill, species + 'のメインスキルが目視記録と異なります')
  const source = 'screen-' + checkedOn
  skillSources[source] = {
    kind: 'in_game',
    checkedOn,
    description: '個体詳細画面のメインスキル名を目視確認',
  }
  row.mainSkill = mainSkill
  const previous = row.verifiedBy.mainSkill ?? []
  row.verifiedBy.mainSkill = previous.includes(source) ? previous : [...previous, source]
}

master.verification.sources = skillSources

const header = JSON.stringify(
  {
    schemaVersion: master.schemaVersion,
    asOf: master.asOf,
    source: master.source,
    verification: master.verification,
  },
  null,
  2,
).slice(0, -2)
const lines = master.pokemon.map((row) => {
  const { ingredientSlots, verifiedBy, ...fields } = row
  const start = JSON.stringify(fields, null, 2).slice(0, -2).replaceAll('\n', '\n    ')
  const slots = ingredientSlots.map((slot) => '        ' + JSON.stringify(slot)).join(',\n')
  return (
    '    ' +
    start +
    ',\n      "verifiedBy": ' +
    JSON.stringify(verifiedBy) +
    ',\n      "ingredientSlots": [\n' +
    slots +
    '\n      ]\n    }'
  )
})
const json = header + ',\n  "pokemon": [\n' + lines.join(',\n') + '\n  ]\n}'
writeFileSync(masterUrl, json + '\n')
