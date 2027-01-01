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
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.tar': 'application/x-tar',
  '.mjs': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
}

function safeFile(urlPath) {
  const relative = decodeURIComponent(urlPath).replace(/^\/+/, '')
  if (relative.split('/').some((part) => part.startsWith('.'))) return null
  const resolved = normalize(join(distDir, relative))
  if (!resolved.startsWith(distDir)) {
    return null
  }
  return resolved
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`)
  let pathname = url.pathname

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' })
    res.end()
    return
  }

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
  const existingFile = candidate && existsSync(candidate) && statSync(candidate).isFile()
  const filePath = existingFile ? candidate : join(distDir, '404.html')
  const status = existingFile || withinBase === '/' ? 200 : 404

  res.writeHead(status, {
    'Content-Type': mimeTypes[extname(filePath)] ?? 'application/octet-stream',
  })
  createReadStream(filePath).pipe(res)
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Pages preview: http://127.0.0.1:${port}${basePath}/`)
})
