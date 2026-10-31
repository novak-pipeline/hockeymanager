// Build the arena art locally, fully headless: fetch the CC0 ambientCG textures, model + render
// the crowd impostor atlas in Blender (Cycles CPU, no live Blender), pack the texture set.
//
//   npm run build:arena                    (everything, skipping steps whose outputs exist)
//   npm run build:arena -- --from crowd    (re-render the crowd + repack)
//   npm run build:arena -- --only pack
//   npm run build:arena -- --force         (redo every step)
//   npm run build:arena -- --samples 96    (crowd shade-pass samples, default 48)
//
// The art never enters git. It lands in $ARENA_LAB (default K:/arena-lab); the game reads
// $ARENA_LAB/export at runtime (src/main/arenaArt.ts) and keeps the procedural arena when it is
// missing. Needs Blender 5.1+ ($BLENDER) and Python 3 with Pillow + numpy ($PYTHON, default
// `python`). Network: ambientcg.com only (public API, no account). See $ARENA_LAB/ASSETS.md.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const flag = (k) => args.includes(k)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)

const LAB = (process.env.ARENA_LAB || 'K:/arena-lab').replace(/\\/g, '/')
const PYTHON = process.env.PYTHON || 'python'
const blender = [
  process.env.BLENDER,
  'C:/Program Files/Blender Foundation/Blender 5.1/blender.exe',
  '/Applications/Blender.app/Contents/MacOS/Blender',
  '/usr/bin/blender',
].filter(Boolean).find((p) => existsSync(p))

const env = { ...process.env, ARENA_LAB: LAB }
const has = (...files) => files.every((f) => existsSync(join(LAB, f)))

/** name, outputs that let it be skipped, how to run it */
const STEPS = [
  { name: 'fetch', skipIf: ['gen/concrete.jpg', 'gen/metal.jpg'], run: () => py('fetch_assets.py') },
  {
    name: 'crowd', skipIf: ['gen/crowd_mask.png', 'gen/crowd_shade_raw.png', 'gen/crowd_trim.png', 'gen/crowd_layout.json'],
    run: () => bl('build_crowd.py', ['--samples', opt('--samples', '48'), '--px-per-ft', opt('--px-per-ft', '28')]),
  },
  { name: 'pack', skipIf: null, run: () => py('pack_atlas.py') },
]

function sh(cmd, argv) {
  console.log(`  $ ${[cmd, ...argv].join(' ')}`)
  const r = spawnSync(cmd, argv, { env, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`
  for (const line of out.split('\n')) {
    if (/^ok |fetched |built |Error|Traceback/.test(line.trim())) console.log(`    ${line.trim()}`)
  }
  if (r.status !== 0) {
    console.error(out.slice(-4000))
    throw new Error(`${cmd} exited ${r.status}`)
  }
  return out
}
// -I: isolated mode (no cwd / user site on sys.path) — the scripts read untrusted downloads
const py = (script) => sh(PYTHON, ['-I', join(here, script)])
function bl(script, extra) {
  if (!blender) throw new Error('Blender not found. Set BLENDER=/path/to/blender (5.1+).')
  // --factory-startup + --disable-autoexec: no user add-ons, no embedded scripts ever run
  return sh(blender, ['-b', '--factory-startup', '--disable-autoexec', '-P', join(here, script), '--', ...extra])
}

const names = STEPS.map((s) => s.name)
const from = opt('--from', null)
const only = opt('--only', null)
for (const n of [from, only]) if (n && !names.includes(n)) { console.error(`unknown step ${n}; steps: ${names.join(', ')}`); process.exit(2) }
const start = from ? names.indexOf(from) : 0

console.log(`Arena art build → ${LAB}`)
const t0 = Date.now()
try {
  for (const [i, s] of STEPS.entries()) {
    if (only ? s.name !== only : i < start) continue
    if (!flag('--force') && !only && !from && s.skipIf && has(...s.skipIf)) { console.log(`- ${s.name}: up to date`); continue }
    console.log(`- ${s.name}`)
    const ts = Date.now()
    s.run()
    console.log(`  (${((Date.now() - ts) / 1000).toFixed(0)} s)`)
  }
} catch (e) {
  console.error(`\nbuild:arena failed: ${e instanceof Error ? e.message : e}`)
  console.error('The game is unaffected: without the art it draws the procedural arena.')
  process.exit(1)
}
const exp = join(LAB, 'export')
if (existsSync(exp)) {
  const mb = readdirSync(exp).reduce((a, f) => a + statSync(join(exp, f)).size, 0) / 1e6
  console.log(`\nexport ${mb.toFixed(2)} MB${mb > 16 ? '  (OVER the 16 MB budget — lower --px-per-ft)' : ''}`)
}
console.log(`done in ${((Date.now() - t0) / 60000).toFixed(1)} min`)
