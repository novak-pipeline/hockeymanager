// Build the match soundscape locally: fetch CC0 recordings, cut + level + encode them to
// Ogg/Opus, synthesise what has no CC0 recording, then check the result by measurement.
//
//   npm run build:sfx                   (everything; fetch skips files already downloaded)
//   npm run build:sfx -- --from process (re-cut + re-check from the downloads)
//   npm run build:sfx -- --only check
//   npm run build:sfx -- --demo         (also make the listening page, see listen.mjs)
//
// The audio never enters git. It lands in $SFX_LAB (default K:/sfx-lab): src/ (downloads),
// export/ (what the game reads at runtime through src/main/sfxArt.ts), ASSETS.md (the source
// list with licences, written BEFORE anything is downloaded). Without the export the game plays
// its procedural sounds (src/renderer/lib/sfx.ts).
//
// Needs Python 3 with numpy + PyAV (`av`, which bundles FFmpeg's libopus) — $PYTHON, default
// `python`. No npm dependency. Network: freesound.org public pages + preview CDN only.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, readdirSync, statSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const flag = (k) => args.includes(k)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)

const LAB = (process.env.SFX_LAB || 'K:/sfx-lab').replace(/\\/g, '/')
const PYTHON = process.env.PYTHON || 'python'
const env = { ...process.env, SFX_LAB: LAB }

const sources = JSON.parse(readFileSync(join(here, 'sources.json'), 'utf8')).freesound
const fetched = () => sources.every((s) => existsSync(join(LAB, 'src', `fs${s.id}.mp3`)) || (s.raw && existsSync(join(LAB, 'raw', `fs${s.id}.wav`))))

const STEPS = [
  { name: 'fetch', skip: () => fetched() && existsSync(join(LAB, 'ASSETS.md')), run: () => py('fetch.py') },
  { name: 'process', skip: () => false, run: () => py('process.py') },
  { name: 'check', skip: () => false, run: () => { py('check.py'); chromiumDecode() } },
]
if (flag('--demo') || opt('--only', null) === 'demo') STEPS.push({ name: 'demo', skip: () => false, run: () => demo() })

function sh(cmd, argv, opts = {}) {
  console.log(`  $ ${[cmd, ...argv].join(' ')}`)
  const r = spawnSync(cmd, argv, { env, ...opts, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`
  for (const line of out.split('\n')) {
    if (/^(ok |fetched |built |skip |wrote |Error|Traceback)/.test(line.trim())) console.log(`    ${line.trim()}`)
  }
  if (r.status !== 0) {
    console.error(out.slice(-4000))
    throw new Error(`${cmd} exited ${r.status}`)
  }
  return out
}
// -I: isolated mode (no cwd / user site on sys.path) — the scripts read untrusted downloads
const py = (script, extra = []) => sh(PYTHON, ['-I', join(here, script), ...extra])

/** Decode the export in Electron's own Chromium (hidden, offscreen): the engine the game plays it with. */
function chromiumDecode() {
  let bin = null
  try { bin = createRequire(import.meta.url)('electron') } catch { /* no electron: skip */ }
  if (typeof bin !== 'string' || !existsSync(bin)) { console.log('  (electron not installed: Chromium decode check skipped)'); return }
  const eenv = { ...env }
  delete eenv.ELECTRON_RUN_AS_NODE
  sh(bin, [join(here, 'electron-decode.cjs')], { env: eenv })
}

/** The listening page: the game's moments, played by the game's own code into files (listen.mjs). */
function demo() {
  const r = spawnSync(process.execPath, [join(here, 'listen.mjs')], { env, stdio: 'inherit' })
  if (r.status !== 0) throw new Error('the listening page was not made')
}

const names = STEPS.map((s) => s.name)
const from = opt('--from', null)
const only = opt('--only', null)
for (const n of [from, only]) if (n && !names.includes(n)) { console.error(`unknown step ${n}; steps: ${names.join(', ')}`); process.exit(2) }
const start = from ? names.indexOf(from) : 0

console.log(`Match SFX build → ${LAB}`)
const t0 = Date.now()
try {
  for (const [i, s] of STEPS.entries()) {
    if (only ? s.name !== only : i < start) continue
    if (!flag('--force') && !only && !from && s.skip()) { console.log(`- ${s.name}: up to date`); continue }
    console.log(`- ${s.name}`)
    const ts = Date.now()
    s.run()
    console.log(`  (${((Date.now() - ts) / 1000).toFixed(0)} s)`)
  }
} catch (e) {
  console.error(`\nbuild:sfx failed: ${e instanceof Error ? e.message : e}`)
  console.error('The game is unaffected: without the export it plays its procedural sounds.')
  process.exit(1)
}
const exp = join(LAB, process.env.SFX_EXPORT || 'export-r3')
if (existsSync(exp)) {
  const files = readdirSync(exp)
  const mb = files.reduce((a, f) => a + statSync(join(exp, f)).size, 0) / 1e6
  console.log(`\nexport ${files.filter((f) => f.endsWith('.ogg')).length} files, ${mb.toFixed(2)} MB`)
}
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
