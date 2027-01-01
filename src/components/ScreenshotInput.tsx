import { Icon } from './Icon.tsx'

export function ScreenshotInput({ compact, disabled, onFiles, onPaste }: {
  compact: boolean
  disabled: boolean
  onFiles: (files: File[]) => void
  onPaste: () => void
}) {
  return (
    <div className="file-field">
      <input
        id="import-file"
        aria-label={compact ? undefined : 'PNG / JPEG を選ぶ'}
        aria-describedby="import-description"
        className="visually-hidden"
        type="file"
        accept="image/png,image/jpeg"
        multiple
        disabled={disabled}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
      <label className="secondary-button file-button" htmlFor="import-file">
        <Icon name="import" size={compact ? 18 : 24} />
        {compact ? '画像を変更' : 'スクショを選ぶ'}
      </label>
      <button type="button" className="secondary-button file-button" disabled={disabled}
        aria-label="貼り付けて読み取る" aria-describedby="import-description" onClick={onPaste}>
        <Icon name="clipboard" size={compact ? 18 : 24} />
        {compact ? '貼り付け' : '貼り付けて読み取る'}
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
            <li>Chrome でアプリを開きます。更新の案内が出たら、編集中の内容を保存してから更新します。</li>
            <li>右上の保存状態をタップし、「共有の受け取りを確認しました」と表示されたら、初回は「ホーム画面に追加」からインストールします。</li>
            <li>スクショの「共有」で「ポケスリパーティービルダー」を選ぶと、自動で読み取りが始まります。</li>
          </ol>
          <p>共有の準備ができていないと、画像が配信サーバーに送られる場合があります。405 エラーが出たら再共有せず、「スクショを選ぶ」を使ってください。「オフライン対応済み」とは別に共有の状態を確認してください。</p>
          <details>
            <summary>共有先に表示されないときの更新方法</summary>
            <p>Chrome からインストール済みなら、通常は再インストール不要です。共有先への反映には時間がかかることがあります。</p>
            <ol>
              <li>ホーム画面からアプリを開き、入力中の内容を保存します。右上に「更新あり」と出たら更新します。</li>
              <li>最近使ったアプリの一覧からこのアプリを閉じ、Wi-Fi に接続して充電します。しばらく待って、スクショの「共有」をもう一度開きます。</li>
            </ol>
            <p><strong>まだ表示されない場合は Chrome で手動更新</strong></p>
            <ol>
              <li>Android の「設定」→「アプリ」で「ポケスリパーティービルダー」を選び、「強制停止」を押します。</li>
              <li>Chrome のアドレスバーに <code>chrome://webapks</code> と入力し、このアプリの「Update」を押します。</li>
              <li>ホーム画面からアプリを開き、再び閉じて強制停止します。「Update Status」が「Successful」になったら、共有先を確認します。</li>
            </ol>
            <p>ホーム画面にショートカットだけを追加した場合は、Chrome から「インストール」を選んでください。</p>
          </details>
        </section>
        <section>
          <h4>iPhone で貼り付ける</h4>
          <ol>
            <li>「写真」でスクショを開き、「共有」→「写真をコピー」を選びます。</li>
            <li>「手持ち」→「個体を評価」で「貼り付けて読み取る」を押します。</li>
            <li>確認が出たら「ペースト」を許可します。</li>
          </ol>
          <p>写真に残さずに使うには、撮影直後のプレビューで「完了」（✓）→「コピーして削除」を選び、手順2に進みます。</p>
        </section>
      </div>
      <p>読み取り結果を確認し、必要な箇所を直して「保存せず次へ」か「手持ちに追加」を選びます。「スクショを選ぶ」からは複数枚をまとめて選べます。</p>
    </details>
  )
}
