// A clip of the Director camera, drawn frame by frame on a fixed clock (so a busy PC never drops one), with the
// reason for the shot in the corner. Silent. Needs ffmpeg on PATH.
//   R3D_PORT=5291 node scripts/dev/render3d-harness/director-reel.mjs out.mp4 --from=1100 --secs=80 [--seed=3] [--cuts=normal] [--fps=30] [--w=1280 --h=720] [--every=1]
// --every=30 keeps one frame in 30 (a fast look at a whole period).
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
const [out, ...rest] = process.argv.slice(2)
const flag = (k, d) => { const f = rest.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const fps = Number(flag('fps', 30)), W = Number(flag('w', 1280)), H = Number(flag('h', 720)), every = Number(flag('every', 1))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] })
const page = await b.newPage({ viewport: { width: W, height: H } })
await page.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5291}/?hud=0&w=${W}&h=${H}&seed=${flag('seed', 3)}&engine=agent&model=owner&kits=1&style=${flag('style', 'arenaLights')}&cam=${flag('cam', 'director')}&cuts=${flag('cuts', 'normal')}&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window && '__stream' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
await page.evaluate(({ from, W, H, fps }) => {
  const r = window.__r3d
  r.renderer.setAnimationLoop(null)
  r.adaptQuality = () => {}
  let now = performance.now()
  performance.now = () => now
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')
  const real = r.composer.render.bind(r.composer)
  const dur = window.__duration
  r.seekFraction(Math.max(0, from - 3) / dur); r.play()
  const step = (draw) => {
    const seg = window.__fullPlan.find((s) => r.clockPos >= s.fromAbsT && r.clockPos < s.toAbsT)
    if (seg && seg.speed > 5) { r.seekFraction((seg.toAbsT + 0.001) / dur); r.play() }
    r.composer.render = draw ? real : () => {}
    r.animLoop((now += 1000 / fps))
  }
  for (let i = 0; i < 3 * fps; i++) step(false)
  window.__next = (n, every) => {
    const jpgs = []
    for (let i = 0; i < n; i++) {
      for (let k = 1; k < every; k++) step(false)
      step(true)
      g.drawImage(r.renderer.domElement, 0, 0, W, H)
      const L = document.querySelectorAll('canvas')[1]
      if (L) g.drawImage(L, 0, 0, W, H)
      const d = r.directorNow()
      const s = r.director?.at(r.clockPos)
      const text = d ? `${d.cam}: ${d.why}` : s?.view.cam === 'push' ? s.why : r.goalSeq && r.goalSeq.phase !== 'hold' ? `goal: ${r.goalSeq.phase}` : 'home'
      const m = r.timeline.displayClockAt(r.clockPos), sc = r.timeline.scoreAt(r.clockPos)
      g.font = '600 14px Arial'; const label = `${text}   P${m.period} ${m.text}  ${sc.home}-${sc.away}`
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(10, H - 34, g.measureText(label).width + 16, 24)
      g.fillStyle = d ? '#ffd24a' : '#fff'; g.fillText(label, 18, H - 17)
      jpgs.push(c.toDataURL('image/jpeg', 0.93).slice(23))
    }
    return jpgs
  }
}, { from: Number(flag('from', 0)), W, H, fps })
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(flag('outfps', fps)), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19', '-preset', 'fast', out], { stdio: ['pipe', 'inherit', 'inherit'] })
const N = Math.round((Number(flag('secs', 60)) * fps) / every)
for (let i = 0; i < N; i += 15) {
  for (const j of await page.evaluate(([n, e]) => window.__next(n, e), [Math.min(15, N - i), every])) if (!ff.stdin.write(Buffer.from(j, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r))
}
ff.stdin.end()
await new Promise((r) => ff.on('close', r))
await b.close()
console.log('wrote', out)
