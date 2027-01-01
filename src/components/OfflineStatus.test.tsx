import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as worker from '../pwa/register.ts'
import { OfflineStatus } from './OfflineStatus.tsx'

describe('OfflineStatus', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('offers Android installation only while the share handler is verified', async () => {
    const serviceWorker = document.createDocumentFragment()
    vi.stubGlobal('navigator', { userAgent: 'Android', serviceWorker, onLine: true })
    const register = vi.spyOn(worker, 'registerAppServiceWorker')
    const check = vi.spyOn(worker, 'canReceiveShare').mockResolvedValue(false)
    render(<MemoryRouter><OfflineStatus /></MemoryRouter>)
    const manifest = () => document.head.querySelector('link[rel="manifest"]')
    const install = () => screen.queryByText('ホーム画面に追加')
    expect(manifest()).toBeNull()
    await screen.findByText(/共有を使わないでください/)
    expect(install()).toBeNull()
    expect(manifest()).toBeNull()

    check.mockResolvedValue(true)
    fireEvent(serviceWorker, new Event('controllerchange'))
    await screen.findByText('共有の受け取りを確認しました。')
    expect(install()).toBeInTheDocument()
    expect(manifest()).toHaveAttribute('href', location.origin + '/manifest.webmanifest')

    check.mockResolvedValue(false)
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(manifest()).toBeNull())
    expect(install()).toBeNull()
    expect(register).toHaveBeenCalledTimes(2)
    check.mockResolvedValueOnce(false).mockResolvedValue(true)
    fireEvent(window, new Event('online'))
    await waitFor(() => expect(install()).toBeInTheDocument())
    expect(register).toHaveBeenCalledTimes(3)
  })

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
