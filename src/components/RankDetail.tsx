import { formatResult, type RankedIndividual } from '../domain/rankEvaluation.ts'
import { formatPoints, RANK_MODES, RANK_MODE_LABELS } from '../domain/rankTable.ts'
import { SubskillSeedPreview } from './SubskillSeedPreview.tsx'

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
      <p className="rank-line">{ranked.modeLabel}のランク: {ranked.rankLabel}</p>
      {ranked.role === 'ingredient' ? (
        <p className="roster-meta">
          目的の食材: {ranked.targetIngredient ?? '未確定'}{ranked.targetIngredientAssumed ? '（仮選択）' : ''}
        </p>
      ) : null}
      {RANK_MODES.every((mode) => ranked.results[mode].rank === 'pending') ? (
        <p className="hint">不足項目: {ranked.missing.join('、')}</p>
      ) : (
        <dl className="rank-results">
          {RANK_MODES.map((mode) => {
            const result = ranked.results[mode]
            return (
              <div key={mode} className={ranked.mode === mode ? 'is-selected' : ''}>
                <dt>{RANK_MODE_LABELS[mode]}</dt>
                <dd>{formatResult(result)}</dd>
                {result.missing.length > 0 && <dd className="hint">不足項目: {result.missing.join('、')}</dd>}
                {result.caps.map(({ limit, reason }) => (
                  <dd key={reason} className="rank-cap">上限{limit}　{reason}</dd>
                ))}
              </div>
            )
          })}
        </dl>
      )}
      <p className="hint">{ranked.helpingBonusNote}</p>
      <details>
        <summary>評価の前提と点数の内訳</summary>
        <ul className="rank-list">
          {ranked.premises.map((premise) => (
            <li key={premise}>{premise}</li>
          ))}
        </ul>
        {ranked.targetIngredient && ranked.composition && (
          <>
            <h4>目的の食材との一致</h4>
            <ul className="rank-list">
              {ranked.evaluated.ingredients.map((slot) => (
                <li key={slot.slot}>
                  {slot.slot === 1 ? '初期' : `Lv.${slot.unlockLevel}`}　{slot.name}（{slot.name === ranked.targetIngredient ? '一致' : '不一致'}）
                </li>
              ))}
            </ul>
          </>
        )}
        {ranked.slots.length > 0 && (
          <>
            <h4>{ranked.modeLabel}の内訳</h4>
            <ul className="rank-list">
              {ranked.composition && (
                <li>食材構成 {ranked.composition.pattern}（+{formatPoints(ranked.composition.score)}）</li>
              )}
              {ranked.slots.map((slot) => (
                <li key={slot.unlockLevel} className="rank-slot">
                  <span>Lv{slot.unlockLevel}　{slot.name}</span>{' '}
                  <span>{slot.duplicate
                    ? '重複のため0点'
                    : `${slot.base}点 × ${slot.weight * 10}% ＝ ${formatPoints(slot.score)}`}</span>
                  {slot.name.startsWith('スキルレベルアップ') && <span>育成コスト面の利点</span>}
                </li>
              ))}
              {ranked.reasons.map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
            {ranked.chance != null && ranked.role !== 'berry' && (
              <p>確率補正の小計　{formatPoints(ranked.chance)}</p>
            )}
          </>
        )}
        {ranked.unconfirmed.length > 0 ? (
          <p className="hint">未確認: {ranked.unconfirmed.join('、')}</p>
        ) : null}
      </details>
      <SubskillSeedPreview ranked={ranked} />
    </section>
  )
}
