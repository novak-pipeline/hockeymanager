// 3D kit close-ups for the owner: four contrasting clubs at the default broadcast camera plus a front
// and a back close-up of one skater per side, in the game's look (cleanBroadcast).
//   (harness running: npx vite --config scripts/dev/render3d-harness/vite.config.mjs --port 5175)
//   node scripts/dev/kit-closeups.mjs [--out=build/kits] [--games=BOS-TOR,NAS-SEA] [--model=owner|blender|procedural]
// Copy the git-ignored owner athletes into src/render3d/assets/owner first when judging the look;
// each image's log line says which rig drew it. Muted, off-screen Chrome (real GPU).
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), s.slice(i + 1)] }))
const OUT = args.out || join(root, 'build', 'kits')
const tag = args.model ? `-${args.model}` : ''
mkdirSync(OUT, { recursive: true })
const games = (args.games || 'BOS-TOR,NAS-SEA').split(',').map((g) => g.split('-'))
const port = process.env.R3D_PORT ?? 5175
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--mute-audio', '--window-size=1960,1180', '--window-position=-4000,-4000', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
async function shot(file, query, wait = 9000) {
  await page.goto(`http://localhost:${port}/?hud=0&style=cleanBroadcast&${query}`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 90000 })
  await page.waitForTimeout(wait)
  const rig = await page.evaluate(() => { try { return window.__r3d.debugInfo().athletes } catch { return '?' } })
  await page.screenshot({ path: join(OUT, file) })
  console.log('▶', join(OUT, file), `(${rig})`)
}
try {
  for (const [h, a] of games) {
    const clubs = `homeClub=${h}&awayClub=${a}&t=${args.t ?? 0.3}${args.model ? `&model=${args.model}` : ''}`
    await shot(`3d-${h}-${a}-broadcast${tag}.png`, clubs)
    for (const [side, club] of [['home', h], ['away', a]]) {
      await shot(`3d-${club}-front${tag}.png`, `${clubs}&closeup=${side}:0,9,0,4.2,3.4&solo=1`)
      await shot(`3d-${club}-back${tag}.png`, `${clubs}&closeup=${side}:0,9,180,4.2,3.4&solo=1`)
      for (const [view, az] of [['front', 0], ['back', 180]]) await shot(`3d-${club}-goalie-${view}${tag}.png`, `${clubs}&closeup=${side}:g,9,${az},4.2,3.4&solo=1`)
    }
  }
} finally {
  if (errors.length) console.log(errors.join('\n'))
  await browser.close()
}
