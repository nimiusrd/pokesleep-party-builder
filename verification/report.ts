import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import master from '../src/data/pokemon-master.json' with { type: 'json' }
import { analyzeMaster } from './identifiability.ts'
import { evaluateRanking } from './ranking.ts'
import { evaluateBerryRanking } from './berryRanking.ts'

const report = analyzeMaster(master.pokemon)
const ranking = evaluateRanking(master.pokemon)
const berryRanking = evaluateBerryRanking(master.pokemon)
const out = new URL('./out/', import.meta.url)
mkdirSync(out, { recursive: true })
writeFileSync(new URL('identifiability.json', out), JSON.stringify({
  asOf: master.asOf,
  ...report,
  ranking,
  berryRanking,
}, null, 2) + '\n')

const summary = [
  '## 種族・すがたの識別可能性',
  '',
  `公開マスター ${master.asOf}。基礎所持数の登録 ${report.inventoryCoverage} / ${report.catalog.length} 件。充足不能な定義 ${report.unsatisfiable.length} 件。`,
  '',
  '基準はメインスキルの識別名と食材3枠の名前・個数。とくい欄は「きのみの数S」の解放状態を示す。所持数はリボン不明を想定。',
  '',
  '| タイプ | とくい | 所持数 | 候補数 | 常に一意 | 全ペア | 分離 | 重複し得る | 判定保留 |',
  '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
]
for (const { condition: c, counts: n } of report.scenarios) {
  const specialty = { off: '－', known: '解放状態が既知', unknown: '解放状態が不明' }[c.specialty]
  const values = [c.type ? 'あり' : '－', specialty, c.inventory ? 'あり' : '－',
    n.candidates, n.alwaysUnique, n.pairs, n.disjoint, n.possibleOverlap, n.unresolved]
  summary.push('| ' + values.join(' | ') + ' |')
}
if (report.inventoryCoverage < report.catalog.length) {
  summary.push('', '所持数を使う条件では、他の観測で分離できず、片方でも基礎所持数が未登録のペアは判定保留です。')
}
summary.push('',
  '正しい観測を仮定した組合せの集計。可変・欠損で決められない組は保留。重複し得る各ペアの観測例と保留理由はアーティファクトの identifiability.json に収録。',
  '',
  '## きのみからのタイプ推定（#58）',
  '')
const { dictionary, typeComparison, comparisons } = berryRanking
summary.push(
  `配信辞書の自己照合 ${dictionary.samples} 本中、一致 ${dictionary.correct}、誤り ${dictionary.incorrect}、保留 ${dictionary.held}。独立画像での精度は測定していません。`,
  '',
  `固定スキル・初期食材のある ${berryRanking.included} 件を対象に、表示名なしで初期食材の名前と個数を使用。対象外 ${berryRanking.skipped.length} 件。順位表では種族・すがたの両方で正解を判定します。`,
  '',
  '| タイプ | 合成例 | 先頭 | 上位3件 | 首位同点 | 単独首位 | 正解が候補外 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: |')
for (const row of typeComparison) {
  const values = [row.type ? '辞書照合あり' : 'なし', row.cases, row.exact.first, row.exact.topThree,
    row.tied, row.exact.uniqueFirst, row.absent]
  summary.push('| ' + values.join(' | ') + ' |')
}
summary.push('',
  '## きのみ・初期食材の個数からの得意推定（#60）',
  '',
  'タイプ照合、固定スキル、初期食材名を固定。表示名と所持数は空欄。きのみの数Sあり・なしを同数生成。得意の保留は全4候補、複数は2〜3候補。脱落は推定なしで残っていた正解が候補から消えた例数です。',
  '',
  '| 読めた個数 | 得意推定 | 合成例 | 先頭 | 上位3件 | 首位同点 | 単独首位 | 保留 | 複数 | 脱落 |',
  '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
for (const row of comparisons) {
  const label = { off: 'なし', known: '解放状態既知', unknown: '解放状態不明' }[row.mode]
  const values = [row.name, label, row.cases, row.exact.first, row.exact.topThree, row.tied,
    row.exact.uniqueFirst, row.mode === 'off' ? '－' : row.held, row.mode === 'off' ? '－' : row.ambiguous, row.dropped]
  summary.push('| ' + values.join(' | ') + ' |')
}
summary.push('',
  '## 合成入力による候補順位（#61）',
  '',
  `基準値登録 ${report.inventoryCoverage} / ${report.catalog.length} 件。固定スキル・食材・基準値が揃う ${ranking.included} 件で食材全組合せとリボン5段階を比較。表示名は空欄。タイプありは正しいタイプ、得意推定ありはきのみの数Sの未発動を仮定。`,
  '',
  '| 正解の単位 | タイプ | 所持数 | 得意推定 | 合成例 | 先頭 | 上位3件 | 単独首位 | 首位群の所持数判定保留 |',
  '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |')
for (const unit of ['species', 'exact'] as const) {
  for (const row of ranking.scenarios) {
    const { first, topThree, uniqueFirst } = row[unit]
    const values = [unit === 'species' ? '種族' : '種族・すがた', row.type ? 'あり' : '－', row.inventory ? 'あり' : '－',
      row.specialty ? 'あり' : '－', row.cases, first, topThree, uniqueFirst, row.inventory ? row.deferred : '－']
    summary.push('| ' + values.join(' | ') + ' |')
  }
}
summary.push('', '同点時の表示順を含む。単独首位は同順位の別候補がない場合。実画像の精度やマスターの事実性は検査対象外。', '')
const markdown = summary.join('\n')
console.log(markdown)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown)
if (!berryRanking.included || comparisons.some((row) => row.dropped || row.absent)) {
  console.error('きのみ・得意の順位検査で対象または正解候補が欠落しました。')
  process.exitCode = 1
}
if (report.unsatisfiable.length) {
  console.error('充足不能な定義', report.unsatisfiable)
  process.exitCode = 1
}
