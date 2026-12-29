import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'

const output = new URL('../dist/', import.meta.url)
// Use root-relative paths inside this directory with POSIX separators, even on Windows.
const relativeAssets = (await readdir(output, { recursive: true }))
  .filter((name) => /\.(html|js|css|svg|ico|png|webmanifest|json|txt)$/i.test(name) && name !== 'sw.js')
  .map((name) => name.replaceAll('\\', '/')).sort()
if (!relativeAssets.includes('index.html')) throw new Error('Build output is missing index.html')
const hash = createHash('sha256')
const files = {}
for (const asset of relativeAssets) {
  const content = await readFile(new URL(asset, output))
  hash.update(asset).update(content)
  files[asset] = content.length
}
const worker = await readFile(new URL('./offline-worker.js', import.meta.url), 'utf8')
const version = hash.update(worker).digest('hex').slice(0, 14)
const manifest = 'const version = ' + JSON.stringify(version) + ', sizes = ' + JSON.stringify(files) + '\n'
await writeFile(new URL('sw.js', output), manifest + worker)
