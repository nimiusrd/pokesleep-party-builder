# 種族推定の検証

[Issue #62](https://github.com/nimiusrd/pokesleep-party-builder/issues/62) の検査をリポジトリのルートで実行します。CI は Node.js 22 と Python 3.14 を使います。ローカルでは TypeScript の直接実行に対応する Node.js 22.18 以降を使ってください。

```sh
npm ci
python3 -m venv verification/.venv
source verification/.venv/bin/activate
python3 -m pip install --only-binary=:all: -r verification/requirements.txt
npm run verify:model
npm run verify:identifiability
npm test
```

| 検査 | 対象 | 結果 |
| --- | --- | --- |
| Z3 | [最大所持数と順位の参照モデル](model.py) | `verification/out/model.json` |
| Vitest と fast-check | [TypeScript の補正とサジェスト](../src/ocr/inventory.property.test.ts)、[食材の入力候補](../src/domain/speciesTraits.property.test.ts)、[集計](identifiability.test.ts) | `npm test` の実行ログ |
| 全ペア集計 | [公開マスターの種族・すがた](../src/data/pokemon-master.json) | `verification/out/identifiability.json` |
| 候補順位の比較 | [合成したOCR結果とアプリのサジェスト](ranking.ts) | 同ファイルの `ranking` |

Actions の Job Summary に検査範囲と集計を載せます。JSON は `species-verification` アーティファクトにまとめます。Pages には `dist/` だけを配信します。検査には合成入力と公開マスターを使います。実画像や個体記録は不要です。

## 最大所持数

[Issue #61](https://github.com/nimiusrd/pokesleep-party-builder/issues/61) の規則に従い、観測値と登録済み基準値が正しいと仮定します。基礎所持数は現在の進化段階の値です。進化回数は加算せず、おてつだい時間、表示名、非公開の内部値も使いません。

- 生成側は正の基礎所持数に、撮影時の Lv.1〜100 で解放された枠の加算とリボンの累計加算を足します。解放 Lv は 10、25、50、70、80。所持数アップ S、M、L の加算は 6、12、18、他の既知のスキルは 0 です。検査では各枠の等級を独立に選べるため、重複する等級も含みます。
- 推定側は表示値から基礎所持数と解放済みの加算を引きます。残りが既知のリボン加算、または段階不明なら 0、1、3、6、8 のどれかに一致すると `match`、それ以外は `mismatch` です。基準値・表示値・Lv・解放済み枠の欠損は `unknown` です。未解放枠の欠損は判定に影響しません。
- 順位のモデルはスコア降順・矛盾数昇順の **0〜5件** が対象です。同順位に `unknown` があれば群全体を維持し、全件既知なら `match` を先に安定整列します。元の各位置を別の候補として、置換、群間の順序、保留、群内の安定性を検査します。TypeScript の処理に5件の制限はありません。

Z3 は各性質の前提が SAT であることを確認し、その前提と性質の否定が UNSAT の場合に限り成功とします。反例、矛盾した前提、判定不能、タイムアウト（問い合わせごとに10秒）は失敗です。保証の範囲はモデル内に限られます。TypeScript の実装は合成データの前向き計算や独立した整列結果と比較します。OCR 精度やマスターの事実性はこれらの検査の対象外です。

### 反例を再現する

`model.json` の失敗項目には性質名、判定、SMT-LIB 入力が入り、SAT の場合は変数の値も入ります。次のコマンドで推定側からリボンの +8 を除く故障を注入できます。終了コード 1 と `ribbon = 8` の反例が期待結果です。実行するとローカルのモデル結果を更新するため、最後に通常検査を再実行します。

```sh
python3 -m verification.model --omit-eight
python3 - <<'PY'
import json, z3
with open('verification/out/model.json') as f:
    checks = json.load(f)['checks']
case = next(c for c in checks if c['status'] == 'counterexample')
solver = z3.Solver()
solver.from_string(case['smt2'])
print(case['property'], solver.check(), solver.model())
PY
npm run verify:model
```

fast-check が失敗したら、ログの `seed`、`path`、縮小された入力を保存し、該当する `fc.assert` の第2引数に `{ seed, path }` を一時指定します。同じロックファイルで `npm test -- src/ocr/inventory.property.test.ts` を再実行します。修正後は反例を固定テストにし、通常の探索から再現用の指定を外します。

## 集計の読み方

基準はアプリの `identifyMainSkill` によるメインスキル識別名と、初期・Lv.30・Lv.60 の各食材名と個数です。各枠を独立に選べると仮定します。全ての観測項目が両候補で同時に成立する例を1つ探します。組み合わせは有限なので、枠ごとの共通候補と補正値を直接列挙します。

- [#58](https://github.com/nimiusrd/pokesleep-party-builder/issues/58) のタイプを使う・使わないの2通り。
- [#60](https://github.com/nimiusrd/pokesleep-party-builder/issues/60) のとくいを使わない場合と、「きのみの数S」の解放状態が既知・不明の場合の3通り。補正後のきのみと第1食材の個数を、きのみ (2,1)、食材 (1,2)、スキル (1,1)、オール (2,2) とします。解放済みなら表示きのみ数に1を加えます。解放状態が既知なら同じ状態で比較します。不明なら、表示が2個のときに基礎1個で解放済みと基礎2個で未解放の両方があり得ます。
- #61 の所持数を使う・使わないの2通り。解放済みの所持数アップの合計が観測から分かると仮定し、両側で共通の加算は差し引いて比較します。観測例はこの加算が0の場合です。リボン段階は不明で、候補ごとに異なっても構いません。例えば基礎12と19では、表示19は前者と一致しませんが、表示20はそれぞれ +8 と +1 で重なります。

合計12条件を比較します。全ペアの内訳は次の3種類です。

| 分類 | 意味 |
| --- | --- |
| 分離 | 既知の条件のうち少なくとも1つで、共通の観測が成立しない |
| 重複し得る | 全条件に共通の観測例がある。`overlaps` に候補 ID と例を記録する。別の観測では区別できる場合もある |
| 判定保留 | 未対応・未登録で結論が出ない。`unresolved` に候補 ID と不足項目を記録する |

可変スキル、変更可能な食材枠、空の候補、欠けた基礎所持数などは、その条件を保留します。別の条件だけで分離できる場合は分離を優先します。「常に一意」には他の全候補と分離できた候補だけを数えます。重複や欠損は正常な集計結果です。既知のとくいに合う初期食材が1件もないなど、入力された定義が充足不能なら `unsatisfiable` に理由を記録し、CI を失敗させます。集計はアプリの候補を除外しません。

## 候補順位の再評価

[#61 の基準値](../docs/inventory-61.md)と、識別できる固定スキル、固定の食材候補が3枠ともある種族・すがたについて、各枠から1つずつ選ぶ全組合せにリボン5段階を掛けます。対象外の公開IDは `ranking.skipped` に記録します。各組合せを同じ重みで数えるため、候補が多い種族ほど例数が増えます。

表示名・とくいを空欄とし、Lv.25で解放済みの所持数アップSとMを仮定します。表示値を「基準値 + 6 + 12 + リボン加算」として合成した文字枠を `readInventory` で読みます。リボンは推定側には不明とし、タイプと所持数の有無を変えた4条件でアプリの `suggestSpeciesForms` を実行します。

- `species` は種族名、`exact` はすがたを含む公開IDで採点します。先頭と上位3件は同点時の表示順を含みます。単独首位は正解が先頭かつスコア、矛盾数、適用された所持数の優先度が全て同じ別候補がない場合です。
- `deferred` は首位グループに照合不能な候補があって、そのグループの所持数による並べ替えを保留した例数です。全ペア集計の「判定保留」とは母数が異なります。
- 実画像44枚の再測定や利用時の正解率を示す値ではありません。画像からの読み取り精度の受け入れ基準には使いません。

最大所持数の読み取りと確認画面の検査は[取り込みの検証記録](../OCR_VALIDATION.md#最大所持数の検証)を参照してください。#58・#60 の抽出処理が利用可能になったら、合成入力で観測候補を照合し、識別可能性と実際の読み取り精度を分けて報告します。
