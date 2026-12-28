/**
 * THIRD-PARTY-NOTICES.txt, written from what is really installed: every production package in package-lock.json with its
 * own licence text, the fonts, Electron and Chromium, and the CC0 sounds. Fails if a package has no licence text or a
 * licence nobody has cleared, so a new dependency cannot slip into a release unread.
 *
 *   node scripts/release/notices.mjs [outFile=THIRD-PARTY-NOTICES.txt] [--modules=<node_modules dir>]
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const out = args.find((a) => !a.startsWith('--')) ?? join(root, 'THIRD-PARTY-NOTICES.txt')
const modules = args.find((a) => a.startsWith('--modules='))?.slice(10) ?? join(root, 'node_modules')

/** Licences that allow a closed commercial game, given their notice. Anything else stops the build until read. */
const CLEARED = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'Unlicense', 'BlueOak-1.0.0', 'Python-2.0'])

/** Packages that ship no licence file of their own: where the text comes from instead. */
const STANDARD_MIT = (who) => `The MIT License (MIT)\n\nCopyright (c) ${who}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`

const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages
const problems = []
const parts = []
const list = []
for (const [path, meta] of Object.entries(lock).sort(([a], [b]) => a.localeCompare(b))) {
  if (!path || meta.dev || meta.devOptional) continue
  const name = path.replace(/^.*node_modules\//, '')
  // Type declarations are erased by the compiler; nothing of them is in the game.
  if (name.startsWith('@types/') || name === '@webgpu/types') continue
  if (!CLEARED.has(meta.license)) problems.push(`${name}: licence "${meta.license ?? 'none stated'}" is not on the cleared list`)
  const dir = join(modules, path.replace(/^node_modules\//, ''))
  if (!existsSync(dir)) { if (!meta.optional) problems.push(`${name}: not installed`); continue }
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying|notice)/i.test(f))
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name
  let text = file ? readFileSync(join(dir, file), 'utf8').trim() : ''
  if (!text && meta.license === 'MIT') text = STANDARD_MIT((author ?? `the ${name} authors`).replace(/\s*<[^>]*>/, ''))
  if (!text) problems.push(`${name}: ${meta.license}, no licence text found`)
  list.push(`  ${name} ${meta.version} (${meta.license})`)
  parts.push(`${'='.repeat(78)}\n${name} ${meta.version}\nLicence: ${meta.license}\n${'='.repeat(78)}\n\n${text}\n`)
}
for (const [name, file] of [['Inter (font)', 'Inter-OFL.txt'], ['Barlow Condensed (font)', 'BarlowCondensed-OFL.txt']]) {
  list.push(`  ${name} (OFL-1.1)`)
  parts.push(`${'='.repeat(78)}\n${name}\nLicence: OFL-1.1\n${'='.repeat(78)}\n\n${readFileSync(join(root, 'src/renderer/assets/fonts', file), 'utf8').trim()}\n`)
}
// The made-up men's 3D heads (docs/FACES-AND-CRESTS.md): no package, so by hand. Its file holds an MIT notice too, taken over whole.
const gnm = 'GNM, Generative aNthropometric Model (Google)'
list.push(`  ${gnm} (Apache-2.0)`)
parts.push(`${'='.repeat(78)}\n${gnm}\nLicence: Apache-2.0\n${'='.repeat(78)}\n\nThe head shapes of made-up players were made with GNM and then changed for the game: fitted to our own invented\nportraits and carried over to the game's own head. GNM itself is not part of the game.\n\n${readFileSync(join(root, 'scripts/release/licences/GNM-LICENSE.txt'), 'utf8').trim()}\n`)
const sounds = JSON.parse(readFileSync(join(root, 'scripts/sfx/sources.json'), 'utf8')).freesound
if (problems.length) {
  console.error(`Not written:\n${problems.join('\n')}`)
  process.exit(1)
}
writeFileSync(out, `Dynasty Hockey Manager uses the work of others. Their notices follow.

Electron and Chromium: see LICENSE.electron.txt and LICENSES.chromium.html beside the game.

${list.join('\n')}

Models under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/), changed for the game:
  "Hockey Goalie Mask" by matýsek (@matyprokop09): https://sketchfab.com/3d-models/12fe01ffe0d4443b96292815bb79958a
  "Golden Trophy" by Incg5764: https://sketchfab.com/3d-models/79389eecca164e27a75d362fbbecfe3b
  "Antique Trophy Goblets" by Mad_Lobster_Workshop: https://sketchfab.com/3d-models/07b46238d3d34842af48ad817f38f341

Office furniture and materials dedicated to the public domain (CC0 1.0) by Poly Haven and ambientCG.

Sounds dedicated to the public domain (CC0 1.0) on freesound.org, with thanks to:
  ${[...new Set(sounds.map((s) => s.user))].sort((a, b) => a.localeCompare(b)).join(', ')}

${parts.join('\n')}`.replace(/\r\n/g, '\n'), 'utf8')
console.log(`${out}: ${list.length} entries`)
