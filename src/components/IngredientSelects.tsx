import type { MasterIngredientCandidate } from '../data/masterCatalog.ts'
import { INGREDIENT_COUNTS } from '../domain/individualOptions.ts'
import { INGREDIENTS } from '../ocr/dictionaries.ts'
import { SearchSelect } from './SearchSelect.tsx'

type Props = {
  index: number
  slot: { name: string; count: string; matching: MasterIngredientCandidate[] }
  onNameChange: (name: string) => void
  onCountChange: (count: string) => void
}

export function IngredientSelects({ index, slot, onNameChange, onCountChange }: Props) {
  // 種族の推定を修正できるように、一致する候補を先頭にして他の食材も残す。
  const names = new Set([...slot.matching.map((item) => item.name), ...INGREDIENTS])
  return (
    <>
      <SearchSelect
        label={`食材${index + 1}`}
        placeholder="選択"
        wrapValue
        options={[...names]}
        value={slot.name}
        onChange={onNameChange}
      />
      <SearchSelect
        label="個数"
        ariaLabel={`食材${index + 1}の個数`}
        numeric
        options={INGREDIENT_COUNTS}
        value={slot.count}
        onChange={onCountChange}
      />
    </>
  )
}
