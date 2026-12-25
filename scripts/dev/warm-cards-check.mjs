#!/usr/bin/env node
/**
 * warm-cards-check.mjs - are the cards WarmCards.tsx draws beforehand really unseen, and are they in nobody's way? In the game's own Electron
 * (a bare window off screen, muted, a folder of its own; not the game, no saves), parts:
 *   look    each step held still over the paused picture, over black, white and grey: the most a pixel changes (0 to 255), what a click hits, what a screen reader is told
 *   open    a match opened and a mode picked at once (--mode=key): when each warm step and each real card is up, and the programs compiled at each (Chromium's trace)
 *   straight  opened just before the first goal: the same
 *   collide  the warm-up held back until the first goal, so its steps run while the real cards are up: is anything doubled, late or missing
 *   replay  the first goal's replay: the loops of its start and of the way back, and where their time goes (V8's profiler)
 *   node scripts/dev/warm-cards-check.mjs <build dir> --part=look [--warm=off] [--mode=key] [--out=<folder>] [--secs=25] [--steps=99]
 */
import { _electron } from 'playwright-core'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const dir = process.argv[2], part = f('part', 'look'), out = f('out', join(tmpdir(), 'warm-cards')), warm = f('warm', 'on'); mkdirSync(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' }
const server = createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), lab = '/@fs/K:/arena-lab/export/', file = p.startsWith(lab) ? 'K:/arena-lab/export/' + p.slice(lab.length).replace(/[\\/]/g, '') : join(dir, p)
  if (p.includes('..') || !existsSync(file)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file)) }).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const prof = mkdtempSync(join(tmpdir(), 'electron-quiet-')), main = join(prof, 'main.cjs')
writeFileSync(main, `const { app, BrowserWindow, screen } = require('electron'); app.setPath('userData', ${JSON.stringify(join(prof, 'data'))})
app.whenReady().then(() => { const right = Math.max(...screen.getAllDisplays().map((d) => d.bounds.x + d.bounds.width)), k = screen.getPrimaryDisplay().scaleFactor
const w = new BrowserWindow({ x: right + 80, y: 40, width: Math.round(1920 / k), height: Math.round(1080 / k), frame: false, show: false, enableLargerThanScreen: true, skipTaskbar: true, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } })
w.webContents.setAudioMuted(true); w.setOpacity(0); w.setIgnoreMouseEvents(true); w.showInactive(); w.loadURL('about:blank') }); app.on('window-all-closed', () => app.quit())
setInterval(() => { try { process.kill(${process.pid}, 0) } catch { app.exit() } }, 2000)`)
const app = await _electron.launch({ executablePath: 'K:/Hockey Game/node_modules/electron/dist/electron.exe', args: [main, '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] })
try {
  const page = await app.firstWindow(), W = { timeout: 400000 }
  page.on('pageerror', (e) => console.log('page error', e.message.slice(0, 200)))
  const go = async (at, hold) => {
    await page.addInitScript(([warm, hold]) => {
      for (const [k, v] of [['hockeyMatchRenderer', '3d'], ['hockeyMatchQuality', 'high'], ['hockeyMatchCamera', 'broadcast'], ['hockeyMatchPanel', 'stats'], ['hockeyMatchArtStyle', 'tvBroadcast'], ['hockeyMatchFramePacing', 'fastest'], ['hockeyMatchWarmCards', warm]]) localStorage.setItem(k, v)
      if (hold) { const st = window.setTimeout; window.setTimeout = (fn, ms, ...a) => { if (ms === 450) { window.__next = fn; return 0 } return st(fn, ms, ...a) } }
      window.__log = []
      const note = (what) => { window.__log.push({ t: performance.now(), at: window.__r3dViewer?.clockPos ?? -1, what }); performance.mark('log ' + what) }
      const text = (n) => `${n.className?.baseVal ?? n.className} ${(n.textContent ?? '').slice(0, 40)}`.trim()
      new MutationObserver((ms) => { for (const m of ms) {
        if (m.type === 'attributes') { note('warm step ' + m.target.getAttribute('data-warm-cards')); continue }
        for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches('[data-warm-cards]')) note('warm step 0'); else if (n.closest('[data-warm-cards]')) continue; else if (n.closest('.bc-layer,.bc-wipe') && !n.closest('.bc-scorebug')) note('card ' + text(n)) }
        for (const n of m.removedNodes) if (n.nodeType === 1 && n.matches('[data-warm-cards]')) note('warm gone') } }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-warm-cards'] })
    }, [warm, hold])
    await page.goto(`http://127.0.0.1:${server.address().port}/dev/broadcast-harness.html?r=3d&seed=3&days=0&fixture=3&at=${at}`, W)
  }
  const rec = () => page.evaluate(() => { const R = window.__r3dViewer, loop = R.animLoop; window.__rows = []; let last = 0; R.animLoop = function (t) { const a = performance.now(); loop.call(this, t); const e = performance.now(); performance.mark(`pic ${R.clockPos.toFixed(3)}`); window.__rows.push({ t: a, at: R.clockPos, gap: last ? t - last : 0, loop: e - a }); last = t } })
  const trace = () => app.evaluate(({ contentTracing }) => contentTracing.startRecording({ included_categories: ['gpu', 'blink.user_timing'], trace_buffer_size_in_kb: 300000 }))
  const programs = async (file) => { // (each compiled program goes to what was last put up)
    await app.evaluate(({ contentTracing }, to) => contentTracing.stopRecording(to), file)
    const d = JSON.parse(readFileSync(file, 'utf8')), ev = d.traceEvents ?? d, marks = ev.filter((e) => e.name?.startsWith('log ')).sort((a, b) => a.ts - b.ts), n = new Map()
    for (const e of ev) if (e.name === 'GrShaderCache::store') { const m = marks.filter((x) => x.ts <= e.ts).at(-1)?.name.slice(4) ?? 'before'; n.set(m, (n.get(m) ?? 0) + 1) }
    return n }
  if (part === 'look') {
    await go(60, true)
    await page.waitForFunction(() => window.__r3dViewer?.playing && document.querySelector('[data-warm-cards]') && window.__next, null, W)
    await page.evaluate(() => window.__r3dViewer.pause()); await page.waitForTimeout(1500)
    const box = await page.evaluate(() => { const b = document.querySelector('.match-canvas').getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: Math.min(b.height, innerHeight - b.y) } })
    const live = (await page.screenshot({ clip: box })).toString('base64')
    const cdp = await page.context().newCDPSession(page)
    for (let step = 0; step < +f('steps', 99); step++) {
      await page.waitForTimeout(900)
      if (!(await page.evaluate(() => !!document.querySelector('[data-warm-cards]')))) break
      const res = []
      for (const back of ['picture', '#000', '#808080', '#fff']) {
        await page.evaluate(([back, live]) => { document.querySelector('#back')?.remove(); const w = document.querySelector('[data-warm-cards]'), d = document.createElement('div'); d.id = 'back'; d.style.cssText = `position:absolute;inset:0;z-index:0;background:${back === 'picture' ? `url(data:image/png;base64,${live}) 0 0/100% auto` : back}`; w.parentElement.insertBefore(d, w); for (const x of document.querySelectorAll('.bc-layer')) if (!w.contains(x)) x.style.visibility = 'hidden' }, [back, live])
        const shot = async (o) => { await page.evaluate((o) => { document.querySelector('[data-warm-cards]').style.opacity = o }, o); await page.waitForTimeout(150); return page.screenshot({ clip: box }) }
        const none = await shot('0'), real = await shot('0.004'), full = back === 'picture' ? await shot('1') : null
        if (full) writeFileSync(join(out, `step${step}-full.png`), full), writeFileSync(join(out, `step${step}-real.png`), real)
        const diff = (a, b) => page.evaluate(async ([a, b]) => { const px = async (s) => { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data }
          const p = await px(a), q = await px(b); let most = 0, n = 0; for (let i = 0; i < p.length; i += 4) { const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])); if (d) n++; if (d > most) most = d } return [most, +((400 * n) / p.length).toFixed(1)] }, [a.toString('base64'), b.toString('base64')])
        res.push(`${back} ${(await diff(none, real)).join(' (')}%)${full ? `, at full strength ${(await diff(none, full))[0]}` : ''}`)
        await page.evaluate(() => { document.querySelector('[data-warm-cards]').style.opacity = '0.004' })
      }
      const hits = await page.evaluate(() => { document.querySelector('#back')?.remove(); const w = document.querySelector('[data-warm-cards]'), b = w.getBoundingClientRect(); let n = 0, all = 0; for (let x = b.left + 5; x < b.right; x += 20) for (let y = b.top + 5; y < Math.min(b.bottom, innerHeight); y += 20) { all++; if (document.elementsFromPoint(x, y).some((e) => w.contains(e))) n++ } return `${n} of ${all}` })
      const words = await page.evaluate(() => [...document.querySelectorAll('[data-warm-cards] *')].filter((e) => !e.children.length && e.textContent.trim()).map((e) => e.textContent.trim()))
      // (told to it: what is in the page's tree with the cards there and gone without them)
      const tree = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes.filter((n) => !n.ignored).map((n) => String(n.name?.value ?? '')).filter((w) => words.includes(w)).sort()
      const show = (v) => page.evaluate((v) => { document.querySelector('[data-warm-cards]').style.display = v }, v), there = await tree(); await show('none'); const gone = await tree(); await show('')
      const told = there.join('|') === gone.join('|') ? [] : there
      console.log(`step ${step}: ${res.join('; ')}; clicks caught ${hits}; ${words.length} texts, told to a screen reader: ${told.length ? told.join(' | ') : 'none'}`)
      await page.evaluate(() => { const g = window.__next; window.__next = null; g() })
    }
    console.log('pictures in', out)
  } else {
    const goal = 481.9
    if (part !== 'replay') await trace()
    await go(part === 'open' ? 0 : part === 'straight' ? goal - 1.2 : goal - 2, part === 'collide')
    if (part === 'open') { const title = { key: 'Key Moments', full: 'Full Game' }[f('mode', 'key')]; await page.getByText(title, { exact: true }).click(W); await page.evaluate((m) => performance.mark('log click ' + m) && window.__log.push({ t: performance.now(), at: -1, what: 'click ' + m }), title) }
    await page.waitForFunction(() => !!window.__r3dViewer, null, W); await rec()
    if (part === 'collide') {
      await page.evaluate((g) => { window.__most = {}; const iv = setInterval(() => { const go = window.__next; if (go && window.__r3dViewer.clockPos > g + 0.1) { window.__next = null; go() } }, 150)
        const look = () => { for (const q of ['.bc-lt', '.bc-tag:not(.small)', '.bc-tag.small', '.bc-lines']) { const n = [...document.querySelectorAll(q)].filter((e) => !e.closest('[data-warm-cards]')).length; window.__most[q] = Math.max(window.__most[q] ?? 0, n) } requestAnimationFrame(look) }; look(); setTimeout(() => clearInterval(iv), 60000) }, goal)
      await page.waitForFunction((t) => window.__r3dViewer.clockPos > t, goal + 7, { ...W, polling: 100 })
      console.log('most real ones up at once', JSON.stringify(await page.evaluate(() => window.__most)))
    }
    if (part !== 'replay') {
      await page.waitForTimeout(part === 'collide' ? 0 : +f('secs', 25) * 1000)
      const n = await programs(join(out, `${part}-${warm}.json`)), { log, rows } = await page.evaluate(() => ({ log: window.__log, rows: window.__rows })), t0 = log[0]?.t ?? 0
      console.log(`${part}, warm ${warm}: ${rows.length} pictures; programs before the first line ${n.get('before') ?? 0}`)
      log.filter((x) => !x.what.startsWith('card man')).forEach((x, i, log) => { const till = log[i + 1]?.t ?? x.t + 500, near = rows.filter((r) => r.t > x.t && r.t - r.gap < Math.max(till, x.t + 300)), g = near.sort((a, b) => b.gap - a.gap)[0]; const k = n.get(x.what) ?? 0; n.delete(x.what); console.log(`  ${((x.t - t0) / 1000).toFixed(2).padStart(6)} s  clock ${x.at.toFixed(1).padStart(6)}  ${x.what.padEnd(58)} programs ${String(k).padStart(2)}  longest picture ${g ? g.gap.toFixed(0) : '-'} (loop ${g ? g.loop.toFixed(0) : '-'})`) })
    } else {
      const cdp = await page.context().newCDPSession(page)
      await page.evaluate(() => { const R = window.__r3dViewer; window.__calls = []
        for (const k of ['setReplay', 'seekFraction', 'renderAt', 'forgetBodies', 'snapCameraToTarget', 'emit', 'play', 'setBoardHold', 'draw', 'renderFrame']) { const g = R[k]; if (typeof g !== 'function') continue; R[k] = function (...a) { const t = performance.now(); try { return g.apply(this, a) } finally { const d = performance.now() - t; if (d > 8) window.__calls.push({ t, k, d, at: R.clockPos }) } } } })
      await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 })
      await page.waitForFunction((t) => window.__r3dViewer.clockPos > t, goal + 2, { ...W, polling: 50 }); await cdp.send('Profiler.start')
      await page.waitForFunction(() => window.__rows.some((r, i, a) => i && r.at < a[i - 1].at - 3), null, { ...W, polling: 50 }); await page.waitForTimeout(1500)
      const { profile } = await cdp.send('Profiler.stop'); writeFileSync(join(out, 'replay.cpuprofile'), JSON.stringify(profile))
      await page.waitForFunction((t) => window.__r3dViewer.clockPos > t, goal + 9, { ...W, polling: 50 }).catch(() => {}); await page.waitForTimeout(2500)
      const { rows, calls } = await page.evaluate(() => ({ rows: window.__rows, calls: window.__calls }))
      rows.forEach((r, i) => { if (i && (Math.abs(r.at - rows[i - 1].at) > 2 || r.gap > 100)) { console.log(`picture ${rows[i - 1].at.toFixed(2)} > ${r.at.toFixed(2)}: gap ${r.gap.toFixed(0)}, loop ${r.loop.toFixed(0)}`); for (const c of calls) if (c.t >= r.t - 1 && c.t <= r.t + r.loop) console.log(`     ${c.k} ${c.d.toFixed(0)} ms, ${(c.t - r.t).toFixed(0)} ms in`) } })
    }
  }
} finally { await app.close(); server.close(); await new Promise((r) => setTimeout(r, 1500)); try { rmSync(prof, { recursive: true, force: true }) } catch { console.log('could not remove', prof) } }
