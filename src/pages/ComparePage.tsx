import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { IngredientPatternBadge } from '../components/DetailRows.tsx'
import { EvaluationSettingsPanel, PartySettingsPanel } from '../components/EvaluationSettingsPanel.tsx'
import { useItemGains } from '../components/ItemEffect.tsx'
import { PartyMemberLabel } from '../components/PartyMembers.tsx'
import { RankDetail } from '../components/RankDetail.tsx'
import {
  evaluatePartyMember,
  evaluatedAsIndividual,
  evaluatedCandidateSummary,
} from '../domain/evaluation.ts'
import { displayName, displaySpecies, shortId } from '../domain/individual.ts'
import { emptySlots, placeIndividual } from '../domain/party.ts'
import {
  formatCountEntries,
  formatMemberLine,
  formatUnknownIngredientEntries,
  summarizeParty,
} from '../domain/partySummary.ts'
import {
  compareIdentity,
  compareSameSpecies,
  compareTrainingPreview,
  sameSpeciesCandidates,
  settingsForSharedCompare,
  sortCompared,
  type CompareSortKey,
  type ComparedIndividual,
} from '../domain/sameSpeciesCompare.ts'
import { RANK_MODE_LABELS } from '../domain/rankTable.ts'
import { formatRankGap, type RankedIndividual } from '../domain/rankEvaluation.ts'
import { savedIngredientPattern } from '../domain/speciesTraits.ts'
import type { Individual, Party } from '../domain/types.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { useStorage } from '../storage/StorageContext.tsx'

function CompareName({ individual }: { individual: Individual }) {
  return (
    <p className="roster-name record-identity">
      {displayName(individual)}
      <IngredientPatternBadge pattern={savedIngredientPattern(individual)} />
    </p>
  )
}

function CompareCard({
  entry,
  headingPrefix,
  onTrial,
}: {
  entry: ComparedIndividual
  headingPrefix: string
  onTrial?: (individualId: string) => void
}) {
  const gains = useItemGains(entry.ranked)
  return (
    <section className="summary-block compare-card" aria-label={`${entry.identity.label}の比較`}>
      <h4 className="record-identity">
        {headingPrefix}
        {entry.place != null ? `${entry.place}位 / ` : ''}
        {entry.identity.label}
        <IngredientPatternBadge pattern={entry.identity.ingredientPattern} />
      </h4>
      <RankDetail
        ranked={entry.ranked}
        heading={`${entry.identity.label}の役割ランク`}
        gapLabel={formatRankGap(entry.ranked)}
        gains={gains}
      />
      {entry.mismatchReasons.map((reason) => (
        <p key={reason} className="hint">
          {reason}
        </p>
      ))}
      <dl className="compare-fields">
        {entry.fields.map((field) => (
          <div key={field.key}>
            <dt>{field.label}</dt>
            <dd>{field.value}</dd>
          </div>
        ))}
      </dl>
      {onTrial && <button type="button" className="secondary-button" onClick={() => onTrial(entry.identity.individualId)}>
        {displayNameFromLabel(entry)}を編成案で試す
      </button>}
    </section>
  )
}

function displayNameFromLabel(entry: ComparedIndividual): string {
  return entry.identity.label.split(' / ')[0] ?? entry.identity.individualId
}

export function TrainingComparison({ origin, ranked, roster }: {
  origin: Individual
  ranked: RankedIndividual
  roster: Individual[]
}) {
  const { settings } = useEvaluation()
  const result = compareTrainingPreview(origin, ranked, roster, settings)
  if (!result) return null
  const { assumedSpecies: species, assumedForm: form } = ranked.evaluated
  const entries = [...result.aligned, ...result.pending, ...result.unaligned]
  return (
    <section className="panel" id="training-compare" aria-label="育成先で比較">
      <h2>育成先で比較</h2>
      <Link to="#review-rating" replace>取り込みに戻る</Link>
      <p className="status">共通の進化先: {displaySpecies({ species, form })}</p>
      <p>この姿まで育てられる手持ちと比べます。{ranked.modeLabel}の順位に判定保留は含めません。</p>
      {result.sharedIngredient && <p>共通の目的食材: {result.sharedIngredient}</p>}
      {entries.length === 1 && <p className="hint">同じ育成先の手持ちはまだありません。</p>}
      {entries.map((entry) => (
        <CompareCard key={entry.identity.individualId} entry={entry}
          headingPrefix={(entry.identity.individualId === origin.id ? '取込中 / ' : '') +
            (entry.ranked.rank === 'pending' ? '判定保留 / ' : '')} />
      ))}
    </section>
  )
}

export function ComparePage() {
  const storage = useStorage()
  const { settings, setEvolutionForMany } = useEvaluation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [individuals, setIndividuals] = useState<Individual[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null)
  const [sortKey, setSortKey] = useState<CompareSortKey>('rank')
  const [differencesOnly, setDifferencesOnly] = useState(false)
  const [trialId, setTrialId] = useState<string | null>(null)

  const originId = searchParams.get('from') ?? ''

  async function reload() {
    setLoading(true)
    setError(null)
    try {
      setIndividuals(await storage.listIndividuals())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '比較用の手持ちを読み込めませんでした。')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
  }, [storage])

  const origin = individuals.find((individual) => individual.id === originId) ?? null
  const candidates = useMemo(
    () => (origin ? sameSpeciesCandidates(origin, individuals) : []),
    [origin, individuals],
  )
  const candidateKey = candidates.map((candidate) => candidate.id).join(',')

  useEffect(() => {
    if (!origin) {
      setSelectedIds(null)
      return
    }
    setSelectedIds(candidates.map((candidate) => candidate.id))
    setTrialId(null)
  }, [origin?.id, candidateKey])

  const activeSelectedIds = selectedIds ?? candidates.map((candidate) => candidate.id)
  const selected = useMemo(
    () => selectedIds ? candidates.filter((candidate) => selectedIds.includes(candidate.id)) : candidates,
    [candidates, selectedIds],
  )
  const result = useMemo(() => {
    if (!origin || selected.length === 0) {
      return null
    }
    return compareSameSpecies(origin, selected, settings)
  }, [origin, selected, settings])

  const visibleAligned = result ? sortCompared(result.aligned, sortKey) : []
  const trialIndividual = selected.find((individual) => individual.id === trialId)
  const trialEvaluated = trialIndividual && result
    ? evaluatePartyMember(trialIndividual, settingsForSharedCompare(trialIndividual, settings, result.sharedEvolutionId))
    : undefined

  function toggleCandidate(individualId: string) {
    setSelectedIds((current) => {
      const base = current ?? candidates.map((candidate) => candidate.id)
      return base.includes(individualId)
        ? base.filter((id) => id !== individualId)
        : [...base, individualId]
    })
  }

  function fieldVisible(key: string): boolean {
    if (!differencesOnly || !result) {
      return true
    }
    return result.differingFieldKeys.includes(key)
  }

  return (
    <section className="panel">
      <h2>同種比較</h2>
      <p>
        同じ種族の育成候補を、共通の進化先・目的食材で並べます。5匹の編成比較とは別で、育てる1匹を選ぶための比較です。
      </p>
      <p>
        選択や並べ替えでは、保存済みの個体と編成を書き換えません。ランクと理由は単体評価と同じ計算です。
      </p>
      <p>
        <Link to={origin ? `/roster?individual=${encodeURIComponent(origin.id)}` : '/roster'}>手持ちへ戻る</Link>
      </p>

      {error ? (
        <div className="error-banner" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary-button" onClick={() => void reload()}>
            再読み込み
          </button>
        </div>
      ) : null}

      {loading ? <p>手持ちを読み込んでいます…</p> : null}

      {!loading && !origin ? (
        <section className="compare-block" aria-labelledby="compare-origin-title">
          <h3 id="compare-origin-title">比較の起点</h3>
          <p>個体詳細から同種比較を開くか、起点にする個体を選んでください。</p>
          <ul className="roster-list">
            {individuals.map((individual) => (
              <li key={individual.id}>
                <CompareName individual={individual} />
                <p className="roster-meta">
                  {displaySpecies(individual)}
                  {individual.level != null ? ` / Lv${individual.level}` : ' / Lv未入力'}
                </p>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setSearchParams({ from: individual.id })}
                >
                  {displayName(individual)}を起点に同種比較
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!loading && origin ? (
        <>
          <section className="compare-block" aria-labelledby="compare-origin-detail-title">
            <h3 id="compare-origin-detail-title">個体詳細</h3>
            <CompareName individual={origin} />
            <p className="roster-meta">
              記録: {displaySpecies(origin)}
              {origin.level != null ? ` / Lv${origin.level}` : ' / Lv未入力'}
            </p>
            <p className="hint">ニックネームや同じLvでも、記録した種族・すがた・LvとIDで元の個体が分かります。</p>
          </section>

          <section className="compare-block" aria-labelledby="compare-candidates-title">
            <h3 id="compare-candidates-title">同種の候補</h3>
            <p>同じ種族の候補を複数選べます。すがたが違う個体も候補に出し、違いは比較結果で明示します。</p>
            <ul className="check-list">
              {candidates.map(compareIdentity).map((candidate) => (
                <li key={candidate.individualId}>
                  <label className="checkbox-label compare-candidate">
                    <input
                      type="checkbox"
                      checked={activeSelectedIds.includes(candidate.individualId)}
                      onChange={() => toggleCandidate(candidate.individualId)}
                    />
                    {candidate.label}
                    <IngredientPatternBadge pattern={candidate.ingredientPattern} />
                  </label>
                </li>
              ))}
            </ul>
          </section>

          <EvaluationSettingsPanel comparing />

          {result ? (
            <section className="compare-block" aria-labelledby="shared-conditions-title">
              <h3 id="shared-conditions-title">共通の評価条件</h3>
              <p>
                実用は各個体の現在Lvを使い、未入力ならLv.1〜69と同じ配点で比べます。
                揃えられない条件は差として示し、同条件の順位には混ぜません。
              </p>
              {result.sharedEvolutionChoices.length > 0 && (
                <label className="stack-label">
                  共通の進化先
                  <select
                    value={result.sharedEvolutionId ?? ''}
                    onChange={(event) => setEvolutionForMany(activeSelectedIds, event.target.value || null)}
                  >
                    {result.needsSharedEvolutionChoice || !result.sharedEvolutionId ? (
                      <option value="">分岐があるので選んでください</option>
                    ) : null}
                    {result.sharedEvolutionChoices.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {result.sharedEvolutionLabel ? (
                <p className="status">共通の進化先: {result.sharedEvolutionLabel}</p>
              ) : null}
              {result.sharedIngredient ? (
                <p className="status">
                  共通の目的食材: {result.sharedIngredient}
                  {result.ingredientReference ? `（${result.ingredientReference}から仮選択）` : ''}
                </p>
              ) : null}
              {result.cannotShareEvolution ? (
                <p className="hint">選んだ個体で共通の進化先を揃えられません。すがたや分岐先の違いを確認してください。</p>
              ) : null}
            </section>
          ) : null}

          {result && selected.length > 0 ? (
            <div className="compare-sticky" aria-label="比較中の個体">
              <p className="choice-legend">比較中</p>
              <ul className="compare-chip-list">
                {selected.map((individual) => (
                  <li key={individual.id} className="record-identity">
                    {displayName(individual)} / {displaySpecies(individual)}
                    {individual.level != null ? ` / Lv${individual.level}` : ''} / ID:
                    {shortId(individual.id)}
                    <IngredientPatternBadge pattern={savedIngredientPattern(individual)} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {result ? (
            <section className="compare-block" aria-labelledby="compare-rank-title">
              <h3 id="compare-rank-title">同条件の順位</h3>
              <p>
                順位は{RANK_MODE_LABELS[settings.rankMode]}の確定ランク順です。
                同ランクでは点数の高い順に並び、同点なら同順位です。
              </p>
              <div className="choice-set" role="radiogroup" aria-label="比較の並べ替え">
                <label className="choice">
                  <input
                    type="radio"
                    name="compare-sort"
                    checked={sortKey === 'rank'}
                    onChange={() => setSortKey('rank')}
                  />
                  順位
                </label>
                <label className="choice">
                  <input
                    type="radio"
                    name="compare-sort"
                    checked={sortKey === 'name'}
                    onChange={() => setSortKey('name')}
                  />
                  表示名
                </label>
                <label className="choice">
                  <input
                    type="radio"
                    name="compare-sort"
                    checked={sortKey === 'recordedLevel'}
                    onChange={() => setSortKey('recordedLevel')}
                  />
                  記録Lv
                </label>
              </div>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={differencesOnly}
                  onChange={(event) => setDifferencesOnly(event.target.checked)}
                />
                差がある項目だけ見る
              </label>

              {visibleAligned.length === 0 ? (
                <p className="empty-state">同条件で順位を付けられる個体はまだありません。</p>
              ) : (
                visibleAligned.map((entry) => (
                  <CompareCard
                    key={entry.identity.individualId}
                    entry={{
                      ...entry,
                      fields: entry.fields.filter((field) => fieldVisible(field.key)),
                    }}
                    headingPrefix=""
                    onTrial={setTrialId}
                  />
                ))
              )}

              {result.pending.length > 0 ? (
                <section aria-labelledby="compare-pending-title">
                  <h4 id="compare-pending-title">判定保留</h4>
                  <p>判定保留は順位を付けず、最下位としても扱いません。</p>
                  {sortCompared(result.pending, sortKey).map((entry) => (
                    <CompareCard
                      key={entry.identity.individualId}
                      entry={{
                        ...entry,
                        fields: entry.fields.filter((field) => fieldVisible(field.key)),
                      }}
                      headingPrefix="判定保留 / "
                      onTrial={setTrialId}
                    />
                  ))}
                </section>
              ) : null}

              {result.unaligned.length > 0 ? (
                <section aria-labelledby="compare-unaligned-title">
                  <h4 id="compare-unaligned-title">条件が揃わない個体</h4>
                  <p>進化先やすがたを揃えられない個体は、同条件の順位に混ぜていません。</p>
                  {result.unaligned.map((entry) => (
                    <CompareCard
                      key={entry.identity.individualId}
                      entry={{
                        ...entry,
                        fields: entry.fields.filter((field) => fieldVisible(field.key)),
                      }}
                      headingPrefix="条件差 / "
                      onTrial={setTrialId}
                    />
                  ))}
                </section>
              ) : null}
            </section>
          ) : null}

          {trialIndividual && trialEvaluated ? (
            <section className="editor-block" aria-labelledby="compare-trial-title">
              <h3 id="compare-trial-title">編成案での試し</h3>
              <p>選んだ1匹を仮の編成で見ます。保存済みの個体と編成は書き換えません。</p>
              <PartySettingsPanel />
              {(() => {
                const view = evaluatedAsIndividual(trialIndividual, trialEvaluated)
                const slots = placeIndividual(emptySlots(), 0, trialIndividual.id)
                const party: Party = {
                  id: 'compare-trial',
                  name: '比較からの仮の編成',
                  slots,
                  purpose: null,
                  fieldConditions: {
                    fieldName: null,
                    mode: null,
                    favoriteBerries: [],
                    typeBerryMappings: [],
                  },
                }
                const summary = summarizeParty(party, new Map([[trialIndividual.id, view]]))
                return (
                  <>
                    <p>
                      {displayName(trialIndividual)} / {evaluatedCandidateSummary(trialEvaluated)}
                    </p>
                    <p>タイプ構成: {formatCountEntries(summary.types, 'なし')}</p>
                    <p>食材: {formatCountEntries(summary.ingredients, 'なし')}</p>
                    {summary.ingredientsUnknown.length > 0 ? (
                      <p>数量不明の食材: {formatUnknownIngredientEntries(summary.ingredientsUnknown)}</p>
                    ) : null}
                    <p>解放済みおてつだいボーナス: {summary.helpingBonusCount}</p>
                    <PartyMemberLabel individual={trialIndividual}>
                      {formatMemberLine(view, trialIndividual.id)}
                    </PartyMemberLabel>
                  </>
                )
              })()}
              <button type="button" className="secondary-button" onClick={() => setTrialId(null)}>
                編成案の試しを取り消す
              </button>
            </section>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
