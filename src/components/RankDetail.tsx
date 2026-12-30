import { formatRankLine, type RankedIndividual } from '../domain/rankEvaluation.ts'

export function RankDetail({
  ranked,
  heading,
}: {
  ranked: RankedIndividual
  heading: string
}) {
  return (
    <section className="rank-detail" aria-label={heading}>
      <p className="rank-line">
        ランク: {ranked.rankLabel}
      </p>
      <p className="roster-meta">{formatRankLine(ranked)}</p>
      <p className="roster-meta">{ranked.assumedState}</p>
      <h4>評価の前提</h4>
      <ul className="rank-list">
        {ranked.premises.map((premise) => (
          <li key={premise}>{premise}</li>
        ))}
      </ul>
      <h4>加点・減点の理由</h4>
      {ranked.reasons.length > 0 ? (
        <ul className="rank-list">
          {ranked.reasons.map((reason) => (
            <li key={`${reason.kind}-${reason.text}`}>
              {reason.kind === 'plus' ? '加点: ' : reason.kind === 'minus' ? '減点: ' : '補足: '}
              {reason.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">表示できる理由はまだありません。</p>
      )}
      {ranked.missing.length > 0 ? (
        <p className="hint">不足項目: {ranked.missing.join('、')}</p>
      ) : null}
      {ranked.unreleased.length > 0 ? (
        <p className="hint">未解放: {ranked.unreleased.join('、')}</p>
      ) : null}
      {ranked.unconfirmed.length > 0 ? (
        <p className="hint">未確認: {ranked.unconfirmed.join('、')}</p>
      ) : null}
      <p className="hint">{ranked.helpingBonusNote}</p>
      {ranked.nextUnlock ? <p className="hint">{ranked.nextUnlock.summary}</p> : null}
    </section>
  )
}
