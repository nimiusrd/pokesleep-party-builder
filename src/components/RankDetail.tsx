import { formatResult, type RankedIndividual } from '../domain/rankEvaluation.ts'
import { RANK_EMPHASIS_LABELS } from '../domain/rankTable.ts'

export function RankDetail({
  ranked,
  heading,
}: {
  ranked: RankedIndividual
  heading: string
}) {
  return (
    <section className="rank-detail" aria-label={heading}>
      <p className="roster-meta">{ranked.roleLabel} / アプリ独自の評価表 v{ranked.tableVersion}</p>
      <p className="rank-line">{ranked.emphasisLabel}のランク: {ranked.rankLabel}</p>
      {ranked.role === 'ingredient' ? (
        <p className="roster-meta">
          目的の食材: {ranked.targetIngredient ?? '未確定'}{ranked.targetIngredientAssumed ? '（仮選択）' : ''}
        </p>
      ) : null}
      {ranked.rank === 'pending' ? (
        <p className="hint">不足項目: {ranked.missing.join('、')}</p>
      ) : (
        <dl className="rank-results">
          {(['role', 'helpingBonus'] as const).map((mode) => (
            <div key={mode} className={ranked.emphasis === mode ? 'is-selected' : ''}>
              <dt>{RANK_EMPHASIS_LABELS[mode]}</dt>
              <dd>{formatResult(ranked.results[mode])}</dd>
            </div>
          ))}
        </dl>
      )}
      {ranked.caps.map(({ limit, reason }) => (
        <p key={reason} className="rank-cap">上限{limit}　{reason}</p>
      ))}
      <p className="hint">{ranked.helpingBonusNote}</p>
      {ranked.nextUnlock ? <p className="hint">{ranked.nextUnlock.summary}</p> : null}
      <details>
        <summary>評価の前提と点数の内訳</summary>
        <ul className="rank-list">
          {ranked.premises.map((premise) => (
            <li key={premise}>{premise}</li>
          ))}
        </ul>
        {ranked.reasons.length > 0 ? (
          <>
            <h4>役割特化の内訳</h4>
            <ul className="rank-list">
              {ranked.reasons.map((reason) => (
                <li key={reason.text}>{reason.text}</li>
              ))}
            </ul>
          </>
        ) : null}
        {ranked.unreleased.length > 0 ? (
          <p className="hint">未解放: {ranked.unreleased.join('、')}</p>
        ) : null}
        {ranked.unconfirmed.length > 0 ? (
          <p className="hint">未確認: {ranked.unconfirmed.join('、')}</p>
        ) : null}
      </details>
    </section>
  )
}
