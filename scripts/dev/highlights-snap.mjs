/**
 * Photo walk for Highlights in the Feed: launch the built app off a throwaway user-data folder, load one prepared
 * save, open The Feed, photograph a highlights post, play its clip (2D or 3D), then the week's Top 5, and optionally
 * the draft rankings' prospect tape.
 *
 *   node scripts/dev/highlights-snap.mjs <userDataDir> <outDir> <saveName> [2d|3d] [--prospects]
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen (HOCKEY_OFFSCREEN=1), muted
 * (--mute-audio, HOCKEY_MUTE=1).
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir, saveName, mode = '2d'] = process.argv.slice(2)
const PROSPECTS = process.argv.includes('--prospects')
if (!userData || !outDir || !saveName) throw new Error('usage: highlights-snap.mjs <userDataDir> <outDir> <saveName> [2d|3d] [--prospects]')
mkdirSync(outDir, { recursive: true })
const errors = []
const log = []
const note = (s) => { log.push(s); console.log(s) }

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(String(e)))
const bw = await app.browserWindow(win)
const shot = async (name, wait = 600) => {
  await win.waitForTimeout(wait)
  await win.screenshot({ path: join(outDir, `${mode}-${name}.png`) })
  note(`shot ${join(outDir, `${mode}-${name}.png`)}`)
}
const side = async (label) => {
  await win.locator(`.sidebar-item:has-text("${label}")`).first().click({ timeout: 15000 })
  await win.waitForTimeout(900)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.evaluate((m) => { localStorage.setItem('hockeyMatchRenderer', m) }, mode)
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  await bw.evaluate((b) => { b.setContentSize(1600, 960) })
  await win.waitForTimeout(800)
  // an incoming phone call would sit over the corner of every shot
  const decline = win.locator('button:has-text("Decline")')
  if (await decline.count()) { await decline.first().click().catch(() => {}); await win.waitForTimeout(400) }

  if (!PROSPECTS) {
    // The Feed lives under the news area: try the sidebar, then a tab.
    const feedItem = win.locator('.sidebar-item:has-text("Feed")')
    if (await feedItem.count()) await feedItem.first().click()
    else {
      await side('Inbox')
      await win.getByRole('button', { name: /The Feed/ }).first().click({ timeout: 15000 })
    }
    await win.waitForSelector('.feed-clip', { timeout: 30000 })
    await win.locator('.feed-clip').first().scrollIntoViewIfNeeded()
    await shot('01-feed', 900)
    note(`posts with clips: ${await win.locator('.feed-clip').count()}`)
    // a single moment first
    const single = win.locator('.feed-post:has(.feed-clip:not(:has(.feed-clip-count)))').first()
    note(`single post: ${(await single.locator('.feed-body').innerText()).replace(/\n/g, ' | ')}`)
    await single.locator('.feed-clip').click()
    await win.waitForSelector('.hl .rp-view canvas', { timeout: 60000 })
    await shot('02-clip-start', 1500)
    await shot('03-clip-mid', 3500)
    note(`caption: ${await win.locator('.hl-caption').innerText().catch(() => '(none)')}`)
    await win.keyboard.press('Escape')
    await win.waitForTimeout(500)
    // the Top 5
    const top = win.locator('.feed-post:has(.feed-clip-count)').first()
    if (await top.count()) {
      await top.scrollIntoViewIfNeeded()
      note(`top5 post: ${(await top.locator('.feed-body').innerText()).replace(/\n/g, ' | ')}`)
      await shot('04-top5-post', 400)
      await top.locator('.feed-clip').click()
      await win.waitForSelector('.hl .rp-view canvas', { timeout: 60000 })
      await shot('05-top5-player', 2500)
      note(`top5 caption: ${await win.locator('.hl-caption').innerText().catch(() => '(none)')}`)
      await win.keyboard.press('Escape')
    } else note('no Top 5 post in this save')
  } else {
    await side('Recruitment')
    // the draft board's tab (analyst board is the default view)
    await win.locator('.subnav-item:has-text("Draft Board"), button:has-text("Draft Board"), a:has-text("Draft Board")').first().click({ timeout: 15000 })
    await win.waitForSelector('[data-testid="prospect-tape"]', { timeout: 30000 })
    await shot('11-rankings', 900)
    await win.locator('[data-testid="prospect-tape"]').first().click()
    await win.waitForSelector('.hl .rp-view canvas', { timeout: 60000 })
    await shot('12-prospect-clip', 2500)
    note(`caption: ${await win.locator('.hl-caption').innerText().catch(() => '(none)')}`)
  }
} catch (e) {
  note(`FAILED: ${e}`)
  await win.screenshot({ path: join(outDir, `${mode}-failed.png`) }).catch(() => {})
} finally {
  writeFileSync(join(outDir, `${mode}-log.txt`), `${log.join('\n')}\n\nconsole errors (${errors.length}):\n${errors.join('\n')}\n`)
  await app.close()
}
