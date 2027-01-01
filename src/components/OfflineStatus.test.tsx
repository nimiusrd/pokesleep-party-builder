import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { OfflineStatus } from './OfflineStatus.tsx'

describe('OfflineStatus', () => {
  it('keeps manual use available when offline support cannot be confirmed', async () => {
    render(
      <MemoryRouter>
        <OfflineStatus />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/手入力と保存は続けられます/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'バックアップ' })).toHaveAttribute('href', '/backup')
    expect(screen.getByText(/入力画像、読み取り結果、バックアップは含めません/)).toBeInTheDocument()
  })

  it('defers the browser prompt until the user opens the storage menu and chooses to install', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><OfflineStatus /></MemoryRouter>)
    const prompt = vi.fn().mockResolvedValue({ outcome: 'accepted' })
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt })
    fireEvent(window, event)
    expect(event.defaultPrevented).toBe(true)
    await user.click(screen.getByTitle('保存状態・バックアップ'))
    expect(prompt).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'ホーム画面に追加' }))
    expect(prompt).toHaveBeenCalledOnce()
    expect(screen.queryByText('ホーム画面に追加')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'バックアップ' })).toBeVisible()
  })
})
