export function PartyPage() {
  return (
    <section className="panel">
      <h2>編成</h2>
      <p>
        手持ちから5枠を選んで保存する操作は、この画面に追加します。いまは移動用の枠だけを用意しています。
      </p>
      <ol className="slot-list">
        {['1枠', '2枠', '3枠', '4枠', '5枠'].map((slot) => (
          <li key={slot}>
            <span>{slot}</span>
            <span>空き</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
