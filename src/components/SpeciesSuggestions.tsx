import { useState } from 'react'
import { SPECIES } from '../ocr/dictionaries.ts'
import { suggestSpeciesForms, type SpeciesEvidence } from '../ocr/suggestSpecies.ts'

type Props = {
  evidence: SpeciesEvidence
  onSelect: (species: string, form: string) => void
  species: string
  form: string
}

export function SpeciesSuggestions({ evidence, onSelect, species, form }: Props) {
  const [limit, setLimit] = useState(3)
  const candidates = suggestSpeciesForms(evidence)
  const nameOnly = SPECIES.includes(evidence.displayName.trim()) && !candidates.some((item) => item.sameName)
  const visible = candidates.filter(({ sameName, entry }, index) =>
    index < limit || sameName || (entry.species === species && (entry.form ?? '') === form))
  return (
    <fieldset className="stack-form">
      <legend>種族・すがたの候補（推定）</legend>
      <p className="hint">
        {candidates.length ? '読み取りと手入力に基づく候補です。選択しても表示名は変わりません。' :
          '該当する候補がありません。種族を手入力するか、空欄で保留できます。'}
      </p>
      {nameOnly && (
        <p className="hint">表示名は辞書の種族名と一致します。公開マスターには未登録のため、種族は手入力してください。</p>
      )}
      {visible.map(({ entry, matches, conflicts }) => {
        const label = `${entry.species}（${entry.form ?? '通常'}）`
        const selected = entry.species === species && (entry.form ?? '') === form
        return (
          <div key={entry.id}>
            <button
              type="button"
              className="secondary-button"
              aria-pressed={selected}
              onClick={() => onSelect(entry.species, entry.form ?? '')}
            >
              {label}{selected ? 'を選択中' : 'を選択'}
            </button>
            <p className="hint">{matches.join('、')}</p>
            {conflicts.length > 0 && <p className="hint">要確認　{conflicts.join('、')}</p>}
          </div>
        )
      })}
      {visible.length < candidates.length && (
        <button type="button" className="secondary-button" onClick={() => setLimit(limit + 10)}>
          ほかの候補を表示（残り{candidates.length - visible.length}件）
        </button>
      )}
      {(species || form) && (
        <button type="button" className="secondary-button" onClick={() => onSelect('', '')}>
          種族・すがたを保留
        </button>
      )}
    </fieldset>
  )
}
