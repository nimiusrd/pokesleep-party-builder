import { useLayoutEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { NAV_ITEMS } from '../routes.ts'
import { Icon } from './Icon.tsx'
import { OfflineStatus, StorageMenu } from './OfflineStatus.tsx'

const navIcons = {
  '/roster': 'roster',
  '/party': 'party',
} as const

export function useDeferAppUpdate(active: boolean) {
  const setDeferred = useOutletContext<(deferred: boolean) => void>()
  useLayoutEffect(() => {
    if (!active) return
    setDeferred(true)
    return () => setDeferred(false)
  }, [active, setDeferred])
}

export function AppLayout({ demo = false }: { demo?: boolean }) {
  const { pathname } = useLocation()
  const [deferUpdate, setDeferUpdate] = useState(false)
  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} width="38" height="38" alt="" />
          <span>ポケスリ<wbr />パーティービルダー</span>
        </h1>
        {demo ? (
          <StorageMenu summary={
            <span className="demo-notice">
              <strong>サンプル</strong>
              <span>再読み込みでリセット</span>
            </span>
          }>
            <p>サンプルの手持ちと編成だけを書き出し・復元できます。</p>
          </StorageMenu>
        ) : <OfflineStatus deferUpdate={deferUpdate} />}
      </header>

      <nav className="app-nav" aria-label="主要画面">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              isActive || (item.to === '/roster' && pathname === '/compare') ? 'nav-link is-active' : 'nav-link'}
          >
            <Icon name={navIcons[item.to]} />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <main className="app-main">
        <Outlet context={setDeferUpdate} />
      </main>
      <footer className="app-footer">
        <Icon name="lock" size={15} />
        {demo ? <p>サンプルでの変更は実際の手持ちや編成には反映されません。</p>
          : <p>手持ちと編成をこの端末のブラウザ内だけで扱います。</p>}
      </footer>
    </div>
  )
}
