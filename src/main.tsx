import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { routerBasename } from './lib/assetPaths.ts'
import './index.css'
import './components/individual.css'

const root = document.getElementById('root')

if (!root) {
  throw new Error('root 要素が見つかりません')
}

const app = createRoot(root)

async function start() {
  const demo = import.meta.env.DEV && /^\/demo(?:\/|$)/.test(window.location.pathname)
  const repository = demo ? await (await import('./demo.ts')).createDemoRepository() : undefined
  app.render(
    <StrictMode>
      <BrowserRouter basename={demo ? '/demo' : routerBasename()}>
        <App repository={repository} demo={demo} />
      </BrowserRouter>
    </StrictMode>,
  )
}

void start().catch(() => app.render(<p role="alert">画面を準備できませんでした。再読み込みしてください。</p>))
