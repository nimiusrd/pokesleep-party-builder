import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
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
})
