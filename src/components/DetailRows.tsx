import { useId, type ReactNode } from 'react'
import { berryForType } from '../domain/berries.ts'
import { natureEffect, NATURE_STAT_LABELS } from '../domain/rankTable.ts'
import { Icon } from './Icon.tsx'

export function SlotLevel({ level, unlock }: { level: number | null; unlock: number }) {
  const locked = level != null && level < unlock
  return (
    <span className={locked ? 'slot-level is-locked' : 'slot-level'}>
      {locked && <><Icon name="lock" size={13} /><span className="visually-hidden">未解放</span></>}
      {unlock === 1 ? '初期' : `Lv.${unlock}`}
    </span>
  )
}

export function BerryRow({ type, count }: { type: string | null; count?: ReactNode }) {
  return (
    <div className="ability-row">
      <span className="ability-label"><Icon name="berry" size={17} />きのみ</span>
      <div className="berry-value">
        <strong>{berryForType(type ?? '') ?? '未設定'}</strong>
        {count}
      </div>
    </div>
  )
}

export function IngredientPatternBadge({ pattern, inEditor = false }: { pattern: string | null; inEditor?: boolean }) {
  if (!pattern) return null
  return (
    <span className="ingredient-pattern" aria-live={inEditor ? 'polite' : undefined}
      title="初期から選べる食材がA、Lv.30で加わる食材がB、Lv.60で加わる食材がCです。? は未判定です。">
      {!inEditor && <span className="visually-hidden">食材の構成 </span>}
      {pattern}
    </span>
  )
}

export function IngredientRow({ children }: { children: ReactNode }) {
  const id = useId()
  return (
    <div className="ability-row" role="group" aria-labelledby={id}>
      <span id={id} className="ability-label">食材</span>
      <div className="slot-group ingredient-grid">{children}</div>
    </div>
  )
}

export function NatureRow({ nature, mintUsed, children }: {
  nature: string | null
  mintUsed?: boolean
  children: ReactNode
}) {
  const effect = mintUsed ? null : natureEffect(nature)
  return (
    <div className="nature-row">
      {children}
      <div className="nature-effects" aria-live="polite">
        {mintUsed && 'ミント使用済み・補正なし'}
        {effect?.up && (
          <span>{NATURE_STAT_LABELS[effect.up]}<strong className="stat-up" aria-hidden="true">▲</strong>
            <span className="visually-hidden">上昇</span></span>
        )}
        {effect?.down && (
          <span>{NATURE_STAT_LABELS[effect.down]}<strong className="stat-down" aria-hidden="true">▼</strong>
            <span className="visually-hidden">下降</span></span>
        )}
        {effect && !effect.up && !effect.down && '性格による補正なし'}
      </div>
    </div>
  )
}
