// One man from close by through one moment: a strip of frames to go through one by one, and the same moment at real speed. Silent.
//   R3D_PORT=5202 node scripts/dev/render3d-harness/man-film.mjs <out folder> p9@4129.0 p37@4108.6 [--seed=3] [--secs=1.6] [--q=core=1] [--set='{"rest":[0,0.4]}' (numbers of CORE)] [--habits='{..}' (of HABITS)] [--every=3] [--side=0.9 (rad off his nose)] [--wide=8 (from the game's own camera instead, this many degrees of it)] [--pace=60|30|choppy|<a .json with the picture times measured in the game, ms>]
// Writes <man>-<time>.jpg (every n-th frame, left to right) and <man>-<time>.mp4 (60 a second). Needs ffmpeg.
import { realBody, stopOnStandIn } from './real-body.mjs'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const out = args[0], jobs = args.slice(1).filter((a) => a.includes('@') && !a.startsWith('--')).map((a) => { const [id, t] = a.split('@'); return { id, t: Number(t) } })
const S = 480, secs = Number(opt('secs', 1.6)), every = Number(opt('every', 3)), side = Number(opt('side', 0.9)), n = Math.round(secs * 60)
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: S, height: S } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.addInitScript(() => { performance.setResourceTimingBufferSize(5000); window.WebSocket = class extends EventTarget { close() {} send() {} } })
stopOnStandIn(p)
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5202}/?hud=0&w=${S}&h=${S}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&blur=0&${opt('q', 'core=1')}`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 120000 }); await realBody(p); await p.waitForTimeout(3000)
for (const [k, file, name] of [['set', 'motion/core', 'CORE'], ['habits', 'skaterHabits', 'HABITS']]) if (opt(k, '')) await p.evaluate(async ([x, file, name]) => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes(`${file}.ts`)); Object.assign((await import(u))[name], x) }, [JSON.parse(opt(k, '')), file, name])
await p.evaluate(({ S, wide, black, pace, ms }) => {
  // (choppy: uneven frame times, 16 to 90 ms, as stick-snap.mjs has them; a picture stays in the film for as long as it was up)
  let turn = 0
  const gapMs = () => { if (ms) return ms[turn++ % ms.length]; if (pace !== 'choppy') return 1000 / Number(pace); const h = Math.abs(Math.sin(++turn * 12.9898) * 43758.5453) % 1, g = Math.abs(Math.sin(turn * 78.233) * 12543.123) % 1; return h < 0.08 ? 60 + 30 * g : h < 0.3 ? 16.7 : 25 + 15 * g }
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), full = R.composer.render.bind(R.composer); R.composer.render = () => {}
  // (--black=1: him alone, a black shape on white)
  let Col; R.scene.traverse((o) => { if (o.isLight) Col = o.color.constructor })
  const real = (m) => {
    if (!black) return full()
    const T = R.renderer, Z = R.scene, keep = new Set(), back = [], bg = Z.background, fog = Z.fog, tm = T.toneMapping
    m.rig.root.traverse((o) => keep.add(o)); for (let q = m.rig.root.parent; q; q = q.parent) keep.add(q)
    Z.traverse((o) => { if ((o.isMesh || o.isPoints || o.isSprite || o.isLine) && !keep.has(o) && o.layers.mask) { back.push([o, o.layers.mask]); o.layers.mask = 0 } })
    Z.background = new Col(0xff00ff); Z.fog = null; T.toneMapping = 0; T.setRenderTarget(null); T.render(Z, R.camera)
    T.toneMapping = tm; Z.background = bg; Z.fog = fog; for (const [o, k] of back) o.layers.mask = k
  }
  let now = performance.now(); performance.now = () => now
  window.__man = {
    wide,
    start(t) { R.seekFraction(Math.max(0, t) / window.__duration); R.setSpeed(1); R.play() },
    step(id, draw, side) {
      const gap = gapMs(); R.animLoop((now += gap)); if (R.lensPass) R.lensPass.enabled = false /* (it was focused for the game's camera, not for ours) */; const m = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === id); if (!draw || !m) return null
      for (const o of [m.rig.mesh, m.rig.stick?.blade, m.rig.visorMesh]) if (o) o.visible = true // (the game leaves out men its own camera does not see: lessWork.ts)
      const C = R.camera, keep = [C.position.clone(), C.quaternion.clone(), C.fov], x = m.worldX.pos, z = m.worldZ.pos
      // (from the first side whose spot is on the ice)
      this.yaw ??= [side, -side, Math.PI - side, Math.PI + side].map((a) => m.angle + a).find((a) => Math.abs(x + 15 * Math.sin(a)) < 92 && Math.abs(z + 15 * Math.cos(a)) < 38) ?? m.angle + side
      if (this.wide) { C.lookAt(x, 2.6, z); C.fov = this.wide } else { C.position.set(x + 15 * Math.sin(this.yaw), 6.5, z + 15 * Math.cos(this.yaw)); C.lookAt(x, 2.9, z); C.fov = 30 } C.updateProjectionMatrix(); C.updateMatrixWorld(true)
      real(m); g.drawImage(R.renderer.domElement, 0, 0, S, S)
      if (black) { const I = g.getImageData(0, 0, S, S), D = I.data; for (let q = 0; q < D.length; q += 4) D[q] = D[q + 1] = D[q + 2] = Math.max(0, Math.min(255, (Math.min(D[q], D[q + 2]) - D[q + 1] - 90) * 2.2)); g.putImageData(I, 0, 0) }
      C.position.copy(keep[0]); C.quaternion.copy(keep[1]); C.fov = keep[2]; C.updateProjectionMatrix()
      return [c.toDataURL('image/jpeg', 0.9).split(',')[1], R.clockPos, gap]
    },
  }
}, { S, wide: Number(opt('wide', 0)), black: opt('black', '') === '1', pace: opt('pace', '60'), ms: opt('pace', '').endsWith('.json') ? JSON.parse(readFileSync(opt('pace', ''), 'utf8')).ms.slice(10) : null })
const cut = opt('cut', '') === '1' // (from the first frame after a seek to the time given: how a replay starts)
const ff = (a) => spawn('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: ['pipe', 'inherit', 'inherit'] })
for (const { id, t } of jobs) {
  const name = `${out}/${id}-${t}`, film = ff(['-f', 'image2pipe', '-framerate', '60', '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', `${name}.mp4`])
  const cols = 8, cells = Math.ceil(Math.ceil(n / every * (opt('pace', '').endsWith('.json') ? 1.9 : 1)) / 8) * 8, strip = ff(['-f', 'image2pipe', '-framerate', '1', '-c:v', 'mjpeg', '-i', '-', '-vf', `scale=300:300,tile=${cols}x${Math.ceil(cells / cols)}`, '-frames:v', '1', '-q:v', '3', `${name}.jpg`])
  await p.evaluate((t) => { window.__man.yaw = undefined; window.__man.start(t) }, cut ? t : t - secs / 2 - 2)
  if (!cut) await p.evaluate(({ id, till }) => { for (let i = 0; i < 400 && window.__r3d.clockPos < till; i++) window.__man.step(id, false, 0) }, { id, till: t - secs / 2 })
  for (let i = 0, ms = 0, put = 0; ms < secs * 1000; i++) {
    const r = await p.evaluate(([id, side]) => window.__man.step(id, true, side), [id, side]); if (!r) { ms += 1000 / 60; continue }
    const buf = Buffer.from(r[0], 'base64'); ms += r[2]; for (; put < Math.round(ms * 0.06); put++) film.stdin.write(buf); if (i % every === 0 && i / every < cells) strip.stdin.write(buf)
  }
  for (const f of [film, strip]) { f.stdin.end(); if (f.exitCode === null) await new Promise((d) => f.on('close', d)) }
  console.log(name)
}
await b.close()
