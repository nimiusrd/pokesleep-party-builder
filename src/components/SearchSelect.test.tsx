import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SearchSelect } from './SearchSelect.tsx'

describe('SearchSelect', () => {
  it('filters kana and full-width letters, and only commits a clicked option', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<SearchSelect label="スキル" value="食材ゲットS" options={['食材ゲットS', 'スキルコピー', 'げんきエールS']} onChange={onChange} />)
    const input = screen.getByRole('combobox', { name: 'スキル' })
    await user.type(input, 'えーるｓ')
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await user.click(screen.getByRole('option', { name: 'げんきエールS' }))
    expect(onChange).toHaveBeenCalledExactlyOnceWith('げんきエールS')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveFocus()
  })

  it('keeps the original selection on Escape, deleting a query, and leaving an unmatched search', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<SearchSelect label="種族" value="ピカチュウ" options={['ピカチュウ', 'ピッピ']} onChange={onChange} />)
    const input = screen.getByRole('combobox')
    await user.type(input, 'ﾋﾟｯﾋﾟ{Escape}')
    expect(input).toHaveValue('ピカチュウ')
    await user.type(input, 'ぴ')
    await user.clear(input)
    await user.type(input, '候補外{Enter}')
    expect(screen.getByRole('status')).toHaveTextContent('一致する候補がありません')
    await user.tab()
    expect(input).toHaveValue('ピカチュウ')
    expect(onChange).not.toHaveBeenCalled()
    await user.click(input)
    await user.click(screen.getByRole('option', { name: '選択を解除' }))
    expect(onChange).toHaveBeenCalledExactlyOnceWith('')
  })

  it('moves the active option with arrow keys and ignores IME confirmation', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const submit = vi.fn()
    render(
      <form onSubmit={submit}>
        <SearchSelect label="種族" value="" options={['ライチュウ', 'ピカチュウ', 'ウパー']} onChange={onChange} />
      </form>,
    )
    const input = screen.getByRole('combobox')
    await user.type(input, 'ﾁｭｳ')
    expect(input).toHaveAttribute('aria-controls', screen.getByRole('listbox').id)
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(onChange).not.toHaveBeenCalled()
    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: 'ピカチュウ' }).id)
    await user.keyboard('{ArrowUp}{Enter}')
    expect(onChange).toHaveBeenCalledExactlyOnceWith('ライチュウ')
    expect(submit).not.toHaveBeenCalled()
  })
})
