import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'

function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

describe('App navigation', () => {
  it('opens the roster screen from the root path', () => {
    renderApp('/')
    expect(screen.getByRole('heading', { name: '手持ち' })).toBeInTheDocument()
    expect(
      screen.getByText('手持ちと編成をこの端末のブラウザ内だけで扱います。'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/非公式/)).not.toBeInTheDocument()
    expect(screen.queryByText(/公式とは関係ありません/)).not.toBeInTheDocument()
  })

  it('moves between the five Japanese screens', async () => {
    const user = userEvent.setup()
    renderApp('/roster')

    await user.click(screen.getByRole('link', { name: '評価' }))
    expect(screen.getByRole('heading', { name: '評価' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '育成後' })).toBeChecked()

    await user.click(screen.getByRole('link', { name: '編成' }))
    expect(screen.getByRole('heading', { name: '編成' })).toBeInTheDocument()
    expect(await screen.findByText('保存された編成はまだありません。')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: '取り込み' }))
    expect(screen.getByRole('heading', { name: '取り込み' })).toBeInTheDocument()
    expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeInTheDocument()
    expect(screen.getByText(/個体詳細のスクリーンショット/)).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()

    await user.click(
      within(screen.getByRole('navigation', { name: '主要画面' })).getByRole('link', {
        name: 'バックアップ',
      }),
    )
    expect(screen.getByRole('heading', { name: 'バックアップ' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: '手持ち' }))
    expect(screen.getByRole('heading', { name: '手持ち' })).toBeInTheDocument()
  })
})
