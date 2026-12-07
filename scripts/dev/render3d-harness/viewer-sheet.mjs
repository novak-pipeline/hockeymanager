// Viewer sheet: frames of the game as a viewer gets it (default director camera,
// arena, HUD, owner models), stepped on a fixed clock from several points of a
// game, for judging the whole picture against docs/3D-JANK-RUBRIC.md.
//   node scripts/dev/render3d-harness/viewer-sheet.mjs <outDir> [--seed=3] [--at=0.05,0.2,0.4] [--per=2] [--gap=2.5] [--q=extra&query]
// Writes <outDir>/v-NN.png (1280x720). Tile them with strip-tile.py or PIL.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const [outDir = 'viewer-sheet', ...flags] = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const seed = Number(flag('seed', 3)), per = Number(flag('per', 2)), gap = Number(flag('gap', 2.5))
const at = String(flag('at', '0.05,0.2,0.4')).split(',').map(Number)
const port = process.env.R3D_PORT ?? 5175
mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false,
  args: ['--mute-audio', '--window-size=1320,820', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
await page.goto(`http://localhost:${port}/?seed=${seed}&engine=agent&model=owner&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  window.__clock = 1000
  window.__step = (n) => { for (let i = 0; i < n; i++) { window.__clock += 1000 / 60; R.animLoop(window.__clock) } }
})
let k = 0
for (const f of at) {
  await page.evaluate((f) => { const R = window.__r3d; R.seekFraction(f); R.setSpeed(1); R.play(); window.__step(120) }, f)
  for (let i = 0; i < per; i++) {
    await page.evaluate((n) => window.__step(n), Math.round(gap * 60))
    await page.waitForTimeout(60)
    await page.screenshot({ path: join(outDir, `v-${String(k++).padStart(2, '0')}.png`) })
  }
}
await browser.close()
if (errs.length) console.log('page errors:', errs.slice(0, 5))
console.log('frames', k)
