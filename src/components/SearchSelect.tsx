import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

type Props = {
  label: string
  ariaLabel?: string
  value: string
  options: readonly string[]
  getLabel?: (value: string) => string
  onChange: (value: string) => void
  disabled?: boolean
  numeric?: boolean
  emptyLabel?: string
  placeholder?: string
  wrapValue?: boolean
  clearable?: boolean
}

function searchKey(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s/g, '')
    .replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60))
}

function filterOptions(options: readonly string[], query: string, label: (value: string) => string) {
  if (!query) return options
  const matches: string[] = []
  for (const option of options) {
    const key = searchKey(label(option))
    if (key === query) matches.unshift(option)
    else if (key.includes(query)) matches.push(option)
  }
  return matches
}

export function SearchSelect({
  label, ariaLabel = label, value, options, getLabel, onChange, disabled, numeric, emptyLabel,
  placeholder, wrapValue, clearable = true,
}: Props) {
  const id = useId()
  const listId = id + '-list'
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  // 検索中は親の値を変更しない。未確定で閉じたら自動入力や保存済みの値に戻す。
  const [menu, setMenu] = useState<{ query: string | null; index: number } | null>(null)
  const open = !!menu && !disabled
  const query = searchKey(menu?.query ?? '')
  const choices = clearable && (emptyLabel || (value && !query)) ? ['', ...options] : options
  const optionText = (option: string) => option ? getLabel?.(option) ?? option : emptyLabel ?? '選択を解除'
  const matches = filterOptions(choices, query, optionText)
  const active = Math.min(menu?.index ?? -1, matches.length - 1)

  useLayoutEffect(() => {
    const control = input.current
    const popup = list.current
    if (!control || !popup) {
      if (control === document.activeElement) control?.select()
      return
    }
    const viewport = window.visualViewport
    const position = () => {
      const { top, bottom } = control.getBoundingClientRect()
      const offset = viewport?.offsetTop ?? 0
      const below = (viewport?.height ?? window.innerHeight) + offset - bottom
      popup.classList.toggle('opens-up', below < popup.offsetHeight + 5 && top - offset > below)
    }
    position()
    viewport?.addEventListener('resize', position)
    viewport?.addEventListener('scroll', position)
    return () => {
      viewport?.removeEventListener('resize', position)
      viewport?.removeEventListener('scroll', position)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!list.current) return
    if (active < 0) list.current.scrollTop = 0
    else list.current.children[active]?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active, query])

  function choose(option: string) {
    setMenu(null)
    onChange(option)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const last = matches.length - 1
      const index = event.key === 'ArrowDown'
        ? Math.min(last, active + 1)
        : active < 0 ? last : Math.max(0, active - 1)
      setMenu({ query: menu?.query ?? null, index })
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (!open) setMenu({ query: null, index: -1 })
      else if (matches[active] !== undefined) choose(matches[active])
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      setMenu(null)
    }
  }

  return (
    <div className="search-select">
      <label htmlFor={id}>{label}</label>
      <div className="search-control">
        <input
          id={id}
          ref={input}
          role="combobox"
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && active >= 0 ? listId + '-' + active : undefined}
          autoComplete="off"
          spellCheck={false}
          inputMode={numeric ? 'numeric' : 'text'}
          placeholder={emptyLabel ?? placeholder ?? (numeric ? '選択' : '検索して選択')}
          disabled={disabled}
          value={menu?.query ?? (value ? optionText(value) : '')}
          onFocus={(event) => event.currentTarget.select()}
          onClick={(event) => {
            if (menu?.query == null) event.currentTarget.select()
            if (!open) setMenu({ query: null, index: -1 })
          }}
          onChange={(event) => {
            const text = event.target.value
            if (!text && menu?.query == null && value && clearable && !(event.nativeEvent as InputEvent).isComposing) {
              choose('')
              return
            }
            setMenu({ query: text, index: searchKey(text) ? 0 : -1 })
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => setMenu(null)}
        />
        {wrapValue && value && menu?.query == null && (
          <span aria-hidden="true" className="search-value">{optionText(value)}</span>
        )}
        {open && (
          <div
            ref={list}
            id={listId}
            role="listbox"
            aria-label={ariaLabel + 'の候補'}
            className="search-options"
            onMouseDown={(event) => event.preventDefault()}
          >
            {matches.map((option, index) => (
              <div
                key={option}
                id={listId + '-' + index}
                role="option"
                aria-selected={option === value}
                className={index === active ? 'is-active' : undefined}
                onClick={() => choose(option)}
              >
                {optionText(option)}
              </div>
            ))}
            {!matches.length && <div role="status">一致する候補がありません</div>}
          </div>
        )}
      </div>
    </div>
  )
}
