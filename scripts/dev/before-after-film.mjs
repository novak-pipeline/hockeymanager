#!/usr/bin/env node
/**
 * before-after-film.mjs — one silent film of the same moments drawn by two versions: an old commit and this tree.
 *
 *   node scripts/dev/before-after-film.mjs --before b2161f61 --work D --out film.mp4 [--seed 3 --fixture 3 --team 0] [--mb 27]
 *        [--moments m.json] [--plan]  [--only rush,goal]
 *
 * One game is played here, saved, and drawn by both (the engine changed too: the same seed is another game). Moments are
 * found in it: a rush of 10 s, a goal to the next drop, a faceoff, a hit and its replay, a save, a close-up on the carrier.
 * `--plan` only prints them; `--moments` takes that file back, edited. D is kept: a second run films only what is missing.
 * Takes a render slot for one moment at a time and frees it in between. Ports 5225 / 5226; it stops only the servers it started.
 */
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] === undefined ? true : process.argv[i + 1] }
const here = resolve(import.meta.dirname, '..', '..')
const commit = arg('before', 'b2161f61')
const work = resolve(arg('work', join(here, 'build', 'before-after')))
const out = resolve(arg('out', join(work, 'before-after.mp4')))
// (vite leaves a node_modules with only its cache in a worktree: ask for vite itself)
const nm = realpathSync(existsSync(join(here, 'node_modules', 'vite')) ? join(here, 'node_modules') : join(here, '..', '..', '..', 'node_modules'))
// (two render slots, one per job: whichever is free)
const locks = ['render-lock', 'render-lock-2'].map((k) => resolve(nm, '..', 'build', k))
let lock = locks[0]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const game = join(work, 'game.json')
mkdirSync(work, { recursive: true })

// ── the old tree: a plain copy, with today's harness round it (the harness only: never the picture)
const old = join(work, `tree-${commit}`)
if (!existsSync(join(old, '.ready'))) {
  mkdirSync(old, { recursive: true })
  execFileSync('git', ['archive', '--format=tar', '-o', join(work, 'old.tar'), commit, 'src', 'scripts/dev', 'package.json', 'tsconfig.json', 'tsconfig.web.json', 'tsconfig.node.json'], { cwd: here })
  execFileSync('tar', ['-xf', 'old.tar', '-C', `tree-${commit}`], { cwd: work })
  rmSync(join(work, 'old.tar'))
  if (!existsSync(join(old, 'node_modules'))) symlinkSync(nm, join(old, 'node_modules'), 'junction')
  cpSync(join(here, 'src/render3d/assets/owner'), join(old, 'src/render3d/assets/owner'), { recursive: true, filter: (f) => !f.endsWith('_lab.glb') })
  writeFileSync(join(old, '.ready'), commit)
}
for (const f of ['src/renderer/dev/broadcastHarness.tsx', 'scripts/dev/vite.renderer-dev.config.mjs']) copyFileSync(join(here, f), join(old, f))

// ── servers
const kids = []
const serve = (dir, port) => {
  const p = spawn(process.execPath, [join(nm, 'vite/bin/vite.js'), '--config', 'scripts/dev/vite.renderer-dev.config.mjs', '--port', String(port), '--strictPort'], { cwd: dir, stdio: 'ignore', env: { ...process.env, DEV_FS_ALLOW: nm.replace(/\\/g, '/'), DEV_CACHE_DIR: join(work, `vite-${port}`) } })
  kids.push(p)
}
let mine = false
// (a turn is one moment: the slot is let go after each, nobody waits ten minutes for it)
const free = () => { if (mine) rmSync(lock, { recursive: true, force: true }); mine = false }
const done = () => { for (const k of kids) k.kill(); free() }
process.on('exit', done)
process.on('SIGINT', () => process.exit(1))
process.on('SIGTERM', () => process.exit(1))
const film = (port, jobs, dir) => new Promise((ok, no) => {
  const f = join(work, `jobs-${port}.json`)
  writeFileSync(f, JSON.stringify(jobs))
  spawn(process.execPath, [join(here, 'scripts/dev/broadcast-film.mjs'), dir, f], { cwd: here, stdio: 'inherit', env: { ...process.env, BC_PORT: String(port) } }).on('close', (c) => (c ? no(new Error(`film ${port}: ${c}`)) : ok()))
})
// (the servers first, then the slot: nobody waits behind a warm-up; only when there is something to film)
async function up() {
  if (kids.length) return
  serve(here, 5225)
  serve(old, 5226)
  // (a version that does not compile says so now, not after three minutes of waiting; a busy PC takes its time to answer)
  for (const port of [5225, 5226]) for (const f of ['dev/broadcastHarness.tsx', 'MatchViewer.tsx']) {
    let q = null
    for (const t0 = Date.now(); !q; ) {
      try { q = await fetch(`http://localhost:${port}/${f}`) } catch (e) { if (Date.now() - t0 > 120000) throw e; await sleep(1000) }
    }
    if (!q.ok) throw new Error(`${port} ${f}: ${(await q.text()).slice(0, 400)}`)
  }
}
async function open() {
  await up()
  while (!mine) {
    for (const k of locks) if (!mine) { try { mkdirSync(k); lock = k; mine = true } catch (e) { if (e.code !== 'EEXIST') throw e } }
    if (!mine) await sleep(300)
  }
  writeFileSync(join(lock, 'owner.txt'), `job 5 cameras, before-after film ${process.pid} ${new Date().toISOString()}\n`)
}
const base = { seed: Number(arg('seed', 3)), fixture: Number(arg('fixture', 3)), days: Number(arg('days', 60)), q: `&team=${arg('team', 0)}` }
if (!existsSync(game)) { await open(); await film(5225, [{ ...base, save: game }], work); free() }

// ── the moments
const { game: g } = JSON.parse(readFileSync(game, 'utf8'))
const at = (e) => e.playT ?? (e.period - 1) * 1200 + e.t
const ev = g.stream.map((e) => ({ ...e, at: at(e) })).sort((a, b) => a.at - b.at)
const of = (k) => ev.filter((e) => e.type === k)
const drops = of('faceoff'), whistles = of('whistle'), goals = of('goal'), pens = of('penalty'), fights = of('fight')
const live = (a, b) => !ev.some((e) => (e.type === 'whistle' || e.type === 'faceoff' || e.type === 'goal') && e.at > a && e.at < b)
const frames = of('frame')
function rush() {
  let best = null
  for (let i = 0; i < frames.length; i += 4) {
    const a = frames[i].at
    if (!live(a - 1, a + 10)) continue
    const f = frames.filter((_, k) => k >= i && frames[k].at <= a + 10)
    const xs = f.map((q) => q.puck.x)
    // end to end and at the net by the close, with a shot
    const go = Math.abs(xs.at(-1) - xs[0]), shot = ev.find((e) => e.type === 'shot' && e.at > a + 5.5 && e.at < a + 9)
    const back = xs.slice(1).reduce((s, x, k) => s + Math.max(0, -(x - xs[k]) * Math.sign(xs.at(-1) - xs[0])), 0)
    const v = go - back * 0.5 + (shot ? 0.4 : 0)
    if (!best || v > best.v) best = { v, at: a, shot }
  }
  return best
}
function moments() {
  const R = rush()
  const nextDrop = (t) => drops.find((d) => d.at > t)
  const goal = goals.map((q) => ({ q, d: nextDrop(q.at) })).filter((k) => k.d && k.q.at > 60 && !fights.some((f) => Math.abs(f.at - k.q.at) < 40))
    .sort((a, b) => (b.q.assists?.length ?? 0) - (a.q.assists?.length ?? 0) || a.q.at - b.q.at)[0]
  // (a hit whose replay comes: hard, a man down, the whistle soon after, time before the drop)
  const hit = of('hit').map((h) => ({ h, w: whistles.find((w) => w.at >= h.at) })).filter((k) => k.w && k.w.reason !== 'goal' && k.w.at - k.h.at < 14 && (k.h.force ?? 0) >= 0.7 && k.h.knockdown && (nextDrop(k.w.at)?.at ?? 0) - k.w.at > 9 && !fights.some((f) => f.at >= k.h.at && f.at < k.w.at + 20))
    .sort((a, b) => a.w.at - a.h.at - (b.w.at - b.h.at))[0]
  const save = of('save').map((s) => ({ s, shot: ev.filter((e) => e.type === 'shot' && e.at <= s.at).at(-1) })).filter((k) => k.shot && live(k.s.at - 5, k.s.at - 0.1)).sort((a, b) => b.shot.danger - a.shot.danger)[0]
  const draw = drops.find((d) => { const w = whistles.filter((q) => q.at < d.at).at(-1); return d.at > 60 && Math.abs(d.pos.x) > 0.4 && w && w.reason !== 'goal' && d.at - w.at > 9 && !pens.some((p) => Math.abs(p.at - w.at) < 3) })
  const carrier = frames.find((f) => f.at >= R.at + 2)
  const who = carrier?.puckCarrier ?? R.shot?.shooter ?? goal.q.scorer
  return [
    { name: 'rush', title: 'A rush', at: R.at, secs: 10 },
    { name: 'goal', title: 'A goal, start to finish', at: goal.q.at - 5, secs: 30 },
    { name: 'faceoff', title: 'A faceoff', at: draw.at - 5.5, secs: 8.5 },
    ...(hit ? [{ name: 'hit', title: 'A hit and its replay', at: hit.h.at - 2.5, secs: hit.w.at - hit.h.at + 2.5 + 1.6 + 7.5 }] : []),
    { name: 'save', title: 'A save', at: save.s.at - 4, secs: 6.5 },
    { name: 'close', title: 'Close up, the same man', at: R.at + 1, secs: 6, follow: who },
  ]
}
const file = arg('moments', null)
let M = file ? JSON.parse(readFileSync(file, 'utf8')) : moments()
console.log(JSON.stringify(M, null, 1))
if (arg('only', null)) M = M.filter((m) => arg('only').split(',').includes(m.name))
if (arg('plan', false)) process.exit(0)

// ── both sides
for (const [side, port] of [['after', 5225], ['before', 5226]]) {
  const dir = join(work, side)
  const jobs = M.filter((m) => !existsSync(join(dir, `${m.name}.log.json`))).map((m) => ({ ...base, ...m, game }))
  for (const j of jobs) { await open(); await film(port, [j], dir); free(); await sleep(2000) }
}
done()

// ── the film: each moment before, then now, full size, under the size limit (two passes)
const FONT = 'C\\:/Windows/Fonts/arialbd.ttf'
const [W, H] = [1600, 900]
const parts = M.flatMap((m) => [['before', 'BEFORE (last night)'], ['after', 'NOW']].map(([side, label]) => ({ f: join(work, side, `${m.name}.mp4`), t: `${m.title}   |   ${label}`, secs: m.secs, now: side === 'after' })))
const filter = parts.map((p, i) => `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,fps=30,setsar=1,drawbox=x=0:y=ih-34:w=iw:h=34:color=${p.now ? '0x1f6f43' : '0x444a55'}@1:t=fill,drawtext=fontfile='${FONT}':text='${p.t}':fontsize=22:fontcolor=white:x=20:y=h-28[v${i}]`).join(';') + `;${parts.map((_, i) => `[v${i}]`).join('')}concat=n=${parts.length}:v=1[v]`
const secs = parts.reduce((s, p) => s + p.secs, 0)
const kbps = Math.min(6000, Math.floor((Number(arg('mb', 27)) * 8 * 1024 * 1024) / 1000 / secs * 0.97))
const inputs = parts.flatMap((p) => ['-i', p.f])
for (const pass of [1, 2]) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', filter, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-b:v', `${kbps}k`, '-maxrate', `${kbps * 2}k`, '-bufsize', `${kbps * 4}k`, '-pass', String(pass), '-passlogfile', join(work, 'x264'), '-movflags', '+faststart', ...(pass === 1 ? ['-f', 'null', 'NUL'] : [out])], { stdio: 'inherit' })
console.log(out, `${secs.toFixed(0)} s`, `${(statSync(out).size / 1048576).toFixed(1)} MB`, `${kbps} kb/s`)
process.exit(0)
