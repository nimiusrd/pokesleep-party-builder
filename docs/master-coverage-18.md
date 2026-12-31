# 2026年12月31日のマスター照合結果

[Issue #18](https://github.com/nimiusrd/pokesleep-party-builder/issues/18) の47種と別のすがた5件について、タイプ・とくい・直接の進化関係と、各食材枠の候補・個数を調べ、ミュウを含む52件を登録した。その後、[ハロウィンの帽子とサイズ](#帽子の色とサイズの区別)を区別して4行を12行に置き換えた。

[現在の出典と旧形式からの移行結果](master-sources.md)も参照。52件の登録時は、原本4表に対して一括で `manual-` の出典を付けていた。この出典だけでは、個々の値を誰がどの画面で目視確認したかは分からない。当時はメインスキルの目視記録を `screen-` の出典で区別していた。

| 公開データ | #51 より前 | #51 | #53 | #55 マージ時 |
| --- | ---: | ---: | ---: | ---: |
| 全国図鑑番号の種類 | 192 | 192 | 239 | 239 |
| すがた込みの行数 | 200 | 200 | 252 | 260 |
| 食材候補 | 1,179 | 1,179 | 1,507 | 1,555 |
| 直接の進化関係 | 108 | 108 | 131 | 134 |
| 目視記録と一致するメインスキル | 20 | 200 | 252 | 248 |
| 登録済みで観測が未反映 | 180 | 0 | 0 | 0 |
| 対応する種族・すがたがない目視記録 | 52 | 52 | 0 | 4 |

[データ収集・更新方針](../DATA_POLICY.md) に従い、原本4表と[メインスキルの目視記録](../src/data/main-skill-observations.json)から更新前の2ファイルを再現した。確認分を原本に追加して再生成し、既存200件の公開ID・各項目・出典と、既存の進化108件がすべて同じことを照合した。

- ミュウ以外の51件について、初期・Lv.30・Lv.60の順に1・2・3候補を照合した。計306候補にミュウの22候補を加え、合計328候補を追加した。つやつやアボカドとひとくちナッツを含む20種類すべてが[特徴量辞書](../src/data/ingredient-features.json)と[配信用辞書](../public/ocr/ingredient-features.json)にある。評価画面の目的食材にもひとくちナッツを追加した。
- 直接の進化は通常の22組とヒスイの1組を追加した。キャプテンのピカチュウ、ホリデーのタマザラシとリオルには進化関係を付けていない。
- [#17](https://github.com/nimiusrd/pokesleep-party-builder/issues/17) のタツベイ、カヌチャン、チゴラス、ポッチャマ、ヒコザル、フライゴン、エルフーンを含め、[公開データと変換テスト](../src/data/mainSkillReconciliation.test.ts)でメインスキルの画面表記と照合日を検査する。#53 時点では未確認・不一致・未反映・登録待ちは各0件。

## 調査した47種

日付は照合に使った公式告知の掲載日。公式告知は対象の調査に限って使った。[年末のピックアップ一覧](https://www.pokemonsleep.net/news/343732313738363533363130393031353130/)も含め、確認した範囲で #18 にない追加候補は見つからなかった。

| 公式告知 | 対象 |
| --- | --- |
| [2025/10/23](https://www.pokemonsleep.net/news/333234393736353333383231313934323431/) | ナックラー、ビブラーバ、フライゴン、タツベイ、コモルー、ボーマンダ、イシズマイ、イワパレス |
| [2025/11/19](https://www.pokemonsleep.net/news/333334383431393038333232383933383235/) | ミカルゲ |
| [2025/12/10](https://www.pokemonsleep.net/news/333432343138383031313633323339343235/) | トゲデマル、アルクジラ、ハルクジラ |
| [2026/1/7](https://www.pokemonsleep.net/news/333532393337333532343435383230393239/) | ツボツボ |
| [2026/1/28](https://www.pokemonsleep.net/news/333630313837363737383337383835343431/) | アブリー、アブリボン |
| [2026/3/13](https://www.pokemonsleep.net/news/333736303733343931383330353338323431/) | オンバット、オンバーン |
| [2026/3/30](https://www.pokemonsleep.net/news/333831353535333734393439343030353832/) | ラティアス |
| [2026/4/2](https://www.pokemonsleep.net/news/333832393734303339333437343239333737/) | ミュウ |
| [2026/4/16](https://www.pokemonsleep.net/news/333838303933323639323134343934373231/) | サンド、サンドパン |
| [2026/4/29](https://www.pokemonsleep.net/news/333933313533313537343938313432373231/) | チゴラス、ガチゴラス |
| [2026/5/15](https://www.pokemonsleep.net/news/333938393437393038363538393231343735/) | ジジーロン |
| [2026/5/22](https://www.pokemonsleep.net/news/343031343531353932363035323337323532/) | ラティオス |
| [2026/7/8](https://www.pokemonsleep.net/news/343138353434383532393736373935363530/) | ナエトル、ハヤシガメ、ドダイトス、ヒコザル、モウカザル、ゴウカザル、ポッチャマ、ポッタイシ、エンペルト |
| [2026/7/31](https://www.pokemonsleep.net/news/343233393938313932333330323131333239/) | ルチャブル |
| [2026/8/12](https://www.pokemonsleep.net/news/343238373030393435373332333337363635/) | カヌチャン、ナカヌチャン、デカヌチャン |
| [2026/9/1](https://www.pokemonsleep.net/news/343333373536323134343933343436313435/) | ミュウツー |
| [2026/9/28](https://www.pokemonsleep.net/news/343430323735343731303033383131383431/) | タマゲタケ、モロバレル |
| [2026/10/15](https://www.pokemonsleep.net/news/343532353938363734313136303530393531/) | ムウマ、ムウマージ |
| [2026/11/4](https://www.pokemonsleep.net/news/343537333535313639343230353431393637/) | モンメン、エルフーン |
| [2026/12/9](https://www.pokemonsleep.net/news/343730373637353830303339303836303831/) | ユキハミ、モスノウ |

## ミュウとダークライの扱い

種族ごとに設定できる候補と、個体が現在使っている設定を分けて管理する。ミュウ（公開ID `0151`）はエスパー・オールで登録した。個体の保存形式とダークライの既存行は変更していない。

ミュウの調査では[ポケモンずかん](https://zukan.pokemon.co.jp/detail/0151)で全国図鑑番号を確認し、[ポケモンスリープ攻略・検証Wiki](https://wikiwiki.jp/poke_sleep/ミュウ)と[ポケスリ総合資料サイト](https://wiki.pokesleep.com/ja/pokemon/mew)で食材候補と個数を照合した。照合日は2026年12月31日。メインスキルの分類名は個体詳細画面の目視記録に基づく。

- ミュウの食材は初期7件・Lv.30で7件・Lv.60で8件。各枠に `customizable: true` を付け、種族選択後の入力候補として表示する。種族推定の加点・減点や自動入力には使わない。ダークライの候補は別に確認するまで空欄とする。
- [ダークライ](https://www.pokemonsleep.net/news/323536313935333430343630333539363831/)の「ナイトメア(エナジーチャージM)」は既存の観測を使う。食材の変更可否からスキルの変更可否は推測しない。
- OCRは未確認の候補で個体を除外せず、読み取り原文と手動修正を保持する。評価には個体の設定を使い、旧バックアップに設定がない場合は未確認として扱う。

### ミュウのメインスキル

提供者が確認した画面表記は `オールマイティー(<設定中のスキル>)`。括弧は半角で、仲間にした時点では `オールマイティー(ゆびをふる)` と表示される。種族の分類名は `オールマイティー` とし、設定中のスキルを個体ごとに保持する。

[公式告知の習得候補](https://www.pokemonsleep.net/en/news/333832393735353631373931373030393934/)と初期スキルを入力候補にした。個体には現在の設定を含む画面表記を保存する。習得済みスキルの履歴は管理しない。

| 区分 | スキル |
| --- | --- |
| 初期 | ゆびをふる |
| 追加習得・エナジーとゆめのかけら | エナジーチャージS、エナジーチャージM、ゆめのかけらゲットS |
| 追加習得・げんき | げんきエールS、げんきチャージS、げんきオールS |
| 追加習得・食材と料理 | 食材ゲットS、料理チャンスS、料理パワーアップS |
| 追加習得・おてつだいときのみ | おてつだいサポートS、きのみバースト |

OCRでは一般の「固有名(分類名)」より先にこの形式を判定する。例えば `オールマイティー(食材ゲットS)` は全文を保持し、設定中の効果を `食材ゲットS` として評価する。既存の観測やバックアップに `オールマイティー` だけがある場合、括弧内が読めない場合は設定を未確認とし、初期値で補完しない。

## すがたと衣装

- [ガーディ・ウインディ（ヒスイ）](https://www.pokemonsleep.net/news/343537393738363838353333363932343138/)、[ピカチュウ（キャプテン）](https://www.pokemonsleep.net/news/343238373030393435373332333337363635/)、[タマザラシ（ホリデー）](https://www.pokemonsleep.net/news/333432343138383031313633323339343236/)、[リオル（ホリデー）](https://www.pokemonsleep.net/news/343734363633303739343630373332393334/)の5件は通常のすがたと区別する。通常のすがたの進化関係も流用しない。

### 帽子の色とサイズの区別

2026年12月31日に公式告知で[ピカチュウ](https://www.pokemonsleep.net/news/313930353735303136323039383039343039/)と[イーブイ](https://www.pokemonsleep.net/news/343433383634343334313633353830393330/)の帽子の色、衣装での進化の可否、[バケッチャとパンプジン](https://www.pokemonsleep.net/news/333232343531363436393338333439353639/)の4サイズを調べた。下表のポケモンスリープ攻略・検証Wiki（種族名）とポケスリ総合資料サイト（各すがた）で、タイプ・とくい・メインスキル、食材の枠・個数と直接の進化関係を照合した。

| 種族 | 置き換えた旧ID | 新しいすがたの照合先 |
| --- | --- | --- |
| [ピカチュウ](https://wikiwiki.jp/poke_sleep/ピカチュウ%28ハロウィン%29) | `0025-halloween` | [オレンジ](https://wiki.pokesleep.com/ja/pokemon/pikachu-halloween-orange)・[パープル](https://wiki.pokesleep.com/ja/pokemon/pikachu-halloween-purple) |
| [イーブイ](https://wikiwiki.jp/poke_sleep/イーブイ%28ハロウィン%29) | `0133-halloween` | [オレンジ](https://wiki.pokesleep.com/ja/pokemon/eevee-halloween)・[パープル](https://wiki.pokesleep.com/ja/pokemon/eevee-halloween-purple) |
| [バケッチャ](https://wikiwiki.jp/poke_sleep/バケッチャ) | `0710` | [こだましゅ](https://wiki.pokesleep.com/ja/pokemon/pumpkaboo-medium-variety?size=small)・[ちゅうだましゅ](https://wiki.pokesleep.com/ja/pokemon/pumpkaboo-medium-variety)・[おおだましゅ](https://wiki.pokesleep.com/ja/pokemon/pumpkaboo-medium-variety?size=large)・[ギガだましゅ](https://wiki.pokesleep.com/ja/pokemon/pumpkaboo-medium-variety?size=jumbo) |
| [パンプジン](https://wikiwiki.jp/poke_sleep/パンプジン) | `0711` | [こだましゅ](https://wiki.pokesleep.com/ja/pokemon/gourgeist-medium-variety?size=small)・[ちゅうだましゅ](https://wiki.pokesleep.com/ja/pokemon/gourgeist-medium-variety)・[おおだましゅ](https://wiki.pokesleep.com/ja/pokemon/gourgeist-medium-variety?size=large)・[ギガだましゅ](https://wiki.pokesleep.com/ja/pokemon/gourgeist-medium-variety?size=jumbo) |

- [すがたと公開IDの対応](../scripts/master-forms.json)に従い、帽子は `ハロウィン・オレンジ` と `ハロウィン・パープル` に分け、進化元・進化先を付けない。バケッチャからパンプジンへは同じサイズ同士の4組だけを登録した。
- 原本の色未区別のピカチュウ2行は同じ公開IDに集約されていた。行の順序から色を割り当てず、旧4件の食材24候補と進化1組を、新12件の食材72候補と進化4組に置き換えた。対象外の248件と進化130組は出典を含めて変更がない。
- [#55](https://github.com/nimiusrd/pokesleep-party-builder/pull/55) では [#54](https://github.com/nimiusrd/pokesleep-party-builder/pull/54) の `--game-visible` で12件のスキル名を収録した。マージ時点では色・サイズ別の目視記録がなかった。
- [#17](https://github.com/nimiusrd/pokesleep-party-builder/issues/17) で2026年12月31日に個体詳細画面のメインスキル名を照合した。ピカチュウの両色とバケッチャ・パンプジンの各4サイズは「エナジーチャージS」、イーブイの両色は「食材ゲットS」で、12件とも登録値に一致した。[目視記録](../src/data/main-skill-observations.json)との一致は計260件、不一致・未反映は各0件。色・サイズ未特定の旧4件は個別のすがたに割り当てず保存した。
- 保存済みの個体や旧IDから色・サイズを推定しない。旧表記の個体はすがたを指定するまで、進化後のマスター値を適用しない。

以下は照合時の補足。初期最大所持数はその後、[最大所持数の基準値](inventory-61.md)として原本に追加した。きのみは原本に含めていない。サイズの順序は上表と同じ。

| 種族 | きのみ | 初期最大所持数 |
| --- | --- | --- |
| ピカチュウ（両色） | ウブのみ ×2 | 18個 |
| イーブイ（両色） | キーのみ ×1 | 18個 |
| バケッチャ | ブリーのみ ×1 | 7・11・15・21個 |
| パンプジン | ブリーのみ ×1 | 15・19・24・30個 |

パンプジンの所持数は上表の2サイトで一致した。[Game8](https://game8.jp/pokemonsleep/732674)では各サイズが5個ずつ少なく、[ポケらくのギガだましゅ](https://pokemongo-raku.com/post129771)も25個と記載されている。[公式のVer.2.9.0告知](https://www.pokemonsleep.net/news/323735303337333934353639323635313533/)に従い、進化後の姿で仲間にした場合も進化による増加を含めて比較した。

## 初期マスターの参考資料

[初期マスターの出典欄](https://github.com/nimiusrd/pokesleep-party-builder/blob/c3c98ee579c01e2bd5faf19c23c685895878843b/src/data/pokemon-master.json#L4-L41)には、次の資料が記録されている。

- [nitoyon/pokesleep-tool](https://github.com/nitoyon/pokesleep-tool/tree/91a8afe043ca5ea7f0903c8172aede3cbb44bc9d) の公開データを変換して初期マスターを作成した。
- [ポケモンスリープ攻略・検証Wiki「メインスキル/オールマイティー」](https://wikiwiki.jp/poke_sleep/メインスキル/オールマイティー)でミュウが選択できるメインスキルを調べた。
- [PokéSleep Super Wiki「Pokémon GO Plus +」](https://wiki.pokesleep.com/en/go-plus-plus)でナイトキャップピカチュウについて調べた。通常のパーティ編成の対象外のため、現在のマスターには収録していない。
