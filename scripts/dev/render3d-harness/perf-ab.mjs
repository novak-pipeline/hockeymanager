// Frame cost of several versions of the picture, fair on a busy PC: every version is open at once and they take turns playing the
// same second, so whatever else the machine is doing lands on all of them. Silent.
//   R3D_PORT=5194 node scripts/dev/render3d-harness/perf-ab.mjs "before:spray=0&soft3=0" "now:" "q1:quality=1" [--at=134] [--rounds=8] [--dpr=2] [--cam=broadcast] [--style=arenaLights]
// A version with port=NNNN in it is taken from that server: two commits side by side, each served from its own folder.
// Prints per version: whole frame (GPU waited for), the CPU part, and the wait for the GPU after it (ms, medians of the rounds).
import { chromium } from 'playwright-core'
const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith('--')), sets = args.filter((a) => !a.startsWith('--')).map((a) => [a.slice(0, a.indexOf(':')), a.slice(a.indexOf(':') + 1)])
const f = (k, d) => { const x = flags.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const w = Number(f('w', 1920)), h = Math.round((w * 9) / 16)
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false,
  args: ['--mute-audio', `--window-size=${w + 20},${h + 100}`, '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
})
const pages = []
for (const [name, q] of sets) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: Number(f('dpr', 1)) })
  page.on('pageerror', (e) => console.log(name, 'page error', String(e)))
  await page.goto(`http://localhost:${/(?:^|&)port=(\d+)/.exec(q)?.[1] ?? process.env.R3D_PORT ?? 5194}/?hud=0&w=${w}&h=${h}&seed=${f('seed', 5)}&engine=agent&model=owner&kits=1&cam=${f('cam', 'broadcast')}&style=${f('style', 'arenaLights')}&blur=1&${q}`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
  await page.waitForTimeout(1200)
  await page.evaluate(() => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
    let c = 1000
    const gl = R.renderer.getContext(), px = new Uint8Array(4), med = (a) => a.sort((x, y) => x - y)[a.length >> 1]
    window.__second = (t) => {
      R.seekFraction(Math.max(0, t - 0.5) / window.__duration); R.setSpeed(1); R.play()
      for (let i = 0; i < 20; i++) { c += 1000 / 60; R.animLoop(c) }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      const all = [], cpu = [], gpu = []
      for (let i = 0; i < 60; i++) {
        const t0 = performance.now(); c += 1000 / 60; R.animLoop(c); const t1 = performance.now()
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t2 = performance.now()
        all.push(t2 - t0); cpu.push(t1 - t0); gpu.push(t2 - t1)
      }
      return [med(all), med(cpu), med(gpu)]
    }
  })
  pages.push([name, page, []])
}
const t = Number(f('at', 134))
for (let r = 0; r <= Number(f('rounds', 8)); r++) for (const [, page, got] of pages) { const m = await page.evaluate((x) => window.__second(x), t); if (r) got.push(m) }
for (const [name, , got] of pages) console.log(name.padEnd(12), ['frame', 'cpu', 'gpu wait'].map((k, i) => `${k} ${got.map((g) => g[i]).sort((x, y) => x - y)[got.length >> 1].toFixed(2)}`).join('   '))
await browser.close()
