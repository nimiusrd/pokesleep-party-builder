import { useEffect, useRef, useState, type FormEvent } from 'react'
import { canonicalSubskillUnlockLevel, createEmptyDraft } from '../domain/individual.ts'
import { blankToNull, numberToInput, parseOptionalNumber, textToInput } from '../domain/text.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual, type IndividualDraft } from '../domain/types.ts'
import { MainSkillInput } from './MainSkillInput.tsx'

type IndividualFormProps = {
  initial?: Individual
  submitLabel: string
  busy: boolean
  error: string | null
  onSubmit: (draft: IndividualDraft) => Promise<void>
  onCancel: () => void
}

type FormState = {
  species: string
  form: string
  nickname: string
  level: string
  sp: string
  type: string
  specialty: string
  nature: string
  ingredientNames: [string, string, string]
  ingredientCounts: [string, string, string]
  mainSkill: string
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
    type: textToInput(draft.type),
    specialty: textToInput(draft.specialty),
    nature: textToInput(draft.nature),
    ingredientNames: [
      textToInput(draft.ingredients[0].name),
      textToInput(draft.ingredients[1].name),
      textToInput(draft.ingredients[2].name),
    ],
    ingredientCounts: [
      numberToInput(draft.ingredients[0].count),
      numberToInput(draft.ingredients[1].count),
      numberToInput(draft.ingredients[2].count),
    ],
    mainSkill: textToInput(draft.mainSkill),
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
    ingredients: [
      { name: blankToNull(form.ingredientNames[0]), count: parseOptionalNumber(form.ingredientCounts[0]) },
      { name: blankToNull(form.ingredientNames[1]), count: parseOptionalNumber(form.ingredientCounts[1]) },
      { name: blankToNull(form.ingredientNames[2]), count: parseOptionalNumber(form.ingredientCounts[2]) },
    ],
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
      await onSubmit(toDraft(form, unlockLevels))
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
      <div className="field-grid">
        <label>
          種族
          <input
            value={form.species}
            onChange={(event) => update('species', event.target.value)}
            autoComplete="off"
          />
        </label>
        <label>
          フォルム
          <input
            value={form.form}
            onChange={(event) => update('form', event.target.value)}
            autoComplete="off"
          />
        </label>
        <label>
          ニックネーム
          <input
            value={form.nickname}
            onChange={(event) => update('nickname', event.target.value)}
            autoComplete="off"
          />
        </label>
        <label>
          Lv
          <input
            inputMode="decimal"
            value={form.level}
            onChange={(event) => update('level', event.target.value)}
          />
        </label>
        <label>
          SP
          <input
            inputMode="decimal"
            value={form.sp}
            onChange={(event) => update('sp', event.target.value)}
          />
        </label>
        <label>
          タイプ
          <input
            value={form.type}
            onChange={(event) => update('type', event.target.value)}
            autoComplete="off"
          />
        </label>
        <label>
          得意
          <input
            value={form.specialty}
            onChange={(event) => update('specialty', event.target.value)}
            autoComplete="off"
          />
        </label>
        <label>
          性格
          <input
            value={form.nature}
            onChange={(event) => update('nature', event.target.value)}
            autoComplete="off"
          />
        </label>
      </div>

      <fieldset>
        <legend>食材</legend>
        {form.ingredientNames.map((name, index) => (
          <div className="ingredient-row" key={`ingredient-${index + 1}`}>
            <label>
              食材{index + 1}
              <input
                value={name}
                onChange={(event) => {
                  const next = [...form.ingredientNames] as FormState['ingredientNames']
                  next[index] = event.target.value
                  update('ingredientNames', next)
                }}
                autoComplete="off"
              />
            </label>
            <label>
              個数
              <input
                inputMode="decimal"
                value={form.ingredientCounts[index]}
                onChange={(event) => {
                  const next = [...form.ingredientCounts] as FormState['ingredientCounts']
                  next[index] = event.target.value
                  update('ingredientCounts', next)
                }}
              />
            </label>
          </div>
        ))}
      </fieldset>

      <div className="field-grid">
        <MainSkillInput
          species={form.species}
          form={form.form}
          value={form.mainSkill}
          onChange={(value) => update('mainSkill', value)}
        />
        <label>
          メインスキルLv
          <input
            inputMode="decimal"
            value={form.mainSkillLevel}
            onChange={(event) => update('mainSkillLevel', event.target.value)}
          />
        </label>
      </div>

      <fieldset>
        <legend>サブスキル</legend>
        {unlockLevels.map((unlockLevel, index) => (
          <label key={unlockLevel}>
            Lv{unlockLevel}
            <input
              value={form.subskills[index] ?? ''}
              onChange={(event) => {
                const next = [...form.subskills]
                next[index] = event.target.value
                update('subskills', next)
              }}
              autoComplete="off"
            />
          </label>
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
