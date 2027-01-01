import { useState } from 'react'
import { INGREDIENT_UNLOCK_LEVELS } from '../domain/evaluation.ts'
import { displayName, displaySpecies, shortId } from '../domain/individual.ts'
import { savedIngredientPattern } from '../domain/speciesTraits.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual } from '../domain/types.ts'
import { BerryRow, IngredientPatternBadge, IngredientRow, NatureRow, SlotLevel } from './DetailRows.tsx'
import { Icon } from './Icon.tsx'

type Props = {
  individual: Individual
  onEdit: () => void
  onDelete: () => void
}

export function IndividualRecord(props: Props) {
  const [open, setOpen] = useState(false)
  const { individual } = props
  const { sp, level, type, specialty } = individual
  return (
    <details className="record" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary title="記録を確認">
        <span className="profile-grid">
          <strong className="record-sp">SP {sp ?? '—'}</strong>
          <span>タイプ <strong>{type ?? '—'}</strong></span>
          <span>得意 <strong>{specialty ?? '—'}</strong></span>
          <strong className="record-level">Lv.{level ?? '—'}</strong>
          <span className="record-identity">
            <span className="record-name">
              <strong>{displayName(individual)}</strong>
              {(individual.nickname || individual.form) && <span>{displaySpecies(individual)}</span>}
            </span>
            <IngredientPatternBadge pattern={savedIngredientPattern(individual)} />
          </span>
        </span>
        <span className="record-toggle">
          <span className="visually-hidden">記録を確認</span><Icon name="down" size={17} />
        </span>
      </summary>
      {open && <RecordBody {...props} />}
    </details>
  )
}

function RecordBody({ individual, onEdit, onDelete }: Props) {
  const { level, type, mainSkill, mainSkillLevel, ingredients, subskills, nature } = individual
  return (
    <div className="record-body">
      <div className="record-actions">
        <span className="roster-id">個体ID: {shortId(individual.id)}</span>
        <button type="button" className="secondary-button" onClick={onEdit}>
          <Icon name="pencil" size={16} />編集
        </button>
        <button type="button" className="danger-button" onClick={onDelete}>
          <Icon name="trash" size={16} />削除
        </button>
      </div>
      <h4><Icon name="leaf" />おてつだい能力</h4>
      <BerryRow type={type} />
      <IngredientRow>
        {ingredients.map((slot, index) => (
          <div key={index}>
            <SlotLevel level={level} unlock={INGREDIENT_UNLOCK_LEVELS[index]} />
            <span>{slot.name ?? '—'} ×{slot.count ?? '—'}</span>
          </div>
        ))}
      </IngredientRow>
      <h4><Icon name="spark" />メインスキル・サブスキル</h4>
      <div className="record-main-skill">
        <strong>{mainSkill ?? '—'}</strong>
        <span>Lv.{mainSkillLevel ?? '—'}</span>
      </div>
      <div className="subskill-grid">
        {SUBSKILL_UNLOCK_LEVELS.map((unlock) => (
          <div key={unlock}>
            <SlotLevel level={level} unlock={unlock} />
            <span>{subskills.find((slot) => slot.unlockLevel === unlock)?.name ?? '—'}</span>
          </div>
        ))}
      </div>
      <h4><Icon name="heart" />詳細ステータス</h4>
      <NatureRow nature={nature} mintUsed={individual.mintUsed}>
        <span>性格 <strong>{nature ?? '—'}</strong></span>
      </NatureRow>
    </div>
  )
}
