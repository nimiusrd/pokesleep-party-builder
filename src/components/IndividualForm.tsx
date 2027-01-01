import { useEffect, useRef, useState } from 'react'
import { canonicalSubskillUnlockLevel, createEmptyDraft } from '../domain/individual.ts'
import { parseIndividualInput, type IndividualInput } from '../domain/individualInput.ts'
import { resolveSpeciesTraits } from '../domain/speciesTraits.ts'
import { numberToInput, textToInput } from '../domain/text.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual, type IndividualDraft } from '../domain/types.ts'
import { EvaluationActions } from './EvaluationActions.tsx'
import { IndividualRating } from './IndividualRating.tsx'
import { Icon } from './Icon.tsx'
import { IndividualFields } from './IndividualFields.tsx'

type IndividualFormProps = {
  active?: boolean
  saving: boolean
  receiving?: boolean
  error: string | null
  onSubmit: (draft: IndividualDraft) => Promise<void>
} & (
  | { initial: Individual; onCancel: () => void; onNext?: never }
  | { initial?: undefined; onNext: () => void; onCancel?: never }
)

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
  saving,
  receiving = false,
  error,
  onSubmit,
  onCancel,
  onNext,
}: IndividualFormProps) {
  const busy = saving || receiving
  const [original] = useState(() => toFormState(initial))
  const [form, setForm] = useState(original)
  const traits = resolveSpeciesTraits(form, initial)
  const [localError, setLocalError] = useState<string | null>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const { draft, error: inputError } = parseIndividualInput({ ...form, ...traits })

  function update<K extends keyof IndividualInput>(key: K, value: IndividualInput[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function submit() {
    if (busy) return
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
    <form className="stack-form" onSubmit={(event) => {
      event.preventDefault()
      // 評価中は入力欄の Enter で手持ちに追加しない。
      if (initial) void submit()
    }}>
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
      <p className="hint">{initial
        ? '未入力の項目は空欄のまま保存します。同種・同名でも個体IDで区別します。'
        : '育成候補だけを手持ちに追加できます。未入力の項目は空欄のままです。'}</p>

      {shownError ? (
        <div className="error-banner" role="alert" ref={errorRef}>
          <p>{shownError}</p>
          {error ? (
            <button type="button" className="secondary-button" onClick={submit} disabled={busy}>
              再試行
            </button>
          ) : null}
        </div>
      ) : null}

      {initial ? (
        <div className="button-row form-actions">
          <button type="submit" className="primary-button" disabled={busy}>
            <Icon name="check" />{saving ? '保存しています…' : '変更を保存'}
          </button>
          <button type="button" className="secondary-button" onClick={onCancel} disabled={busy}>
            キャンセル
          </button>
        </div>
      ) : form !== original && (
        <EvaluationActions busy={busy} saving={saving} onSave={submit} onNext={onNext} />
      )}
    </form>
  )
}
