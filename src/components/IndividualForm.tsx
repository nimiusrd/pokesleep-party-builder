import { useEffect, useRef, useState, type FormEvent } from 'react'
import { canonicalSubskillUnlockLevel, createEmptyDraft } from '../domain/individual.ts'
import { parseIndividualInput, type IndividualInput } from '../domain/individualInput.ts'
import { resolveSpeciesTraits } from '../domain/speciesTraits.ts'
import { numberToInput, textToInput } from '../domain/text.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual, type IndividualDraft } from '../domain/types.ts'
import { IndividualRating } from './IndividualRating.tsx'
import { Icon } from './Icon.tsx'
import { IndividualFields } from './IndividualFields.tsx'

type IndividualFormProps = {
  initial?: Individual
  active?: boolean
  submitLabel: string
  busy: boolean
  error: string | null
  onSubmit: (draft: IndividualDraft) => Promise<void>
  onCancel: () => void
}

function toFormState(individual?: Individual): IndividualInput {
  const draft = individual ?? createEmptyDraft()
  return {
    species: textToInput(draft.species),
    form: textToInput(draft.form),
    nickname: textToInput(draft.nickname),
    level: numberToInput(draft.level),
    sp: numberToInput(draft.sp),
    nature: textToInput(draft.nature),
    mintUsed: draft.mintUsed,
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

export function IndividualForm({
  initial,
  active = true,
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
}: IndividualFormProps) {
  const [form, setForm] = useState<IndividualInput>(() => toFormState(initial))
  const traits = resolveSpeciesTraits(form, initial)
  const [localError, setLocalError] = useState<string | null>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const { draft, error: inputError } = parseIndividualInput({ ...form, ...traits })

  function update<K extends keyof IndividualInput>(key: K, value: IndividualInput[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft) {
      setLocalError(inputError)
      return
    }
    setLocalError(null)

    try {
      await onSubmit(draft)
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

  // スクショの確認中も入力途中の内容を保持し、キャンセルで戻せるようにする。
  if (!active) return null

  return (
    <form className="stack-form" onSubmit={handleSubmit}>
      <IndividualFields
        form={form}
        traits={traits}
        onChange={update}
        onMintChange={(used) => update('mintUsed', used)}
        onSpeciesChange={(changes) => setForm({ ...form, ...changes })}
        onIngredientName={(index, value) => {
          const next = [...form.ingredientNames] as IndividualInput['ingredientNames']
          next[index] = value
          update('ingredientNames', next)
        }}
        onIngredientCount={(index, value) => {
          const next = [...form.ingredientCounts] as IndividualInput['ingredientCounts']
          next[index] = value
          update('ingredientCounts', next)
        }}
        onSubskill={(index, value) => {
          const next = [...form.subskills]
          next[index] = value
          update('subskills', next)
        }}
      />
      {draft && (draft.species || draft.specialty || draft.nature || draft.level != null) && (
        <IndividualRating individual={{ ...draft, id: initial?.id ?? '' }} />
      )}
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

      <div className="button-row form-actions">
        <button type="submit" className="primary-button" disabled={busy}>
          <Icon name="check" />{busy ? '保存しています…' : submitLabel}
        </button>
        <button type="button" className="secondary-button" onClick={onCancel} disabled={busy}>
          キャンセル
        </button>
      </div>
    </form>
  )
}
