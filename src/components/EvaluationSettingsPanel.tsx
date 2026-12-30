import { useEffect, useState } from 'react'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import {
  clampTargetLevel,
  MAX_TARGET_LEVEL,
  MIN_TARGET_LEVEL,
} from '../domain/evaluationSettings.ts'

export function EvaluationSettingsPanel() {
  const { settings, setMode, setTargetLevel } = useEvaluation()
  const [targetInput, setTargetInput] = useState(String(settings.targetLevel))

  useEffect(() => {
    setTargetInput(String(settings.targetLevel))
  }, [settings.targetLevel])

  function commitTargetLevel(raw: string) {
    const next = clampTargetLevel(Number(raw))
    setTargetInput(String(next))
    setTargetLevel(next)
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
    </section>
  )
}
