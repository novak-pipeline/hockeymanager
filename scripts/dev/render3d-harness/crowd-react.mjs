// Arena art check: stills of the crowd at rest, after a goal and after a big hit, broadcast camera,
// frame-stepped at 60 Hz (headless Chrome, real GPU; no window). Server must be running:
//   npx vite --config scripts/dev/render3d-harness/vite.config.mjs --port 5175
//   node scripts/dev/render3d-harness/crowd-react.mjs <outDir> [--style=cleanBroadcast] [--arena=0]
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const [outDir = '.cache/crowd-react', ...flags] = process.argv.slice(2)
const opt = (k, d) => { const f = flags.find((x) => x.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const port = Number(process.env.R3D_PORT ?? 5175)
const style = opt('style', 'cleanBroadcast')
const arena = opt('arena', '1')
await mkdir(outDir, { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('pageerror', (e) => console.log('pageerror', String(e)))
await page.goto(`http://localhost:${port}/?hud=0&engine=agent&seed=3&model=owner&style=${style}&arena=${arena}&w=1280&h=720`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 90000 })
await page.waitForTimeout(800)
await page.evaluate(() => {
  const r = window.__r3d
  r.renderer.setAnimationLoop(null)
  const stream = window.__stream
  const absT = (e) => (e.playT !== undefined ? e.playT : (e.period - 1) * 1200 + e.t)
  let now = performance.now()
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; r.animLoop(now) } }
  window.__at = (kind, lead) => {
    const e = kind === 'hit'
      ? stream.find((x) => x.type === 'hit' && (x.force ?? 0) > 0.55) ?? stream.find((x) => x.type === 'hit')
      : stream.find((x) => x.type === kind)
    r.seekFraction(Math.max(0, absT(e) - lead) / window.__duration)
    r.play()
  }
})
const shots = [
  { name: 'rest', kind: 'faceoff', lead: 2, after: 0.5 },
  { name: 'goal+1.5s', kind: 'goal', lead: 3, after: 1.5 },
  { name: 'hit+0.6s', kind: 'hit', lead: 3, after: 0.6 },
]
for (const s of shots) {
  await page.evaluate(({ k, l }) => window.__at(k, l), { k: s.kind, l: s.lead })
  await page.evaluate((n) => window.__step(n), Math.round((s.lead + s.after) * 60))
  await page.screenshot({ path: join(outDir, `${s.name}_${style}${arena === '0' ? '_noart' : ''}.png`) })
  console.log('saved', s.name, JSON.stringify(await page.evaluate(() => ({ hit: window.__r3d.crowdHit, side: window.__r3d.goalSide, sinceGoal: window.__r3d.sinceGoal }))))
}
// the rafters: sample banners (the app hangs the home club's own titles + retired numbers)
await page.evaluate(() => {
  const r = window.__r3d
  r.setRafterBanners([{ kind: 'title', year: 2031 }, { kind: 'title', year: 2024 }, { kind: 'number', number: 9, name: 'Lindqvist' }, { kind: 'number', number: 44, name: 'Okafor' }])
  r.setDebugCamera({ px: 0, py: 34, pz: -70, lx: 0, ly: 52, lz: 100, fov: 55 })
  window.__step(2)
})
await page.screenshot({ path: join(outDir, `rafters_${style}${arena === '0' ? '_noart' : ''}.png`) })
console.log('saved rafters')
await browser.close()
