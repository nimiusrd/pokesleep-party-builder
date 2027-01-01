import { useId, type ReactNode } from 'react'
import { berryForType } from '../domain/berries.ts'
import { NATURE_EFFECTS, NATURE_STAT_LABELS } from '../domain/rankTable.ts'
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

export function IngredientRow({ children }: { children: ReactNode }) {
  const id = useId()
  return (
    <div className="ability-row" role="group" aria-labelledby={id}>
      <span id={id} className="ability-label">食材</span>
      <div className="slot-group ingredient-grid">{children}</div>
    </div>
  )
}

export function NatureRow({ nature, children }: { nature: string | null; children: ReactNode }) {
  const effect = nature && Object.hasOwn(NATURE_EFFECTS, nature) ? NATURE_EFFECTS[nature] : null
  return (
    <div className="nature-row">
      {children}
      <div className="nature-effects" aria-live="polite">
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
