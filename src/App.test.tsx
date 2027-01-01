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
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ポケスリパーティービルダー')
    expect(screen.getByRole('heading', { name: '手持ち' })).toBeInTheDocument()
    expect(
      screen.getByText('手持ちと編成をこの端末のブラウザ内だけで扱います。'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/非公式/)).not.toBeInTheDocument()
    expect(screen.queryByText(/公式とは関係ありません/)).not.toBeInTheDocument()
  })

  it('keeps import and manual entry together under the roster and only shows roster and party in the main navigation', async () => {
    const user = userEvent.setup()
    renderApp('/roster')

    await user.click(await screen.findByRole('button', { name: '評価設定' }))
    expect(screen.getByRole('radio', { name: '育成後' })).toBeChecked()

    await user.click(screen.getByRole('link', { name: '編成' }))
    expect(screen.getByRole('heading', { name: '編成' })).toBeInTheDocument()
    expect(await screen.findByText('保存された編成はまだありません。')).toBeInTheDocument()

    const nav = within(screen.getByRole('navigation', { name: '主要画面' }))
    expect(nav.getAllByRole('link')).toHaveLength(2)
    expect(nav.queryByRole('link', { name: 'バックアップ' })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: '評価' })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: '取り込み' })).not.toBeInTheDocument()
    await user.click(nav.getByRole('link', { name: '手持ち' }))
    await user.click(await screen.findByRole('button', { name: '個体を追加' }))
    expect(nav.getByRole('link', { name: '手持ち' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { name: '個体を追加' })).toBeInTheDocument()
    expect(screen.getByLabelText('ニックネーム')).toBeEnabled()
    expect(screen.getByLabelText('PNG / JPEG を選ぶ')).toBeInTheDocument()
    expect(screen.getByText(/個体詳細のスクリーンショット/)).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()

    const header = within(screen.getByRole('banner'))
    const backup = header.getByRole('link', { name: 'バックアップ' })
    expect(backup).not.toBeVisible()
    await user.click(header.getByTitle('保存状態・バックアップ'))
    expect(backup).toBeVisible()
    await user.click(backup)
    expect(backup).not.toBeVisible()
    expect(screen.getByRole('heading', { name: 'バックアップ' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: '手持ち' }))
    expect(screen.getByRole('heading', { name: '手持ち' })).toBeInTheDocument()
  })
})
