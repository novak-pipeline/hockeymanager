/**
 * SAVER bot — plays its own career through the year and, once per period,
 * saves to a named slot, QUITS the app, relaunches it on the same scratch
 * profile, loads the slot from the title screen and compares what the GM can
 * see before and after: the topbar (date, phase, record, Continue label), the
 * roster table, the standings, the finances figures, the line board and the
 * inbox badge. Then it presses Continue once to prove the loaded career moves.
 * Every other period it also checks the title screen's one-click "Continue"
 * (the autosave/resume route) instead of the named slot.
 */
import { playYear } from '../lib/year.mjs'
import { readTopbar } from '../lib/detect.mjs'
import { slug } from '../lib/drive.mjs'

/** What the GM sees, reduced to comparable text. */
async function snapshot(d) {
  const snap = {}
  snap['sidebar.badges'] = await d.win.evaluate(() => Array.from(document.querySelectorAll('nav.sidebar button.sidebar-item')).map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()).join(' | ')).catch(() => '')
  const tableRows = async () => d.win.evaluate(() => Array.from(document.querySelectorAll('.shell-main table tbody tr')).slice(0, 40).map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim())).catch(() => [])
  if ((await d.visit('Roster', { checkIt: false })).ok) snap['roster.rows'] = await tableRows()
  if ((await d.visit('Competitions', { checkIt: false })).ok) {
    if ((await d.clickTab('Standings')).ok) snap['standings.rows'] = await tableRows()
  }
  if ((await d.visit('Finances', { checkIt: false })).ok) {
    snap['finances.money'] = await d.win.evaluate(() => ((document.querySelector('.shell-main')?.innerText || '').match(/-?\$[\d.,]+[KMB]?/g) || []).slice(0, 40)).catch(() => [])
  }
  if ((await d.visit('Tactics', { checkIt: false })).ok) {
    snap['tactics.text'] = await d.win.evaluate(() => (document.querySelector('.shell-main')?.innerText || '').replace(/\s+/g, ' ').replace(/✓ Auto-saved|Saving…/g, '').slice(0, 3000)).catch(() => '')
  }
  await d.goHome()
  // The top bar last: straight after a press it can still show the day before, and just after a load nothing yet.
  await d.waitIdle()
  let t = await readTopbar(d.win)
  for (let i = 0, same = 0; i < 40 && same < 3; i++) {
    await d.win.waitForTimeout(250)
    const n = await readTopbar(d.win)
    same = n.record && n.date === t.date && n.record === t.record && n.cont === t.cont ? same + 1 : 0
    t = n
  }
  for (const k of ['date', 'phase', 'season', 'record', 'club', 'cont']) snap[`topbar.${k}`] = t[k]
  return snap
}

function diff(a, b) {
  const out = []
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = JSON.stringify(a[k] ?? null)
    const y = JSON.stringify(b[k] ?? null)
    if (x === y) continue
    if (Array.isArray(a[k]) && Array.isArray(b[k])) {
      const i = a[k].findIndex((v, j) => v !== b[k][j])
      const at = i < 0 ? Math.min(a[k].length, b[k].length) : i
      out.push({ field: k, before: `[${a[k].length} rows] row ${at + 1}: ${String(a[k][at] ?? '(none)').slice(0, 220)}`, after: `[${b[k].length} rows] row ${at + 1}: ${String(b[k][at] ?? '(none)').slice(0, 220)}` })
    } else {
      let i = 0
      while (i < x.length && x[i] === y[i]) i++
      out.push({ field: k, before: x.slice(Math.max(0, i - 60), i + 160), after: y.slice(Math.max(0, i - 60), i + 160) })
    }
  }
  return out
}

export async function runSaver(d, { seed, clubIndex, budgetMs, days }) {
  const career = await d.startCareer({ seed, clubIndex })
  let trips = 0

  async function roundTrip(period) {
    trips++
    const useResume = trips % 2 === 0
    const name = `qa ${slug(period)}`
    const before = await snapshot(d)
    // ── save ──
    await d.closeModalIfAny() // a press conference or call can pop up mid-snapshot
    try {
      await d.win.click('.topnav-actions button:has-text("Saves")', { timeout: 4000 })
      await d.win.waitForSelector('.savemgr', { timeout: 6000 })
      await d.check('Save manager')
      await d.win.fill('.savemgr-new input', name)
      const t0 = Date.now()
      await d.win.click('.savemgr-new button:has-text("Save to a new slot")', { timeout: 4000 })
      await d.win.waitForSelector(`.savemgr-row:has-text("${name}")`, { timeout: 60000 })
      const ms = Date.now() - t0
      d.log.counters.saves++
      d.log.step(`Saves → save to slot "${name}" (${ms}ms)`)
      if (ms > 10000) await d.log.add({ kind: 'slow-save', severity: 'medium', screen: 'Save manager', phase: d.phase, title: `Saving took ${(ms / 1000).toFixed(0)}s`, key: 'slow-save', win: d.win })
      await d.collect('Save manager')
      await d.win.click('.savemgr .modal-close', { timeout: 3000 }).catch(() => d.closeModal())
    } catch (e) {
      await d.collect('Save manager')
      await d.log.add({ kind: 'save-failed', severity: 'critical', screen: 'Save manager', phase: d.phase, title: 'Saving to a named slot failed', key: 'save-failed', detail: String(e.message ?? e).split('\n')[0], win: d.win })
      return
    }
    // ── quit + relaunch ──
    d.log.step('Quit the app')
    await d.s.close()
    d.log.counters.relaunches++
    await d.s.launch()
    d.log.step(`Relaunch the app (${d.s.launchMs}ms)`)
    try {
      await d.win.waitForSelector('.title-menu', { timeout: 60000 })
      await d.collect('title (relaunch)')
      await d.check('title (relaunch)')
      const t0 = Date.now()
      if (useResume) {
        // The hero "Continue" button resumes the newest save.
        const hero = d.win.locator('.title-item').first()
        const txt = ((await hero.textContent()) || '').replace(/\s+/g, ' ')
        if (!/continue/i.test(txt)) await d.log.add({ kind: 'save-mismatch', severity: 'high', screen: 'title', phase: d.phase, title: 'After saving and quitting, the title screen offers no "Continue"', key: 'no-resume', detail: txt.slice(0, 200), win: d.win })
        await hero.click()
        d.log.step('Title → Continue (resume newest save)')
      } else {
        await d.win.click('.title-item:has-text("Load career")', { timeout: 5000 })
        await d.win.waitForSelector(`.savemgr-row:has-text("${name}")`, { timeout: 15000 })
        await d.check('Load manager')
        await d.win.click(`.savemgr-row:has-text("${name}") button:has-text("Load")`)
        d.log.step(`Title → Load career → "${name}" → Load`)
      }
      await d.win.waitForSelector('.topnav', { timeout: 300000 })
      await d.settle(5000)
      const ms = Date.now() - t0
      d.screen = 'shell (after load)'
      await d.collect('after load')
      if (ms > 20000) await d.log.add({ kind: 'slow-load', severity: 'medium', screen: 'Load', phase: d.phase, title: `Loading the save took ${(ms / 1000).toFixed(0)}s`, key: 'slow-load', win: d.win })
    } catch (e) {
      await d.collect('load')
      await d.log.add({ kind: 'save-failed', severity: 'critical', screen: 'Load', phase: d.phase, title: `Could not load the saved career back (${useResume ? 'title Continue' : 'Load career'})`, key: `load-failed ${useResume}`, detail: String(e.message ?? e).split('\n')[0], win: d.win })
      throw e
    }
    const after = await snapshot(d)
    const diffs = diff(before, after)
    for (const x of diffs) {
      await d.log.add({
        kind: 'save-mismatch', severity: /^topbar|roster|standings/.test(x.field) ? 'high' : 'medium', screen: x.field.split('.')[0], phase: d.phase,
        title: `Save/load changed ${x.field}`, key: `${x.field}`,
        detail: `period: ${period}; route: ${useResume ? 'title Continue' : 'Load career'}\nBEFORE: ${x.before}\nAFTER:  ${x.after}`, win: d.win,
      })
    }
    d.log.step(`Compared ${Object.keys(before).length} fields after reload: ${diffs.length} differ`)
    // Does the loaded career still move? (a press may first open a gate or the
    // market without moving the date, so give it a few presses)
    let movedAfterLoad = false
    let lastLabel = ''
    for (let k = 0; k < 5 && !movedAfterLoad; k++) {
      const r = await d.advance({ gateStyle: 'delegate' })
      lastLabel = r.top.cont
      movedAfterLoad = r.moved
    }
    await d.collect('Continue after load')
    if (!movedAfterLoad) await d.log.add({ kind: 'dead-end', severity: 'critical', screen: 'after load', phase: d.phase, title: 'Loaded career cannot advance', key: 'load-noadvance', detail: `label "${lastLabel}" after 5 presses`, win: d.win })
  }

  const res = await playYear(d, {
    budgetMs,
    days,
    gateStyle: 'delegate',
    onPeriod: async (period) => {
      await roundTrip(period)
    },
  })
  return { club: career.club, ...res }
}
