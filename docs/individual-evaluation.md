# 個体の評価関数

手持ちの1匹を採点するには、[`rankIndividual(individual, settings)`](../src/domain/rankEvaluation.ts) を呼びます。1回の呼び出しで「実用」と「完成」の両方を計算します。入力した個体や設定は変更せず、結果も保存しません。

## 呼び出し例

Lv.8のクワッスを初期設定で評価します。次の例はリポジトリのルートから実行できます。

```sh
node --experimental-strip-types --input-type=module <<'JS'
import { createEmptyDraft, createIndividual } from './src/domain/individual.ts'
import { DEFAULT_EVALUATION_SETTINGS } from './src/domain/evaluationSettings.ts'
import { formatResult, rankIndividual } from './src/domain/rankEvaluation.ts'

const draft = createEmptyDraft()
draft.species = 'クワッス'
draft.level = 8
draft.nature = 'いじっぱり'
draft.ingredients.forEach(slot => { slot.name = 'ワカクサ大豆' })
const names = [
  'おてつだいスピードM', 'おてつだいスピードS', 'おてつだいボーナス',
  '食材確率アップS', '最大所持数アップM',
]
draft.subskills.forEach((slot, i) => { slot.name = names[i] })

const individual = createIndividual(draft, 'example')
const ranked = rankIndividual(individual, DEFAULT_EVALUATION_SETTINGS)
console.log(formatResult(ranked.results.practical)) // 9.6点・仮S → A
console.log(formatResult(ranked.results.complete))  // 10点・仮SS → A
JS
```

### 9.6点でAになる理由

評価する姿はウェーニバル、役割は食材役です。解放判定にはクワッスの現在Lvを使います。Lv.8でもLv.10・25・50の枠は満額です。この例で実用と完成の得点に差が出るのは、Lv.70の食材確率アップSだけです。

| 内訳（表示点） | 実用 | 完成 |
| --- | ---: | ---: |
| 性格「いじっぱり」（速度上昇・食材確率下降） | 1 − 3 | 1 − 3 |
| 食材構成 AAA | 4 | 4 |
| Lv.10・25・50の速度M・速度S・おてつだいボーナス | 2 ＋ 1 ＋ 3 | 2 ＋ 1 ＋ 3 |
| Lv.70の食材確率アップS | 2 × 0.8 | 2 |
| Lv.80の最大所持数アップM | 0 | 0 |
| **合計点** | **9.6** | **10** |
| うち食材確率の小計 | −3 ＋ 1.6 ＝ −1.4 | −3 ＋ 2 ＝ −1 |

仮ランクは実用でS、完成でSSです。どちらも食材確率の小計が0点以下なので、[食材役の上限](../RANKING.md#仮ランクと上限)が適用され、確定ランクはAです。小計に含まれる点数は合計点に織り込み済みです。

## 入力から確定ランクまで

`rankIndividual` は [`Individual`](../src/domain/types.ts) と [`EvaluationSettings`](../src/domain/evaluationSettings.ts) を受け取り、次の2つの関数を順に呼びます。

1. [`evaluateIndividual(individual, settings)`](../src/domain/evaluation.ts) が評価する姿・得意・現在Lv・食材の対応をまとめた `RankInput` を返します。
2. [`rankEvaluated(input, settings)`](../src/domain/rankEvaluation.ts) が得意から役割を決め、必要な入力を確認し、両方式の採点結果を `RankedIndividual` として返します。

### 評価条件の決め方

- `evolutionByIndividualId[individual.id]` に到達可能な姿の指定があれば優先し、なければ登録済みの進化をたどります。分岐が未解決なら進化先の選択が必要です。進化関係が未登録なら現在の姿を使い、その旨を `notes` に残します。
- 評価する姿のマスターに得意があれば優先し、なければ個体に記録した得意を使います。「オール」の場合だけ `rankRole` で役割を指定します。`auto` のままでは判定保留です。
- `targetIngredient` は目的の食材との一致を表示するために使います。目的の食材や編成用の `partyMode` と `partyTargetLevel` は得点やランクに影響しません。

## 評価モデル式

判定に必要な入力が揃った個体について、[v3の配点](../src/domain/rankTable.ts)を画面と同じ点数で表します。役割 $r$ の合計点 $P_r$ は、性格補正 $N_r$、食材構成点 $F_r$、サブスキル $s$ の[基礎点](../RANKING.md#基礎点) $a_{r,s}$ と係数 $x_s$ から求めます。

$$
P_r = N_r + F_r + \sum_s a_{r,s} \cdot x_s
$$

### サブスキルと性格の係数

同名のサブスキルは最も早い解放Lvを $\ell_s$ とし、SとMは別々に数えます。現在Lvを $L$、方式を $m$（実用は $\mathrm{practical}$、完成は $\mathrm{complete}$）とします。全5枠に $s$ がなければ $\ell_s=\varnothing$ です。

$$
x_s =
\begin{cases}
0   & \ell_s = \varnothing \\
0.8 & m = \mathrm{practical},\ \ell_s = 70,\ L < 70 \\
0.3 & m = \mathrm{practical},\ \ell_s = 80,\ L < 80 \\
1   & \text{otherwise}
\end{cases}
$$

スキル役で「きのみの数S」がある場合、最大所持数アップの係数には、両方のうち遅い方の解放Lvを使います。

役割別の式では、各サブスキルの $x_s$ を次の記号で表します。

| 記号 | サブスキル |
| --- | --- |
| $b$ | きのみの数S |
| $h$ | おてつだいボーナス |
| $v_M$ | おてつだいスピードM |
| $v_S$ | おてつだいスピードS |
| $f_M$ | 食材確率アップM |
| $f_S$ | 食材確率アップS |
| $k_M$ | スキル確率アップM |
| $k_S$ | スキル確率アップS |

性格による速度とスキル確率の変化を $n_v,n_k$ とし、上昇は $+1$、下降は $-1$ とします。食材役の食材確率の性格補正 $N_f$ には配点を直接使い、上昇は $+2.5$、下降は $-3$ です。各項目とも補正なしまたはミント使用済みなら $0$ です。

### 役割別の合計点と確率小計

食材役とスキル役では、確率補正の小計 $Q_r$ を合計点とランク上限の両方に使います。きのみ役の小計は $0$ です。

$$
\begin{aligned}
Q_{\mathrm{ingredient}} &= 4f_M + 2f_S + N_f \\
Q_{\mathrm{skill}} &= 5k_M + 2k_S + 3n_k
\end{aligned}
$$

きのみ役の性格補正 $N_b$ は、速度の上昇で $+2$、下降で $-1.5$、食材確率の上昇で $-0.5$、下降で $+0.5$ を合計します。ミント使用済みなら $0$ です。食材確率アップMの減点は合計点だけに反映します。

食材役の $F$ は未解放を含む3枠の[食材構成点](../RANKING.md#食材構成と目的の食材)です。AAAは4、ABBは3.5、AAB・AACは1、ABAは−1.5、ABCは−2です。ほかの役割では食材構成点は0です。

スキル役の $B$ は[メインスキル別のきのみの数Sの基礎点](../RANKING.md#スキル役のきのみの数sと最大所持数アップ)で、0、0.5、1、1.5、2のいずれかです。料理系4種はすべて0.5点です。$I$ は最大所持数アップS・M・Lの加点の合計です。評価する姿の `baseInventory` ときのみの数Sの有無で各基礎点を決め、解放順に合計1点まで割り当ててから各係数を掛けます。どちらも $Q_{\mathrm{skill}}$ には含めません。

$$
\begin{aligned}
P_{\mathrm{berry}} &= 6b + 2.5v_M + 1.5v_S + 3h - 0.5f_M + N_b \\
P_{\mathrm{ingredient}} &= 2v_M + v_S + 3h + n_v + Q_{\mathrm{ingredient}} + F \\
P_{\mathrm{skill}} &= B b + I + 2v_M + v_S + 3h + n_v + Q_{\mathrm{skill}}
\end{aligned}
$$

`fixedPoints` が性格と食材の分を、`prepareSkills` がサブスキルの基礎点と係数に使う解放Lvを求め、`scoreMode` が方式ごとの加点を計算します。`score` は $10P_r$、`chance` は $10Q_r$ です。

### 仮ランクと確定ランク

ランクは低い順に C → B → A → S → SS → SSS です。[ランク境界の表](../RANKING.md#仮ランクと上限)で役割 $r$ のランク $g$ に必要な最低点を $T_r(g)$ とします。Cには下限がないため $T_r(\mathrm{C})=-\infty$ とします。

上限 $U_r$ は次の式で求めます。きのみ役では「きのみの数S」が全5枠になければ $b=0$ です。実用で未解放のLv.70枠にあれば $b=0.8$ となり、未解放のLv.80枠にあれば $b=0.3$ となります。

$$
U_r =
\begin{cases}
\mathrm{A} & r=\mathrm{ingredient},\ Q_r \le 0 \\
\mathrm{B} & r=\mathrm{skill},\ Q_r \le 0 \\
\mathrm{A} & r=\mathrm{skill},\ 0 < Q_r < 4 \\
\mathrm{SSS} & \text{otherwise}
\end{cases}
$$

合計点が下限に届く最高ランクを仮ランクとし、仮ランクと上限のうち低い方を確定ランクにします。

$$
\begin{aligned}
R_{\mathrm{pre}} &= \max\lbrace g \mid P_r \ge T_r(g) \rbrace \\
R_{\mathrm{final}} &= \min(R_{\mathrm{pre}}, U_r)
\end{aligned}
$$

`rankFromScore` が仮ランクを求めます。きのみ役は上限も最低ランク保証もなく、仮ランクがそのまま確定ランクになります。食材役とスキル役の上限は `chanceLimit` が $Q_r$ に基づいて決めます。上限が適用されても $P_r$ は変わりません。

例えば冒頭のクワッスの実用では、食材確率アップSの係数が $0.8$、性格は速度上昇・食材確率下降です。

$$
\begin{aligned}
Q_{\mathrm{ingredient}} &= 4(0) + 2(0.8) - 3 = -1.4 \\
P_{\mathrm{ingredient}} &= 2(1) + 1 + 3(1) + 1 - 1.4 + 4 = 9.6 \\
R_{\mathrm{final}} &= \min(\mathrm{S},\mathrm{A}) = \mathrm{A}
\end{aligned}
$$

## 戻り値の読み方

`ranked.results.practical` と `ranked.results.complete` はそれぞれ `RankResult` です。`ranked.rank` や `ranked.score` などの直下の値は、`settings.rankMode` で選んだ方式の結果です。方式を固定して読む場合は、冒頭の例のように `results` から取得します。

| 項目 | 意味 | 上の例の実用 |
| --- | --- | --- |
| `score` | 合計点。内部では表示点の10倍で、小数も保持 | `96`（9.6点） |
| `slots` | 各枠の基礎点・係数・加点・重複の有無 | Lv.70は `base = 2`、`weight = 8`、`score = 16` |
| `composition` | 食材構成と構成点。食材役以外は `null` | `{ pattern: 'AAA', score: 40 }` |
| `chance` | 上限判定用の確率補正の小計。単位は `score` と同じ | `-14`（−1.4点） |
| `provisionalRank` → `rank` | 仮ランク → 確定ランク | `'S'` → `'A'` |
| `caps` | 条件に該当した上限と理由。仮ランクが変わらない場合も含む | 食材確率の小計が0点以下で上限A |

各枠の `base` は表示上の基礎点で、`weight` は満額を10とした整数です。上の例では実用の合計が `(1 - 3) × 10 + 40 + (20 + 10 + 30 + 16 + 0) = 96` になります。

点数だけを表示する場合は `formatPoints(score)`、保留やランクの変化も示す場合は `formatResult(result)` を使います。`compareRanked` は確定ランクを優先し、同ランクでは高得点を先に並べます。

### 判定保留と未確認

- `missing` に不足項目がある方式は `rank` と `provisionalRank` が `'pending'`、`score` が `null` になります。0点は採点済みなので、保留の判定には `score === null` を使えます。
- 手持ちの評価には種族や必要な進化先、役割、性格（ミント使用済みなら不要）、辞書にあるサブスキル名5枠が必要です。食材役は食材名3枠が必要で、評価する姿の候補に対応しない枠も保留の原因になります。現在Lvが空欄の場合の扱いは[判定保留と順位](../RANKING.md#判定保留と順位)を参照してください。
- `ranked.unconfirmed` は画面に出す未確認項目です。例えばスキル役のメインスキル名が空欄でも、発動適性は採点できます。きのみの数Sがあれば評価する姿の登録名を参照し、分類が不明なら2点を使います。保留の理由は各方式の `missing` で確認します。

## ほかの画面での使い方

| 用途 | 呼び出し方 |
| --- | --- |
| [手持ち一覧](../src/pages/RosterPage.tsx) | `rankRoster` で個体IDから評価結果を引ける `Map` を作ります。 |
| [取込プレビュー](../src/pages/ImportPage.tsx) | `evaluateTrainingPreview` の `input` を `rankEvaluated` に渡します。現在の種族が空欄でも全候補に共通する育成先が決まれば評価できます。 |
| [同種比較](../src/domain/sameSpeciesCompare.ts) | 共通の進化先で評価し、条件が一致する採点済みの個体に順位を付けます。 |
| [たね・ミントの試算](../src/domain/subskillSeed.ts) | 同じLvで使用前後の入力を `rankEvaluated` に渡し、上限も再計算します。 |

## 関連テスト

リポジトリのルートで `npm ci` を済ませてから、進化先の選択、採点と境界値、取込プレビュー、同種比較、アイテム試算をまとめて確認できます。

```sh
npm test -- src/domain/evaluation.test.ts src/domain/rankEvaluation.test.ts \
  src/domain/rankSamples.test.ts src/domain/trainingTargets.test.ts \
  src/domain/sameSpeciesCompare.test.ts src/domain/subskillSeed.test.ts
```
