// One man from close by through one moment: a strip of frames to go through one by one, and the same moment at real speed. Silent.
//   R3D_PORT=5202 node scripts/dev/render3d-harness/man-film.mjs <out folder> p9@4129.0 p37@4108.6 [--seed=3] [--secs=1.6] [--q=core=1] [--every=3] [--side=0.9 (rad off his nose)] [--wide=8 (from the game's own camera instead, this many degrees of it)]
// Writes <man>-<time>.jpg (every n-th frame, left to right) and <man>-<time>.mp4 (60 a second). Needs ffmpeg.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const out = args[0], jobs = args.slice(1).filter((a) => a.includes('@') && !a.startsWith('--')).map((a) => { const [id, t] = a.split('@'); return { id, t: Number(t) } })
const S = 480, secs = Number(opt('secs', 1.6)), every = Number(opt('every', 3)), side = Number(opt('side', 0.9)), n = Math.round(secs * 60)
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: S, height: S } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5202}/?hud=0&w=${S}&h=${S}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&blur=0&${opt('q', 'core=1')}`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 120000 }); await p.waitForTimeout(3000)
await p.evaluate(({ S, wide, black }) => {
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
      R.animLoop((now += 1000 / 60)); const m = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === id); if (!draw || !m) return null
      for (const o of [m.rig.mesh, m.rig.stick?.blade, m.rig.visorMesh]) if (o) o.visible = true // (the game leaves out men its own camera does not see: lessWork.ts)
      const C = R.camera, keep = [C.position.clone(), C.quaternion.clone(), C.fov], x = m.worldX.pos, z = m.worldZ.pos
      // (from the first side whose spot is on the ice)
      this.yaw ??= [side, -side, Math.PI - side, Math.PI + side].map((a) => m.angle + a).find((a) => Math.abs(x + 15 * Math.sin(a)) < 92 && Math.abs(z + 15 * Math.cos(a)) < 38) ?? m.angle + side
      if (this.wide) { C.lookAt(x, 2.6, z); C.fov = this.wide } else { C.position.set(x + 15 * Math.sin(this.yaw), 6.5, z + 15 * Math.cos(this.yaw)); C.lookAt(x, 2.9, z); C.fov = 30 } C.updateProjectionMatrix(); C.updateMatrixWorld(true)
      real(m); g.drawImage(R.renderer.domElement, 0, 0, S, S)
      if (black) { const I = g.getImageData(0, 0, S, S), D = I.data; for (let q = 0; q < D.length; q += 4) D[q] = D[q + 1] = D[q + 2] = Math.max(0, Math.min(255, (Math.min(D[q], D[q + 2]) - D[q + 1] - 90) * 2.2)); g.putImageData(I, 0, 0) }
      C.position.copy(keep[0]); C.quaternion.copy(keep[1]); C.fov = keep[2]; C.updateProjectionMatrix()
      return [c.toDataURL('image/jpeg', 0.9).split(',')[1], R.clockPos]
    },
  }
}, { S, wide: Number(opt('wide', 0)), black: opt('black', '') === '1' })
const cut = opt('cut', '') === '1' // (from the first frame after a seek to the time given: how a replay starts)
const ff = (a) => spawn('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: ['pipe', 'inherit', 'inherit'] })
for (const { id, t } of jobs) {
  const name = `${out}/${id}-${t}`, film = ff(['-f', 'image2pipe', '-framerate', '60', '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', `${name}.mp4`])
  const cols = 8, cells = Math.ceil(n / every), strip = ff(['-f', 'image2pipe', '-framerate', '1', '-c:v', 'mjpeg', '-i', '-', '-vf', `scale=300:300,tile=${cols}x${Math.ceil(cells / cols)}`, '-frames:v', '1', '-q:v', '3', `${name}.jpg`])
  await p.evaluate((t) => { window.__man.yaw = undefined; window.__man.start(t) }, cut ? t : t - secs / 2 - 2)
  if (!cut) await p.evaluate((id) => { for (let i = 0; i < 120; i++) window.__man.step(id, false, 0) }, id)
  for (let i = 0; i < n; i++) {
    const r = await p.evaluate(([id, side]) => window.__man.step(id, true, side), [id, side]); if (!r) continue
    const buf = Buffer.from(r[0], 'base64'); film.stdin.write(buf); if (i % every === 0) strip.stdin.write(buf)
  }
  for (const f of [film, strip]) { f.stdin.end(); await new Promise((d) => f.on('close', d)) }
  console.log(name)
}
await b.close()
