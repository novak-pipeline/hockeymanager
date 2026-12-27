/**
 * Phone snapshot: loads a save copy in the BUILT app and photographs the phone screen
 * (threads, a conversation, the phone book, a small window) and the ringing strip.
 *
 *   npx electron-vite build
 *   node scripts/dev/phone-snap.mjs --save=<career.json> --out=<dir> [--faces=<a mod's faces folder>]
 *
 * --call photographs one player's call instead: the ring, the open line, a question, an answer, the
 * end of it, and the inbox line, all at 1366x768.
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
  await win.locator('nav button, aside button').filter({ hasText: /^Phone/ }).first().waitFor({ timeout: 300000 })
  await win.waitForTimeout(6000)
  await snap('home')
  await win.keyboard.press('Escape')
  await win.waitForTimeout(2500)
  await snap('home-strip')
  if (process.argv.includes('--call')) {
    await size(1366, 768)
    await win.waitForTimeout(1200)
    const strip = win.locator('.phone-strip .btn-primary')
    if (await strip.count()) { await snap('call-ring'); await strip.first().click() } else {
      await win.locator('nav button, aside button').filter({ hasText: /^Phone/ }).first().click({ timeout: 8000 })
      await win.waitForSelector('[data-testid="phone-screen"]', { timeout: 20000 })
      await snap('call-waiting')
      await win.locator('.phone-foot .btn-primary').first().click()
    }
    await win.waitForSelector('[data-testid="phone-call-says"]', { timeout: 20000 })
    await snap('call-open')
    for (let k = 0; k < 2 && await win.locator('.phone-asks .phone-ask').count(); k++) { await win.locator('.phone-asks .phone-ask').first().click(); await win.waitForTimeout(900); await snap(`call-asked-${k + 1}`) }
    for (let k = 0; k < 4 && await win.locator('.phone-say').count(); k++) { await win.locator('.phone-say').first().click(); await win.waitForTimeout(900); await snap(`call-said-${k + 1}`) }
    await win.locator('nav button, aside button').filter({ hasText: /^Inbox/ }).first().click({ timeout: 8000 })
    await win.waitForTimeout(1500)
    await snap('call-inbox')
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
} catch (e) { console.error('FAILED', e?.message?.split('\n').slice(0, 3).join(' ')); code = 1 } finally {
  await app.close().catch(() => {})
  console.log(`  console errors: ${errors.length}`, errors.slice(0, 5))
  const same = before === fingerprint()
  console.log(same ? '  real saves untouched' : '  REAL SAVES CHANGED')
  if (!same) code = 3
}
process.exit(code)
