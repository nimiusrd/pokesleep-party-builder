import { useEffect, useRef, useState, type FormEvent } from 'react'
import { canonicalSubskillUnlockLevel, createEmptyDraft } from '../domain/individual.ts'
import { LEVEL_OPTIONS, SKILL_LEVEL_OPTIONS, SPECIALTY_OPTIONS, TYPE_OPTIONS } from '../domain/individualOptions.ts'
import { ingredientsForDraft, resolveSpeciesTraits, type SpeciesFields } from '../domain/speciesTraits.ts'
import { blankToNull, numberToInput, parseOptionalNumber, textToInput } from '../domain/text.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual, type IndividualDraft } from '../domain/types.ts'
import { NATURES, SUBSKILLS } from '../ocr/dictionaries.ts'
import { IngredientSelects } from './IngredientSelects.tsx'
import { SearchSelect } from './SearchSelect.tsx'
import { SpeciesSelect } from './SpeciesSelect.tsx'
import { MainSkillInput } from './MainSkillInput.tsx'

type IndividualFormProps = {
  initial?: Individual
  submitLabel: string
  busy: boolean
  error: string | null
  onSubmit: (draft: IndividualDraft) => Promise<void>
  onCancel: () => void
}

type FormState = SpeciesFields & {
  nickname: string
  level: string
  sp: string
  nature: string
  mainSkillLevel: string
  subskills: string[]
}

function toFormState(individual?: Individual): FormState {
  const draft = individual ?? createEmptyDraft()
  return {
    species: textToInput(draft.species),
    form: textToInput(draft.form),
    nickname: textToInput(draft.nickname),
    level: numberToInput(draft.level),
    sp: numberToInput(draft.sp),
    nature: textToInput(draft.nature),
    ingredientNames: [draft.ingredients[0].name, draft.ingredients[1].name, draft.ingredients[2].name],
    ingredientCounts: [null, null, null],
    mainSkillLevel: numberToInput(draft.mainSkillLevel),
    subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel) => {
      const slot = draft.subskills.find(
        (entry) => canonicalSubskillUnlockLevel(entry.unlockLevel) === unlockLevel,
      )
      return textToInput(slot?.name ?? null)
    }),
  }
}

function toDraft(form: FormState, unlockLevels: number[]): IndividualDraft {
  return {
    species: blankToNull(form.species),
    form: blankToNull(form.form),
    nickname: blankToNull(form.nickname),
    level: parseOptionalNumber(form.level),
    sp: parseOptionalNumber(form.sp),
    type: blankToNull(form.type),
    specialty: blankToNull(form.specialty),
    nature: blankToNull(form.nature),
    ingredients: ingredientsForDraft(form),
    mainSkill: blankToNull(form.mainSkill),
    mainSkillLevel: parseOptionalNumber(form.mainSkillLevel),
    subskills: unlockLevels.map((unlockLevel, index) => ({
      unlockLevel,
      name: blankToNull(form.subskills[index] ?? ''),
    })),
  }
}

export function IndividualForm({
  initial,
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
}: IndividualFormProps) {
  const [form, setForm] = useState<FormState>(() => toFormState(initial))
  const traits = resolveSpeciesTraits(form, initial)
  const [localError, setLocalError] = useState<string | null>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const unlockLevels = [...SUBSKILL_UNLOCK_LEVELS]

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLocalError(null)

    try {
      await onSubmit(toDraft({ ...form, ...traits }, unlockLevels))
    } catch (submitError) {
      setLocalError(submitError instanceof Error ? submitError.message : '入力内容を確認してください。')
    }
  }

  const shownError = localError ?? error

  useEffect(() => {
    if (shownError && typeof errorRef.current?.scrollIntoView === 'function') {
      errorRef.current.scrollIntoView({ block: 'nearest' })
    }
  }, [shownError])

  return (
    <form className="stack-form" onSubmit={handleSubmit}>
      <p className="hint">種族やスキルは名前の一部で検索できます。候補をタップするか、Enterで確定してください。</p>
      <div className="field-grid">
        <SpeciesSelect fields={form} traits={traits} onChange={(changes) => setForm({ ...form, ...changes })} />
        <label>
          ニックネーム
          <input
            value={form.nickname}
            onChange={(event) => update('nickname', event.target.value)}
            autoComplete="off"
          />
        </label>
        <SearchSelect
          label="Lv"
          numeric
          options={LEVEL_OPTIONS}
          value={form.level}
          onChange={(value) => update('level', value)}
        />
        <label>
          SP
          <input
            inputMode="decimal"
            value={form.sp}
            onChange={(event) => update('sp', event.target.value)}
          />
        </label>
        <SearchSelect
          label="タイプ"
          options={TYPE_OPTIONS}
          value={traits.type}
          onChange={(value) => update('type', value)}
        />
        <SearchSelect
          label="得意"
          options={SPECIALTY_OPTIONS}
          value={traits.specialty}
          onChange={(value) => update('specialty', value)}
        />
        <SearchSelect
          label="性格"
          options={NATURES}
          value={form.nature}
          onChange={(value) => update('nature', value)}
        />
      </div>

      <fieldset>
        <legend>食材</legend>
        {traits.ingredientSlots.map((slot, index) => (
          <div className="ingredient-row" key={`ingredient-${index + 1}`}>
            <IngredientSelects
              index={index}
              slot={slot}
              onNameChange={(value) => {
                const next = [...form.ingredientNames] as FormState['ingredientNames']
                next[index] = value
                update('ingredientNames', next)
              }}
              onCountChange={(value) => {
                const next = [...form.ingredientCounts] as FormState['ingredientCounts']
                next[index] = value
                update('ingredientCounts', next)
              }}
            />
          </div>
        ))}
      </fieldset>

      <div className="field-grid">
        <MainSkillInput
          species={form.species}
          form={form.form}
          value={traits.mainSkill}
          onChange={(value) => update('mainSkill', value)}
        />
        <SearchSelect
          label="メインスキルLv"
          numeric
          options={SKILL_LEVEL_OPTIONS}
          value={form.mainSkillLevel}
          onChange={(value) => update('mainSkillLevel', value)}
        />
      </div>

      <fieldset>
        <legend>サブスキル</legend>
        {unlockLevels.map((unlockLevel, index) => (
          <SearchSelect
            key={unlockLevel}
            label={`Lv${unlockLevel}`}
            options={SUBSKILLS}
            value={form.subskills[index] ?? ''}
            onChange={(value) => {
              const next = [...form.subskills]
              next[index] = value
              update('subskills', next)
            }}
          />
        ))}
      </fieldset>

      <p className="hint">未入力の項目は空欄のまま保存します。同種・同名でも個体IDで区別します。</p>

      {shownError ? (
        <div className="error-banner" role="alert" ref={errorRef}>
          <p>{shownError}</p>
          {error ? (
            <button type="submit" className="secondary-button" disabled={busy}>
              再試行
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="button-row">
        <button type="submit" className="primary-button" disabled={busy}>
          {busy ? '保存しています…' : submitLabel}
        </button>
        <button type="button" className="secondary-button" onClick={onCancel} disabled={busy}>
          キャンセル
        </button>
      </div>
    </form>
  )
}
