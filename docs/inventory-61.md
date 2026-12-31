# 最大所持数の基準値

[Issue #61](https://github.com/nimiusrd/pokesleep-party-builder/issues/61) に伴い、2026年12月31日に通常パーティ対象の種族・すがた260件を公開資料で照合した。従来の原本には項目がなく、今回の登録は260件、未登録は0件。最大所持数について新たな実機目視記録はない。メインスキルなど別の項目の目視記録は適用していない。

## 登録方法

[公式のVer.2.9.0告知](https://www.pokemonsleep.net/news/323735303337333934353639323635313533/)に従い、現在の姿で受け取る進化分を含めた。例えばラッタは仲間にした段階によらず21個。サブスキルとおやすみリボンの加算を含めない。加算の内訳が分からない個体の表示値や、Issue の試作用データは使っていない。

原本の `pokemons.json` に種族・すがたごとの `baseInventory` を記入し、[変換手順](../DATA_POLICY.md#更新手順)に従って再生成した。基準値を除いた種族マスターと進化関係が更新前に一致することを確認した。未確認・相違未解決の値は今後も `null` とする。

## 照合先と差異

- ポケモンスリープ攻略・検証Wikiの[最大所持数](https://wikiwiki.jp/poke_sleep/最大所持数)で各種族・すがたの初期値を確認し、下記の個別資料と照合した。[最大所持数アップ](https://wikiwiki.jp/poke_sleep/サブスキル/最大所持数アップ)と[おやすみリボン](https://wikiwiki.jp/poke_sleep/おやすみリボン)は補正の確認に使った。
- ハロウィンのピカチュウとイーブイ各2色、バケッチャとパンプジン各4サイズの計12件は[色・サイズごとの照合記録と個別出典](master-coverage-18.md#帽子の色とサイズの区別)に基づく。
- アブソルは一覧の18個から、[攻略・検証Wikiの変更履歴](https://wikiwiki.jp/poke_sleep/アブソル)でVer.2.5.0に21個に増えたことを確認した。現行の個別資料とも一致した。
- 次の5件はポケスリ総合資料サイトの表示と、攻略・検証Wikiの種族別ページで5個の差があった。公式の進化後の扱いと、下表の追加資料で進化分を含む値を確認した。登録した値に進化分を再加算しない。

| 種族・すがた | 採用した基準値 | 追加で一致した資料 |
| --- | ---: | --- |
| ウインディ（ヒスイ） | 22 | [ポケらく](https://pokemongo-raku.com/post167543)・[ポケスリ道](https://arisedo.net/1502/) |
| ムウマージ | 22 | [ポケスリ道](https://arisedo.net/953/) |
| エルフーン | 22 | [ポケスリ道](https://arisedo.net/1327/) |
| モロバレル | 19 | [ポケスリ道](https://arisedo.net/1297/) |
| モスノウ | 21 | [ポケらく](https://pokemongo-raku.com/post168220) |

### ポケモンスリープ攻略・検証Wikiの個別ページ

一覧にないもの、他の記載との相違やすがたの区別を確認したもの、一覧と個別ページの双方で確認したカメール・ドードリオ・ジュペッタ・アブリボンを含む。各ページの初期最大所持数を参照した。

- [カメール](https://wikiwiki.jp/poke_sleep/カメール)、[ピカチュウ(キャプテン)](https://wikiwiki.jp/poke_sleep/ピカチュウ%28キャプテン%29)、[ガーディ(ヒスイのすがた)](https://wikiwiki.jp/poke_sleep/ガーディ%28ヒスイのすがた%29)、[ウインディ(ヒスイのすがた)](https://wikiwiki.jp/poke_sleep/ウインディ%28ヒスイのすがた%29)、[ドードリオ](https://wikiwiki.jp/poke_sleep/ドードリオ)
- [ミュウツー](https://wikiwiki.jp/poke_sleep/ミュウツー)、[ムウマ](https://wikiwiki.jp/poke_sleep/ムウマ)、[ジュペッタ](https://wikiwiki.jp/poke_sleep/ジュペッタ)、[アブソル](https://wikiwiki.jp/poke_sleep/アブソル)、[ムウマージ](https://wikiwiki.jp/poke_sleep/ムウマージ)
- [リオル(ホリデー)](https://wikiwiki.jp/poke_sleep/リオル%28ホリデー%29)、[モンメン](https://wikiwiki.jp/poke_sleep/モンメン)、[エルフーン](https://wikiwiki.jp/poke_sleep/エルフーン)、[タマゲタケ](https://wikiwiki.jp/poke_sleep/タマゲタケ)、[モロバレル](https://wikiwiki.jp/poke_sleep/モロバレル)
- [ルチャブル](https://wikiwiki.jp/poke_sleep/ルチャブル)、[アブリボン](https://wikiwiki.jp/poke_sleep/アブリボン)、[ジジーロン](https://wikiwiki.jp/poke_sleep/ジジーロン)、[ストリンダー(ハイなすがた)](https://wikiwiki.jp/poke_sleep/ストリンダー%28ハイなすがた%29)、[ユキハミ](https://wikiwiki.jp/poke_sleep/ユキハミ)
- [モスノウ](https://wikiwiki.jp/poke_sleep/モスノウ)、[カヌチャン](https://wikiwiki.jp/poke_sleep/カヌチャン)、[ナカヌチャン](https://wikiwiki.jp/poke_sleep/ナカヌチャン)、[デカヌチャン](https://wikiwiki.jp/poke_sleep/デカヌチャン)

### ポケスリ総合資料サイトの個別ページ

以下の「おてつだい情報」の最大所持数を、上記Wikiの一覧または個別ページと照合した。差異がある場合の判断は上記のとおり。

- [フシギダネ](https://wiki.pokesleep.com/ja/pokemon/bulbasaur)、[フシギソウ](https://wiki.pokesleep.com/ja/pokemon/ivysaur)、[フシギバナ](https://wiki.pokesleep.com/ja/pokemon/venusaur)、[ヒトカゲ](https://wiki.pokesleep.com/ja/pokemon/charmander)、[リザード](https://wiki.pokesleep.com/ja/pokemon/charmeleon)
- [リザードン](https://wiki.pokesleep.com/ja/pokemon/charizard)、[ゼニガメ](https://wiki.pokesleep.com/ja/pokemon/squirtle)、[カメックス](https://wiki.pokesleep.com/ja/pokemon/blastoise)、[キャタピー](https://wiki.pokesleep.com/ja/pokemon/caterpie)、[トランセル](https://wiki.pokesleep.com/ja/pokemon/metapod)
- [バタフリー](https://wiki.pokesleep.com/ja/pokemon/butterfree)、[コラッタ](https://wiki.pokesleep.com/ja/pokemon/rattata)、[ラッタ](https://wiki.pokesleep.com/ja/pokemon/raticate)、[アーボ](https://wiki.pokesleep.com/ja/pokemon/ekans)、[アーボック](https://wiki.pokesleep.com/ja/pokemon/arbok)
- [ピカチュウ](https://wiki.pokesleep.com/ja/pokemon/pikachu)、[ピカチュウ(ホリデー)](https://wiki.pokesleep.com/ja/pokemon/pikachu-holiday)、[ピカチュウ(キャプテン)](https://wiki.pokesleep.com/ja/pokemon/pikachu-captain)、[ライチュウ](https://wiki.pokesleep.com/ja/pokemon/raichu)、[サンド](https://wiki.pokesleep.com/ja/pokemon/sandshrew)
- [サンドパン](https://wiki.pokesleep.com/ja/pokemon/sandslash)、[ピッピ](https://wiki.pokesleep.com/ja/pokemon/clefairy)、[ピクシー](https://wiki.pokesleep.com/ja/pokemon/clefable)、[ロコン](https://wiki.pokesleep.com/ja/pokemon/vulpix)、[ロコン(アローラのすがた)](https://wiki.pokesleep.com/ja/pokemon/vulpix-alolan-form)
- [キュウコン](https://wiki.pokesleep.com/ja/pokemon/ninetales)、[キュウコン(アローラのすがた)](https://wiki.pokesleep.com/ja/pokemon/ninetales-alolan-form)、[プリン](https://wiki.pokesleep.com/ja/pokemon/jigglypuff)、[プクリン](https://wiki.pokesleep.com/ja/pokemon/wigglytuff)、[ディグダ](https://wiki.pokesleep.com/ja/pokemon/diglett)
- [ダグトリオ](https://wiki.pokesleep.com/ja/pokemon/dugtrio)、[ニャース](https://wiki.pokesleep.com/ja/pokemon/meowth)、[ペルシアン](https://wiki.pokesleep.com/ja/pokemon/persian)、[コダック](https://wiki.pokesleep.com/ja/pokemon/psyduck)、[ゴルダック](https://wiki.pokesleep.com/ja/pokemon/golduck)
- [マンキー](https://wiki.pokesleep.com/ja/pokemon/mankey)、[オコリザル](https://wiki.pokesleep.com/ja/pokemon/primeape)、[ガーディ](https://wiki.pokesleep.com/ja/pokemon/growlithe)、[ガーディ(ヒスイのすがた)](https://wiki.pokesleep.com/ja/pokemon/growlithe-hisuian-form)、[ウインディ](https://wiki.pokesleep.com/ja/pokemon/arcanine)
- [ウインディ(ヒスイのすがた)](https://wiki.pokesleep.com/ja/pokemon/arcanine-hisuian-form)、[マダツボミ](https://wiki.pokesleep.com/ja/pokemon/bellsprout)、[ウツドン](https://wiki.pokesleep.com/ja/pokemon/weepinbell)、[ウツボット](https://wiki.pokesleep.com/ja/pokemon/victreebel)、[イシツブテ](https://wiki.pokesleep.com/ja/pokemon/geodude)
- [ゴローン](https://wiki.pokesleep.com/ja/pokemon/graveler)、[ゴローニャ](https://wiki.pokesleep.com/ja/pokemon/golem)、[ヤドン](https://wiki.pokesleep.com/ja/pokemon/slowpoke)、[ヤドラン](https://wiki.pokesleep.com/ja/pokemon/slowbro)、[コイル](https://wiki.pokesleep.com/ja/pokemon/magnemite)
- [レアコイル](https://wiki.pokesleep.com/ja/pokemon/magneton)、[カモネギ](https://wiki.pokesleep.com/ja/pokemon/farfetch-d)、[ドードー](https://wiki.pokesleep.com/ja/pokemon/doduo)、[ゴース](https://wiki.pokesleep.com/ja/pokemon/gastly)、[ゴースト](https://wiki.pokesleep.com/ja/pokemon/haunter)
- [ゲンガー](https://wiki.pokesleep.com/ja/pokemon/gengar)、[イワーク](https://wiki.pokesleep.com/ja/pokemon/onix)、[カラカラ](https://wiki.pokesleep.com/ja/pokemon/cubone)、[ガラガラ](https://wiki.pokesleep.com/ja/pokemon/marowak)、[ラッキー](https://wiki.pokesleep.com/ja/pokemon/chansey)
- [ガルーラ](https://wiki.pokesleep.com/ja/pokemon/kangaskhan)、[バリヤード](https://wiki.pokesleep.com/ja/pokemon/mr-mime)、[カイロス](https://wiki.pokesleep.com/ja/pokemon/pinsir)、[メタモン](https://wiki.pokesleep.com/ja/pokemon/ditto)、[イーブイ](https://wiki.pokesleep.com/ja/pokemon/eevee)
- [イーブイ(ホリデー)](https://wiki.pokesleep.com/ja/pokemon/eevee-holiday)、[シャワーズ](https://wiki.pokesleep.com/ja/pokemon/vaporeon)、[サンダース](https://wiki.pokesleep.com/ja/pokemon/jolteon)、[ブースター](https://wiki.pokesleep.com/ja/pokemon/flareon)、[ミニリュウ](https://wiki.pokesleep.com/ja/pokemon/dratini)
- [ハクリュー](https://wiki.pokesleep.com/ja/pokemon/dragonair)、[カイリュー](https://wiki.pokesleep.com/ja/pokemon/dragonite)、[ミュウツー](https://wiki.pokesleep.com/ja/pokemon/mewtwo)、[ミュウ](https://wiki.pokesleep.com/ja/pokemon/mew)、[チコリータ](https://wiki.pokesleep.com/ja/pokemon/chikorita)
- [ベイリーフ](https://wiki.pokesleep.com/ja/pokemon/bayleef)、[メガニウム](https://wiki.pokesleep.com/ja/pokemon/meganium)、[ヒノアラシ](https://wiki.pokesleep.com/ja/pokemon/cyndaquil)、[マグマラシ](https://wiki.pokesleep.com/ja/pokemon/quilava)、[バクフーン](https://wiki.pokesleep.com/ja/pokemon/typhlosion)
- [ワニノコ](https://wiki.pokesleep.com/ja/pokemon/totodile)、[アリゲイツ](https://wiki.pokesleep.com/ja/pokemon/croconaw)、[オーダイル](https://wiki.pokesleep.com/ja/pokemon/feraligatr)、[ピチュー](https://wiki.pokesleep.com/ja/pokemon/pichu)、[ピィ](https://wiki.pokesleep.com/ja/pokemon/cleffa)
- [ププリン](https://wiki.pokesleep.com/ja/pokemon/igglybuff)、[トゲピー](https://wiki.pokesleep.com/ja/pokemon/togepi)、[トゲチック](https://wiki.pokesleep.com/ja/pokemon/togetic)、[ネイティ](https://wiki.pokesleep.com/ja/pokemon/natu)、[ネイティオ](https://wiki.pokesleep.com/ja/pokemon/xatu)
- [メリープ](https://wiki.pokesleep.com/ja/pokemon/mareep)、[モココ](https://wiki.pokesleep.com/ja/pokemon/flaaffy)、[デンリュウ](https://wiki.pokesleep.com/ja/pokemon/ampharos)、[ウソッキー](https://wiki.pokesleep.com/ja/pokemon/sudowoodo)、[ウパー](https://wiki.pokesleep.com/ja/pokemon/wooper)
- [ウパー(パルデアのすがた)](https://wiki.pokesleep.com/ja/pokemon/wooper-paldean-form)、[ヌオー](https://wiki.pokesleep.com/ja/pokemon/quagsire)、[エーフィ](https://wiki.pokesleep.com/ja/pokemon/espeon)、[ブラッキー](https://wiki.pokesleep.com/ja/pokemon/umbreon)、[ヤミカラス](https://wiki.pokesleep.com/ja/pokemon/murkrow)
- [ヤドキング](https://wiki.pokesleep.com/ja/pokemon/slowking)、[ムウマ](https://wiki.pokesleep.com/ja/pokemon/misdreavus)、[ソーナンス](https://wiki.pokesleep.com/ja/pokemon/wobbuffet)、[ハガネール](https://wiki.pokesleep.com/ja/pokemon/steelix)、[ツボツボ](https://wiki.pokesleep.com/ja/pokemon/shuckle)
- [ヘラクロス](https://wiki.pokesleep.com/ja/pokemon/heracross)、[ニューラ](https://wiki.pokesleep.com/ja/pokemon/sneasel)、[デリバード](https://wiki.pokesleep.com/ja/pokemon/delibird)、[デルビル](https://wiki.pokesleep.com/ja/pokemon/houndour)、[ヘルガー](https://wiki.pokesleep.com/ja/pokemon/houndoom)
- [ハピナス](https://wiki.pokesleep.com/ja/pokemon/blissey)、[ライコウ](https://wiki.pokesleep.com/ja/pokemon/raikou)、[エンテイ](https://wiki.pokesleep.com/ja/pokemon/entei)、[スイクン](https://wiki.pokesleep.com/ja/pokemon/suicune)、[ヨーギラス](https://wiki.pokesleep.com/ja/pokemon/larvitar)
- [サナギラス](https://wiki.pokesleep.com/ja/pokemon/pupitar)、[バンギラス](https://wiki.pokesleep.com/ja/pokemon/tyranitar)、[キモリ](https://wiki.pokesleep.com/ja/pokemon/treecko)、[ジュプトル](https://wiki.pokesleep.com/ja/pokemon/grovyle)、[ジュカイン](https://wiki.pokesleep.com/ja/pokemon/sceptile)
- [アチャモ](https://wiki.pokesleep.com/ja/pokemon/torchic)、[ワカシャモ](https://wiki.pokesleep.com/ja/pokemon/combusken)、[バシャーモ](https://wiki.pokesleep.com/ja/pokemon/blaziken)、[ミズゴロウ](https://wiki.pokesleep.com/ja/pokemon/mudkip)、[ヌマクロー](https://wiki.pokesleep.com/ja/pokemon/marshtomp)
- [ラグラージ](https://wiki.pokesleep.com/ja/pokemon/swampert)、[ラルトス](https://wiki.pokesleep.com/ja/pokemon/ralts)、[キルリア](https://wiki.pokesleep.com/ja/pokemon/kirlia)、[サーナイト](https://wiki.pokesleep.com/ja/pokemon/gardevoir)、[ナマケロ](https://wiki.pokesleep.com/ja/pokemon/slakoth)
- [ヤルキモノ](https://wiki.pokesleep.com/ja/pokemon/vigoroth)、[ケッキング](https://wiki.pokesleep.com/ja/pokemon/slaking)、[ヤミラミ](https://wiki.pokesleep.com/ja/pokemon/sableye)、[クチート](https://wiki.pokesleep.com/ja/pokemon/mawile)、[ココドラ](https://wiki.pokesleep.com/ja/pokemon/aron)
- [コドラ](https://wiki.pokesleep.com/ja/pokemon/lairon)、[ボスゴドラ](https://wiki.pokesleep.com/ja/pokemon/aggron)、[プラスル](https://wiki.pokesleep.com/ja/pokemon/plusle)、[マイナン](https://wiki.pokesleep.com/ja/pokemon/minun)、[ゴクリン](https://wiki.pokesleep.com/ja/pokemon/gulpin)
- [マルノーム](https://wiki.pokesleep.com/ja/pokemon/swalot)、[ナックラー](https://wiki.pokesleep.com/ja/pokemon/trapinch)、[ビブラーバ](https://wiki.pokesleep.com/ja/pokemon/vibrava)、[フライゴン](https://wiki.pokesleep.com/ja/pokemon/flygon)、[チルット](https://wiki.pokesleep.com/ja/pokemon/swablu)
- [チルタリス](https://wiki.pokesleep.com/ja/pokemon/altaria)、[カゲボウズ](https://wiki.pokesleep.com/ja/pokemon/shuppet)、[アブソル](https://wiki.pokesleep.com/ja/pokemon/absol)、[ソーナノ](https://wiki.pokesleep.com/ja/pokemon/wynaut)、[タマザラシ](https://wiki.pokesleep.com/ja/pokemon/spheal)
- [タマザラシ(ホリデー)](https://wiki.pokesleep.com/ja/pokemon/spheal-holiday)、[トドグラー](https://wiki.pokesleep.com/ja/pokemon/sealeo)、[トドゼルガ](https://wiki.pokesleep.com/ja/pokemon/walrein)、[タツベイ](https://wiki.pokesleep.com/ja/pokemon/bagon)、[コモルー](https://wiki.pokesleep.com/ja/pokemon/shelgon)
- [ボーマンダ](https://wiki.pokesleep.com/ja/pokemon/salamence)、[ラティアス](https://wiki.pokesleep.com/ja/pokemon/latias)、[ラティオス](https://wiki.pokesleep.com/ja/pokemon/latios)、[ナエトル](https://wiki.pokesleep.com/ja/pokemon/turtwig)、[ハヤシガメ](https://wiki.pokesleep.com/ja/pokemon/grotle)
- [ドダイトス](https://wiki.pokesleep.com/ja/pokemon/torterra)、[ヒコザル](https://wiki.pokesleep.com/ja/pokemon/chimchar)、[モウカザル](https://wiki.pokesleep.com/ja/pokemon/monferno)、[ゴウカザル](https://wiki.pokesleep.com/ja/pokemon/infernape)、[ポッチャマ](https://wiki.pokesleep.com/ja/pokemon/piplup)
- [ポッタイシ](https://wiki.pokesleep.com/ja/pokemon/prinplup)、[エンペルト](https://wiki.pokesleep.com/ja/pokemon/empoleon)、[コリンク](https://wiki.pokesleep.com/ja/pokemon/shinx)、[ルクシオ](https://wiki.pokesleep.com/ja/pokemon/luxio)、[レントラー](https://wiki.pokesleep.com/ja/pokemon/luxray)
- [フワンテ](https://wiki.pokesleep.com/ja/pokemon/drifloon)、[フワライド](https://wiki.pokesleep.com/ja/pokemon/drifblim)、[ムウマージ](https://wiki.pokesleep.com/ja/pokemon/mismagius)、[ドンカラス](https://wiki.pokesleep.com/ja/pokemon/honchkrow)、[ウソハチ](https://wiki.pokesleep.com/ja/pokemon/bonsly)
- [マネネ](https://wiki.pokesleep.com/ja/pokemon/mime-jr)、[ピンプク](https://wiki.pokesleep.com/ja/pokemon/happiny)、[ミカルゲ](https://wiki.pokesleep.com/ja/pokemon/spiritomb)、[リオル](https://wiki.pokesleep.com/ja/pokemon/riolu)、[リオル(ホリデー)](https://wiki.pokesleep.com/ja/pokemon/riolu-holiday)
- [ルカリオ](https://wiki.pokesleep.com/ja/pokemon/lucario)、[グレッグル](https://wiki.pokesleep.com/ja/pokemon/croagunk)、[ドクロッグ](https://wiki.pokesleep.com/ja/pokemon/toxicroak)、[ユキカブリ](https://wiki.pokesleep.com/ja/pokemon/snover)、[ユキノオー](https://wiki.pokesleep.com/ja/pokemon/abomasnow)
- [マニューラ](https://wiki.pokesleep.com/ja/pokemon/weavile)、[ジバコイル](https://wiki.pokesleep.com/ja/pokemon/magnezone)、[トゲキッス](https://wiki.pokesleep.com/ja/pokemon/togekiss)、[リーフィア](https://wiki.pokesleep.com/ja/pokemon/leafeon)、[グレイシア](https://wiki.pokesleep.com/ja/pokemon/glaceon)
- [エルレイド](https://wiki.pokesleep.com/ja/pokemon/gallade)、[クレセリア](https://wiki.pokesleep.com/ja/pokemon/cresselia)、[ダークライ](https://wiki.pokesleep.com/ja/pokemon/darkrai)、[ムンナ](https://wiki.pokesleep.com/ja/pokemon/munna)、[ムシャーナ](https://wiki.pokesleep.com/ja/pokemon/musharna)
- [モンメン](https://wiki.pokesleep.com/ja/pokemon/cottonee)、[エルフーン](https://wiki.pokesleep.com/ja/pokemon/whimsicott)、[イシズマイ](https://wiki.pokesleep.com/ja/pokemon/dwebble)、[イワパレス](https://wiki.pokesleep.com/ja/pokemon/crustle)、[タマゲタケ](https://wiki.pokesleep.com/ja/pokemon/foongus)
- [モロバレル](https://wiki.pokesleep.com/ja/pokemon/amoonguss)、[ワシボン](https://wiki.pokesleep.com/ja/pokemon/rufflet)、[ウォーグル](https://wiki.pokesleep.com/ja/pokemon/braviary)、[チゴラス](https://wiki.pokesleep.com/ja/pokemon/tyrunt)、[ガチゴラス](https://wiki.pokesleep.com/ja/pokemon/tyrantrum)
- [ニンフィア](https://wiki.pokesleep.com/ja/pokemon/sylveon)、[ルチャブル](https://wiki.pokesleep.com/ja/pokemon/hawlucha)、[デデンネ](https://wiki.pokesleep.com/ja/pokemon/dedenne)、[オンバット](https://wiki.pokesleep.com/ja/pokemon/noibat)、[オンバーン](https://wiki.pokesleep.com/ja/pokemon/noivern)
- [アゴジムシ](https://wiki.pokesleep.com/ja/pokemon/grubbin)、[デンヂムシ](https://wiki.pokesleep.com/ja/pokemon/charjabug)、[クワガノン](https://wiki.pokesleep.com/ja/pokemon/vikavolt)、[アブリー](https://wiki.pokesleep.com/ja/pokemon/cutiefly)、[ヌイコグマ](https://wiki.pokesleep.com/ja/pokemon/stufful)
- [キテルグマ](https://wiki.pokesleep.com/ja/pokemon/bewear)、[キュワワー](https://wiki.pokesleep.com/ja/pokemon/comfey)、[トゲデマル](https://wiki.pokesleep.com/ja/pokemon/togedemaru)、[ミミッキュ](https://wiki.pokesleep.com/ja/pokemon/mimikyu)、[ジジーロン](https://wiki.pokesleep.com/ja/pokemon/drampa)
- [ウッウ](https://wiki.pokesleep.com/ja/pokemon/cramorant)、[エレズン](https://wiki.pokesleep.com/ja/pokemon/toxel)、[ストリンダー(ローなすがた)](https://wiki.pokesleep.com/ja/pokemon/toxtricity-low-key-form)、[ストリンダー(ハイなすがた)](https://wiki.pokesleep.com/ja/pokemon/toxtricity-amped-form)、[ユキハミ](https://wiki.pokesleep.com/ja/pokemon/snom)
- [モスノウ](https://wiki.pokesleep.com/ja/pokemon/frosmoth)、[ニャオハ](https://wiki.pokesleep.com/ja/pokemon/sprigatito)、[ニャローテ](https://wiki.pokesleep.com/ja/pokemon/floragato)、[マスカーニャ](https://wiki.pokesleep.com/ja/pokemon/meowscarada)、[ホゲータ](https://wiki.pokesleep.com/ja/pokemon/fuecoco)
- [アチゲータ](https://wiki.pokesleep.com/ja/pokemon/crocalor)、[ラウドボーン](https://wiki.pokesleep.com/ja/pokemon/skeledirge)、[クワッス](https://wiki.pokesleep.com/ja/pokemon/quaxly)、[ウェルカモ](https://wiki.pokesleep.com/ja/pokemon/quaxwell)、[ウェーニバル](https://wiki.pokesleep.com/ja/pokemon/quaquaval)
- [パモ](https://wiki.pokesleep.com/ja/pokemon/pawmi)、[パモット](https://wiki.pokesleep.com/ja/pokemon/pawmo)、[パーモット](https://wiki.pokesleep.com/ja/pokemon/pawmot)、[カヌチャン](https://wiki.pokesleep.com/ja/pokemon/tinkatink)、[ナカヌチャン](https://wiki.pokesleep.com/ja/pokemon/tinkatuff)
- [デカヌチャン](https://wiki.pokesleep.com/ja/pokemon/tinkaton)、[アルクジラ](https://wiki.pokesleep.com/ja/pokemon/cetoddle)、[ハルクジラ](https://wiki.pokesleep.com/ja/pokemon/cetitan)、[ドオー](https://wiki.pokesleep.com/ja/pokemon/clodsire)
