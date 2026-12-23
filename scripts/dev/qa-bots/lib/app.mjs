/**
 * QA bots — launch the BUILT Electron app fully isolated and watch it for trouble.
 *
 * Isolation (docs/QA-BOTS.md): HOCKEY_USER_DATA=<scratch dir per bot per run>,
 * HOCKEY_OFFSCREEN=1 (window parked off every display, click-through, no focus),
 * HOCKEY_MUTE=1 + --mute-audio (silent). `--user-data-dir` does NOT isolate this
 * app (main pins userData), so the env var is the only safe route.
 *
 * Every launch installs a page init script (QA_INIT) that records what the page
 * itself cannot report to Playwright: uncaught worker errors, `{type:'error'}`
 * worker replies, long tasks, and unhandled rejections. `drain()` hands the bot
 * everything that happened since its last call so it can pin events to a step.
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

/** Runs in the renderer before any app code (re-installed on every load). */
const QA_INIT = `(() => {
  if (window.__qa) return
  // A pad plugged into this PC must not steer the hidden app.
  try { Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true }) } catch {}
  const qa = window.__qa = { workerErrors: [], workerReplies: [], longTasks: [], rejections: [], t0: performance.now() }
  const push = (arr, v) => { arr.push(v); if (arr.length > 400) arr.shift() }
  try {
    const Native = window.Worker
    if (Native) {
      window.Worker = class QaWorker extends Native {
        constructor(url, opts) {
          super(url, opts)
          this.addEventListener('error', (e) => push(qa.workerErrors, { at: performance.now(), kind: 'uncaught', message: String(e.message || e.type), file: String(e.filename || '') + ':' + (e.lineno || '') }))
          this.addEventListener('messageerror', () => push(qa.workerErrors, { at: performance.now(), kind: 'messageerror', message: 'worker message could not be deserialised' }))
          this.addEventListener('message', (e) => {
            const d = e && e.data
            if (d && typeof d === 'object' && d.type === 'error') push(qa.workerReplies, { at: performance.now(), message: String(d.message || '').slice(0, 300) })
          })
        }
      }
    }
  } catch (err) { push(qa.workerErrors, { at: 0, kind: 'qa-hook', message: String(err) }) }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.duration >= 200) push(qa.longTasks, { at: e.startTime, ms: Math.round(e.duration) })
    }).observe({ type: 'longtask', buffered: true })
  } catch {}
  window.addEventListener('unhandledrejection', (e) => push(qa.rejections, { at: performance.now(), message: String((e.reason && (e.reason.stack || e.reason.message)) || e.reason).slice(0, 600) }))
})()`

/** Console noise that is not a bug in the game (Chromium/Electron chatter). */
const CONSOLE_IGNORE = [
  /Electron Security Warning/i,
  /DevTools/i,
  /Autofill\./,
  /Download the React DevTools/i,
  /\[vite\]/i,
]

export class AppSession {
  constructor({ root, userData, width = 1366, height = 768, log = () => {} }) {
    this.root = root
    this.userData = userData
    this.width = width
    this.height = height
    this.log = log
    this.app = null
    this.win = null
    this.events = [] // { at: Date.now(), type, text }
    this.closedUnexpectedly = false
    this.expectClose = false
  }

  record(type, text) {
    this.events.push({ at: Date.now(), type, text: String(text).slice(0, 2000) })
  }

  async launch() {
    mkdirSync(this.userData, { recursive: true })
    const env = { ...process.env, HOCKEY_USER_DATA: this.userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.HOCKEY_VIEWER_PROBE
    this.expectClose = false
    this.closedUnexpectedly = false
    const t0 = Date.now()
    this.app = await _electron.launch({
      args: [join(this.root, 'out', 'main', 'index.js'), '--mute-audio'],
      cwd: this.root,
      env,
      timeout: 90000,
    })
    const proc = this.app.process()
    proc.stderr?.on('data', (b) => {
      for (const line of String(b).split(/\r?\n/)) {
        // (-3) is ERR_ABORTED: our own reload right after launch, not a failure.
        if (/\(-3 /.test(line)) continue
        if (/render process gone|renderer failed to load|Uncaught|FATAL|crash/i.test(line)) this.record('main-error', line)
      }
    })
    this.app.on('close', () => {
      if (!this.expectClose) { this.closedUnexpectedly = true; this.record('app-closed', 'the app process exited without being asked to') }
    })
    this.win = await this.app.firstWindow({ timeout: 90000 })
    await this.attach(this.win)
    // Install the init script and reload once so it is live on the first page.
    await this.win.addInitScript(QA_INIT).catch(() => {})
    await this.win.reload({ waitUntil: 'domcontentloaded' }).catch(() => {})
    await this.win.evaluate(QA_INIT).catch(() => {})
    await this.setSize(this.width, this.height)
    this.launchMs = Date.now() - t0
    return this.win
  }

  async attach(win) {
    win.on('console', (m) => {
      const t = m.type()
      if (t !== 'error' && t !== 'warning') return
      const text = m.text()
      if (CONSOLE_IGNORE.some((r) => r.test(text))) return
      this.record(t === 'error' ? 'console-error' : 'console-warn', text)
    })
    win.on('pageerror', (e) => this.record('pageerror', e.stack || e.message || String(e)))
    win.on('crash', () => this.record('crash', 'renderer process crashed'))
  }

  async setSize(w, h) {
    this.width = w
    this.height = h
    try {
      const bw = await this.app.browserWindow(this.win)
      await bw.evaluate((b, [ww, hh]) => { b.setContentSize(ww, hh) }, [w, h])
      await this.win.waitForTimeout(250)
      // The off-screen window does not always take the size (Windows clamps
      // windows parked outside every display); emulate the viewport instead so
      // the layout checks measure exactly WxH.
      const got = await this.win.evaluate(() => [innerWidth, innerHeight])
      if (got[0] !== w || got[1] !== h) {
        await this.win.setViewportSize({ width: w, height: h })
        await this.win.waitForTimeout(250)
      }
    } catch { /* window gone — the caller notices */ }
  }

  /** Pull renderer-side QA records and return every event since the last drain. */
  async drain() {
    try {
      const qa = await this.win.evaluate(() => {
        const q = window.__qa
        if (!q) return null
        const out = { workerErrors: q.workerErrors.splice(0), workerReplies: q.workerReplies.splice(0), longTasks: q.longTasks.splice(0), rejections: q.rejections.splice(0) }
        return out
      })
      if (qa) {
        for (const e of qa.workerErrors) this.record('worker-error', `${e.kind}: ${e.message} ${e.file ?? ''}`)
        for (const e of qa.workerReplies) this.record('worker-reply-error', e.message)
        for (const e of qa.rejections) this.record('unhandled-rejection', e.message)
        for (const e of qa.longTasks) this.record('long-task', `${e.ms}ms`)
      }
    } catch { /* page navigating or gone */ }
    const out = this.events
    this.events = []
    return out
  }

  alive() {
    return !!this.app && !this.closedUnexpectedly && !!this.win && !this.win.isClosed()
  }

  async close() {
    this.expectClose = true
    try { await this.app?.close() } catch { /* already gone */ }
    this.app = null
    this.win = null
  }
}
