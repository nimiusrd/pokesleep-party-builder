import { BERRY_NAMES, berryForType, typeForBerry } from '../domain/berries.ts'
import {
  applyFieldMode,
  applyFieldName,
  FIELD_MODE_LABELS,
  FIELD_NAMES,
  PARTY_PURPOSE_LABELS,
} from '../domain/fieldConditions.ts'
import { blankToNull } from '../domain/text.ts'
import type {
  FavoriteBerrySlot,
  FieldMode,
  PartyFieldConditions,
  PartyPurpose,
  TypeBerryMapping,
} from '../domain/types.ts'
import { TYPE_OPTIONS } from '../domain/individualOptions.ts'
import { SearchSelect } from './SearchSelect.tsx'

function favoriteSlotLabel(slot: FavoriteBerrySlot, index: number, mode: FieldMode | null): string {
  if (mode === 'ex') {
    if (slot.role === 'main') {
      return 'メインのきのみ'
    }
    const subIndex = index === 0 ? 1 : index
    return `サブのきのみ${subIndex}`
  }
  return `好物のきのみ${index + 1}`
}

export function FieldConditionsPanel({
  purpose,
  conditions,
  disabled,
  onPurposeChange,
  onConditionsChange,
}: {
  purpose: PartyPurpose | null
  conditions: PartyFieldConditions
  disabled: boolean
  onPurposeChange: (purpose: PartyPurpose | null) => void
  onConditionsChange: (conditions: PartyFieldConditions) => void
}) {
  function updateFavorite(index: number, patch: Partial<FavoriteBerrySlot>) {
    onConditionsChange({
      ...conditions,
      favoriteBerries: conditions.favoriteBerries.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, ...patch } : slot,
      ),
    })
  }

  function updateMapping(index: number, patch: Partial<TypeBerryMapping>) {
    onConditionsChange({
      ...conditions,
      typeBerryMappings: conditions.typeBerryMappings.map((mapping, mappingIndex) =>
        mappingIndex === index ? { ...mapping, ...patch } : mapping,
      ),
    })
  }

  return (
    <section className="field-conditions" aria-labelledby="field-conditions-title">
      <h4 id="field-conditions-title">フィールド条件</h4>
      <p className="hint">
        通常モードでは、好物が固定のフィールドを選ぶと3種のきのみが入ります。
        ワカクサ本島とEXでは今週の好物を選んでください。きのみと対応タイプは、片方を選ぶともう片方が自動で入ります。
      </p>

      <label className="stack-label">
        用途
        <select
          value={purpose ?? ''}
          onChange={(event) =>
            onPurposeChange(event.target.value === '' ? null : (event.target.value as PartyPurpose))
          }
          disabled={disabled}
        >
          <option value="">未設定</option>
          <option value="mission">{PARTY_PURPOSE_LABELS.mission}</option>
          <option value="after-mission">{PARTY_PURPOSE_LABELS['after-mission']}</option>
        </select>
      </label>

      <SearchSelect
        label="フィールド"
        options={FIELD_NAMES}
        value={conditions.fieldName ?? ''}
        onChange={(value) => onConditionsChange(applyFieldName(conditions, blankToNull(value)))}
        disabled={disabled}
      />

      <div className="choice-set" role="radiogroup" aria-label="フィールドのモード">
        <p className="choice-legend">通常／EX</p>
        <label className="choice">
          <input
            type="radio"
            name="field-mode"
            checked={conditions.mode == null}
            onChange={() => onConditionsChange(applyFieldMode(conditions, null))}
            disabled={disabled}
          />
          未設定
        </label>
        <label className="choice">
          <input
            type="radio"
            name="field-mode"
            checked={conditions.mode === 'normal'}
            onChange={() => onConditionsChange(applyFieldMode(conditions, 'normal'))}
            disabled={disabled}
          />
          {FIELD_MODE_LABELS.normal}
        </label>
        <label className="choice">
          <input
            type="radio"
            name="field-mode"
            checked={conditions.mode === 'ex'}
            onChange={() => onConditionsChange(applyFieldMode(conditions, 'ex'))}
            disabled={disabled}
          />
          {FIELD_MODE_LABELS.ex}
        </label>
      </div>

      {conditions.mode === 'ex' ? (
        <p className="hint">EXではメイン1種とサブ2種を区別します。未入力のままでも保存できます。</p>
      ) : null}

      {conditions.favoriteBerries.map((slot, index) => (
        <div className="favorite-row" key={`${slot.role}-${index}`}>
          <p className="choice-legend">{favoriteSlotLabel(slot, index, conditions.mode)}</p>
          <SearchSelect
            label="きのみ"
            ariaLabel={`${favoriteSlotLabel(slot, index, conditions.mode)}の名前`}
            options={BERRY_NAMES}
            value={slot.berryName ?? ''}
            onChange={(value) => updateFavorite(index, {
              berryName: blankToNull(value),
              mappedType: typeForBerry(value),
            })}
            disabled={disabled}
          />
          <SearchSelect
            label="対応タイプ"
            ariaLabel={`${favoriteSlotLabel(slot, index, conditions.mode)}の対応タイプ`}
            options={TYPE_OPTIONS}
            value={slot.mappedType ?? ''}
            onChange={(value) => updateFavorite(index, {
              mappedType: blankToNull(value),
              berryName: berryForType(value),
            })}
            disabled={disabled}
          />
        </div>
      ))}

      <section aria-labelledby="type-berry-mapping-title">
        <h5 id="type-berry-mapping-title">タイプときのみの手動補足</h5>
        <p className="hint">
          好物の対応タイプを指定していない場合も、ここでタイプときのみの組を補足すると編成と照合できます。
        </p>
        {conditions.typeBerryMappings.map((mapping, index) => (
          <div className="favorite-row" key={`mapping-${index}`}>
            <SearchSelect
              label="タイプ"
              ariaLabel={`手動補足${index + 1}のタイプ`}
              options={TYPE_OPTIONS}
              value={mapping.type}
              onChange={(type) => updateMapping(index, { type, berryName: berryForType(type) ?? '' })}
              disabled={disabled}
            />
            <SearchSelect
              label="きのみ"
              ariaLabel={`手動補足${index + 1}のきのみ`}
              options={BERRY_NAMES}
              value={mapping.berryName}
              onChange={(berryName) => updateMapping(index, { berryName, type: typeForBerry(berryName) ?? '' })}
              disabled={disabled}
            />
            <button
              type="button"
              className="secondary-button"
              onClick={() =>
                onConditionsChange({
                  ...conditions,
                  typeBerryMappings: conditions.typeBerryMappings.filter((_, mappingIndex) => mappingIndex !== index),
                })
              }
              disabled={disabled}
            >
              補足{index + 1}を削除
            </button>
          </div>
        ))}
        <button
          type="button"
          className="secondary-button"
          onClick={() =>
            onConditionsChange({
              ...conditions,
              typeBerryMappings: [...conditions.typeBerryMappings, { type: '', berryName: '' }],
            })
          }
          disabled={disabled}
        >
          タイプときのみの対応を追加
        </button>
      </section>
    </section>
  )
}
