import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import master from '../src/data/pokemon-master.json' with { type: 'json' }
import { analyzeMaster } from './identifiability.ts'
import { evaluateRanking } from './ranking.ts'
import { evaluateBerryRanking } from './berryRanking.ts'
import { evaluateTypeFoodRanking } from './typeFoodRanking.ts'

const report = analyzeMaster(master.pokemon)
const ranking = evaluateRanking(master.pokemon)
const berryRanking = evaluateBerryRanking(master.pokemon)
const typeFoodRanking = evaluateTypeFoodRanking(master.pokemon)
const out = new URL('./out/', import.meta.url)
mkdirSync(out, { recursive: true })
writeFileSync(new URL('identifiability.json', out), JSON.stringify({
  asOf: master.asOf,
  ...report,
  ranking,
  berryRanking,
  typeFoodRanking,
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
const labels: Record<keyof typeof typeFoodRanking.scenarios, string> = {
  clean: '正しい観測', noType: 'タイプ未読', noFoodName: '食材名未読', noFoodSlot: '食材名・個数未読',
  wrongType: 'タイプだけ誤認', wrongFoodName: '食材名だけ誤認',
  wrongTypeNoFoodName: 'タイプ誤認・食材名未読', wrongFoodNameNoType: '食材名誤認・タイプ未読',
}
summary.push('## タイプと初期食材の配点・保留の比較（#106）', '',
  `正解の種族・すがた ${typeFoodRanking.included.length} 件、対象外 ${typeFoodRanking.skipped.length} 件。表示名は種族名、固定スキルは正しいと仮定。別のタイプ、同じ個数で成立する別の初期食材名を各1回ずつ使用。実画像の誤認頻度は反映していません。`, '',
  '食材名と個数の組は4点。タイプの重み t=3、矛盾時の保留あり（#101）が現行です。自動入力欄は正解 / 誤り / 保留。保留規則の有無で順位は変わりません。', '',
  '| 観測 | t | 例数 | 正解が候補外 | 単独首位の正解 | 単独首位の誤り | 首位同点 | 自動入力（#101あり） | 自動入力（#101なし） |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
for (const key of Object.keys(labels) as Array<keyof typeof labels>) {
  const { current, alternative } = typeFoodRanking.scenarios[key]
  for (const { typeWeight, cases, rank, guarded, unguarded } of [current, alternative]) {
    const values = [labels[key], typeWeight, cases, rank.absent, rank.correct, rank.wrong, rank.tied,
      ...[guarded, unguarded].map(({ correct, wrong, held }) => [correct, wrong, held].join(' / '))]
    summary.push('| ' + values.join(' | ') + ' |')
  }
}
const { clean } = typeFoodRanking.scenarios
summary.push('', `正しい観測で t=3 → 5 により単独首位の正解を失った例は ${clean.lostCorrectLeader} 件、#101適用後の自動入力の正解を失った例は ${clean.lostCorrectPrefill} 件。対象ID・除外理由・条件別の退行件数は identifiability.json の typeFoodRanking に収録。`, '')
const markdown = summary.join('\n')
console.log(markdown)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown)
if (!berryRanking.included || comparisons.some((row) => row.dropped || row.absent)) {
  console.error('きのみ・得意の順位検査で対象または正解候補が欠落しました。')
  process.exitCode = 1
}
if (Object.values(typeFoodRanking.scenarios).some((row) => !row.current.cases) ||
    clean.current.rank.absent || clean.lostCorrectLeader || clean.lostCorrectPrefill) {
  console.error('タイプ・初期食材の比較に空の条件、または正しい観測での脱落・退行があります。')
  process.exitCode = 1
}
if (report.unsatisfiable.length) {
  console.error('充足不能な定義', report.unsatisfiable)
  process.exitCode = 1
}
