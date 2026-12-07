// Stills of a bench coach (the owner's street-clothes body when built): the harness's coach
// close-up, then the wide bench. Server must be running.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/coach-shot.mjs <out-prefix> [home|away] ["extra=query"]
import { chromium } from 'playwright-core'

const [out = 'coach', team = 'home', extra = ''] = process.argv.slice(2)
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--mute-audio', '--window-size=1960,1180', '--window-position=-4000,-4000', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&model=owner&engine=agent&seed=3&t=0.3&${extra}`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 90000 })
  await page.waitForTimeout(3000)
  for (const kind of ['coach', 'benchWide']) {
    const ok = await page.evaluate(([k, t]) => window.__r3d.debugCloseUp(k, t), [kind, team])
    await page.waitForTimeout(1200)
    await page.screenshot({ path: `${out}-${kind}.png` })
    console.log(kind, ok)
  }
  if (errors.length) console.log('errors:', errors.slice(0, 5).join('\n'))
} finally {
  await browser.close()
}
