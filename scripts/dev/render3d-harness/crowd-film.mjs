// The crowd through real moments of a game, from cameras that look at it: a quiet minute, a home goal, the visitors' goal, a hit
// at the glass (put there by hand, in front of the camera), the dark house before the game. Silent, drawn frame by frame at 30 fps.
//   R3D_PORT=5209 node scripts/dev/render3d-harness/crowd-film.mjs <out.mp4> [--seed=3] [--only=goal,hit] [--js=<run on the renderer R first>] [--h=1080]
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const H = Number(opt('h', 1080)), W = Math.round((H * 16) / 9), fps = 30
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: W, height: H } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5204}/?hud=0&w=${W}&h=${H}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&skater=new&teams=both`)
await p.waitForFunction(() => '__r3d' in window && '__stream' in window && window.__duration > 0, null, { timeout: 120000 })
await p.waitForTimeout(3000)
const shots = await p.evaluate(({ js, W, H, fps }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  if (js) new Function('R', js)(R)
  let now = performance.now(); performance.now = () => now
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d'), real = R.composer.render.bind(R.composer), C = R.camera, own = Object.getPrototypeOf(R).updateCamera
  const step = () => R.animLoop((now += 1000 / fps))
  window.__to = (t, cam) => {
    R.updateCamera = cam ? () => { C.position.set(...cam[0]); C.up.set(0, 1, 0); C.fov = cam[2]; C.lookAt(...cam[1]); C.updateProjectionMatrix(); C.updateMatrixWorld() } : own
    if (R.lensPass) { R.lensPass.enabled = false; R.focusLens = () => {} }
    R.arena.setCrowdPregame?.(null)
    R.composer.render = () => {}
    R.seekFraction(Math.max(0, t - 2) / window.__duration); R.setSpeed(1); R.play(); for (let i = 0; i < 400 && R.clockPos < t; i++) step()
    R.composer.render = real
  }
  window.__next = (n, pre) => {
    const out = []
    for (let i = 0; i < n; i++) {
      if (pre !== null) R.arena.setCrowdPregame?.({ dim: 0.94, phones: Math.min(0.4, (pre + i) / 150), rim: 0xffb81c, rimLevel: 0.6 })
      step(); g.drawImage(R.renderer.domElement, 0, 0, W, H); out.push(c.toDataURL('image/jpeg', 0.93).slice(23))
    }
    return out
  }
  // somebody on the stairs now, from beside him, low: do his feet meet the steps?
  window.__stairs = (secs, down) => {
    const T = R.crowdTime, at = (q, t) => ((t / 75 + q.seed * 7.7) % 1) * 75 * 2.1 * (0.85 + 0.3 * q.seed)
    const w = R.arena.impostors.people.filter((q) => q.pose === 100 && (Math.sin(q.ry) * q.x + Math.cos(q.ry) * q.z > 0) !== down ).map((q) => ({ q, s: at(q, T) })).filter((k) => k.s > 1.5 && at(k.q, T + secs) < 45 && at(k.q, T + secs) > k.s).sort((a, b) => a.s - b.s)[0]
    if (!w) return null
    const { q } = w, m = (w.s + at(q, T + secs)) / 2, fx = Math.sin(q.ry), fz = Math.cos(q.ry), x = q.x + fx * m, z = q.z + fz * m, y = q.y + (down ? -m : m) * (1.25 / 2.8), side = Math.sign(-x) || 1
    R.updateCamera = () => { C.position.set(x - (down ? -1 : 1) * fx * 9 + fz * 5 * side, y + 3.6, z - (down ? -1 : 1) * fz * 9 - fx * 5 * side); C.up.set(0, 1, 0); C.fov = 40; C.lookAt(x, y + 1.6, z); C.updateProjectionMatrix(); C.updateMatrixWorld() }
    return [x, y, z, w.s]
  }
  const abs = (e) => (e.playT !== undefined ? e.playT : (e.period - 1) * 1200 + e.t), s = window.__stream
  const goals = s.filter((e) => e.type === 'goal').map((e) => { window.__to(abs(e) + 0.5, null); return { t: abs(e), side: R.goalSide } })
  return { goals }
}, { js: opt('js', ''), W, H, fps })
console.log(JSON.stringify(shots).slice(0, 600))
const home = shots.goals.find((g) => g.side === 'home')?.t ?? 400, away = shots.goals.find((g) => g.side === 'away')?.t ?? 500
const CROWD = [[60, 8, 0], [60, 14, 60], 30], FACES = [[52, 6.2, 34], [58, 5.6, 47], 30], VISIT = [[-20, 12, -8], [-72, 14, 50], 34], STAND = [[30, 16, 10], [62, 17, 62], 20]
// name, from (s of the game), length (s), camera, what else
const list = [
  ['wide', 396, 4, null], ['idle', 398, 7, STAND], ['faces', 398, 5, FACES],
  ['nearrows', 398, 5, [[28, 5.4, -16], [50, 4.8, -43], 42]],
  ['goal', home - 3, 9, CROWD], ['goalfaces', home - 1.5, 7, FACES], ['goalwide', home - 1, 5, null],
  ['away', away - 2, 8, VISIT], ['hit', 402, 5, FACES, 'hit'], ['pregame', 398, 6, [[-20, 9, -20], [40, 24, 60], 46], 'pre'],
  ['stairs', 398, 5, STAND, 'up'], ['stairsdown', 405, 5, STAND, 'down'],
].filter(([n]) => !opt('only', '') || opt('only').split(',').includes(n))
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'fast', args[0]], { stdio: ['pipe', 'inherit', 'inherit'] })
for (const [name, t, secs, cam, what] of list) {
  await p.evaluate(([t, cam]) => window.__to(t, cam), [t, cam])
  if (what === 'up' || what === 'down') console.log('walker', JSON.stringify(await p.evaluate(([s, d]) => window.__stairs(s, d), [secs, what === 'down'])))
  const N = Math.round(secs * fps)
  for (let i = 0; i < N; i += 10) {
    if (what === 'hit' && i === 30) await p.evaluate(() => Object.assign(window.__r3d.crowdHit, { x: 57, z: 42.5, strength: 1 }))
    for (const x of await p.evaluate(([n, k]) => window.__next(n, k), [Math.min(10, N - i), what === 'pre' ? i : null])) if (!ff.stdin.write(Buffer.from(x, 'base64'))) await new Promise((s) => ff.stdin.once('drain', s))
  }
  console.log(name)
}
ff.stdin.end(); await new Promise((s) => ff.on('close', s)); await b.close(); console.log('wrote', args[0])
