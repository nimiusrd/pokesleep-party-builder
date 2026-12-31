import { useState } from 'react'
import { evolutionStage, publishedMasterCatalog } from '../data/masterCatalog.ts'
import { SPECIES } from '../ocr/dictionaries.ts'
import { suggestSpeciesForms, type SpeciesEvidence } from '../ocr/suggestSpecies.ts'

type Props = {
  evidence: SpeciesEvidence
  onSelect: (species: string, form: string) => void
  species: string
  form: string
  autoFilled: boolean
}

export function SpeciesSuggestions({ evidence, onSelect, species, form, autoFilled }: Props) {
  const [limit, setLimit] = useState(3)
  const candidates = suggestSpeciesForms(evidence)
  const nameOnly = SPECIES.includes(evidence.displayName.trim()) && !candidates.some((item) => item.sameName)
  const visible = candidates.filter(({ sameName, entry }, index) =>
    index < limit || sameName || (entry.species === species && (entry.form ?? '') === form))
  return (
    <fieldset className="stack-form">
      <legend>種族・すがたの候補（推定）</legend>
      <p className="hint">
        {autoFilled
          ? `第一候補「${species}（${form || '通常'}）」を自動入力しました。変更や保留ができます。`
          : candidates.length ? '読み取りと手入力に基づく候補です。選択しても表示名は変わりません。'
            : '該当する候補がありません。種族を手入力するか、空欄で保留できます。'}
      </p>
      {nameOnly && (
        <p className="hint">表示名は辞書の種族名と一致しますが、公開マスターには未登録です。この種族なら手入力してください。</p>
      )}
      {visible.some(({ inventoryRank }) => inventoryRank === 'unknown') && (
        <p className="hint">最大所持数を照合できない候補がある場合、同順位の候補は元の順序で表示します。</p>
      )}
      {visible.map(({ entry, matches, conflicts, inventoryRank }) => {
        const stage = evolutionStage(publishedMasterCatalog, entry.id)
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
            {stage != null && <p className="hint">進化系列の第{stage}段階</p>}
            {inventoryRank && inventoryRank !== 'unknown' && (
              <p className="hint">最大所持数が{inventoryRank === 'match' ? '一致' : '不一致'}（基準{entry.baseInventory}個）</p>
            )}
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
