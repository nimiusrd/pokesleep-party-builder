import { NavLink, Outlet } from 'react-router-dom'
import { NAV_ITEMS } from '../routes.ts'
import { OfflineStatus } from './OfflineStatus.tsx'

export function AppLayout() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>パーティビルダー</h1>
        <p className="lede">
          手持ちと編成をこの端末のブラウザ内だけで扱います。
        </p>
        <OfflineStatus />
      </header>

      <nav className="app-nav" aria-label="主要画面">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => (isActive ? 'nav-link is-active' : 'nav-link')}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      <main className="app-main">
        <Outlet />
      </main>
    </div>
  )
}
