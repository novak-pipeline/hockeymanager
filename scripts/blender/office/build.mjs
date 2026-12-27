// Build The Office art locally, fully headless: fetch the CC0 Poly Haven assets, draw the 2D art,
// build the room in Blender, Cycles-bake the lightmaps + per-slot light probes, export a WebP GLB.
//
//   npm run build:office                       (everything, skipping steps whose outputs exist)
//   npm run build:office -- --from build       (rebuild + rebake only)
//   npm run build:office -- --only bake --samples 512
//   npm run build:office -- --force            (redo every step)
//
// The art never enters git (CC0 props + the bake are ~40 MB). It lands in $OFFICE_LAB
// (default K:/office-lab): the room, baked by day and in the evening, in export-r5/, the item library in export/.
// The game reads both at runtime and falls back to the normal UI when the room is missing. Needs Blender 5.1+ ($BLENDER) and Python 3 with Pillow + numpy
// ($PYTHON, default `python`). Network: api.polyhaven.com only (public API, no account).
import { spawnSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const flag = (k) => args.includes(k)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)

const LAB = (process.env.OFFICE_LAB || 'K:/office-lab').replace(/\\/g, '/')
const PYTHON = process.env.PYTHON || 'python'
const blender = [
  process.env.BLENDER,
  'C:/Program Files/Blender Foundation/Blender 5.1/blender.exe',
  '/Applications/Blender.app/Contents/MacOS/Blender',
  '/usr/bin/blender',
].filter(Boolean).find((p) => existsSync(p))

const env = { ...process.env, OFFICE_LAB: LAB }
const has = (...files) => files.every((f) => existsSync(join(LAB, f)))

/** name, outputs that let it be skipped, how to run it */
const STEPS = [
  { name: 'fetch', skipIf: null, run: () => py('fetch_polyhaven.py') },
  { name: 'ice', skipIf: ['gen/ice.png'], run: () => py('ice_texture.py') },
  { name: 'arena', skipIf: ['gen/arena_matte.png', 'gen/arena_matte.json'], run: () => bl(null, 'build_arena.py', ['--samples', opt('--arena-samples', '256')]) },
  { name: 'soften', skipIf: ['gen/arena_matte_soft.jpg'], run: () => py('soften_matte.py') },
  { name: 'textures', skipIf: null, run: () => py('make_textures.py') },
  { name: 'build', skipIf: null, run: () => bl(null, 'build_office.py', []) },
  // the item library (trophies, pucks, the puck case, docs/OFFICE-10X-PLAN.md P2): no bake, seconds
  { name: 'items', skipIf: null, run: () => bl(null, 'build_items.py', []) },
  {
    name: 'bake', skipIf: null,
    run: () => bl(join(LAB, 'office.blend'), 'bake_export.py', [
      '--samples', opt('--samples', '1024'), '--res-scale', opt('--res-scale', '1.0'),
      '--webp-quality', opt('--webp-quality', '90'), '--probe-samples', opt('--probe-samples', '192'),
    ]),
  },
  // small copies of the pictures for a door opened early; after every export (they carry the .glb's size)
  { name: 'first', skipIf: null, run: () => py('first_look.py', [join(LAB, 'export-r5'), join(LAB, 'export')]) },
  // re-export the GLB from office_baked.blend without re-baking (the bake step already exports)
  { name: 'export', manual: true, skipIf: null, run: () => bl(join(LAB, 'office_baked.blend'), 'export_glb.py', ['--webp-quality', opt('--webp-quality', '90')]) },
]

function sh(cmd, argv) {
  console.log(`  $ ${[cmd, ...argv].join(' ')}`)
  const r = spawnSync(cmd, argv, { env, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`
  for (const line of out.split('\n')) {
    if (/ ok|OK|baked |probes:|exported|built |Error|Traceback|scale /.test(line)) console.log(`    ${line.trim()}`)
  }
  if (r.status !== 0) {
    console.error(out.slice(-4000))
    throw new Error(`${cmd} exited ${r.status}`)
  }
  return out
}
const py = (script, argv = []) => sh(PYTHON, ['-I', join(here, script), ...argv])
function bl(blend, script, extra) {
  if (!blender) throw new Error('Blender not found. Set BLENDER=/path/to/blender (5.1+).')
  const pre = blend ? ['-b', blend] : ['-b', '--factory-startup']
  return sh(blender, [...pre, '-P', join(here, script), '--', ...extra])
}

const names = STEPS.map((s) => s.name)
const from = opt('--from', null)
const only = opt('--only', null)
for (const n of [from, only]) if (n && !names.includes(n)) { console.error(`unknown step ${n}; steps: ${names.join(', ')}`); process.exit(2) }
const start = from ? names.indexOf(from) : 0

console.log(`The Office build → ${LAB}`)
const t0 = Date.now()
try {
  for (const [i, s] of STEPS.entries()) {
    if (only ? s.name !== only : i < start) continue
    if (s.manual && only !== s.name && from !== s.name) continue
    if (!flag('--force') && !only && s.skipIf && has(...s.skipIf)) { console.log(`- ${s.name}: up to date`); continue }
    console.log(`- ${s.name}`)
    const ts = Date.now()
    s.run()
    console.log(`  (${((Date.now() - ts) / 1000).toFixed(0)} s)`)
  }
} catch (e) {
  console.error(`\nbuild:office failed: ${e instanceof Error ? e.message : e}`)
  process.exit(1)
}
const glb = join(LAB, 'export-r5/office.glb')
if (existsSync(glb)) {
  const mb = statSync(glb).size / 1e6
  console.log(`\noffice.glb ${mb.toFixed(1)} MB${mb > 40 ? '  (OVER the 40 MB budget — lower --webp-quality or --res-scale)' : ''}`)
}
console.log(`done in ${((Date.now() - t0) / 60000).toFixed(1)} min`)
