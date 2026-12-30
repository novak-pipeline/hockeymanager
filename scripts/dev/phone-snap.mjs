/**
 * Phone snapshot: loads a save copy in the BUILT app and photographs the phone screen
 * (threads, a conversation, the phone book, a small window) and the ringing strip.
 *
 *   npx electron-vite build
 *   node scripts/dev/phone-snap.mjs --save=<career.json> --out=<dir> [--faces=<a mod's faces folder>]
 *
 * --call photographs one player's call instead, all at 1366x768: the strip, the news line and the
 * office phone (each must open the call on the phone), the ring, him talking, a question, an answer,
 * the line going dead. --say=<n> picks the n-th answer (0 is the first), --then=<n> the ones after it. --way=office|word|page starts
 * it from the office phone, "Have a word" (Dynamics) or an old player's page (--man=<name>) instead.
 *
 * --coach photographs the coach: his rules, the lines he sets and why, at both window sizes.
 *
 * --faces copies the pictures the save names into the scratch folder, so a worktree (which has no
 * mods/) shows portraits too. The folder it reads is never written to, and nothing is committed.
 *
 * SAFETY (same as trade-texts-snap.mjs): HOCKEY_USER_DATA=<out>/userdata, off-screen, muted;
 * the real saves folder is fingerprinted before launch and checked afterwards.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const OUT = arg('out', join(root, '.cache', 'phone'))
const SAVE = arg('save', '')
if (!SAVE) { console.error('--save=<career.json> is needed'); process.exit(2) }
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }
const REAL = join(process.env.APPDATA ?? '', 'hockey-manager', 'saves')
const fingerprint = () => JSON.stringify((existsSync(REAL) ? readdirSync(REAL) : []).map((f) => [f, createHash('sha1').update(readFileSync(join(REAL, f))).digest('hex')]))
const before = fingerprint()
const userData = join(OUT, `userdata-${Date.now()}`)
mkdirSync(join(userData, 'saves'), { recursive: true })
copyFileSync(SAVE, join(userData, 'saves', 'autosave.json'))
const FACES = arg('faces', '')
if (FACES) {
  const raw = readFileSync(SAVE)
  const text = (raw[0] === 0x1f ? gunzipSync(raw) : raw).toString()
  const to = join(userData, 'mods', 'snap-faces', 'faces')
  mkdirSync(to, { recursive: true })
  writeFileSync(join(userData, 'mods', 'snap-faces', 'mod.json'), JSON.stringify({ manifestVersion: 1, id: 'snap-faces', title: 'Snapshot faces', author: 'local', version: '1.0.0', gameVersion: '*', kind: 'facepack' }))
  let k = 0
  for (const id of new Set([...text.matchAll(/"faceId":\s*"([A-Za-z0-9._'-]+)"/g)].map((m) => m[1]))) {
    const from = join(FACES, `${id}.png`)
    if (existsSync(from)) { copyFileSync(from, join(to, `${id}.png`)); k++ }
  }
  console.log(`  ${k} faces copied to the scratch folder`)
}

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' } })
let code = 0, n = 0
const errors = []
try {
  const win = await app.firstWindow()
  win.on('pageerror', (e) => errors.push(e.message))
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const size = (w, h) => app.evaluate(({ BrowserWindow }, [a, b]) => { for (const x of BrowserWindow.getAllWindows()) { x.webContents.setAudioMuted(true); x.setSize(a, b) } }, [w, h])
  const snap = async (slug) => {
    await win.waitForTimeout(700)
    await win.screenshot({ path: join(OUT, `${String(++n).padStart(2, '0')}-${slug}.png`) })
    const over = await win.evaluate(() => { const s = document.querySelector('.phone-screen'); const m = s?.closest('main') ?? document.scrollingElement; return m ? m.scrollHeight - m.clientHeight : -1 })
    const pics = await win.evaluate(() => ({ faces: document.querySelectorAll('.phone-screen img, .phone-strip img').length, initials: document.querySelectorAll('.phone-screen div[aria-label], .phone-strip div[aria-label]').length }))
    console.log(`  ${slug}: page overflow ${over}px, ${pics.faces} portraits, ${pics.initials} initials`)
  }
  await size(1760, 1000)
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.click('.title-item:has-text("Load career")')
  await win.locator('.savemgr-row button:has-text("Load")').first().click({ timeout: 20000 })
  // (the scratch face pack was not running when the save was made)
  if (FACES) await win.locator('button:has-text("Load anyway")').click({ timeout: 90000 }).catch((e) => console.log('  no mods question', e.message.split('\n')[0]))
  await win.locator('nav button, aside button').filter({ hasText: /^Phone/ }).first().waitFor({ timeout: 900000 })
  await win.waitForTimeout(6000)
  await snap('home')
  await win.keyboard.press('Escape')
  await win.waitForTimeout(2500)
  await snap('home-strip')
  if (process.argv.includes('--call')) {
    await size(1366, 768)
    await win.waitForTimeout(1200)
    const nav = (name) => win.locator('nav button, aside button').filter({ hasText: new RegExp(`^${name}`) }).first().click({ timeout: 8000 })
    const stage = win.locator('[data-testid="phone-stage"]')
    const onPhone = async (way) => {
      await stage.waitFor({ timeout: 20000 }).catch(() => {})
      const ok = await stage.count() > 0 && await win.locator('[data-testid="phone-screen"]').count() > 0
      console.log(`  way in, ${way}: ${ok ? 'the call is on the phone' : 'NOT ON THE PHONE'}`)
      if (!ok) code = 1
    }
    const way = arg('way', '')
    if (way === 'office') {
      await win.evaluate(() => document.querySelector('button[aria-label="Open the office"]').click())
      await win.waitForSelector('.office-top', { timeout: 180000 })
      await win.waitForTimeout(4000)
      await win.locator('.office-dock button').filter({ hasText: /phone/i }).first().click()
      await win.waitForTimeout(4500)
      await snap('office-phone')
      const row = win.locator('.phone-strip .btn-primary, .office-panel .office-row')
      if (await row.count()) await row.first().click()
      await onPhone('office phone')
    }
    if (way === 'word') {
      await nav('Dynamics')
      await win.waitForTimeout(2500)
      if (arg('man', '')) await win.locator(`main button:has-text("${arg('man', '')}"), main tr:has-text("${arg('man', '')}")`).first().click({ timeout: 5000 }).catch(() => {})
      await win.waitForTimeout(800)
      const b = win.locator('button:has-text("Have a word")')
      await b.first().waitFor({ timeout: 10000 })
      await snap('dynamics')
      await b.first().click()
      await onPhone('Have a word')
    }
    if (way === 'page') {
      await win.keyboard.press('Control+k')
      await win.waitForTimeout(600)
      await win.keyboard.type(arg('man', ''))
      await win.waitForTimeout(1500)
      await win.keyboard.press('Enter')
      await win.waitForTimeout(2500)
      await win.locator('button:has-text("Actions")').first().click()
      await win.waitForTimeout(500)
      await snap('player-page')
      await win.locator('button:has-text("Call him about a job")').first().click()
      await onPhone('player page')
    }
    const strip = win.locator('.phone-strip .btn-primary')
    const rang = await strip.count() > 0
    if (rang) await snap('call-strip')
    // The news line, before anybody picks up.
    if (!way) {
      await nav('Inbox')
      await win.waitForTimeout(1200)
      await snap('call-inbox')
    }
    const line = win.locator('.inbox-call:not(.done)')
    if (await line.count()) { await line.first().click(); await onPhone('inbox line'); await snap('call-ring') }
    if (!way && rang && arg('answer', 'strip') === 'strip') { await nav('Home'); await win.waitForTimeout(1500) }
    if (rang && await strip.count()) { await strip.first().click(); await onPhone('ringing strip') } else {
      if (!await stage.count()) { await nav('Phone'); await onPhone('his thread'); await snap('call-ring') }
      const take = win.locator('.phone-stage-ring .btn-primary')
      if (await take.count()) await take.click()
    }
    await win.waitForSelector('.phone-stage', { timeout: 20000 })
    await win.waitForTimeout(250)
    await snap('call-talking')
    // His lines come at his own pace: wait for him to finish, as a person would.
    const heard = () => win.waitForFunction(() => !!document.querySelector('.phone-say, .phone-ask') || /./.test(document.querySelector('.phone-stage .phone-foot .btn-primary')?.textContent ?? ''), null, { timeout: 40000 })
    await heard()
    await snap('call-your-turn')
    if (await win.locator('.phone-asks .phone-ask').count()) { await win.locator('.phone-asks .phone-ask').first().click(); await win.waitForTimeout(500); await heard(); await snap('call-asked') }
    const want = Number(arg('say', '0'))
    for (let k = 0; k < 5 && await win.locator('.phone-say').count(); k++) {
      const says = win.locator('.phone-say')
      await says.nth(Math.min(k === 0 ? want : Number(arg('then', '0')), await says.count() - 1)).click()
      await win.waitForTimeout(900)
      await snap(`call-said-${k + 1}`)
      await heard()
    }
    await snap('call-over')
  } else if (process.argv.includes('--coach')) { // the coach: rules, the lines he sets and why, and the tidy lists
    const nav = (name) => win.locator('nav button, aside button').filter({ hasText: new RegExp(`^${name}`) }).first().click({ timeout: 8000 })
    for (const [w, h] of [[1366, 768], [1920, 1080]]) {
      await size(w, h)
      await nav('Phone')
      await win.waitForSelector('[data-testid="phone-screen"]', { timeout: 20000 })
      await snap(`phone-${h}`)
      await win.locator('.phone-list-head .btn-primary').click()
      await win.waitForTimeout(1200)
      await snap(`book-${h}`)
      await win.locator('.phone-book-open').filter({ hasText: /head coach/i }).first().click()
      await win.waitForTimeout(1200)
      await snap(`coach-${h}`)
      const why = win.locator('.coach-rules button.btn-sm').last()
      if (await why.count()) { await why.click(); await win.waitForTimeout(1200); await snap(`coach-why-${h}`) }
      // You ring him about the system, then one of your men.
      const topic = async (text, slug) => {
        const b = win.locator('.phone-foot button').filter({ hasText: text })
        if (!await b.count()) { console.log(`  no "${text}" today`); return }
        await b.first().click()
        await win.waitForTimeout(6000)
        await snap(`${slug}-${h}`)
      }
      if (h === 768) await topic('Talk about the system', 'coach-system')
      await nav('Home'); await win.waitForTimeout(800); await nav('Phone'); await win.waitForTimeout(1200)
      await win.locator('.phone-list-head .btn-primary').click()
      await win.waitForTimeout(1200)
      await win.locator('.phone-group-rows').nth(1).locator('.phone-book-open:not([disabled])').nth(h === 768 ? 0 : 3).click()
      await win.waitForTimeout(1200)
      await snap(`man-${h}`)
      await topic('Ask him about the room', 'man-room')
      await nav('Home'); await win.waitForTimeout(800)
      await nav('Tactics')
      await win.waitForTimeout(2500)
      await win.locator('button:has-text("Ask the coach to set lines")').click()
      await win.waitForSelector('[data-testid="coach-why"]', { timeout: 20000 })
      await win.locator('[data-testid="coach-why"] .coach-rules-head button').click().catch(() => {})
      await snap(`tactics-why-${h}`)
      await win.locator('.coach-rules-pop > button').nth(1).click()
      await snap(`tactics-rules-${h}`)
    }
  } else { // the whole phone
  if (await win.locator('.phone-strip').count()) {
    // Pick up, say the first thing twice: the strip carries the whole call.
    for (const step of ['picked-up', 'said-1', 'said-2']) {
      const b = win.locator('.phone-strip button').first()
      if (!await b.count()) break
      await b.click({ timeout: 4000 }).catch(() => {})
      await win.waitForTimeout(1500)
      await snap(`strip-${step}`)
    }
    await win.keyboard.press('Escape')
  }
  await win.locator('nav button, aside button').filter({ hasText: /^Phone/ }).first().click({ timeout: 8000 })
  await win.waitForSelector('[data-testid="phone-screen"]', { timeout: 20000 })
  await snap('phone')
  const rows = win.locator('.phone-rows button')
  for (const i of [0, 1, 3, 6]) if (i < await rows.count()) { await rows.nth(i).click(); await win.waitForTimeout(1500); await snap(`thread-${i}`) }
  const say = win.locator('.phone-say')
  if (await say.count()) { await say.first().click(); await win.waitForTimeout(2500); await snap('answered') }
  await win.locator('.phone-list-head .btn-primary').click()
  await win.waitForTimeout(1500)
  await snap('book')
  await size(1280, 720)
  await snap('book-small')
  await rows.nth(0).click()
  await snap('thread-small')
  }
} catch (e) { console.error('FAILED', e?.message?.split('\n').slice(0, 3).join(' ')); code = 1
  await (await app.firstWindow()).screenshot({ path: join(OUT, 'failed.png'), timeout: 60000 }).catch(() => {}) } finally {
  await app.close().catch(() => {})
  console.log(`  console errors: ${errors.length}`, errors.slice(0, 5))
  const same = before === fingerprint()
  console.log(same ? '  real saves untouched' : '  REAL SAVES CHANGED')
  if (!same) code = 3
}
process.exit(code)
