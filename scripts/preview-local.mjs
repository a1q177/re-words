import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { extname, resolve, sep } from 'node:path'

const folder = fileURLToPath(new URL('../dist', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
}
const port = Number(process.env.CI_YE_PORT || 4173)
const host = '127.0.0.1'
const prefix = process.env.CI_YE_PREVIEW_PREFIX || '/'
const address = `http://${host}:${port}${prefix}`

const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, address).pathname)
    if (!pathname.startsWith(prefix)) { response.writeHead(404).end(); return }
    const filename = resolve(folder, pathname.slice(prefix.length) || 'index.html')
    if (!filename.startsWith(folder + sep)) { response.writeHead(404).end(); return }
    const contentType = types[extname(filename)]
    if (!contentType) { response.writeHead(404).end(); return }
    const body = await readFile(filename)
    response.writeHead(200, { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' })
    response.end(body)
  } catch {
    response.writeHead(404).end()
  }
})
server.on('error', (error) => {
  console.error(`Cannot open local preview: ${error.message}`)
  process.exitCode = 1
})
server.listen(port, host, () => {
  console.log(address)
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', address], { windowsHide: true })
  }
})
