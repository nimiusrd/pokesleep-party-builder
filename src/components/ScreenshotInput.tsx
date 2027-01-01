import { Icon } from './Icon.tsx'

export function ScreenshotInput({ disabled, onFile, onPaste }: {
  disabled: boolean
  onFile: (file: File) => void
  onPaste: () => void
}) {
  return (
    <div className="file-field">
      <input
        id="import-file"
        aria-label="PNG / JPEG を選ぶ"
        aria-describedby="import-description"
        className="visually-hidden"
        type="file"
        accept="image/png,image/jpeg"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onFile(file)
        }}
      />
      <label className="secondary-button file-button" htmlFor="import-file">
        <Icon name="import" size={24} />
        スクショを選ぶ
      </label>
      <button type="button" className="secondary-button file-button" disabled={disabled}
        aria-describedby="import-description" onClick={onPaste}>
        <Icon name="clipboard" size={24} />
        貼り付けて読み取る
      </button>
    </div>
  )
}

export function ScreenshotGuide() {
  return (
    <details className="screenshot-guide">
      <summary>Android の共有・iPhone の貼り付け方法</summary>
      <div>
        <section>
          <h4>Android で共有する</h4>
          <ol>
            <li>Chrome のメニューで「ホーム画面に追加」→「インストール」を選びます。</li>
            <li>アプリを開き、右上が「オフライン対応済み」になったことを確認します。「更新あり」なら先に更新してください。</li>
            <li>スクショの「共有」で「ポケスリパーティービルダー」を選ぶと、自動で読み取りが始まります。</li>
          </ol>
          <p>準備が済んでいないと、ブラウザが画像を配信サーバーに送る場合があります。準備前は「スクショを選ぶ」を使ってください。</p>
        </section>
        <section>
          <h4>iPhone で貼り付ける</h4>
          <ol>
            <li>「写真」でスクショを開き、「共有」→「写真をコピー」を選びます。</li>
            <li>「手持ち」→「個体を追加」で「貼り付けて読み取る」を押します。</li>
            <li>確認が出たら「ペースト」を許可します。</li>
          </ol>
          <p>写真に残さずに使うには、撮影直後のプレビューで「完了」（✓）→「コピーして削除」を選び、手順2に進みます。</p>
        </section>
      </div>
      <p>読み取り結果を確認し、必要な箇所を直して「保存」を押します。共有や貼り付けが使えないときは「スクショを選ぶ」から取り込めます。</p>
    </details>
  )
}
