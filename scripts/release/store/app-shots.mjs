// Store screenshots from the real built app at 1920x1080 (docs/STEAM-PAGE.md). A scratch profile only, off every display, silent.
//   HOCKEY_USER_DATA=<scratch> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 node scripts/release/store/app-shots.mjs <outDir> <jobs.json>
// jobs: [{ "save": "y6-midseason", "steps": [ {"nav":"Tactics"}, {"click":"<selector>"}, {"key":"Escape"}, {"js":"<in the page>"},
//   {"partner":"Boston"}, {"pick":[0,"<name>"]} (the trade desk: 0 = ours, 1 = theirs),
//   {"go":"<name in the Ctrl+K palette>"}, {"wait":800}, {"shot":"tactics"} ] }]; a step that fails is printed and the next one is tried.
// {"film":"draft","acts":[{"to":"<selector>","secs":0.8},{"click":true},{"wait":1.2},{"type":"text","secs":1},{"drag":"<selector>","secs":1},{"js":"..."}]} records
//   <outDir>/draft.mp4 at 60 frames a second on a stepped clock, with a drawn cursor that really moves and clicks. "scale": 2 on the job films at 3840x2160,
//   so the cut can close in on a part and stay sharp. The page's timers and animations move 1/60 s a frame; the sim's worker answers in real time.
// An act {"box":"<name>","of":"<selector>","n":0} prints where a part stands, as parts of the picture: trailer.py's `focus` and `view` are written from it.
// "zoom": 1.5 lays the app out as in a 1280x720 window and draws it at 1920x1080, so a store thumbnail can be read.
import { _electron } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stepFrames } from '../../dev/step-frames.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const [out, file] = process.argv.slice(2)
if (!process.env.HOCKEY_USER_DATA || process.env.HOCKEY_OFFSCREEN !== '1') throw new Error('needs HOCKEY_USER_DATA (scratch) and HOCKEY_OFFSCREEN=1')
mkdirSync(out, { recursive: true })
const FPS = 60
/** Set up once a page: the cursor picture and the clock that animations are stepped by. */
const stage = () => {
  if (window.__film) return
  const c = document.createElement('div')
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:0;height:0'
  c.innerHTML = '<i style="position:absolute;width:44px;height:44px;margin:-22px;border-radius:50%;border:3px solid #fff;opacity:0"></i><svg width="30" height="38" viewBox="0 0 30 38" style="position:absolute;left:-2px;top:-2px;overflow:visible;filter:drop-shadow(0 2px 3px #000a)"><path d="M2 2v27l6.6-6 4.6 10.6 5-2.2-4.6-10.4H23z" fill="#fff" stroke="#111" stroke-width="2" stroke-linejoin="round"/></svg>'
  document.body.append(c)
  const seen = new WeakMap()
  window.__film = {
    at(x, y, press) { c.style.transform = `translate(${x}px,${y}px)`; const r = c.firstChild; r.style.opacity = press > 0 ? 1 - press : 0; r.style.transform = `scale(${0.4 + press})`; c.lastChild.style.transform = press > 0 && press < 0.35 ? 'scale(.86)' : '' },
    step(dt) {
      for (const a of document.getAnimations()) {
        const t = (seen.get(a) ?? Number(a.currentTime ?? 0)) + (seen.has(a) ? dt : 0)
        if (!seen.has(a)) a.pause()
        seen.set(a, t)
        const end = a.effect?.getComputedTiming().endTime ?? 0
        if (Number.isFinite(end) && t >= end) a.finish(); else a.currentTime = t
      }
    },
    // A browser starts no drag of its own on a stepped clock, and a screenshot leaves the carried picture out: the page gets the same events, and the picture is drawn.
    lift(x, y) {
      const el = document.elementFromPoint(x, y)?.closest('[draggable=true]')
      if (!el) throw new Error('nothing to drag here')
      const part = el.matches('tr') ? el.querySelector('td > *') : el // (a table row is carried as its first cell)
      const b = part.getBoundingClientRect(), g = part.cloneNode(true)
      g.style.cssText += `;position:absolute;left:${b.left - x}px;top:${b.top - y}px;width:${b.width}px;height:${b.height}px;opacity:.85;box-shadow:0 8px 24px #000c;background:#1c2740;border-radius:6px`
      c.insertBefore(g, c.lastChild)
      this.held = { el, g, data: new DataTransfer(), over: null }
      this.tell(el, 'dragstart', x, y)
    },
    tell(el, type, x, y) { el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: this.held.data })) },
    carry(x, y) {
      const h = this.held, el = document.elementFromPoint(x, y)
      if (el !== h.over) { if (h.over) this.tell(h.over, 'dragleave', x, y); if (el) this.tell(el, 'dragenter', x, y); h.over = el }
      if (el) this.tell(el, 'dragover', x, y)
    },
    drop(x, y) { const h = this.held; if (h.over) this.tell(h.over, 'drop', x, y); this.tell(h.el, 'dragend', x, y); h.g.remove(); this.held = null },
    off() { c.remove(); delete window.__film; for (const a of document.getAnimations()) if (a.playState === 'paused') a.play() },
  }
}
async function film(win, cdp, path, acts, start) {
  await win.evaluate(stage)
  await win.clock.install()
  await win.clock.pauseAt(await win.evaluate(() => Date.now() + 200))
  const step = await stepFrames(win, FPS)
  const enc = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-an', '-c:v', 'libx264', '-threads', '6', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', path], { stdio: ['pipe', 'inherit', 'inherit'] })
  let [x, y] = start, press = 0, n = 0, held = false
  const frame = async () => {
    if (press > 0) press = press + 1 / 24 >= 1 ? 0 : press + 1 / 24
    await step()
    await win.evaluate(([a, b, p, dt]) => { window.__film.at(a, b, p); window.__film.step(dt) }, [x, y, press, 1000 / FPS])
    const jpg = Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96 })).data, 'base64')
    if (!enc.stdin.write(jpg)) await new Promise((ok) => enc.stdin.once('drain', ok))
    n++
  }
  const go = async (sel, secs) => {
    const box = Array.isArray(sel) ? null : await win.locator(sel).first().boundingBox({ timeout: 4000 })
    const [ax, ay, bx, by] = [x, y, box ? box.x + box.width / 2 : sel[0], box ? box.y + box.height / 2 : sel[1]]
    const k = Math.max(1, Math.round(secs * FPS)), bow = Math.min(40, Math.hypot(bx - ax, by - ay) * 0.08)
    for (let i = 1; i <= k; i++) { const t = i / k, e = t * t * t * (t * (6 * t - 15) + 10); x = ax + (bx - ax) * e; y = ay + (by - ay) * e - Math.sin(Math.PI * e) * bow; if (held) await win.evaluate(([a, b]) => window.__film.carry(a, b), [x, y]); else await win.mouse.move(x, y); await frame() }
  }
  const marks = []
  try {
    for (const a of acts) {
      if (a.mark) marks.push([a.mark, n / FPS])
      if (a.to) await go(a.to, a.secs ?? 0.8)
      if (a.click) { press = 0.01; await win.mouse.down(); await frame(); await frame(); await win.mouse.up(); marks.push(['click', n / FPS]) }
      if (a.drag) { await win.evaluate(([p, q]) => window.__film.lift(p, q), [x, y]); held = true; await frame(); await go(a.drag, a.secs ?? 1); press = 0.01; await win.evaluate(([p, q]) => window.__film.drop(p, q), [x, y]); held = false; marks.push(['drop', n / FPS]) }
      if (a.type) for (const ch of a.type) { await win.keyboard.type(ch); for (let i = 0; i < Math.round(((a.secs ?? 1) * FPS) / a.type.length); i++) await frame() }
      if (a.key) await win.keyboard.press(a.key)
      if (a.js) await win.evaluate(a.js)
      if (a.box) { const b = await win.locator(a.of).nth(a.n ?? 0).boundingBox({ timeout: 4000 }).catch(() => null), v = await win.evaluate(() => [innerWidth, innerHeight]); marks.push([a.box, n / FPS, ...(b ? [b.x / v[0], b.y / v[1], (b.x + b.width) / v[0], (b.y + b.height) / v[1]].map((q) => +q.toFixed(4)) : ['not there'])]) }
      if (a.real) await win.waitForTimeout(a.real) // let the worker finish while the picture stands
      for (let i = 0; i < Math.round((a.wait ?? 0) * FPS); i++) await frame()
    }
  } finally {
    enc.stdin.end()
    await new Promise((ok) => enc.on('close', ok))
    await win.evaluate(() => window.__film?.off())
    await step.off()
    await win.clock.resume()
  }
  console.log('film', path, (n / FPS).toFixed(2), 's', JSON.stringify(marks))
}

for (const job of JSON.parse(readFileSync(file, 'utf8'))) {
  const zoom = job.zoom ?? 1
  const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root })
  try {
    const win = await app.firstWindow()
    win.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 200)))
    const cdp = await app.context().newCDPSession(win)
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: Math.round(1920 / zoom), height: Math.round(1080 / zoom), deviceScaleFactor: zoom * (job.scale ?? 1), mobile: false })
    await win.waitForSelector('.title-menu', { timeout: 60000 })
    await win.waitForTimeout(1500)
    if (job.save) { // without one the steps begin at the title menu
      await win.click('.title-item:has-text("Load career")', { timeout: 10000 })
      await win.locator('.savemgr-row', { hasText: job.save }).first().locator('button:has-text("Load")').first().click({ timeout: 20000 })
      await win.waitForSelector('nav.sidebar', { timeout: 180000 })
      await win.waitForTimeout(3000)
    }
    // what waits for him on the way in (a reporter, last year's Wrapped, notes for new players) is answered or closed first
    const clear = async () => {
      for (let i = 0; i < 8; i++) {
        let hit = false
        for (const q of ['button:has-text("Send the PR director")', 'button:text-is("Skip")', 'button:has-text("Let it ring")', 'text=Turn off notes', 'button:has-text("Continue the day")', 'button:has-text("Got it")']) {
          try { await win.locator(q).first().click({ timeout: 350 }); hit = true; await win.waitForTimeout(900) } catch { /* not there */ }
        }
        if (!hit) break
      }
    }
    if (job.save) { await win.waitForTimeout(job.settle ?? 7000); await clear() }
    for (const s of job.steps) {
      try {
        if (s.nav) { await win.locator('nav.sidebar button.sidebar-item', { has: win.locator(`.sidebar-label:text-is("${s.nav}")`) }).first().click({ timeout: 4000 }); await win.waitForTimeout(1500) }
        if (s.go) { await win.keyboard.press('Control+k'); await win.waitForTimeout(400); await win.keyboard.type(s.go); await win.waitForTimeout(700); await win.keyboard.press('Enter'); await win.waitForTimeout(1500) }
        if (s.click) await win.locator(s.click).first().click({ timeout: s.t ?? 15000 })
        if (s.partner) { await win.locator('button.select').first().click({ timeout: 20000 }); await win.locator('button', { hasText: s.partner }).last().click({ timeout: 20000 }); await win.waitForTimeout(1200) }
        if (s.pick) {
          // (his row, not his name: the name opens his profile)
          const [side, name] = s.pick, find = win.locator('input[placeholder="Find a player…"]').nth(side)
          await find.fill(name); await win.waitForTimeout(500)
          const hit = await find.evaluate((el, who) => { const b = [...(el.closest('.stack')?.querySelectorAll('button') ?? [])].find((x) => x.textContent?.includes(who)); b?.click(); return !!b }, name)
          if (!hit) throw new Error(`no row for ${name}`)
          await win.waitForTimeout(500); await find.fill('')
        }
        if (s.hover) await win.locator(s.hover).first().hover({ timeout: 4000 })
        if (s.clear) await clear()
        if (s.key) await win.keyboard.press(s.key)
        if (s.js) console.log('js', JSON.stringify(await win.evaluate(s.js))?.slice(0, s.max ?? 1500))
        if (s.wait) await win.waitForTimeout(s.wait)
        if (s.film) {
          await film(win, cdp, join(out, `${s.film}.mp4`), s.acts, s.start ?? [960 / zoom, 620 / zoom])
          writeFileSync(join(out, `${s.film}.txt`), await win.evaluate(() => document.body.innerText))
        }
        if (s.shot) {
          await win.mouse.move(1918 / zoom, 1078 / zoom)
          await win.waitForTimeout(700)
          // (the page's own screenshot comes out at the laid-out size, not at 1920)
          writeFileSync(join(out, `${s.shot}.png`), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
          // what the screen says, to look for real names in
          writeFileSync(join(out, `${s.shot}.txt`), await win.evaluate(() => document.body.innerText))
          console.log('shot', s.shot)
        }
      } catch (e) { console.log('  no', JSON.stringify(s).slice(0, 120), e.message.split('\n')[0].slice(0, 160)); if (s.nav) { await win.screenshot({ path: join(out, 'stuck.png') }); break } }
    }
  } finally { await app.close() }
}
