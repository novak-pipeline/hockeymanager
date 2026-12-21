/**
 * Photo walk for four small gaps: the retired GM's farewell, a loaned NHL
 * teenager at the World Juniors (profile and inbox), a college player's class
 * year (profile and the Development page), and a defenceman's goal re-created
 * as a point shot in the Feed. Loads the saves written by
 * src/engine/career/gapSnapSave.harness.test.ts.
 *
 *   node scripts/dev/gap-snap.mjs <userDataDir> <outDir> <retired|wj|dgoal>
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen
 * (HOCKEY_OFFSCREEN=1), muted (--mute-audio, HOCKEY_MUTE=1).
 */
import { _electron } from 'playwright-core'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir, which] = process.argv.slice(2)
if (!userData || !outDir || !which) throw new Error('usage: gap-snap.mjs <userDataDir> <outDir> <retired|wj|dgoal>')
mkdirSync(outDir, { recursive: true })
const saveName = `gap-${which}`
const metaFile = join(userData, `${saveName}.meta.json`)
const meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : {}
const errors = []

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(String(e)))
const bw = await app.browserWindow(win)
const shot = async (name, wait = 900) => {
  await win.waitForTimeout(wait)
  const f = join(outDir, `${which}-${name}.png`)
  await win.screenshot({ path: f })
  console.log('shot', f)
}
const escape = async () => { for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(200) } }
const side = async (label) => {
  await win.locator(`.sidebar-item:has-text("${label}")`).first().click({ timeout: 15000 })
  await win.waitForTimeout(1200)
}
async function palette(text) {
  await win.keyboard.press('Control+k')
  await win.waitForTimeout(400)
  await win.keyboard.type(text)
  await win.waitForTimeout(900)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(1800)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.evaluate(() => { localStorage.setItem('hockeyMatchRenderer', '2d') })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  await escape()
  await bw.evaluate((b) => { b.setContentSize(1600, 960) })
  await win.waitForTimeout(800)
  // A press conference may be waiting: the PR director takes it.
  const pr = win.locator('button', { hasText: 'Send the PR director' }).first()
  if (await pr.count()) { await pr.click({ timeout: 5000 }).catch(() => {}); await win.waitForTimeout(1200) }
  const decline = win.locator('button:has-text("Decline")')
  if (await decline.count()) { await decline.first().click().catch(() => {}); await win.waitForTimeout(400) }

  if (which === 'retired') {
    await win.locator('a, button, [role=link], li').filter({ hasText: /^\s*GM Career\s*$/ }).first().click({ timeout: 15000 })
    await win.waitForSelector('[data-testid="gm-farewell"]', { timeout: 20000 })
    await shot('01-farewell')
    await win.locator('[data-testid="gm-farewell"]').screenshot({ path: join(outDir, `${which}-02-farewell-panel.png`) })
    console.log('shot', join(outDir, `${which}-02-farewell-panel.png`))
    console.log('farewell text:', (await win.locator('[data-testid="gm-farewell"]').innerText()).replace(/\n+/g, ' | ').slice(0, 1500))
  }

  if (which === 'wj') {
    await side('Inbox')
    const mail = win.locator(`text=/World Juniors/`).first()
    if (await mail.count()) { await mail.click().catch(() => {}); await win.waitForTimeout(1200) }
    await shot('01-inbox')
    if (meta.teen) {
      await palette(meta.teen)
      await win.waitForSelector('[data-testid="wj-panel"]', { timeout: 20000 }).catch(() => {})
      await shot('02-teen-profile')
      const panel = win.locator('[data-testid="wj-panel"]')
      if (await panel.count()) console.log('wj panel:', (await panel.innerText()).replace(/\n+/g, ' | '))
    }
    if (meta.college) {
      await palette(meta.college)
      await win.waitForSelector('[data-testid="college-class"]', { timeout: 20000 }).catch(() => {})
      await shot('03-college-profile')
      const cls = win.locator('[data-testid="college-class"]')
      if (await cls.count()) console.log('class:', await cls.innerText())
    }
    await side('Dev. Center')
    await win.waitForTimeout(1500)
    await win.locator('button', { hasText: /^In Your System/ }).first().click({ timeout: 10000 }).catch(() => {})
    await win.waitForTimeout(1500)
    const row = win.locator('tr', { hasText: String(meta.college ?? '') }).first()
    if (await row.count()) await row.scrollIntoViewIfNeeded().catch(() => {})
    await shot('04-development')
  }

  if (which === 'dgoal') {
    const feedItem = win.locator('.sidebar-item:has-text("Feed")')
    if (await feedItem.count()) await feedItem.first().click()
    else {
      await side('Inbox')
      await win.getByRole('button', { name: /The Feed/ }).first().click({ timeout: 15000 })
    }
    await win.waitForSelector('.feed-clip', { timeout: 30000 })
    const last = String(meta.name ?? '').split(' ').pop()
    const post = win.locator(`.feed-post:has(.feed-clip):has-text("${last}")`).first()
    const target = (await post.count()) ? post : win.locator('.feed-post:has(.feed-clip)').first()
    await target.scrollIntoViewIfNeeded()
    await shot('01-feed-post')
    await target.locator('.feed-clip').first().click()
    await win.waitForSelector('.hl .rp-view canvas', { timeout: 60000 })
    await shot('02-clip-start', 1500)
    await shot('03-clip-shot', 3500)
    console.log('caption:', await win.locator('.hl-caption').innerText().catch(() => '(none)'))
  }
} catch (e) {
  console.error('FAILED', String(e.message ?? e).split('\n')[0])
  await win.screenshot({ path: join(outDir, `${which}-failure.png`) }).catch(() => {})
} finally {
  console.log(`console errors: ${errors.length}`)
  for (const e of errors.slice(0, 6)) console.log('  !', e.slice(0, 300))
  await app.close()
}
