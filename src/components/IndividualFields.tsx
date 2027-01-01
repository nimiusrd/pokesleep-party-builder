import { useState, type ReactNode } from 'react'
import { INGREDIENT_UNLOCK_LEVELS } from '../domain/evaluation.ts'
import { LEVEL_OPTIONS, SKILL_LEVEL_OPTIONS, SPECIALTY_OPTIONS, TYPE_OPTIONS } from '../domain/individualOptions.ts'
import type { IndividualInput } from '../domain/individualInput.ts'
import type { resolveSpeciesTraits, SpeciesFields } from '../domain/speciesTraits.ts'
import { SUBSKILL_UNLOCK_LEVELS } from '../domain/types.ts'
import { NATURES, SUBSKILLS } from '../ocr/dictionaries.ts'
import { BerryRow, IngredientPatternBadge, IngredientRow, NatureRow, SlotLevel } from './DetailRows.tsx'
import { Icon } from './Icon.tsx'
import { IngredientSelects } from './IngredientSelects.tsx'
import { MainSkillInput } from './MainSkillInput.tsx'
import { SearchSelect } from './SearchSelect.tsx'
import { SpeciesSelect } from './SpeciesSelect.tsx'

type InputField = 'sp' | 'level' | 'nickname' | 'type' | 'specialty' | 'mainSkill' | 'mainSkillLevel' | 'nature'

type Props = {
  form: IndividualInput
  traits: ReturnType<typeof resolveSpeciesTraits>
  onChange: (field: InputField, value: string) => void
  onMintChange: (used: boolean) => void
  onSpeciesChange: (changes: Pick<SpeciesFields, 'species' | 'form'>) => void
  onIngredientName: (index: number, value: string) => void
  onIngredientCount: (index: number, value: string) => void
  onSubskill: (index: number, value: string) => void
  review?: {
    compact: boolean
    speciesInfo: ReactNode
    speciesSuggestion: ReactNode
    berryCount: ReactNode
    ingredientInfo: ReactNode
    ingredientSuggestions: ReactNode[]
    ingredientChoices: ReactNode
    inventory: ReactNode
    mainSkill: ReactNode
    berryHint: ReactNode
  }
}

function ProfileSummary({ form, traits }: Pick<Props, 'form' | 'traits'>) {
  const nickname = form.nickname.trim()
  const species = form.species || '種族未入力'
  return (
    <summary>
      <span className="profile-title">
        <strong>{nickname && nickname !== species && `${nickname} / `}{species}{form.form && `（${form.form}）`}</strong>
        <span className="record-level">Lv.{form.level || '—'}</span>
        <span>SP {form.sp.trim() || '—'}</span>
      </span>
      <span className="profile-edit"><Icon name="pencil" size={15} />基本情報を編集<Icon name="down" size={16} /></span>
      <span className="profile-meta">
        <span>{traits.type || 'タイプ未入力'} / {traits.specialty || '得意未入力'}</span>
        <span>{traits.mainSkill || 'メインスキル未入力'}{form.mainSkillLevel && ` Lv.${form.mainSkillLevel}`}</span>
      </span>
    </summary>
  )
}

export function IndividualFields({
  form, traits, onChange, onMintChange, onSpeciesChange, onIngredientName, onIngredientCount, onSubskill, review,
}: Props) {
  const level = Number(form.level) || null
  const [showSpecies, setShowSpecies] = useState(false)
  const species = (
    <>
      <div className="species-row">
        <SpeciesSelect fields={form} traits={traits} onChange={(changes) => {
          // 基本情報を閉じたまま種族を選んでも、続けてフォルムを選べるようにする。
          if (review?.compact) setShowSpecies(true)
          onSpeciesChange(changes)
        }} />
      </div>
      {review?.speciesSuggestion}
      {review?.speciesInfo}
    </>
  )
  const identity = (
    <div className="identity-fields">
      <div className="profile-grid">
        <label>
          SP
          <input inputMode="decimal" placeholder="未入力" value={form.sp}
            onChange={(event) => onChange('sp', event.target.value)} />
        </label>
        <SearchSelect label="タイプ" wrapValue placeholder="選択" options={TYPE_OPTIONS} value={traits.type}
          onChange={(value) => onChange('type', value)} />
        <SearchSelect label="得意" wrapValue placeholder="選択" options={SPECIALTY_OPTIONS} value={traits.specialty}
          onChange={(value) => onChange('specialty', value)} />
        <SearchSelect label="Lv" numeric options={LEVEL_OPTIONS} value={form.level}
          onChange={(value) => onChange('level', value)} />
        <label>
          {review ? '表示名' : 'ニックネーム'}
          <input value={form.nickname} autoComplete="off" placeholder="未入力"
            onChange={(event) => onChange('nickname', event.target.value)} />
        </label>
      </div>
      {!review?.compact && species}
    </div>
  )
  const mainSkill = (
    <div className="main-skill-row">
      <MainSkillInput species={form.species} form={form.form} value={traits.mainSkill}
        onChange={(value) => onChange('mainSkill', value)} />
      <SearchSelect label="スキルLv" ariaLabel="メインスキルLv" numeric options={SKILL_LEVEL_OPTIONS}
        value={form.mainSkillLevel} onChange={(value) => onChange('mainSkillLevel', value)} />
    </div>
  )
  const ingredients = traits.ingredientSlots.map((slot, index) => (
    <div className="ingredient-slot" key={index}>
      <SlotLevel level={level} unlock={INGREDIENT_UNLOCK_LEVELS[index]} />
      <IngredientSelects index={index} slot={slot}
        onNameChange={(value) => onIngredientName(index, value)}
        onCountChange={(value) => onIngredientCount(index, value)} />
      {review?.ingredientSuggestions[index]}
    </div>
  ))
  const subskills = (
    <div className="subskill-grid">
      {SUBSKILL_UNLOCK_LEVELS.map((unlock, index) => (
        <div key={unlock}>
          <SlotLevel level={level} unlock={unlock} />
          <SearchSelect label={review ? `Lv.${unlock}` : `Lv${unlock}`}
            wrapValue placeholder="選択" options={SUBSKILLS} value={form.subskills[index] ?? ''}
            onChange={(value) => onSubskill(index, value)} />
        </div>
      ))}
    </div>
  )
  const nature = (
    <>
      <NatureRow nature={form.nature} mintUsed={form.mintUsed}>
        <SearchSelect label="性格" placeholder="選択" wrapValue options={NATURES} value={form.nature}
          onChange={(value) => onChange('nature', value)} />
      </NatureRow>
      <label className="checkbox-label">
        <input type="checkbox" checked={form.mintUsed ?? false}
          onChange={(event) => onMintChange(event.target.checked)} />
        まっしろミント使用済み
      </label>
    </>
  )

  // 読み取り成功時だけ、厳選で見比べる項目を常に開いておく。
  if (review?.compact) {
    return (
      <div className="detail-sheet review-sheet">
        <details className="review-profile" onToggle={(event) => setShowSpecies(event.currentTarget.open)}>
          <ProfileSummary form={form} traits={traits} />
          {identity}
          <div className="detail-body">
            <BerryRow type={traits.type} count={review.berryCount} />
            {review.berryHint}
            {review.inventory}
            {mainSkill}
            {review.mainSkill}
          </div>
        </details>
        <div hidden={!showSpecies && !review.speciesSuggestion}>
          <div className="identity-fields review-species">{species}</div>
        </div>
        <section className="detail-section skills-section">
          <h4><Icon name="spark" />サブスキル</h4>
          <div className="detail-body slot-group">{subskills}</div>
        </section>
        <section className="detail-section">
          <div className="ingredients-heading">
            <h4>
              <Icon name="leaf" />食材の構成
              <IngredientPatternBadge pattern={traits.ingredientPattern} inEditor />
            </h4>
            {review.ingredientInfo}
          </div>
          <div className="detail-body slot-group ingredient-grid">{ingredients}</div>
          {review.ingredientChoices}
        </section>
        <section className="detail-section nature-section">
          <h4><Icon name="heart" />性格</h4>
          <div className="detail-body slot-group">{nature}</div>
        </section>
      </div>
    )
  }

  return (
    <div className="detail-sheet">
      {identity}
      <section className="detail-section">
        <h4><Icon name="leaf" />おてつだい能力</h4>
        <div className="detail-body">
          <BerryRow type={traits.type} count={review?.berryCount} />
          {review?.berryHint}
          <IngredientRow>{ingredients}</IngredientRow>
          {review?.ingredientChoices}
          {review?.ingredientInfo}
          {review?.inventory}
        </div>
      </section>
      <section className="detail-section skills-section">
        <h4><Icon name="spark" />メインスキル・サブスキル</h4>
        <div className="detail-body">
          {mainSkill}
          {review?.mainSkill}
          <fieldset className="slot-group">
            <legend>サブスキル</legend>
            {subskills}
          </fieldset>
        </div>
      </section>
      <section className="detail-section nature-section">
        <h4><Icon name="heart" />詳細ステータス</h4>
        <div className="detail-body">{nature}</div>
      </section>
    </div>
  )
}
