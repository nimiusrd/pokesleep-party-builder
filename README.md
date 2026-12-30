# pokesleep-party-builder

ポケモンスリープのスクリーンショットから手持ちとパーティを記録し、ブラウザ内で編成・保存・エクスポートできる**非公式ツール**です。株式会社ポケモン、任天堂、株式会社ゲームフリーク、その他の関連企業とは関係ありません。

画像解析と保存は端末内で完結する想定です。バックエンド、ログイン、外部 OCR API は使いません。ゲーム内画像は UI に使いません。

手持ちの個体は、種族・フォルム、ニックネーム、Lv、SP、タイプ、得意、性格、食材、メインスキル、解放Lv別サブスキルを個体ID付きで保存します。未入力の項目は空欄のまま残します。パーティはID、名前、順序付きの5枠（個体IDまたは空き）を持ちます。保存先はこのブラウザの IndexedDB で、スキーマバージョンを持ちます。編成の入れ替え操作、スクリーンショット読み取り、JSON バックアップは後続作業です。

## 必要なもの

- Node.js 22 以降
- npm

## 開発

```bash
npm ci
npm run dev
```

ブラウザで表示されたローカル URL を開きます。開発サーバーは `/` で配信します。

## テスト

```bash
npm test
```

型チェックだけを行う場合:

```bash
npm run typecheck
```

## ビルド

```bash
npm run build
```

成果物は `dist/` に出力されます。本番ビルドは GitHub Pages のプロジェクトサイト向けに、資産パスを `/pokesleep-party-builder/` 配下へ揃えます。

GitHub Pages と同じパスで確認する場合:

```bash
npm run build
npm run preview:pages
```

`http://127.0.0.1:4173/pokesleep-party-builder/` を開きます。`/pokesleep-party-builder/party` などを直接開いたり再読み込みしたりしても、アプリの画面が戻ります。手持ち画面で個体を保存したあと再読み込みしても、同じブラウザなら一覧が残ります。取り込み画面の「相対パスを確認」で、Worker と OCR 辞書プレースホルダーが同じベースパスから読めることを確認できます。

```bash
npm run verify:pages
```

は、上記の配信パス、再読み込み、Worker、辞書ファイルを自動で確認します。

## GitHub Pages の初回設定

このリポジトリの Pages は、最初に一度だけ手動で有効にする必要があります。

1. GitHub でこのリポジトリを開く
2. **Settings** → **Pages** を開く
3. **Build and deployment** の **Source** で **GitHub Actions** を選ぶ
4. `main` へ変更が入ると、`.github/workflows/ci.yml` が型チェック・テスト・ビルドを実行し、検証済みの静的成果物だけを Pages へデプロイします

公開 URL は次の形式です。

`https://nimiusrd.github.io/pokesleep-party-builder/`

Pull Request では型チェック・テスト・ビルドだけを実行し、Pages へはデプロイしません。

## ライセンス

MIT License
