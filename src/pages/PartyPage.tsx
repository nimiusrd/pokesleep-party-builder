import { useEffect, useState } from 'react'
import { displayName, displaySpecies, shortId } from '../domain/individual.ts'
import { displayPartyName } from '../domain/party.ts'
import type { Individual, Party } from '../domain/types.ts'
import { useStorage } from '../storage/StorageContext.tsx'

export function PartyPage() {
  const storage = useStorage()
  const [parties, setParties] = useState<Party[]>([])
  const [individuals, setIndividuals] = useState<Individual[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const [nextParties, nextIndividuals] = await Promise.all([
          storage.listParties(),
          storage.listIndividuals(),
        ])
        if (!cancelled) {
          setParties(nextParties)
          setIndividuals(nextIndividuals)
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : '編成を読み込めませんでした。')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [storage])

  const individualsById = new Map(individuals.map((individual) => [individual.id, individual]))

  return (
    <section className="panel">
      <h2>編成</h2>
      <p>
        保存済みの編成を表示します。5枠の入れ替えや別名保存は後続の作業で追加します。個体はIDで参照します。
      </p>

      {error ? (
        <div className="error-banner" role="alert">
          <p>{error}</p>
        </div>
      ) : null}

      {loading ? <p>編成を読み込んでいます…</p> : null}

      {!loading && parties.length === 0 ? (
        <>
          <p className="empty-state">保存された編成はまだありません。</p>
          <ol className="slot-list">
            {['1枠', '2枠', '3枠', '4枠', '5枠'].map((slot) => (
              <li key={slot}>
                <span>{slot}</span>
                <span>空き</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}

      {!loading && parties.length > 0
        ? parties.map((party) => (
            <article className="party-card" key={party.id}>
              <h3>{displayPartyName(party)}</h3>
              <p className="roster-id">ID: {shortId(party.id)}</p>
              <ol className="slot-list">
                {party.slots.map((slot, index) => {
                  const individual = slot ? individualsById.get(slot) : undefined
                  return (
                    <li key={`${party.id}-${index}`}>
                      <span>{index + 1}枠</span>
                      <span>
                        {individual
                          ? `${displayName(individual)} / ${displaySpecies(individual)} / ${shortId(individual.id)}`
                          : slot
                            ? `参照切れ（${shortId(slot)}）`
                            : '空き'}
                      </span>
                    </li>
                  )
                })}
              </ol>
            </article>
          ))
        : null}
    </section>
  )
}
