import { useId } from 'react'
import { MEW_INITIAL_SKILL, MEW_SKILL_OPTIONS } from '../ocr/dictionaries.ts'

type Props = {
  species: string
  form: string
  value: string
  onChange: (value: string) => void
}

export function MainSkillInput({ species, form, value, onChange }: Props) {
  const listId = useId()
  const mew = species.trim() === 'ミュウ' && !form.trim()
  return (
    <>
      <label>
        メインスキル
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          list={mew ? listId : undefined}
          autoComplete="off"
        />
      </label>
      {mew && (
        <datalist id={listId}>
          {MEW_SKILL_OPTIONS.map((skill) => (
            <option key={skill} value={`オールマイティー(${skill})`} label={skill === MEW_INITIAL_SKILL ? '初期' : skill} />
          ))}
        </datalist>
      )}
    </>
  )
}
