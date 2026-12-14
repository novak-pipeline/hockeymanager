/**
 * QA bots — the issue collector.
 *
 * An issue has a FINGERPRINT that survives across nights: kind + screen +
 * a normalised title (digits, dates, money and names folded away), so the same
 * clipped label on the Finances screen is one issue whether it reads $64.2M or
 * $71.9M tonight. The first occurrence in a run gets a screenshot and the
 * console excerpt; later ones only bump the count and add a sample.
 */
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

export const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 }

export function normalise(s) {
  return String(s ?? '')
    .replace(/\$-?[\d.,]+[KMB]?/g, '$N')
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}(, \d{4})?/g, 'DATE')
    .replace(/\d+(\.\d+)?/g, 'N')
    .replace(/\p{Lu}[\p{Ll}'’]+ \p{Lu}[\p{Ll}'’]+(-\p{Lu}\p{Ll}+)?/gu, 'Name')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

export function fingerprint(kind, screen, key) {
  // "Club Info › History → after "Viktor Holm"" is the same screen as the bare one.
  const scr = String(screen ?? '').split(' → ')[0]
  return createHash('sha1').update(`${kind}|${normalise(scr)}|${normalise(key)}`).digest('hex').slice(0, 12)
}

export class IssueLog {
  constructor({ outDir, bot, seed }) {
    this.outDir = outDir
    this.bot = bot
    this.seed = seed
    this.shotDir = join(outDir, 'shots')
    mkdirSync(this.shotDir, { recursive: true })
    this.issues = new Map()
    this.trail = [] // breadcrumb: what the bot did, newest last
    this.context = [] // fixed start facts (seed, club)
    this.stepLog = join(outDir, `${bot}-steps.log`)
    this.console = [] // rolling console excerpt
    this.counters = { screensVisited: 0, controlsClicked: 0, scans: 0, advances: 0, saves: 0, relaunches: 0 }
  }

  step(text) {
    const line = `${new Date().toISOString().slice(11, 19)} ${text}`
    this.trail.push(text)
    if (this.trail.length > 400) this.trail.shift()
    try { appendFileSync(this.stepLog, line + '\n') } catch { /* best effort */ }
  }

  /** Fold consecutive Continue presses into one breadcrumb ("Continue ×12, Jun 22 → Jul 3"). */
  stepAdvance(fromDate, toDate, label) {
    const last = this.trail[this.trail.length - 1]
    const m = last && last.match(/^Press Continue ×(\d+) \(from (.+?) to .+?\)/)
    const text = m
      ? `Press Continue ×${Number(m[1]) + 1} (from ${m[2]} to ${toDate}; last button "${label}")`
      : `Press Continue ×1 (from ${fromDate} to ${toDate}; last button "${label}")`
    if (m) this.trail[this.trail.length - 1] = text
    else this.trail.push(text)
    try { appendFileSync(this.stepLog, `${new Date().toISOString().slice(11, 19)} advance ${fromDate} → ${toDate} via "${label}"\n`) } catch { /* best effort */ }
  }

  noteEvents(events) {
    for (const e of events) {
      if (e.type === 'long-task') continue
      this.console.push(`[${e.type}] ${e.text}`)
    }
    if (this.console.length > 60) this.console.splice(0, this.console.length - 60)
  }

  /** Steps to reproduce: the fixed context plus the last N breadcrumbs, compacted. */
  repro(n = 14) {
    const tail = []
    for (const s of this.trail.slice(-n * 3)) {
      const last = tail[tail.length - 1]
      if (last && last.text === s) last.n++
      else tail.push({ text: s, n: 1 })
    }
    return [...this.context, ...tail.slice(-n).map((t) => (t.n > 1 ? `${t.text} (×${t.n})` : t.text))]
  }

  /**
   * Record an issue. `win` (optional) is screenshotted on first sight.
   * Returns true when this is the first time this run saw it.
   */
  async add({ kind, severity, screen, phase = '', title, detail = '', key = title, win = null, console: cons = null, extra = null }) {
    const fp = fingerprint(kind, screen, key)
    const ex = this.issues.get(fp)
    if (ex) {
      ex.count++
      if (ex.samples.length < 4 && detail && !ex.samples.includes(detail)) ex.samples.push(detail)
      return false
    }
    let screenshot = null
    if (win && !win.isClosed()) {
      const file = `${this.bot}-${String(this.issues.size + 1).padStart(3, '0')}-${kind}.png`
      try {
        await win.screenshot({ path: join(this.shotDir, file), timeout: 8000 })
        screenshot = `shots/${file}`
      } catch { /* window gone */ }
    }
    this.issues.set(fp, {
      fp, kind, severity, screen, phase, title, detail, samples: detail ? [detail] : [],
      bot: this.bot, seed: this.seed, count: 1, steps: this.repro(), screenshot,
      console: (cons ?? this.console.slice(-8)).slice(-12), extra,
      at: new Date().toISOString(),
    })
    return true
  }

  save(extra = {}) {
    const data = { bot: this.bot, seed: this.seed, counters: this.counters, issues: [...this.issues.values()], ...extra }
    writeFileSync(join(this.outDir, `${this.bot}-issues.json`), JSON.stringify(data, null, 2))
    return data
  }
}
