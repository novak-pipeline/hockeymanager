/**
 * Opens a finished package and fails when something private is in it or something the game needs is not.
 *
 *   node scripts/release/check-package.mjs [resourcesDir=release/win-unpacked/resources]
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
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
  'the office light': join(res, 'art/office/office_env.hdr'),
  'the arena crowd': join(res, 'art/arena/crowd_mask.png'),
  'the sounds': join(res, 'art/sfx/manifest.json'),
  'the portraits': join(res, 'art/faces/faces.json')
}
for (const [what, path] of Object.entries(need)) if (!existsSync(path)) problems.push(`missing: ${what} (${path})`)
const owner = files.filter((f) => /^out\/renderer\/assets\/(skater_clothes_d|goalie_clothes_d)/.test(f)).length
if (!owner) problems.push("missing: the owner's player models (build with src/render3d/assets/owner in place)")

// Every portrait the index promises must be there with its shirt mask, and nothing else may ride along.
const faceDir = join(res, 'art/faces')
if (existsSync(join(faceDir, 'faces.json'))) {
  const index = JSON.parse(readFileSync(join(faceDir, 'faces.json'), 'utf8')).faces ?? {}
  const promised = new Set(Object.entries(index).flatMap(([id, f]) => f.stages.flatMap((a) => [`faces/${id}.a${a}.webp`, `faces/${id}.a${a}.mask.png`])))
  const there = new Set(walk(faceDir))
  const gone = [...promised].filter((f) => !there.has(f))
  const extra = [...there].filter((f) => f !== 'faces.json' && !promised.has(f))
  if (!promised.size) problems.push('missing: the face index is empty')
  if (gone.length) problems.push(`missing: ${gone.length} portrait files, first ${gone[0]}`)
  if (extra.length) problems.push(`should not ship: ${extra.length} files the face index does not know, first ${extra[0]}`)
}

const mb = (d, list) => Math.round(list.reduce((n, f) => n + statSync(join(d, f)).size, 0) / 1e6)
console.log(`app ${mb(app, files)} MB in ${files.length} files, art ${existsSync(join(res, 'art')) ? mb(join(res, 'art'), walk(join(res, 'art'))) : 0} MB`)
if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
console.log('package ok')
