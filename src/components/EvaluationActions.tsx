import { Icon } from './Icon.tsx'

type Props = {
  busy: boolean
  saving: boolean
  updating?: boolean
  canSave?: boolean
  onSave: () => void
  onNext: () => void
}

export function EvaluationActions({ busy, saving, updating, canSave = true, onSave, onNext }: Props) {
  return (
    <div className="evaluation-actions">
      <div className="button-row">
        <button type="button" className="secondary-button" disabled={busy || !canSave} onClick={onSave}>
          <Icon name={updating ? 'check' : 'add'} size={18} />
          {saving ? '保存しています…' : updating ? '変更を保存' : '手持ちに追加'}
        </button>
        <button type="button" className="primary-button" disabled={busy} onClick={onNext}>
          保存せず次へ<Icon name="next" size={18} />
        </button>
      </div>
      <p>博士に送る操作はゲーム内で行ってください。</p>
    </div>
  )
}
