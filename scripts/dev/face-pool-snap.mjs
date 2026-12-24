/**
 * Photo walk for the built-in portraits: the squad list, a profile, the Trade Center and a card pack, the same man young, old and as a
 * coach, and how long the squad screen takes with the portraits and without. Loads the saves written by
 * src/engine/career/facePoolSaves.harness.test.ts.
 *
 *   node scripts/dev/face-pool-snap.mjs <userDataDir> <outDir> [facePackDir=K:/facegen-lab/export]
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen, muted.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir, pack = 'K:/facegen-lab/export'] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: face-pool-snap.mjs <userDataDir> <outDir> [facePackDir]')
mkdirSync(outDir, { recursive: true })
const meta = JSON.parse(readFileSync(join(userData, 'face-pool.meta.json'), 'utf8'))
const errors = []

async function open(save, facesDir) {
  const app = await _electron.launch({
    args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
    cwd: userData, // so the repo's own mods/ folder is not picked up
    env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', HOCKEY_FACES_ART: facesDir, FACE_LAB: join(userData, 'none') },
  })
  const win = await app.firstWindow()
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  const bw = await app.browserWindow(win)
  await win.waitForSelector('.title-menu', { timeout: 120000 })
  await win.evaluate(() => { localStorage.setItem('hockeyMatchRenderer', '2d') })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 30000 })
  await win.click(`.savemgr-row:has-text("${save}") button:has-text("Load")`)
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  await bw.evaluate((b) => { b.setContentSize(1600, 960) })
  await win.waitForTimeout(1000)
  const go = async (text) => {
    await win.keyboard.press('Control+k')
    await win.waitForTimeout(400)
    await win.keyboard.type(text)
    await win.waitForTimeout(900)
    await win.keyboard.press('Enter')
    await win.waitForTimeout(2500)
  }
  const shot = async (name) => {
    const f = join(outDir, `${name}.png`)
    await win.screenshot({ path: f })
    console.log('shot', f, '| painted portraits:', await win.locator('canvas[role=img]').count())
  }
  return { app, win, go, shot }
}

/** Opens the squad list and times it: until the page tree stops changing, until every portrait is painted, and the time in long tasks. */
async function timeSquad(win) {
  return win.evaluate(async () => {
    const item = [...document.querySelectorAll('.sidebar-item')].find((e) => /squad|roster/i.test(e.textContent ?? ''))
    const home = document.querySelector('.sidebar-item')
    if (!item || !home) return null
    const runs = []
    for (let i = 0; i < 6; i++) {
      home.click()
      await new Promise((r) => setTimeout(r, 1500))
      let busy = 0
      const po = new PerformanceObserver((l) => { for (const e of l.getEntries()) busy += e.duration })
      po.observe({ entryTypes: ['longtask'] })
      const t0 = performance.now()
      let last = t0
      const mo = new MutationObserver(() => { last = performance.now() })
      mo.observe(document.body, { childList: true, subtree: true, attributes: true })
      const before = new Set(document.querySelectorAll('canvas[role=img]'))
      item.click()
      // a canvas is painted without touching the page tree, so look inside: when does the last one hold a picture?
      let painted = 0
      const blank = (c) => c.width === 0 || c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 0
      while (performance.now() - last < 400 && performance.now() - t0 < 8000) {
        const all = [...document.querySelectorAll('canvas[role=img]')].filter((c) => !before.has(c))
        if (!painted && all.length && !all.some(blank)) painted = performance.now() - t0
        await new Promise((r) => setTimeout(r, 16))
      }
      mo.disconnect()
      await new Promise((r) => setTimeout(r, 100))
      po.disconnect()
      runs.push({ settled: Math.round(last - t0), painted: Math.round(painted), busy: Math.round(busy), portraits: document.querySelectorAll('canvas[role=img]').length })
    }
    return runs
  })
}

for (const [label, dir] of [['without the pack', join(userData, 'none')], ['with the pack', pack]]) {
  const { app, win, go, shot } = await open('faces-young', dir)
  try {
    console.log('squad screen', label, JSON.stringify(await timeSquad(win)))
    await shot(dir === pack ? 'squad' : 'squad-without-pack')
    if (dir !== pack) continue
    console.log('sidebar:', (await win.locator('.sidebar-item').allInnerTexts()).join(' | '))
    await go(meta.player)
    await shot('profile-young')
    for (const [text, name] of [['Transfers', 'trade'], ['Card Binder', 'cards'], ['Staff', 'staff'], ['Tactics', 'tactics']]) {
      await win.locator(`.sidebar-item:has-text("${text}")`).first().click({ timeout: 4000 }).catch(() => console.log('no sidebar entry', text))
      await win.waitForTimeout(2500)
      await shot(name)
    }
  } finally {
    await app.close().catch(() => {})
  }
}
{
  const { app, go, shot } = await open('faces-old', pack)
  try { await go(meta.player); await shot('profile-old') } finally { await app.close().catch(() => {}) }
}
{
  const { app, win, shot } = await open('faces-coach', pack)
  try {
    await win.locator('.sidebar-item:has-text("Staff")').first().click({ timeout: 4000 }).catch(() => {})
    await win.waitForTimeout(2500)
    await shot('coach')
  } finally { await app.close().catch(() => {}) }
}
if (errors.length) console.log('errors:', [...new Set(errors)].slice(0, 10).join('\n'))
