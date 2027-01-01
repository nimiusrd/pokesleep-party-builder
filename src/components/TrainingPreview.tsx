import { Link } from 'react-router-dom'
import { displaySpecies } from '../domain/individual.ts'
import type { TrainingTargets } from '../domain/trainingTargets.ts'

type Props = {
  targets: TrainingTargets
  unconfirmed: boolean
  onSelect?: (id: string) => void
}

export function TrainingPreview({ targets, unconfirmed, onSelect }: Props) {
  const { kind, target, options, reason } = targets
  const branch = kind === 'choice'
  const canChoose = options.some((option) => option.reachableFromAll)
  return (
    <div className="training-preview" id="review-rating">
      {unconfirmed && <p>現在の種族は未確定です。</p>}
      {reason && <p className="rating-missing">{reason}</p>}
      {target && (unconfirmed || branch) && <strong>{displaySpecies(target)}まで育成した場合</strong>}
      {branch && onSelect && canChoose && (
        <label className="stack-label">
          評価する進化先
          <select value={target?.id ?? ''} onChange={(event) => onSelect(event.target.value)}>
            <option value="">進化先を選んでください</option>
            {options.map(({ pokemon, reachableFromAll }) => (
              <option key={pokemon.id} value={pokemon.id} disabled={!reachableFromAll}>
                {displaySpecies(pokemon)}{!reachableFromAll && '（一部の候補のみ）'}
              </option>
            ))}
          </select>
        </label>
      )}
      {branch && options.some((option) => !option.reachableFromAll) && (
        <p className="hint">一部の候補からしか進めない場合は、先に現在の種族・すがたを選んでください。</p>
      )}
      {(branch || (unconfirmed && target)) && (
        <details>
          <summary>候補ごとの進化経路</summary>
          <ul className="rank-list">
            {options.flatMap(({ paths }) => paths.map((path) => (
              <li key={path.map(({ id }) => id).join('/')}>
                {path.map(displaySpecies).join(' → ')}{path.length === 1 && '（現在の姿）'}
              </li>
            )))}
          </ul>
        </details>
      )}
      {target && (unconfirmed || branch) && (
        <p className="hint">育成先はこの画面での仮定です。現在の種族や保存内容には反映されません。</p>
      )}
      {target && <Link to="#training-compare">同じ育成先の手持ちと比較</Link>}
    </div>
  )
}
