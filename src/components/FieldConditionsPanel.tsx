import {
  applyFieldMode,
  FIELD_MODE_LABELS,
  PARTY_PURPOSE_LABELS,
  publishedMasterTypes,
} from '../domain/fieldConditions.ts'
import { blankToNull } from '../domain/text.ts'
import type {
  FavoriteBerrySlot,
  FieldMode,
  PartyFieldConditions,
  PartyPurpose,
  TypeBerryMapping,
} from '../domain/types.ts'

const TYPE_OPTIONS = publishedMasterTypes()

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
        フィールド、通常／EX、今週の好物のきのみは手動で指定します。睡眠時間の自動計測や固定の達成時間は使いません。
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

      <label className="stack-label">
        フィールド
        <input
          value={conditions.fieldName ?? ''}
          onChange={(event) =>
            onConditionsChange({
              ...conditions,
              fieldName: blankToNull(event.target.value),
            })
          }
          autoComplete="off"
          disabled={disabled}
        />
      </label>
      <p className="hint">フィールド名は手入力です。一覧に無い名前でも保存できます。</p>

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
          <label>
            きのみ
            <input
              aria-label={`${favoriteSlotLabel(slot, index, conditions.mode)}の名前`}
              value={slot.berryName ?? ''}
              onChange={(event) => updateFavorite(index, { berryName: blankToNull(event.target.value) })}
              autoComplete="off"
              disabled={disabled}
            />
          </label>
          <label>
            対応タイプ
            <input
              aria-label={`${favoriteSlotLabel(slot, index, conditions.mode)}の対応タイプ`}
              list="field-type-options"
              value={slot.mappedType ?? ''}
              onChange={(event) => updateFavorite(index, { mappedType: blankToNull(event.target.value) })}
              autoComplete="off"
              disabled={disabled}
            />
          </label>
        </div>
      ))}

      <datalist id="field-type-options">
        {TYPE_OPTIONS.map((type) => (
          <option key={type} value={type} />
        ))}
      </datalist>

      <section aria-labelledby="type-berry-mapping-title">
        <h5 id="type-berry-mapping-title">タイプときのみの手動補足</h5>
        <p className="hint">
          公開マスターにはタイプときのみの対応が無いため、必要な対応だけ手動で補足できます。未補足の対応は不明として扱います。
        </p>
        {conditions.typeBerryMappings.map((mapping, index) => (
          <div className="favorite-row" key={`mapping-${index}`}>
            <label>
              タイプ
              <input
                aria-label={`手動補足${index + 1}のタイプ`}
                list="field-type-options"
                value={mapping.type}
                onChange={(event) => updateMapping(index, { type: event.target.value })}
                autoComplete="off"
                disabled={disabled}
              />
            </label>
            <label>
              きのみ
              <input
                aria-label={`手動補足${index + 1}のきのみ`}
                value={mapping.berryName}
                onChange={(event) => updateMapping(index, { berryName: event.target.value })}
                autoComplete="off"
                disabled={disabled}
              />
            </label>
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
