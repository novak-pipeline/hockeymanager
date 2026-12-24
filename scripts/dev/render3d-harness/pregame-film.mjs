// The pregame show, filmed frame by frame on a fixed clock (silent), or stills of it at given seconds.
//   R3D_PORT=5208 node scripts/dev/render3d-harness/pregame-film.mjs <out.mp4 | outDir> [--seed=3] [--q=pregame=all&debut=1]
//     [--at=2,8,15 (stills)] [--from=0] [--secs=20] [--look=px,py,pz,lx,ly,lz,fov (own camera)] [--on=home:3,14,30,4 (stay with a man: slot, ft off, degrees round him, height)]
//     [--w=1920] [--perf=1 (frame cost at each still)] [--js=<run on the renderer R at the start>]
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const W = Number(opt('w', 1920)), H = Math.round((W * 9) / 16), fps = Number(opt('fps', 30))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: W, height: H } })
p.on('pageerror', (e) => { console.log('ERR', String(e.stack ?? e).slice(0, 900)); process.exitCode = 1; void b.close() }) // (at once: a broken page must not keep a render slot)
p.on('console', (m) => (m.type() === 'error' || /not loaded|Shader|pregame/.test(m.text())) && console.log(m.text().slice(0, 600)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5208}/?hud=0&w=${W}&h=${H}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&style=${opt('style', 'tvBroadcast')}&cam=broadcast&${opt('q', 'pregame=all')}`, { timeout: 180000 })
await p.waitForFunction(() => '__pregame' in window && window.__duration > 0, null, { timeout: 240000 })
await p.waitForTimeout(2500)
await p.evaluate(({ W, H, fps, look, on, js }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now(); const real = performance.now.bind(performance); window.__real = real; performance.now = () => now
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')
  if (js) new Function('R', js)(R)
  const cam = () => {
    if (look) { const [px, py, pz, lx, ly, lz, fov] = look.split(',').map(Number); R.setDebugCamera({ px, py, pz, lx, ly, lz, fov: fov || 35 }) }
    if (on) {
      const [who, d, az, h] = on.split(','), [team, k] = who.split(':')
      const m = k === 'g' ? (team === 'home' ? R.homeGoaliePose : R.awayGoaliePose) : (team === 'home' ? R.homePoses : R.awayPoses).filter((q) => q.rig.visible)[Number(k)]
      if (m) { const a = m.angle + (Number(az ?? 30) * Math.PI) / 180, x = m.worldX.pos, z = m.worldZ.pos; R.setDebugCamera({ px: x + Math.sin(a) * d, py: Number(h ?? 4.5), pz: z + Math.cos(a) * d, lx: x, ly: 2.8, lz: z, fov: 34 }) }
    }
  }
  window.__start = () => { window.__pregame(); R.ownerAtlasUp?.flush() }
  window.__run = (s) => { const draw = R.composer.render; R.composer.render = () => {}; const T0 = window.__t ?? 0; for (let t = T0; t < s - 1e-6; t += 1 / fps) { cam(); R.animLoop((now += 1000 / fps)) } window.__t = Math.max(T0, s); R.composer.render = draw }
  window.__next = (n, type = 'image/jpeg') => { const out = []; for (let i = 0; i < n; i++) { cam(); R.animLoop((now += 1000 / fps)); window.__t = (window.__t ?? 0) + 1 / fps; g.drawImage(R.renderer.domElement, 0, 0, W, H); out.push(c.toDataURL(type, 0.93).split(',')[1]) } return out }
  window.__perf = (n) => { const gl = R.renderer.getContext(), px = new Uint8Array(4), a = [], q = []; for (let i = 0; i < n; i++) { const t0 = real(); cam(); R.animLoop((now += 1000 / 60)); const t1 = real(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(real() - t0); q.push(t1 - t0) } window.__t += n / 60; a.sort((x, y) => x - y); q.sort((x, y) => x - y); return { frame: +a[n >> 1].toFixed(2), p90: +a[Math.floor(n * 0.9)].toFixed(2), max: +a[n - 1].toFixed(1), cpu: +q[n >> 1].toFixed(2) } }
}, { W, H, fps, look: opt('look', ''), on: opt('on', ''), js: opt('js', '') })
await p.evaluate(() => window.__start())
if (opt('at', '')) {
  mkdirSync(args[0], { recursive: true })
  for (const t of opt('at').split(',').map(Number)) {
    const [x] = await p.evaluate((t) => { window.__run(t); window.__next(1); return window.__next(1, 'image/png') }, t)
    writeFileSync(join(args[0], `${opt('name', 't')}${t}.png`), Buffer.from(x, 'base64'))
    console.log(t, await p.evaluate(() => ({ clock: +window.__r3d.clockPos.toFixed(2), ...window.__r3d.debugInfo() })), opt('perf', '') ? await p.evaluate(() => window.__perf(120)) : '')
  }
} else {
  await p.evaluate((t) => window.__run(t), Number(opt('from', 0)))
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'veryfast', args[0]], { stdio: ['pipe', 'inherit', 'inherit'] })
  for (let i = 0, N = Math.round(Number(opt('secs', 20)) * fps); i < N; i += 10) for (const x of await p.evaluate((n) => window.__next(n), Math.min(10, N - i))) if (!ff.stdin.write(Buffer.from(x, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r))
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log('wrote', args[0])
}
await b.close()
