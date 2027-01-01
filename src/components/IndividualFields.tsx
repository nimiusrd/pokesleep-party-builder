import type { ReactNode } from 'react'
import { INGREDIENT_UNLOCK_LEVELS } from '../domain/evaluation.ts'
import { LEVEL_OPTIONS, SKILL_LEVEL_OPTIONS, SPECIALTY_OPTIONS, TYPE_OPTIONS } from '../domain/individualOptions.ts'
import type { IndividualInput } from '../domain/individualInput.ts'
import type { resolveSpeciesTraits, SpeciesFields } from '../domain/speciesTraits.ts'
import { SUBSKILL_UNLOCK_LEVELS } from '../domain/types.ts'
import { NATURES, SUBSKILLS } from '../ocr/dictionaries.ts'
import { BerryRow, IngredientRow, NatureRow, SlotLevel } from './DetailRows.tsx'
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
  onSpeciesChange: (changes: Pick<SpeciesFields, 'species' | 'form'>) => void
  onIngredientName: (index: number, value: string) => void
  onIngredientCount: (index: number, value: string) => void
  onSubskill: (index: number, value: string) => void
  review?: {
    displayName: ReactNode
    speciesInfo: ReactNode
    berryCount: ReactNode
    berry: ReactNode
    ingredients: ReactNode
    inventory: ReactNode
    mainSkill: ReactNode
    berryHint: ReactNode
  }
}

// 手入力と読み取り結果の両方で、個体詳細を上から追えるようにする。
export function IndividualFields({
  form, traits, onChange, onSpeciesChange, onIngredientName, onIngredientCount, onSubskill, review,
}: Props) {
  const level = Number(form.level) || null
  return (
    <div className="detail-sheet">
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
        {review?.displayName}
        <div className="species-row">
          <SpeciesSelect fields={form} traits={traits} onChange={onSpeciesChange} />
        </div>
        {review?.speciesInfo}
      </div>

      <section className="detail-section">
        <h4><Icon name="leaf" />おてつだい能力</h4>
        <div className="detail-body">
          <BerryRow type={traits.type} count={review?.berryCount} />
          {review?.berryHint}
          <IngredientRow>
            {traits.ingredientSlots.map((slot, index) => (
              <div className="ingredient-slot" key={index}>
                <SlotLevel level={level} unlock={INGREDIENT_UNLOCK_LEVELS[index]} />
                <IngredientSelects index={index} slot={slot}
                  onNameChange={(value) => onIngredientName(index, value)}
                  onCountChange={(value) => onIngredientCount(index, value)} />
              </div>
            ))}
          </IngredientRow>
          {review?.inventory}
          {review?.berry}
          {review?.ingredients}
        </div>
      </section>

      <section className="detail-section skills-section">
        <h4><Icon name="spark" />メインスキル・サブスキル</h4>
        <div className="detail-body">
          <div className="main-skill-row">
            <MainSkillInput species={form.species} form={form.form} value={traits.mainSkill}
              onChange={(value) => onChange('mainSkill', value)} />
            <SearchSelect label="スキルLv" ariaLabel="メインスキルLv" numeric options={SKILL_LEVEL_OPTIONS}
              value={form.mainSkillLevel} onChange={(value) => onChange('mainSkillLevel', value)} />
          </div>
          {review?.mainSkill}
          <fieldset className="slot-group">
            <legend>サブスキル</legend>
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
          </fieldset>
        </div>
      </section>

      <section className="detail-section nature-section">
        <h4><Icon name="heart" />詳細ステータス</h4>
        <div className="detail-body">
          <NatureRow nature={form.nature}>
            <SearchSelect label="性格" placeholder="選択" wrapValue options={NATURES} value={form.nature}
              onChange={(value) => onChange('nature', value)} />
          </NatureRow>
        </div>
      </section>
    </div>
  )
}
