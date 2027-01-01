import { useState } from 'react'
import { evolutionStage, publishedMasterCatalog } from '../data/masterCatalog.ts'
import { SPECIES } from '../ocr/dictionaries.ts'
import type { BerryMatch } from '../ocr/berryIcon.ts'
import { narrowsSpecialty } from '../ocr/specialty.ts'
import {
  hasSpeciesEvidence, orderSpeciesSuggestions, speciesTieHints,
  type SpeciesEvidence, type SpeciesSuggestion, type SuggestionPurpose,
} from '../ocr/suggestSpecies.ts'

type Props = {
  evidence: SpeciesEvidence
  ranked: readonly SpeciesSuggestion[]
  leaders: readonly SpeciesSuggestion[]
  conflictingSpecies?: string
  purpose: SuggestionPurpose
  onPurposeChange: (purpose: SuggestionPurpose) => void
  berry?: BerryMatch
  onSelect: (species: string, form: string) => void
  species: string
  form: string
  autoFilled: boolean
}

const holds = {
  region: 'きのみの位置を特定できません',
  pixels: '見えている範囲が不足しています',
  dictionary: 'きのみ辞書を読み込めません',
  tie: '複数のタイプが同点です',
  similarity: '類似度が0.90未満です',
}

function emptySuggestionMessage(evidence: SpeciesEvidence) {
  if (hasSpeciesEvidence(evidence)) {
    return '該当する候補がありません。種族を一覧から選ぶか、空欄で保留できます。'
  }
  const inventory = evidence.inventory?.observedInventory != null ? '最大所持数で比較できるのは同順位の候補だけです。' : ''
  return `種族の推定に必要な情報が不足しています。${inventory}` +
    'タイプやメインスキル、食材を入力すると候補を探せます。種族を一覧から直接選ぶか、空欄で保留できます。'
}

export function SpeciesSuggestions({
  evidence, ranked, leaders, conflictingSpecies, purpose, onPurposeChange, berry, onSelect, species, form, autoFilled,
}: Props) {
  const { inferredSpecialty: inferred } = evidence
  const [limit, setLimit] = useState(3)
  const { fields, details } = speciesTieHints(leaders, evidence)
  const candidates = orderSpeciesSuggestions(ranked, purpose)
  const nameOnly = SPECIES.includes(evidence.displayName.trim()) && !candidates.some((item) => item.sameName)
  const visible = candidates.filter(({ sameName, entry }, index) =>
    index < limit || sameName || entry.species === conflictingSpecies ||
    (entry.species === species && (entry.form ?? '') === form))
  const message = autoFilled
    ? `第一候補「${species}（${form || '通常'}）」を自動入力しました。変更や保留ができます。`
    : candidates.length ? '読み取り結果と入力内容に基づく候補です。選択しても表示名は変わりません。'
      : emptySuggestionMessage(evidence)
  return (
    <fieldset className="stack-form">
      <legend>種族・すがたの候補（推定）</legend>
      {berry && (
        <p className="hint">
          {berry.candidate && `きのみ画像　${berry.candidate.name}（${berry.candidate.type}、類似度 ${berry.candidate.score.toFixed(3)}）　`}
          {berry.reason ? `タイプ推定を保留　${holds[berry.reason]}`
            : evidence.berryType ? 'タイプ推定を使用中' : 'タイプ推定は使用していません'}
        </p>
      )}
      {inferred ? (
        <p className="hint">
          得意の推定　{narrowsSpecialty(inferred) ? inferred.candidates.join('・') : '保留'}
          <br />
          きのみの数S　{{ active: '解放済み', inactive: '補正なし', unknown: '不明', conflict: '要確認' }[inferred.bonus]}
          {inferred.displayed != null && <>
            {inferred.bonus === 'active' && '（−1個）'}
            {'　'}補正後 {inferred.corrected.length ? inferred.corrected.join(' または ') + '個' : '不明'}
          </>}
          {'　'}初期食材 {inferred.food ? inferred.food + '個' : '不明'}
          {inferred.reasons.length > 0 && <><br />{inferred.reasons.join('。')}</>}
          {inferred.food === 1 && inferred.berryCandidates.includes('オール') && <><br />変更可能・未登録の初期枠ではオールも残します。</>}
        </p>
      ) : evidence.specialty && <p className="hint">選択した得意を優先しています。</p>}
      <p className="hint" aria-live="polite">
        {leaders.length > 1 ? (
          <>
            <strong>同率首位は{leaders.length}件です。</strong>
            <br />
            {fields.length
              ? `${fields.join('、')}を確認すると、候補を絞れる場合があります。`
              : '比較できる未読項目に違いが見つかりません。種族・すがたを手動で選ぶか、空欄で保留できます。'}
          </>
        ) : message}
      </p>
      {nameOnly && (
        <p className="hint">表示名は辞書の種族名と一致しますが、公開マスターには未登録です。該当する種族がなければ空欄で保留できます。</p>
      )}
      {visible.some(({ inventoryRank }) => inventoryRank === 'unknown') && (
        <p className="hint">最大所持数を照合できない候補がある場合、同順位の候補を所持数で並べ替えません。</p>
      )}
      <label>
        用途（同順位の表示順）
        <select value={purpose} onChange={(event) => onPurposeChange(event.target.value as SuggestionPurpose)}>
          <option value="none">指定なし</option>
          <option value="training">育成候補</option>
          <option value="trained">育成済み</option>
        </select>
      </label>
      {purpose !== 'none' && (
        <p className="hint" aria-live="polite">
          {purpose === 'training' ? '育成候補のため進化前を優先します。' : '育成済みのため最終進化を優先します。'}
          無進化の候補も優先します。進化段階が不明な候補を含む組は並べ替えません。用途は保存されません。
        </p>
      )}
      {visible.map(({ entry, matches, conflicts, inventoryRank }) => {
        const stage = evolutionStage(publishedMasterCatalog, entry.id)
        const label = `${entry.species}（${entry.form ?? '通常'}）`
        const selected = entry.species === species && (entry.form ?? '') === form
        const differences = details.get(entry.id)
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
            {entry.species === conflictingSpecies && (
              <p className="hint">タイプ　{entry.type}　初期食材　{entry.slots[0].known.map((item) => item.name).join('・')}</p>
            )}
            {differences && <p className="hint">{differences.join('　')}</p>}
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
