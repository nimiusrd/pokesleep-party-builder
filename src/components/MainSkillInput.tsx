import { MAIN_SKILL_OPTIONS, MEW_OPTIONS } from '../domain/individualOptions.ts'
import { MEW_INITIAL_SKILL } from '../ocr/dictionaries.ts'
import { SearchSelect } from './SearchSelect.tsx'

type Props = {
  species: string
  form: string
  value: string
  onChange: (value: string) => void
}

export function MainSkillInput({ species, form, value, onChange }: Props) {
  const mew = species.trim() === 'ミュウ' && !form.trim()
  return (
    <div>
      <SearchSelect
        label="メインスキル"
        wrapValue
        options={mew ? MEW_OPTIONS : MAIN_SKILL_OPTIONS}
        value={value}
        onChange={onChange}
      />
      {mew && <p className="hint">初期設定は「{MEW_INITIAL_SKILL}」です。現在の設定が不明なら空欄にできます。</p>}
    </div>
  )
}
