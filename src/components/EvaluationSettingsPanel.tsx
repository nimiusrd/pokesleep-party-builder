import { useEffect, useState } from 'react'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import {
  clampTargetLevel,
  MAX_TARGET_LEVEL,
  MIN_TARGET_LEVEL,
} from '../domain/evaluationSettings.ts'
import { INGREDIENTS } from '../ocr/dictionaries.ts'
import {
  RANK_EMPHASIS_LABELS,
  RANK_ROLE_LABELS,
  RANK_TABLE_SOURCE_NOTE,
  RANK_TABLE_VERSION,
} from '../domain/rankTable.ts'

export function EvaluationSettingsPanel({ comparing = false }: { comparing?: boolean }) {
  const { settings, setMode, setTargetLevel, setRankRole, setRankEmphasis, setTargetIngredient } =
    useEvaluation()
  const [targetInput, setTargetInput] = useState(String(settings.targetLevel))
  const [ingredientInput, setIngredientInput] = useState(settings.targetIngredient ?? '')

  useEffect(() => {
    setTargetInput(String(settings.targetLevel))
  }, [settings.targetLevel])

  useEffect(() => {
    setIngredientInput(settings.targetIngredient ?? '')
  }, [settings.targetIngredient])

  function commitTargetLevel(raw: string) {
    const next = clampTargetLevel(Number(raw))
    setTargetInput(String(next))
    setTargetLevel(next)
  }

  function commitTargetIngredient(raw: string) {
    const next = raw.trim()
    setIngredientInput(next)
    setTargetIngredient(next === '' ? null : next)
  }

  return (
    <section className="evaluation-settings" aria-labelledby="evaluation-settings-title">
      <h3 id="evaluation-settings-title">評価の見方</h3>
      <p>
        初期表示は育成後です。目標Lvは食材3枠が開くLv.60から変えられます。設定はこの端末に残します。
      </p>
      <div className="choice-set" role="radiogroup" aria-label="評価の時点">
        <label className="choice">
          <input
            type="radio"
            name="evaluation-mode"
            checked={settings.mode === 'trained'}
            onChange={() => setMode('trained')}
          />
          育成後
        </label>
        <label className="choice">
          <input
            type="radio"
            name="evaluation-mode"
            checked={settings.mode === 'current'}
            onChange={() => setMode('current')}
          />
          現在
        </label>
      </div>
      <label className="stack-label">
        目標Lv
        <input
          type="number"
          min={MIN_TARGET_LEVEL}
          max={MAX_TARGET_LEVEL}
          value={targetInput}
          onChange={(event) => setTargetInput(event.target.value)}
          onBlur={(event) => commitTargetLevel(event.target.value)}
          disabled={settings.mode === 'current'}
        />
      </label>
      {settings.mode === 'current' ? (
        <p className="hint">現在の姿とLvで見ています。育成後に戻すときは「育成後」を選んでください。</p>
      ) : (
        <p className="hint">目標を超えた個体は、低いLvへ戻さず現在Lvのまま見ます。</p>
      )}

      <div className="choice-set" role="radiogroup" aria-label="想定する役割">
        <p className="choice-legend">想定する役割</p>
        <label className="choice">
          <input
            type="radio"
            name="rank-role"
            checked={settings.rankRole === 'auto'}
            onChange={() => setRankRole('auto')}
          />
          得意に合わせる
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

      <div className="choice-set" role="radiogroup" aria-label="評価の重点">
        <p className="choice-legend">評価の重点（比較・並べ替えの基準）</p>
        <label className="choice">
          <input
            type="radio"
            name="rank-emphasis"
            checked={settings.rankEmphasis === 'role'}
            onChange={() => setRankEmphasis('role')}
          />
          {RANK_EMPHASIS_LABELS.role}
        </label>
        <label className="choice">
          <input
            type="radio"
            name="rank-emphasis"
            checked={settings.rankEmphasis === 'helpingBonus'}
            onChange={() => setRankEmphasis('helpingBonus')}
          />
          {RANK_EMPHASIS_LABELS.helpingBonus}
        </label>
      </div>

      <label className="stack-label">
        目的の食材
        <input
          list="rank-ingredient-options"
          value={ingredientInput}
          onChange={(event) => setIngredientInput(event.target.value)}
          onBlur={(event) => commitTargetIngredient(event.target.value)}
          autoComplete="off"
        />
      </label>
      <datalist id="rank-ingredient-options">
        {INGREDIENTS.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <p className="hint">
        空欄なら解放済みの一致点が最大の食材を仮選択します。同点なら早い枠を優先します。
        {comparing ? '比較では起点の仮選択を全員に適用します。起点を外した場合や食材が不明な場合は、ほかの候補を使います。' : ''}
      </p>
      <p className="hint">
        {RANK_TABLE_SOURCE_NOTE} 評価表の版は {RANK_TABLE_VERSION} です。
      </p>
    </section>
  )
}
