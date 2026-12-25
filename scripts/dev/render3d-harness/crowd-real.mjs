// The crowd's answer to what really happens in a game, nothing put there by hand: finds goals, penalties, fights and the hits that
// land nearest the glass in the game's own events, watches the stands there through each, and writes when what began.
//   R3D_PORT=5209 node scripts/dev/render3d-harness/crowd-real.mjs <out dir> [--seed=3] [--only=hit,fight,penalty,goal,replay] [--n=1] [--h=720] [--list]
// Per moment: a silent film <name>.mp4 at 30 fps and a line of the numbers (seconds from the event).
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const H = Number(opt('h', 720)), W = Math.round((H * 16) / 9), fps = 30, dir = args[0], only = opt('only', 'hit,fight,penalty,goal,replay').split(','), each = Number(opt('n', 1))
mkdirSync(dir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: W, height: H } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5204}/?hud=0&w=${W}&h=${H}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&skater=new&teams=both`)
await p.waitForFunction(() => '__r3d' in window && '__stream' in window && window.__duration > 0, null, { timeout: 120000 })
await p.waitForTimeout(2500)
const found = await p.evaluate(({ W, H, fps, js }) => {
  const R = window.__r3d; if (js) new Function('R', js)(R); R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now(); performance.now = () => now
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d'), real = R.composer.render.bind(R.composer), C = R.camera, own = Object.getPrototypeOf(R).updateCamera
  const step = () => R.animLoop((now += 1000 / fps))
  // (the stands beyond the spot: from over the ice, looking out over the glass at the rows by it)
  window.__watch = (t, at, lead, replay) => {
    const L = Math.hypot(at.x / 1.6, at.z) || 1, n = Math.abs(at.x) > 80 ? [Math.sign(at.x), at.z / 60] : [0, at.z >= 0 ? 1 : -1], out = Math.abs(at.x) > 80 ? 100 : 42.5
    const spot = n[0] ? [n[0] * out, at.z] : [at.x, n[1] * out]
    R.updateCamera = replay ? own : () => { C.position.set(spot[0] - n[0] * 34, 9, spot[1] - (n[0] ? 0 : n[1] * 34)); C.up.set(0, 1, 0); C.fov = 36; C.lookAt(spot[0] + n[0] * 8, 7.4, spot[1] + (n[0] ? 0 : n[1] * 8)); C.updateProjectionMatrix(); C.updateMatrixWorld() }
    if (R.lensPass && !replay) { R.lensPass.enabled = false; R.focusLens = () => {} }
    R.setReplay(null); R.composer.render = () => {}
    R.seekFraction(Math.max(0, t - lead - 2) / window.__duration); R.setSpeed(1); R.play(); for (let i = 0; i < 400 && R.clockPos < t - lead; i++) step()
    if (replay) { R.setReplay(t, {}); R.setSpeed(0.6) }
    R.composer.render = real
  }
  window.__next = (k, t) => {
    const out = [], log = []
    for (let i = 0; i < k; i++) {
      step(); g.drawImage(R.renderer.domElement, 0, 0, W, H); out.push(c.toDataURL('image/jpeg', 0.93).slice(23))
      const u = R.arena.impostors.uniforms
      log.push([R.clockPos - t, u.uGoal.value.x, u.uHitS.value.x, u.uHit.value.z, u.uCall.value.x, u.uGasp.value.x, u.uGasp.value.w, Math.max(u.uMood.value.x, u.uMood.value.y)])
    }
    return { out, log }
  }
  const abs = (e) => (e.playT !== undefined ? e.playT : (e.period - 1) * 1200 + e.t), s = window.__stream, ft = (q) => ({ x: q.x * 100, z: q.y * 42.5 })
  const of = (k) => s.filter((e) => e.type === k)
  const spot = (e) => ft(e.pos ?? e.spot ?? { x: 0.6, y: 1 })
  return {
    hit: R.hits.map((h) => ({ t: h.t, at: { x: h.x, z: h.z }, w: h.force + (h.knockdown || h.pinned ? 1 : 0) + (Math.abs(h.z) > 37 || Math.abs(h.x) > 94 ? 0.6 : 0) - (h.battle ? 1 : 0) })).filter((h) => h.at.z > 30).sort((a, b) => b.w - a.w).slice(0, 8),
    goal: of('goal').map((e) => ({ t: abs(e), at: { x: 60, z: 42 } })),
    penalty: of('penalty').map((e) => ({ t: abs(e), at: { x: 40, z: 42 } })),
    fight: of('fight').map((e) => ({ t: abs(e), at: { ...spot(e), z: 42 }, len: e.separateAt })),
    one: { hit: JSON.stringify(R.hits[0] ?? null), fight: JSON.stringify(of('fight')[0] ?? null)?.slice(0, 300) },
  }
}, { W, H, fps, js: opt('js', '') })
console.log(JSON.stringify({ hit: found.hit.map((h) => [+h.t.toFixed(1), Math.round(h.at.x), Math.round(h.at.z), +h.w.toFixed(1)]), goal: found.goal.map((g) => g.t), penalty: found.penalty.map((g) => g.t), fight: found.fight.map((g) => [g.t, g.len]) }), found.one)
if (!args.includes('--list')) for (const kind of only) for (const [i, m] of (found[kind === 'replay' ? 'goal' : kind] ?? []).slice(0, each).entries()) {
  const replay = kind === 'replay', lead = replay ? 4 : 1.5, secs = replay ? 14 : kind === 'fight' ? 14 : 8, N = secs * fps, log = []
  await p.evaluate(([t, at, l, r]) => window.__watch(t, at, l, r), [m.t, m.at, lead, replay])
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', `${dir}/${kind}${i || ''}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
  for (let k = 0; k < N; k += 10) {
    const r = await p.evaluate(([n, t]) => window.__next(n, t), [Math.min(10, N - k), m.t])
    log.push(...r.log)
    for (const x of r.out) if (!ff.stdin.write(Buffer.from(x, 'base64'))) await new Promise((s) => ff.stdin.once('drain', s))
  }
  ff.stdin.end(); await new Promise((s) => ff.on('close', s))
  const first = (f) => { const q = log.find(f); return q ? +q[0].toFixed(2) : null }
  console.log(kind, i, 'at', +m.t.toFixed(2), JSON.stringify({ tenseFrom: first((q) => q[7] > 0.2), goalFrom: first((q) => q[1] < 1), hitFrom: first((q) => q[3] > 0.4 && q[2] < 0.5), hitStrength: +Math.max(...log.map((q) => q[3])).toFixed(2), callFrom: first((q) => q[4] < 0.5), gaspFrom: first((q) => q[5] < 0.5), fightFrom: first((q) => q[6] > 0.3), fightTo: +([...log].reverse().find((q) => q[6] > 0.3)?.[0] ?? 0).toFixed(2), clockRan: +(log.at(-1)[0] - log[0][0]).toFixed(2) }))
}
await b.close()
