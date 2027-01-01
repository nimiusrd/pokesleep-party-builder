import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InstallAppButton } from './InstallAppButton.tsx'

describe('InstallAppButton', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    { userAgent: 'iPhone', maxTouchPoints: 5 },
    { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) CriOS/120.0 Mobile', maxTouchPoints: 5 },
    { userAgent: 'Macintosh', maxTouchPoints: 5 },
  ])('explains browser support and data transfer on $userAgent with touch', async (device) => {
    const user = userEvent.setup()
    vi.stubGlobal('navigator', device)
    render(<InstallAppButton />)
    const button = screen.getByRole('button', { name: 'ホーム画面に追加' })
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/16\.4以降.*Chrome.*Edge.*Firefox/)).toBeVisible()
    expect(screen.getByText(/16\.3以前.*Safari/)).toBeVisible()
    expect(screen.getByText(/ブラウザの「共有」→「ホーム画面に追加」/)).toBeVisible()
    expect(screen.getByText(/元のブラウザ.*バックアップ.*復元/)).toBeVisible()
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/バックアップ/)).not.toBeInTheDocument()
  })

  it('uses a dismissed prompt only once and accepts a fresh prompt later', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('navigator', { userAgent: 'Android' })
    render(<InstallAppButton />)
    const button = screen.getByRole('button')
    const prompt = vi.fn()
    fireEvent(window, Object.assign(new Event('beforeinstallprompt'), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    }))
    await user.click(button)
    expect(button).toBeEnabled()
    await user.click(button)
    expect(prompt).toHaveBeenCalledOnce()
    expect(screen.getByText(/Chromeのメニュー/)).toBeVisible()

    const retry = vi.fn().mockResolvedValue({ outcome: 'accepted' })
    fireEvent(window, Object.assign(new Event('beforeinstallprompt'), { prompt: retry }))
    expect(screen.queryByText(/Chromeのメニュー/)).not.toBeInTheDocument()
    await user.click(button)
    expect(retry).toHaveBeenCalledOnce()
    expect(button).not.toBeInTheDocument()
  })

  it('shows manual steps if the browser cannot open the install dialog', async () => {
    const user = userEvent.setup()
    render(<InstallAppButton />)
    const prompt = vi.fn().mockRejectedValue(new Error('Unavailable'))
    fireEvent(window, Object.assign(new Event('beforeinstallprompt'), { prompt }))
    await user.click(screen.getByRole('button'))
    expect(screen.getByText(/ChromeやEdge/)).toBeVisible()
  })

  it('hides the button after installation through the browser menu', () => {
    render(<InstallAppButton />)
    fireEvent(window, new Event('appinstalled'))
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('hides the button when launched in standalone mode', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(display-mode: standalone)' }))
    render(<InstallAppButton />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('recognizes a launch from the iOS home screen', () => {
    vi.stubGlobal('navigator', { standalone: true })
    render(<InstallAppButton />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
