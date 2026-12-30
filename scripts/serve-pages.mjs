import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'

const distDir = resolve('dist')
const basePath = '/pokesleep-party-builder'
const port = Number(process.env.PORT ?? 4173)

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.tar': 'application/x-tar',
  '.mjs': 'text/javascript; charset=utf-8',
}

function safeFile(urlPath) {
  const relative = decodeURIComponent(urlPath).replace(/^\/+/, '')
  const resolved = normalize(join(distDir, relative))
  if (!resolved.startsWith(distDir)) {
    return null
  }
  return resolved
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`)
  let pathname = url.pathname

  if (pathname === '/') {
    res.writeHead(302, { Location: `${basePath}/` })
    res.end()
    return
  }

  if (pathname !== basePath && !pathname.startsWith(`${basePath}/`)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Not found')
    return
  }

  const withinBase = pathname.slice(basePath.length) || '/'
  const candidate = withinBase === '/' ? join(distDir, 'index.html') : safeFile(withinBase)
  const filePath =
    candidate && existsSync(candidate) && statSync(candidate).isFile()
      ? candidate
      : join(distDir, '404.html')
  const status = filePath.endsWith('404.html') && withinBase !== '/' ? 404 : 200

  res.writeHead(status, {
    'Content-Type': mimeTypes[extname(filePath)] ?? 'application/octet-stream',
  })
  createReadStream(filePath).pipe(res)
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Pages preview: http://127.0.0.1:${port}${basePath}/`)
})
