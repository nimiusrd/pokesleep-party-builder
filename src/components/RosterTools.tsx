import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { evaluatedAsIndividual, evaluatedCandidateSummary, sameSpeciesKey } from '../domain/evaluation.ts'
import { displayName, displaySpecies } from '../domain/individual.ts'
import { clearSlot, createParty, emptySlots, placeIndividual, slotIndexOf } from '../domain/party.ts'
import {
  formatCountEntries,
  formatMemberLine,
  formatUnknownIngredientEntries,
  summarizeParty,
} from '../domain/partySummary.ts'
import type { RankedIndividual } from '../domain/rankEvaluation.ts'
import { RANK_EMPHASIS_LABELS, RANK_ROLE_LABELS } from '../domain/rankTable.ts'
import type { Individual, Party, PartySlots } from '../domain/types.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { useStorage } from '../storage/StorageContext.tsx'
import { EvaluationSettingsPanel } from './EvaluationSettingsPanel.tsx'
import { Icon } from './Icon.tsx'
import { SearchSelect } from './SearchSelect.tsx'

type Props = {
  individuals: Individual[]
  rankedById: ReadonlyMap<string, RankedIndividual>
  sortByRank: boolean
  onSortChange: (enabled: boolean) => void
}

const tools = [
  { key: 'settings', icon: 'evaluate', label: '評価設定' },
  { key: 'compare', icon: 'compare', label: '同種比較' },
  { key: 'trial', icon: 'party', label: '仮の編成' },
] as const

export function RosterTools({ individuals, rankedById, sortByRank, onSortChange }: Props) {
  const { settings } = useEvaluation()
  const [panel, setPanel] = useState<typeof tools[number]['key'] | null>(null)
  const emphasis = RANK_EMPHASIS_LABELS[settings.rankEmphasis]
  const hasIndividuals = individuals.length > 0

  return (
    <div className="roster-tools">
      <div className="roster-tool-buttons">
        {tools.map(({ key, icon, label }) => (hasIndividuals || key === 'settings') && (
          <button
            key={key}
            type="button"
            className="secondary-button"
            aria-expanded={panel === key}
            aria-controls="roster-tool-panel"
            onClick={() => setPanel(panel === key ? null : key)}
          >
            <Icon name={icon} size={17} />{label}
          </button>
        ))}
      </div>
      <div id="roster-tool-panel" className="panel" hidden={!panel}>
        {panel === 'settings' && <EvaluationSettingsPanel />}
        {panel === 'compare' && <SpeciesComparison individuals={individuals} />}
        {hasIndividuals && (
          <TrialParty active={panel === 'trial'} individuals={individuals} rankedById={rankedById} />
        )}
      </div>
      {hasIndividuals && (
        <div className="rating-options">
          <span>
            {settings.mode === 'trained' ? `育成後 Lv.${settings.targetLevel}` : '現在の姿とLv'}
            {settings.rankRole !== 'auto' && ` ・ ${RANK_ROLE_LABELS[settings.rankRole]}`}
            {settings.targetIngredient && ` ・ ${settings.targetIngredient}`}
            {' ・ '}{emphasis}
          </span>
          <label>
            <input type="checkbox" checked={sortByRank} onChange={(event) => onSortChange(event.target.checked)} />
            ランク順
          </label>
        </div>
      )}
    </div>
  )
}

function SpeciesComparison({ individuals }: Pick<Props, 'individuals'>) {
  const [compareSpecies, setCompareSpecies] = useState('')
  const speciesOptions = useMemo(() => {
    const keys = new Map<string, string>()
    for (const individual of individuals) {
      keys.set(sameSpeciesKey(individual), displaySpecies(individual))
    }
    return new Map([...keys].sort((left, right) => left[1].localeCompare(right[1], 'ja')))
  }, [individuals])

  const compared = individuals.find((individual) => sameSpeciesKey(individual) === compareSpecies)

  return (
    <section aria-labelledby="same-species-title">
      <h3 id="same-species-title">同種比較</h3>
      <p>
        同じ種族の育成候補を、共通の目標Lvと進化先で並べます。5匹の編成比較とは別です。個体詳細から同種の候補を複数選べます。
      </p>
      <SearchSelect
        label="比較する種族"
        value={compareSpecies}
        options={[...speciesOptions.keys()]}
        getLabel={(key) => speciesOptions.get(key)!}
        onChange={setCompareSpecies}
      />
      {compared ? (
        <p>
          <Link to={`/compare?from=${encodeURIComponent(compared.id)}`}>
            {displaySpecies(compared)}の同種を比較
          </Link>
        </p>
      ) : null}
    </section>
  )
}

type TrialProps = Pick<Props, 'individuals' | 'rankedById'> & { active: boolean }

function TrialParty({ active, individuals, rankedById }: TrialProps) {
  const storage = useStorage()
  const [partyCount, setPartyCount] = useState(0)
  const [trialSlots, setTrialSlots] = useState<PartySlots>(emptySlots())
  const [trialPicker, setTrialPicker] = useState<number | null>(null)
  const [trialError, setTrialError] = useState<string | null>(null)

  useEffect(() => {
    if (!active) return
    let canceled = false
    void storage.listParties().then((parties) => {
      if (!canceled) setPartyCount(parties.length)
    }).catch(() => {
      if (!canceled) setPartyCount(0)
    })
    return () => { canceled = true }
  }, [active, storage])

  // 評価設定を切り替えても仮配置を保持し、試算は開いている間だけ行う。
  if (!active) return null
  const evaluatedIndividuals = new Map<string, Individual>()
  for (const individual of individuals) {
    const evaluated = rankedById.get(individual.id)?.evaluated
    if (evaluated) {
      evaluatedIndividuals.set(individual.id, evaluatedAsIndividual(individual, evaluated))
    }
  }

  const trialParty: Party = createParty('仮の編成', trialSlots, 'trial-party')
  const summary = summarizeParty(trialParty, evaluatedIndividuals)

  function assignTrial(individualId: string) {
    if (trialPicker == null) {
      return
    }
    try {
      setTrialSlots(placeIndividual(trialSlots, trialPicker, individualId))
      setTrialPicker(null)
      setTrialError(null)
    } catch (assignError) {
      setTrialError(assignError instanceof Error ? assignError.message : '枠に入れられませんでした。')
    }
  }

  function cancelTrial() {
    setTrialSlots(emptySlots())
    setTrialPicker(null)
    setTrialError(null)
  }

  return (
    <section aria-labelledby="trial-party-title">
      <h3 id="trial-party-title">仮の編成</h3>
      <p>
        評価設定に合わせて5枠を試せます。手持ちと保存済みの編成は変わりません。
      </p>
      <ol className="editor-slots">
        {trialSlots.map((slot, index) => {
          const individual = slot ? individuals.find((entry) => entry.id === slot) : undefined
          const evaluated = slot ? rankedById.get(slot)?.evaluated : undefined
          return (
            <li key={`trial-slot-${index}`}>
              <div>
                <p className="roster-name">
                  {index + 1}枠:{' '}
                  {individual ? `${displayName(individual)} / ${displaySpecies(individual)}` : '空き'}
                </p>
                {evaluated ? <p className="roster-meta">{evaluatedCandidateSummary(evaluated)}</p> : null}
              </div>
              <div className="slot-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setTrialPicker(index)
                    setTrialError(null)
                  }}
                >
                  {slot ? `仮の${index + 1}枠を交代` : `仮の${index + 1}枠に追加`}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setTrialSlots(clearSlot(trialSlots, index))}
                  disabled={!slot}
                >
                  仮の{index + 1}枠を解除
                </button>
              </div>
            </li>
          )
        })}
      </ol>

      {trialPicker != null ? (
        <section className="picker-block" aria-labelledby="trial-picker-title">
          <h4 id="trial-picker-title">仮の{trialPicker + 1}枠の候補</h4>
          {trialError ? (
            <div className="error-banner" role="alert">
              <p>{trialError}</p>
            </div>
          ) : null}
          <ul className="candidate-list">
            {individuals.map((individual) => {
              const placedIndex = slotIndexOf(trialSlots, individual.id)
              const placedElsewhere = placedIndex !== -1 && placedIndex !== trialPicker
              const evaluated = rankedById.get(individual.id)?.evaluated
              return (
                <li key={individual.id}>
                  <div>
                    <p className="roster-name">
                      {displayName(individual)} / {displaySpecies(individual)}
                    </p>
                    {evaluated ? <p className="roster-meta">{evaluatedCandidateSummary(evaluated)}</p> : null}
                  </div>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => assignTrial(individual.id)}
                    disabled={placedElsewhere}
                  >
                    {placedElsewhere
                      ? `${displayName(individual)}は仮配置済み`
                      : `${displayName(individual)}を仮の${trialPicker + 1}枠に入れる`}
                  </button>
                </li>
              )
            })}
          </ul>
          <button type="button" className="secondary-button" onClick={() => setTrialPicker(null)}>
            仮の候補を閉じる
          </button>
        </section>
      ) : null}

      <section className="summary-block" aria-label="仮の編成の確認">
        <h4>仮の編成の確認</h4>
        <p>
          配置 {summary.filledCount} / 空き {summary.emptyCount}
        </p>
        <p>タイプ構成: {formatCountEntries(summary.types, 'なし')}</p>
        <p>食材: {formatCountEntries(summary.ingredients, 'なし')}</p>
        {summary.ingredientsUnknown.length > 0 ? (
          <p>数量不明の食材: {formatUnknownIngredientEntries(summary.ingredientsUnknown)}</p>
        ) : null}
        <p>解放済みおてつだいボーナス: {summary.helpingBonusCount}</p>
        <ol className="slot-list compact-slots">
          {trialParty.slots.map((slot, index) => (
            <li key={`trial-summary-${index}`}>
              <span>{index + 1}枠</span>
              <span>{formatMemberLine(slot ? evaluatedIndividuals.get(slot) : undefined, slot)}</span>
            </li>
          ))}
        </ol>
      </section>

      <button type="button" className="secondary-button" onClick={cancelTrial}>
        仮の編成を取り消す
      </button>
      {partyCount > 0 ? (
        <p className="hint">保存済みの編成は {partyCount} 件のまま残っています。</p>
      ) : null}
    </section>
  )
}
