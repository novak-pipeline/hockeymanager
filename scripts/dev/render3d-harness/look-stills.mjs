// Stills of the match picture at fixed moments, one browser for the lot (the look's before/after sheets). Silent.
//   R3D_PORT=5195 node scripts/dev/render3d-harness/look-stills.mjs <outDir> --at=125,400 [--cam=broadcast] [--style=arenaLights]
//     [--w=1920] [--seed=3] [--q=<extra harness query>] [--perf=1 (frame cost at each moment)] [--gl=<js run on the renderer R>]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [outDir, ...flags] = process.argv.slice(2)
const f = (k, d) => { const x = flags.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const w = Number(f('w', 1920)), h = Math.round((w * 9) / 16)
mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false,
  args: ['--mute-audio', `--window-size=${w + 20},${h + 100}`, '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
})
const page = await browser.newPage({ viewport: { width: w, height: h } })
page.on('pageerror', (e) => console.log('page error', String(e)))
page.on('console', (m) => { if (m.type() === 'error' || /shader|WebGL/i.test(m.text())) console.log('console', m.text().slice(0, 1500)) })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5195}/?hud=0&w=${w}&h=${h}&seed=${f('seed', 3)}&engine=agent&model=${f('model', 'owner')}&kits=1&cam=${f('cam', 'broadcast')}&style=${f('style', 'arenaLights')}&blur=1&${f('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
await page.evaluate((gl) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  R.adaptQuality = () => {}
  window.__clock = 1000
  window.__step = (k = 1) => { for (let i = 0; i < k; i++) { window.__clock += 1000 / 60; R.animLoop(window.__clock) } }
  if (gl) new Function('R', gl)(R)
}, f('gl', ''))
for (const t of f('at', '125').split(',').map(Number)) {
  const { b64, info, perf } = await page.evaluate(({ t, perf }) => {
    const R = window.__r3d
    R.seekFraction(Math.max(0, t - 2.5) / window.__duration); R.setSpeed(1); R.play(); window.__step(60)
    for (let i = 0; i < 1800 && R.clockPos < t - 1 / 60; i++) window.__step(1)
    const b64 = R.renderer.domElement.toDataURL('image/png').split(',')[1], info = R.debugInfo()
    let out = null
    if (perf) {
      // whole-frame cost, GPU included: a one-pixel read-back waits for the frame to be drawn
      const gl = R.renderer.getContext(), px = new Uint8Array(4), a = [], c = []
      for (let i = 0; i < 180; i++) {
        const t0 = performance.now(); window.__step(1); const t1 = performance.now()
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
        a.push(performance.now() - t0); c.push(t1 - t0)
      }
      a.sort((x, y) => x - y); c.sort((x, y) => x - y)
      out = { frameMs: +a[90].toFixed(2), p90: +a[162].toFixed(2), cpuMs: +c[90].toFixed(2) }
    }
    return { b64, info, perf: out }
  }, { t, perf: f('perf', '0') === '1' })
  writeFileSync(join(outDir, `t${t}.png`), Buffer.from(b64, 'base64'))
  console.log(t, JSON.stringify(info), perf ? JSON.stringify(perf) : '')
}
await browser.close()
