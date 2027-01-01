import { SearchSelect } from './SearchSelect.tsx'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { LEVEL_OPTIONS } from '../domain/individualOptions.ts'
import { INGREDIENTS } from '../ocr/dictionaries.ts'
import {
  BERRY_FINDING_POINTS,
  formatSignedPoints,
  HELPING_BONUS_POINTS,
  INGREDIENT_NATURE_POINTS,
  INGREDIENT_PATTERN_POINTS,
  RANK_MODES,
  RANK_MODE_LABELS,
  RANK_ROLE_LABELS,
  RANK_TABLE_SOURCE_NOTE,
  RANK_TABLE_VERSION,
  SKILL_INVENTORY_LIMIT,
} from '../domain/rankTable.ts'

const ingredientPoints = Object.entries(INGREDIENT_PATTERN_POINTS)
  .map(([pattern, points]) => `${pattern} ${formatSignedPoints(points)}`)
  .join('、')

export function PartySettingsPanel() {
  const { settings, setPartyMode, setPartyTargetLevel } = useEvaluation()
  return (
    <section className="evaluation-settings" aria-label="編成の設定">
      <h3>編成の設定</h3>
      <p>編成するメンバーの解放済みおてつだいボーナスを数えます。個体ランクには影響しません。</p>
      <div className="choice-set" role="radiogroup" aria-label="編成の時点">
        <label className="choice">
          <input
            type="radio"
            name="evaluation-mode"
            checked={settings.partyMode === 'trained'}
            onChange={() => setPartyMode('trained')}
          />
          育成後
        </label>
        <label className="choice">
          <input
            type="radio"
            name="evaluation-mode"
            checked={settings.partyMode === 'current'}
            onChange={() => setPartyMode('current')}
          />
          現在
        </label>
      </div>
      <SearchSelect
        label="目標Lv"
        numeric
        clearable={false}
        options={LEVEL_OPTIONS}
        value={String(settings.partyTargetLevel)}
        onChange={(level) => setPartyTargetLevel(Number(level))}
        disabled={settings.partyMode === 'current'}
      />
      {settings.partyMode === 'current' ? (
        <p className="hint">現在の姿とLvで見ています。育成後に戻すときは「育成後」を選んでください。</p>
      ) : (
        <p className="hint">目標を超えた個体は、低いLvへ戻さず現在Lvのまま見ます。</p>
      )}
    </section>
  )
}

export function EvaluationSettingsPanel({ comparing = false }: { comparing?: boolean }) {
  const { settings, setRankRole, setRankMode, setTargetIngredient } = useEvaluation()

  return (
    <section className="evaluation-settings" aria-labelledby="evaluation-settings-title">
      <h3 id="evaluation-settings-title">評価の見方</h3>
      <div className="choice-set" role="radiogroup" aria-label="個体評価と並べ替え">
        {RANK_MODES.map((mode) => (
          <label className="choice" key={mode}>
            <input
              type="radio"
              name="rank-mode"
              checked={settings.rankMode === mode}
              onChange={() => setRankMode(mode)}
            />
            {RANK_MODE_LABELS[mode]}
          </label>
        ))}
      </div>
      <p>
        最終進化先の得意で評価します。完成は常に全5枠が満額です。
        実用は現在Lvが未入力またはLv.1〜69なら、Lv.70枠を80%、Lv.80枠を30%で計算します。
        Lv.70で第4枠、Lv.80で第5枠も満額になります。ほかの3枠は常に満額です。
        おてつだいボーナスは全役割で基礎点を{HELPING_BONUS_POINTS}点とし、枠の係数を掛けて1回だけ加算します。
      </p>
      <div className="choice-set" role="radiogroup" aria-label="得意が「オール」の場合の役割">
        <p className="choice-legend">得意が「オール」の場合の役割</p>
        <label className="choice">
          <input
            type="radio"
            name="rank-role"
            checked={settings.rankRole === 'auto'}
            onChange={() => setRankRole('auto')}
          />
          未指定
        </label>
        <label className="choice">
          <input
            type="radio"
            name="rank-role"
            checked={settings.rankRole === 'ingredient'}
            onChange={() => setRankRole('ingredient')}
          />
          {RANK_ROLE_LABELS.ingredient}
        </label>
        <label className="choice">
          <input
            type="radio"
            name="rank-role"
            checked={settings.rankRole === 'berry'}
            onChange={() => setRankRole('berry')}
          />
          {RANK_ROLE_LABELS.berry}
        </label>
        <label className="choice">
          <input
            type="radio"
            name="rank-role"
            checked={settings.rankRole === 'skill'}
            onChange={() => setRankRole('skill')}
          />
          {RANK_ROLE_LABELS.skill}
        </label>
      </div>

      <SearchSelect
        label="目的の食材"
        options={INGREDIENTS}
        value={settings.targetIngredient ?? ''}
        onChange={(name) => setTargetIngredient(name || null)}
      />
      <p className="hint">
        食材役は合計点だけでランクが決まります。食材構成は未解放を含む3枠の並びで採点します（{ingredientPoints}）。
        性格による食材確率の補正は上昇で+{INGREDIENT_NATURE_POINTS.up}点、下降で{INGREDIENT_NATURE_POINTS.down}点です。
        目的の食材は一致の確認に使い、点数やランクには影響しません。
        空欄なら初期・Lv.30・Lv.60の重みを1・1・2として、合計が最大の食材を仮選択します。同じなら早い枠を優先します。
        {comparing ? '比較では起点の仮選択を全員に適用します。起点を外した場合や食材が不明な場合は、ほかの候補を使います。' : ''}
      </p>
      <p className="hint">
        きのみ役のきのみの数Sは基礎点が{BERRY_FINDING_POINTS}点です。きのみ役は合計点だけでランクが決まります。
      </p>
      <p className="hint">
        スキル役のきのみの数Sはメインスキルに応じて0〜2点です。
        最大所持数アップは評価する姿の基準所持数ときのみの数Sの有無に応じて合計{SKILL_INVENTORY_LIMIT}点まで加算します。
      </p>
      <p className="hint">
        {RANK_TABLE_SOURCE_NOTE} 評価表の版は {RANK_TABLE_VERSION} です。
      </p>
    </section>
  )
}
