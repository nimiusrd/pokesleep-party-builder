import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EvaluationSettingsPanel } from '../components/EvaluationSettingsPanel.tsx'
import { RankDetail } from '../components/RankDetail.tsx'
import {
  evaluatedAsIndividual,
  evaluatedCandidateSummary,
  formatAssumedState,
  sameSpeciesKey,
} from '../domain/evaluation.ts'
import { compareRanked, rankRoster } from '../domain/rankEvaluation.ts'
import { RANK_EMPHASIS_LABELS } from '../domain/rankTable.ts'
import { displayName, displaySpecies, shortId } from '../domain/individual.ts'
import { clearSlot, createParty, emptySlots, placeIndividual, slotIndexOf } from '../domain/party.ts'
import {
  formatCountEntries,
  formatMemberLine,
  formatUnknownIngredientEntries,
  summarizeParty,
} from '../domain/partySummary.ts'
import type { Individual, Party, PartySlots } from '../domain/types.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { useStorage } from '../storage/StorageContext.tsx'

export function EvaluatePage() {
  const storage = useStorage()
  const { settings, setEvolution } = useEvaluation()
  const [searchParams] = useSearchParams()
  const focusId = searchParams.get('individual')
  const [individuals, setIndividuals] = useState<Individual[]>([])
  const [parties, setParties] = useState<Party[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sortByRank, setSortByRank] = useState(false)
  const [compareSpecies, setCompareSpecies] = useState('')
  const [trialSlots, setTrialSlots] = useState<PartySlots>(emptySlots())
  const [trialPicker, setTrialPicker] = useState<number | null>(null)
  const [trialError, setTrialError] = useState<string | null>(null)

  async function reload() {
    setLoading(true)
    setError(null)
    try {
      const [nextIndividuals, nextParties] = await Promise.all([
        storage.listIndividuals(),
        storage.listParties(),
      ])
      setIndividuals(nextIndividuals)
      setParties(nextParties)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '評価用の手持ちを読み込めませんでした。')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [storage])

  const rankedById = useMemo(() => rankRoster(individuals, settings), [individuals, settings])
  const ordered = sortByRank
    ? [...individuals].sort((left, right) => compareRanked(rankedById.get(left.id)!, rankedById.get(right.id)!))
    : individuals
  const evaluatedIndividuals = useMemo(() => {
    const views = new Map<string, Individual>()
    for (const individual of individuals) {
      const evaluated = rankedById.get(individual.id)?.evaluated
      if (evaluated) {
        views.set(individual.id, evaluatedAsIndividual(individual, evaluated))
      }
    }
    return views
  }, [rankedById, individuals])

  const speciesOptions = useMemo(() => {
    const keys = new Map<string, string>()
    for (const individual of individuals) {
      keys.set(sameSpeciesKey(individual), displaySpecies(individual))
    }
    return [...keys.entries()].sort((left, right) => left[1].localeCompare(right[1], 'ja'))
  }, [individuals])

  const compared = individuals.filter((individual) => sameSpeciesKey(individual) === compareSpecies)
  const trialParty: Party = createParty('仮の編成', trialSlots, 'trial-party')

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
    <section className="panel">
      <h2>評価</h2>
      <p>
        手持ちを育成後の仮定で見ます。性格・サブスキル・食材の並びは個体の記録を保ち、目標Lv時点の解放状態を出します。アメやかけらの管理はしません。
      </p>
      <p>
        ランクは同じ役割での個体適性です。種族の絶対的な強さではありません。この判断はアプリ独自で、非公開の確率や推測のエナジーは使いません。
      </p>

      <EvaluationSettingsPanel />

      {error ? (
        <div className="error-banner" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary-button" onClick={() => void reload()}>
            再読み込み
          </button>
        </div>
      ) : null}

      {loading ? <p>手持ちを読み込んでいます…</p> : null}
      {!loading && individuals.length === 0 ? (
        <p className="empty-state">まだ個体は登録されていません。</p>
      ) : null}

      {!loading && individuals.length > 0 ? (
        <section aria-label="個体の評価一覧">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={sortByRank}
              onChange={(event) => setSortByRank(event.target.checked)}
            />
            {RANK_EMPHASIS_LABELS[settings.rankEmphasis]}の確定ランク順で表示（同ランクは点数順）
          </label>
          <ul className="roster-list">
            {ordered.map((individual) => {
              const ranked = rankedById.get(individual.id)!
              const evaluated = ranked.evaluated
              const selected = ranked.needsEvolutionChoice ? '' : evaluated.assumedMasterId ?? ''
              return (
                <li key={individual.id} id={`individual-${individual.id}`}>
                  <div>
                    <p className="roster-name">
                      {displayName(individual)}
                      {focusId === individual.id ? '（詳細）' : ''}
                    </p>
                    <p className="roster-meta">
                      記録: {displaySpecies(individual)}
                      {individual.level != null ? ` / Lv${individual.level}` : ' / Lv未入力'}
                    </p>
                    <p className="status">{formatAssumedState(evaluated)}</p>
                    <RankDetail ranked={ranked} heading={`${displayName(individual)}の役割ランク`} />
                    <h4>個体の記録と育成の仮定</h4>
                    <p className="roster-meta">{evaluatedCandidateSummary(evaluated)}</p>
                    <p className="roster-meta">
                      性格: {evaluated.nature ?? '未入力'} / タイプ: {evaluated.type ?? '未入力'} / 得意:{' '}
                      {evaluated.specialty ?? '未入力'}
                    </p>
                    <p className="roster-meta">
                      メインスキル: {evaluated.mainSkill ?? '未確認'}
                      {evaluated.mainSkillLevel != null ? ` Lv${evaluated.mainSkillLevel}` : ''}
                    </p>
                    <p className="roster-meta">SP: {evaluated.sp ?? '未入力'}（推計なし）</p>
                    {evaluated.evolution.options.length > 1 && settings.mode === 'trained' ? (
                      <label className="stack-label">
                        {displayName(individual)}の仮定する姿
                        <select
                          value={selected}
                          onChange={(event) => setEvolution(individual.id, event.target.value || null)}
                        >
                          {ranked.needsEvolutionChoice ? (
                            <option value="">
                              分岐があるので選んでください
                            </option>
                          ) : null}
                          {evaluated.evolution.options.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    {evaluated.notes.map((note) => (
                      <p key={note} className="hint">
                        {note}
                      </p>
                    ))}
                    <p className="roster-id">ID: {shortId(individual.id)}</p>
                    <p>
                      <Link to={`/compare?from=${individual.id}`}>
                        {displayName(individual)}の同種を比較
                      </Link>
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      {!loading && individuals.length > 0 ? (
        <section className="compare-block" aria-labelledby="same-species-title">
          <h3 id="same-species-title">同種比較</h3>
          <p>
            同じ種族の育成候補を、共通の目標Lvと進化先で並べます。5匹の編成比較とは別です。個体詳細から同種の候補を複数選べます。
          </p>
          <label className="stack-label">
            比較する種族
            <select value={compareSpecies} onChange={(event) => setCompareSpecies(event.target.value)}>
              <option value="">選んでください</option>
              {speciesOptions.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {compared.length > 0 ? (
            <p>
              <Link to={`/compare?from=${compared[0]!.id}`}>
                {displaySpecies(compared[0]!)}の同種を比較
              </Link>
            </p>
          ) : null}
        </section>
      ) : null}

      {!loading && individuals.length > 0 ? (
        <section className="editor-block" aria-labelledby="trial-party-title">
          <h3 id="trial-party-title">仮の編成</h3>
          <p>
            育成後の仮定で5枠へ置けます。ここでの配置と取消は、保存済みの個体と編成を書き換えません。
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
            {(() => {
              const summary = summarizeParty(trialParty, evaluatedIndividuals)
              return (
                <>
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
                </>
              )
            })()}
          </section>

          <button type="button" className="secondary-button" onClick={cancelTrial}>
            仮の編成を取り消す
          </button>
          {parties.length > 0 ? (
            <p className="hint">保存済みの編成は {parties.length} 件のまま残っています。</p>
          ) : null}
        </section>
      ) : null}
    </section>
  )
}
