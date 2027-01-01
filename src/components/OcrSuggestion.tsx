import { Icon } from './Icon.tsx'

type Props = { label: string } & (
  | { value: string; onAccept: () => void }
  | { onUndo: () => void }
  | { tied: number; href: string; onCompare: () => void }
)

export function OcrSuggestion(props: Props) {
  if ('tied' in props) {
    return (
      <a className="ocr-suggestion" href={props.href} onClick={props.onCompare}
        aria-label={`${props.label}の同率1位の${props.tied}件を見る`}>
        <span>同率1位の{props.tied}件を見る</span>
        <Icon name="down" size={14} />
      </a>
    )
  }
  const undo = 'onUndo' in props
  return (
    <button type="button" className={undo ? 'ocr-suggestion is-undo' : 'ocr-suggestion'}
      aria-label={undo ? `${props.label}を元に戻す` : `${props.label}に第一候補「${props.value}」を使う`}
      onClick={undo ? props.onUndo : props.onAccept}>
      {undo ? <><Icon name="undo" size={15} />元に戻す</> : (
        <>
          <span>第一候補</span>
          <strong>{props.value}</strong>
          <span className="suggestion-action"><Icon name="apply" size={15} /><span>使う</span></span>
        </>
      )}
    </button>
  )
}
