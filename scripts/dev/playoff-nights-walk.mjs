/**
 * A PLAYOFF ROUND AS A PLAYER GOES THROUGH IT (docs/PLAYOFFS.md, section 7), in the BUILT app: load a save from the eve of the
 * playoffs and press Continue, whatever is on the screen, until the Cup is won. Every press is written down: what the button
 * said, the date before and after, where it stopped and on what. Software drawing, off-screen, muted, isolated user data.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 HOCKEY_GPU=0 node scripts/dev/playoff-nights-walk.mjs <outDir> <save>
 *     [--root=<another checkout with a build>] [--lang=de] [--presses=200] [--after=60: presses once he is out] [--shots=1: a picture of every stop]
 *     [--tour=0,3,9: photograph the playoff screens at 1366x768 and 1920x1080 after so many presses] [--size=1366x768]
 * Saves: src/engine/career/playoffWalkSaves.harness.test.ts.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const flag = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const root = flag('root', join(dirname(fileURLToPath(import.meta.url)), '..', '..'))
const [outDir, saveName] = process.argv.slice(2), lang = flag('lang', 'en'), limit = +flag('presses', 200), after = +flag('after', 60)
const shots = flag('shots', '0') === '1', tours = flag('tour', '').split(',').filter(Boolean).map(Number), [W, H] = flag('size', '1366x768').split('x').map(Number)
if (!process.env.HOCKEY_USER_DATA) throw new Error('HOCKEY_USER_DATA: a scratch folder, never the real one')
mkdirSync(outDir, { recursive: true })
const errors = [], log = []

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', HOCKEY_GPU: '0' } })
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
win.on('pageerror', (e) => errors.push('page: ' + e.message.slice(0, 300)))
const bw = await app.browserWindow(win)
/** Size the page (not the window), whatever the app's zoom and the display scale. */
async function size(w, h) {
  let cw = w, ch = h
  for (let k = 0; k < 4; k++) {
    await bw.evaluate((b, [x, y]) => { b.setContentSize(Math.round(x), Math.round(y)) }, [cw, ch])
    await win.waitForTimeout(500)
    const [iw, ih] = await win.evaluate(() => [window.innerWidth, window.innerHeight])
    if (Math.abs(iw - w) <= 2 && Math.abs(ih - h) <= 2) break
    cw *= w / iw; ch *= h / ih
  }
}
/** Nothing is being worked out or loaded. */
async function settle(limit = 900) {
  let calm = 0
  for (let i = 0; i < limit && calm < 3; i++) {
    const busy = await win.evaluate(() => {
      const label = document.querySelector('.btn-hero-label')?.textContent ?? ''
      return label === '…' || !!document.querySelector('button[aria-label="Continue to the next day"]:disabled') || /Loading…|Loading\.\.\.|Lädt…/.test(document.body.innerText)
    })
    calm = busy ? 0 : calm + 1
    await win.waitForTimeout(200)
  }
}
const snap = async (name) => { await settle(60); await win.waitForTimeout(500); await win.screenshot({ path: join(outDir, `${name}.png`) }) }
/** A page by its name in the side menu. */
async function go(text) {
  const name = lang === 'de' ? { Home: 'Start', 'The Feed': 'Der Feed', Schedule: 'Spielplan', Inbox: 'Posteingang' }[text] ?? text : text
  await win.locator('button, a').filter({ hasText: new RegExp(`^${name}\\s*[\\d+]*$`) }).first().click({ timeout: 10000 }); await win.waitForTimeout(1000); await settle(60)
}
/** What is on the screen now. */
const look = () => win.evaluate(() => {
  const text = (q) => document.querySelector(q)?.innerText?.replace(/\s+/g, ' ').trim() ?? null
  const vis = (q) => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0 }
  const over = document.querySelector('button[aria-label="Continue to the next day"]')?.closest('.panel') ?? null
  const kind = vis('.choice-backdrop') ? 'question' : vis('button[aria-label="Play the game"]') ? 'match day' : over ? 'overlay' : 'screen'
  return {
    kind, label: text('.btn-hero-label'), date: text('.topnav-date') ?? text('.topnav-club') ?? null, head: text('.topnav')?.slice(0, 260) ?? null,
    overlay: kind === 'overlay' ? over.innerText.replace(/\s+/g, ' ').slice(0, 420) : kind === 'match day' ? document.querySelector('button[aria-label="Play the game"]').closest('.panel').innerText.replace(/\s+/g, ' ').slice(0, 420) : kind === 'question' ? text('.choice-backdrop') : null,
    page: text('.shell-main h1') ?? text('.shell-main')?.slice(0, 80) ?? null, phone: text('.phone-strip')?.slice(0, 160) ?? null,
  }
})
/** One press, on the button a player would press: the one in front. */
async function press() {
  const q = ['.choice-backdrop .btn-primary', 'button[aria-label="Play the game"]', 'button[aria-label="Continue to the next day"]', '.topnav .btn-hero']
  for (const s of q) {
    const b = win.locator(s).first()
    if (await b.count() && await b.isVisible()) { const said = (await b.innerText()).trim(); await b.click({ timeout: 15000 }); await win.waitForTimeout(350); await settle(); return said }
  }
  throw new Error('no button to press')
}
/** Close what is open in front, by its own button (Escape on a bare page is a shortcut of its own). */
async function quiet() {
  const press = win.locator('button').filter({ hasText: /^(No comment|Kein Kommentar)$/ }).first()
  if (await press.count() && await press.isVisible()) { await press.click(); await win.waitForTimeout(500) }
  for (let k = 0; k < 3; k++) {
    const b = win.locator('button[title^="Close"], button[title^="Schlie"], .modal-head button').first()
    if (!(await b.count()) || !(await b.isVisible())) return
    await b.click(); await win.waitForTimeout(300)
  }
}
async function tour(tag) {
  await quiet()
  const pages = [['Home', 'home'], ['Playoffs', 'bracket'], ['Home', 'calendar'], ['Schedule', 'schedule'], ['The Feed', 'feed'], ['Inbox', 'inbox']]
  for (const [w, h] of [[1366, 768], [1920, 1080]]) {
    await size(w, h)
    for (const [name, file] of pages) {
      await go(name)
      if (file === 'calendar') { await win.locator('button').filter({ hasText: /Full calendar|Kalender/ }).last().click(); await win.waitForTimeout(800) }
      await snap(`${tag}-${file}-${w}`)
      if (file === 'bracket') {
        const mine = win.locator('[data-testid="series-card"]')
        for (const i of [0, 3]) if (await mine.count() > i) { await mine.nth(i).click(); await snap(`${tag}-series${i}-${w}`); await quiet() }
      }
    }
  }
  await size(W, H); await go('Home')
}

let presses = 0, out = 0
try {
  await win.waitForSelector('.title-menu', { timeout: 120000 })
  if (lang !== 'en') { await win.evaluate((l) => localStorage.setItem('hm.language', l), lang); await win.reload(); await win.waitForSelector('.title-menu', { timeout: 120000 }) }
  await win.locator('.title-item').filter({ hasText: /Load career|laden/i }).first().click()
  await win.waitForSelector('.savemgr-row', { timeout: 30000 })
  await win.locator('.savemgr-row', { hasText: saveName }).first().locator('button').filter({ hasText: /Load|Laden/ }).first().click()
  await win.waitForSelector('.btn-hero-label', { timeout: 240000 })
  await win.waitForTimeout(2500); await settle(); await size(W, H); await quiet()
  if (tours.includes(0)) await tour(`t000`)
  while (presses < limit && out < after) {
    const was = await look(), said = await press(), now = await look()
    presses++
    const line = { n: presses, on: was.kind, said, from: was.head, now }
    log.push(line)
    console.log(`${String(presses).padStart(3)} [${was.kind}] "${said}" -> ${now.kind} | ${now.head} | ${now.kind === 'screen' ? now.page : now.overlay?.slice(0, 200)}`)
    if (shots) await win.screenshot({ path: join(outDir, `p${String(presses).padStart(3, '0')}-${now.kind.replace(' ', '')}.png`) })
    if (tours.includes(presses)) await tour(`t${String(presses).padStart(3, '0')}`)
    if (/lottery|combine|awards|Lotterie|Combine/i.test(now.label ?? '')) break // (the Cup has been won)
    if (/tonight in the playoffs|heute Abend/i.test(now.label ?? '')) out++
  }
} catch (e) {
  errors.push(String(e).slice(0, 600)); console.log('ERROR', String(e).slice(0, 400))
  await win.screenshot({ path: join(outDir, 'error.png') }).catch(() => {})
} finally {
  writeFileSync(join(outDir, 'walk.json'), JSON.stringify({ log, errors }, null, 1))
  console.log('errors', errors.length, errors.slice(0, 5).join('\n'))
  await app.close()
}
