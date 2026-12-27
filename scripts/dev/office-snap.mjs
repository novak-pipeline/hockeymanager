/**
 * office-snap.mjs - photo walk of The Office in the real built app, one start per career: every view the player gets, how long the room
 * takes to open (first time and again) and what a frame costs in each view. For before/after pictures and for judging a change to the room.
 *   node scripts/dev/office-snap.mjs --out=<dir> --ud=<name>:<scratch folder with saves/autosave.json>[,<name>:<folder>...] [--views=hero,door] [--perf=1] [--size=1600x900] [--art=<folder>] [--wait=4000] [--profile=1] [--first=1]
 *   --wait: how long the GM reads the desk before the click (0 = at once). --profile: a CPU profile of the first open (=desk: from the desk on), the dearest functions printed. --first: a picture the moment the room is shown.
 * Muted, off every screen, on a scratch HOCKEY_USER_DATA only (the real one is never read or written). Needs out/ built.
 */
import { _electron } from 'playwright-core'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const OUT = f('out', join(root, '.cache', 'office-snap'))
const [W, H] = f('size', '1600x900').split('x').map(Number)
const views = f('views', 'hero,trophies,door,board,phone,window,lounge,tv').split(',')
const uds = f('ud', '').split(',').filter(Boolean).map((s) => { const i = s.indexOf(':'); return [s.slice(0, i), resolve(s.slice(i + 1))] })
if (!uds.length) { console.error('need --ud=name:folder'); process.exit(2) }
mkdirSync(OUT, { recursive: true })

/** The functions a profile spent its time in, on their own and with what they called. */
function dearest(p) {
  const by = new Map(p.nodes.map((n) => [n.id, { ...n, self: 0 }])), up = new Map()
  for (const n of p.nodes) for (const c of n.children ?? []) up.set(c, n.id)
  p.samples.forEach((id, i) => { by.get(id).self += (p.timeDeltas[i] ?? 0) / 1000 })
  const self = new Map(), total = new Map()
  const label = (n) => `${n.callFrame.functionName || '(anonymous)'}:${n.callFrame.lineNumber + 1}`
  for (const n of by.values()) {
    if (!n.self) continue
    self.set(label(n), (self.get(label(n)) ?? 0) + n.self)
    const seen = new Set()
    for (let x = n; x; x = by.get(up.get(x.id))) { const l = label(x); if (!seen.has(l)) { seen.add(l); total.set(l, (total.get(l) ?? 0) + n.self) } }
  }
  const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([l, v]) => `    ${v.toFixed(0).padStart(6)} ms  ${l}`).join('\n')
  console.log('  on their own:\n' + top(self, 28) + '\n  with what they called:\n' + top(total, 60))
}

for (const [name, ud] of uds) {
  if (!existsSync(join(ud, 'saves')) || ud.toLowerCase().includes('hockey-manager')) { console.error('not a scratch folder:', ud); process.exit(2) }
  const app = await _electron.launch({
    args: [join(root, 'out', 'main', 'index.js'), '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
    cwd: root,
    env: { ...process.env, HOCKEY_USER_DATA: ud, HOCKEY_VIEWER_PROBE: '1', HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', ...(f('art', '') ? { HOCKEY_OFFICE_ART: f('art', '') } : {}) },
  })
  try {
    const win = await app.firstWindow()
    await app.evaluate(({ BrowserWindow }, [w, h]) => { for (const b of BrowserWindow.getAllWindows()) { b.webContents.setAudioMuted(true); b.setContentSize(w, h) } }, [W, H])
    const errors = []
    win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
    win.on('pageerror', (e) => errors.push('page: ' + e.message.slice(0, 200)))
    await win.waitForSelector('.title-menu', { timeout: 90000 })
    await win.click('.title-item:has-text("Load career")')
    await win.waitForSelector('.savemgr', { timeout: 20000 })
    await win.click('.savemgr-actions button:has-text("Load")')
    const btn = 'button[aria-label="Open the office"]'
    await win.waitForSelector(btn, { timeout: 240000 })
    const cdp = f('profile', '') ? await win.context().newCDPSession(win) : null
    const record = async () => { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start') }
    if (f('profile', '') === 'desk') await record()
    await win.evaluate(() => { const L = window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) L.push(Math.round(e.duration)) }).observe({ type: 'longtask' }) })
    await win.waitForTimeout(Number(f('wait', '4000')))
    const held = await win.evaluate(() => window.__long.sort((a, b) => b - a))
    console.log(`${name}: ${f('wait', '4000')} ms at the desk, the page held ${held.length} times (longest ${held.slice(0, 8).join(', ') || 0} ms)`)
    for (let i = 0; i < 4; i++) { if (await win.locator('.wr-close').count()) { await win.click('.wr-close'); await win.waitForTimeout(900) } }
    if (f('desk', '')) await win.screenshot({ path: join(OUT, `${name}-desk.png`) })
    // the button's own click handler: whatever scene plays over the desk does not matter here
    const open = async () => {
      const t0 = Date.now()
      await win.evaluate((s) => document.querySelector(s).click(), btn)
      await win.waitForFunction(() => !!window.__officeHub && window.__officeHub.shot() !== null && document.querySelector('.office-top') && document.querySelector('[data-office-shot]')?.style.visibility === 'visible', null, { timeout: 180000 })
      await win.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))))
      return Date.now() - t0
    }
    if (cdp && f('profile', '') !== 'desk') await record()
    console.log(`${name}: opens in ${await open()} ms (first time this start)`)
    if (cdp) { const { profile } = await cdp.send('Profiler.stop'); writeFileSync(join(OUT, `${name}.cpuprofile`), JSON.stringify(profile)); dearest(profile) }
    if (f('first', '')) await win.screenshot({ path: join(OUT, `${name}-first.png`) })
    const parts = await win.evaluate(() => window.__officeHub.timings?.())
    if (parts) console.log(`  of which ${Object.entries(parts).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')}`)
    await win.waitForTimeout(1800)
    for (const v of views) {
      const has = await win.evaluate((x) => { const h = window.__officeHub; return !h.views || h.views().includes(x) }, v)
      if (!has) continue
      if (v !== 'hero') { await win.evaluate((x) => window.__officeHub.glide(x), v); await win.waitForTimeout(3300) }
      if ((await win.evaluate(() => window.__officeHub.shot())) !== v) { console.log(`  ${v}: not in this build`); continue }
      await win.screenshot({ path: join(OUT, `${name}-${v}.png`) })
      if (f('perf', '') && await win.evaluate(() => !!window.__officeHub.frameMs)) console.log(`  ${v}: ${(await win.evaluate(() => window.__officeHub.frameMs(120))).toFixed(2)} ms a frame`)
      if (v !== 'hero') { await win.evaluate(() => window.__officeHub.glide('hero')); await win.waitForTimeout(3000) }
    }
    await win.keyboard.press('o'); await win.waitForTimeout(1500)
    console.log(`${name}: opens again in ${await open()} ms (within a minute)`)
    console.log(`${name}: errors ${errors.length ? errors.slice(0, 6).join(' | ') : 'none'}`)
  } catch (e) { console.error(`${name}: ${e instanceof Error ? e.message.slice(0, 500) : e}`); process.exitCode = 1 } finally { await app.close().catch(() => {}) }
}
