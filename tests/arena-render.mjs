// Optional software WebGL test using the project's esbuild and a temporary browser profile.
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const dir = mkdtempSync(join(tmpdir(), 'goldwake-graphics-'))
try {
  const browser = process.env.CHROME || (process.platform === 'darwin' ?
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'chromium')
  const page = join(dir, 'render.html')
  const html = readFileSync('public/fps/index.html', 'utf8')
  const locker = process.argv.includes('--locker')
  const catalog = process.argv.includes('--catalog')
  const menu = locker ? html.match(/<nav id="lockerNav"[\s\S]*?<\/nav>/)[0] :
    html.slice(html.indexOf('<label>Graphics<select'), html.indexOf('<label>Crosshair<select'))
  const entry = locker ? 'tests/arena-locker.ts' : catalog ? 'tests/arena-catalog.ts' : 'tests/arena-render.ts'
  await build({ entryPoints: [entry], bundle: true, outfile: join(dir, 'render.js') })
  writeFileSync(page, '<!doctype html><pre id="result"></pre>' + menu + '<script src="render.js"></script>')
  const dom = execFileSync(browser, ['--headless', '--no-first-run', '--disable-background-networking',
    '--disable-sync', '--disable-extensions', '--user-data-dir=' + join(dir, 'profile'),
    ...(locker ? ['--force-prefers-reduced-motion', '--virtual-time-budget=6000'] : []),
    '--use-angle=swiftshader', '--dump-dom', pathToFileURL(page).href],
    { encoding: 'utf8', timeout: catalog ? 240000 : 90000, stdio: ['ignore', 'pipe', 'pipe'] })
  const result = dom.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]
  if (result !== 'PASS') throw Error(result || 'Browser did not finish the renderer checks')
  console.log(locker ? 'PASS · galleries, search, resale, crate quantities, repeat openings and automatic batches' :
    catalog ? 'PASS · distinct crate and weapon renders, knife projection and thumbnail cleanup' :
    'PASS · smoke coverage, player visibility, finish isolation and reload guard')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
