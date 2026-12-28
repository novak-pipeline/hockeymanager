/**
 * Opens a finished package and fails when something private is in it or something the game needs is not.
 *
 *   node scripts/release/check-package.mjs [resourcesDir=release/win-unpacked/resources]
 */
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'

const res = process.argv[2] ?? 'release/win-unpacked/resources'
const app = join(res, 'app')
const walk = (d, base = '') => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name), `${base}${e.name}/`) : [`${base}${e.name}`])
const problems = []

const ALLOWED_TOP = new Set(['out', 'node_modules', 'assets', 'package.json', 'LICENSE', 'THIRD-PARTY-NOTICES.txt'])
for (const f of readdirSync(app)) if (!ALLOWED_TOP.has(f)) problems.push(`should not ship: ${f}`)
if (existsSync(join(app, 'assets'))) for (const f of readdirSync(join(app, 'assets'))) if (f !== 'scenes' && f !== 'music') problems.push(`should not ship: assets/${f}`)

const files = walk(app)
for (const f of files) {
  if (/\.(fbx|tga|psd|blend1?|exr|zip|xlsx|map|env)$/i.test(f) || /(^|\/)(\.env|\.mcp\.json|\.claude|database\.json)/.test(f)) problems.push(`should not ship: ${f}`)
}
const need = {
  'the licence notices': join(app, 'THIRD-PARTY-NOTICES.txt'),
  'the renderer': join(app, 'out/renderer/index.html'),
  'the updater library': join(app, 'node_modules/electron-updater/package.json'),
  'the menu backdrops': join(app, 'assets/scenes/fe-ice.png'),
  'the office': join(res, 'art/office/office.glb'),
  'the office by day': join(res, 'art/office/lm_day_SHELL.webp'),
  'the office in the evening': join(res, 'art/office/lm_evening_SHELL.webp'),
  'the office items': join(res, 'art/office/office_items.glb'),
  'the arena crowd': join(res, 'art/arena/crowd_mask.png'),
  'the sounds': join(res, 'art/sfx/manifest.json')
}
for (const [what, path] of Object.entries(need)) if (!existsSync(path)) problems.push(`missing: ${what} (${path})`)
const owner = files.filter((f) => /^out\/renderer\/assets\/(skater_clothes_d|goalie_clothes_d)/.test(f)).length
if (!owner) problems.push("missing: the owner's player models (build with src/render3d/assets/owner in place)")

const start = (f, n) => { const b = Buffer.alloc(n), h = openSync(join(res, f), 'r'); try { readSync(h, b, 0, n, 0) } finally { closeSync(h) } return b }
// Every portrait the index promises must be there with its shirt mask, and nothing else may ride along.
const faceDir = join(res, 'art/faces')
if (existsSync(join(faceDir, 'faces.json'))) {
  const index = JSON.parse(readFileSync(join(faceDir, 'faces.json'), 'utf8')).faces ?? {}
  const promised = new Set(Object.entries(index).flatMap(([id, f]) => f.stages.flatMap((a) => [`faces/${id}.a${a}.webp`, `faces/${id}.a${a}.mask.png`, `large/${id}.a${a}.webp`, `large/${id}.a${a}.mask.webp`])))
  const there = new Set(walk(faceDir))
  const gone = [...promised].filter((f) => !there.has(f))
  const heads = [...there].filter((f) => f.startsWith('heads/') && f.endsWith('.head') && f.slice(6, -5) in index)
  const extra = [...there].filter((f) => f !== 'faces.json' && !promised.has(f) && !heads.includes(f))
  const open = heads.filter((f) => start(`art/faces/${f}`, 5).toString('latin1') !== 'DHMS1')
  if (!promised.size) problems.push('missing: the face index is empty')
  if (gone.length) problems.push(`missing: ${gone.length} portrait files, first ${gone[0]}`)
  if (open.length) problems.push(`not sealed: ${open.length} heads, first ${open[0]}`)
  console.log(`${Object.keys(index).length} made-up men, ${heads.length} with a 3D head of their own`)
  if (extra.length) problems.push(`should not ship: ${extra.length} files the face index does not know, first ${extra[0]}`)
} else console.log('no portrait pack in this build: made-up men are drawn as before (docs/FACES-AND-CRESTS.md)')

// The bought skater's licence: in the game, but never as files a player can lift out. He ships as one sealed pack.
const PACK = 'art/skater/skater.pak'
for (const f of walk(res)) {
  const name = f.split('/').pop()
  if (/^(whole|cgt|new)_(skater|cloth|gear|face)/.test(name) || /godot.?rig/i.test(name) || /\.key$/.test(name) && f.startsWith('art/') || f.startsWith('art/skater/') && f !== PACK) problems.push(`the bought skater, loose: ${f}`)
  // (his mesh under any other name: whole.py's file opens with a length and this)
  else if (statSync(join(res, f)).size > 1e6 && /^\{"whole": ?\d/.test(start(f, 16).toString('latin1', 4))) problems.push(`the bought skater's mesh, loose: ${f}`)
}
if (!existsSync(join(res, PACK))) problems.push(`missing: the new skater (${PACK}; build with his files in src/render3d/assets/owner)`)
else if (start(PACK, 5).toString('latin1') !== 'DHMS1') problems.push(`not sealed: ${PACK}`)

const mb = (d, list) => Math.round(list.reduce((n, f) => n + statSync(join(d, f)).size, 0) / 1e6)
console.log(`app ${mb(app, files)} MB in ${files.length} files, art ${existsSync(join(res, 'art')) ? mb(join(res, 'art'), walk(join(res, 'art'))) : 0} MB`)
if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
console.log('package ok')
