// The listening page: the game's moments, played by the game's own sound code into files, before and after.
//
//   npm run build:sfx -- --demo                     (scenes, render, page)
//   node scripts/sfx/listen.mjs [--scenes] [--only quiet,homeGoal] [--before 3db34c2e] [--before-set K:/sfx-lab/export-r2] [--out <dir>]
//
// Nothing is ever played: the sound code runs on an OfflineAudioContext in a hidden, muted window (listen.cjs).
import { spawnSync, execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..'), require = createRequire(import.meta.url)
const opt = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d)
const LAB = (process.env.SFX_LAB || 'K:/sfx-lab').replace(/\\/g, '/')
const work = join(root, '.cache/sfx-demo'), OUT = resolve(opt('--out', join(root, 'build/next-level/sounds')))
const only = opt('--only', 'all'), before = opt('--before', '3db34c2e')
const run = (cmd, argv, extra = {}) => {
  const r = spawnSync(cmd, argv, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, ...extra })
  process.stdout.write(`${r.stdout ?? ''}`)
  if (r.status !== 0) { console.error((r.stderr ?? '').slice(-3000)); process.exit(1) }
}
mkdirSync(work, { recursive: true })
const scenesFile = join(work, 'scenes.json')
if (process.argv.includes('--scenes') || !existsSync(scenesFile)) run(process.execPath, [require.resolve('vitest/vitest.mjs'), 'run', '--config', 'vitest.config.ts', 'src/renderer/lib/sfxDemo.harness.test.ts'], { env: { ...process.env, SFX_DEMO: '1' } })

const { scenes, pregame } = JSON.parse(readFileSync(scenesFile, 'utf8'))
const lights = pregame.find((p) => p.name === 'lights').from, end = pregame[pregame.length - 1].to
// the Cup's night: the parts and lengths render3d/cup gives a home win, cut to one lap and the picture
let at = 0
const cup = [['mob', 7.2], ['shake-mid', 5], ['shake-captains', 3.5], ['captain', 7], ['pass-1', 4], ['lap-1', 5], ['picture', 5]].map(([name, s]) => ({ name, from: at, to: (at += s) }))
const jobs = [
  ...scenes.map((s, i) => [s.id, `game(window.scenes.scenes[${i}])`]),
  ['pregame', `show(${end - lights}, ${lights}, { order: window.scenes.pregame })`],
  ['cupNight', `show(${at}, 0, ${JSON.stringify({ after: { parts: cup, homeWon: true, cup: 'won' } })})`],
  ['pack', 'pack()'], ['bed', 'bed(100)'],
]
const onlyNew = [
  ['lottery', `sounds(16, ${JSON.stringify([[0.3, 'drum_air', 0.8, 'fx'], [3, 'card_flip', 0.55, 'fx'], [3.5, 'card_flip', 0.55, 'fx'], [4, 'card_flip', 0.55, 'fx'], [4.9, 'card_flip', 0.55, 'fx'], [5.8, 'drum_air', 1, 'fx'], [10.3, 'ball_pop', 1, 'fx'], [11.8, 'reveal', 1, 'fx'], [11.8, 'crowd_cheer', 0.8, 'crowd']])})`],
  ['phone', `sounds(8, ${JSON.stringify([[0.2, 'phone_ring', 0.8, 'fx'], [2.8, 'phone_ring', 0.8, 'fx'], [6, 'phone_text', 0.8, 'fx']])})`],
  ['muted-master', 'muted(window.scenes.scenes[0], "master")'], ['muted-off', 'muted(window.scenes.scenes[0], "off")'],
]

async function bundle(name, lib, tree, extra) {
  const esbuild = require('esbuild')
  const src = (d) => join(tree, 'src', d), out = join(work, `${name}.js`)
  await esbuild.build({
    entryPoints: [join(here, 'listenPage.ts')], bundle: true, format: 'iife', outfile: out, logLevel: 'error', target: 'chrome120',
    alias: { '@lib': lib, '@extra': join(here, extra), '@domain': src('domain'), '@engine': src('engine'), '@data': src('data'), '@render2d': src('render2d') },
  })
  return out
}
function play(name, js, set, list) {
  const out = join(work, name)
  writeFileSync(join(work, 'jobs.json'), JSON.stringify(list))
  const env = { ...process.env, HOCKEY_MUTE: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  run(require('electron'), [join(here, 'listen.cjs'), js, set, scenesFile, out, only], { env })
}

const set = join(LAB, process.env.SFX_EXPORT || 'export-r3')
console.log('- now')
play('new', await bundle('new', join(root, 'src/renderer/lib'), root, 'listenNew.ts'), set, [...jobs, ...onlyNew])
if (before !== 'none') {
  console.log(`- before (${before})`)
  const tree = join(work, `tree-${before}`)
  if (!existsSync(tree)) {
    mkdirSync(tree, { recursive: true })
    const tar = join(work, 'tree.tar')
    execFileSync('git', ['archive', '-o', tar, before, 'src/renderer/lib', 'src/render2d', 'src/domain'], { cwd: root })
    execFileSync('tar', ['-xf', 'tree.tar', '-C', `tree-${before}`], { cwd: work })
    rmSync(tar)
  }
  play('old', await bundle('old', join(tree, 'src/renderer/lib'), tree, existsSync(join(tree, 'src/renderer/lib/crowdModel.ts')) ? 'listenNew.ts' : 'listenOld.ts'), opt('--before-set', join(LAB, before === 'ce3fb139' ? 'export' : 'export-r2')), jobs)
}
console.log('- page')
run(process.env.PYTHON || 'python', ['-I', join(here, 'listen.py'), work, OUT])
