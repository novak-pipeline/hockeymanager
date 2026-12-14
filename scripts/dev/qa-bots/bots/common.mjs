/**
 * QA bots — shared moves: touring every screen and tab, checking a screen at
 * the second window size, opening player profiles, a seeded RNG.
 */
import { viewFingerprint } from '../lib/detect.mjs'

export const SIZES = { small: [1366, 768], large: [1920, 1080] }

export function rng(seed) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Re-run the layout checks at 1920×1080, then go back to the working size. */
export async function checkLarge(d, where) {
  const [w0, h0] = [d.s.width, d.s.height]
  await d.s.setSize(...SIZES.large)
  await d.settle(1500)
  await d.check(where, { size: '1920x1080' })
  await d.s.setSize(w0, h0)
  await d.settle(800)
}

/**
 * Visit every sidebar destination and every tab on it, checking each.
 * `perScreen(label, tab)` runs on each screen/tab (clicker uses it).
 * `large`: also check each at 1920×1080.
 */
export async function tour(d, { perScreen = null, large = false, skip = [] } = {}) {
  const labels = await d.sidebarLabels()
  if (!labels.length) {
    await d.log.add({ kind: 'dead-end', severity: 'critical', screen: d.screen, phase: d.phase, title: 'Sidebar missing — no way to navigate', key: 'no-sidebar', win: d.win })
    return
  }
  for (const label of labels) {
    if (!d.s.alive() || (d.deadline && Date.now() > d.deadline)) return
    if (skip.some((s) => s.test(label))) continue
    const v = await d.visit(label)
    if (!v.ok) continue
    if (large) await checkLarge(d, label)
    if (perScreen) await perScreen(label, null)
    const tabs = await d.tabLabels()
    for (const tab of tabs.slice(0, 12)) {
      if (!d.s.alive()) return
      const active = await d.win.locator(`nav.subtabbar > button.subtab.active, .shell-main .tabs > button.tab.active`).filter({ hasText: tab }).count().catch(() => 0)
      if (active) continue
      const r = await d.clickTab(tab)
      if (!r.ok) continue
      const where = `${label} › ${tab}`
      d.screen = where
      if (!r.changed) await d.log.add({ kind: 'dead-control', severity: 'medium', screen: where, phase: d.phase, title: `Tab "${tab}" changes nothing`, key: `tab ${tab}`, detail: 'the view fingerprint was identical before and after the click', win: d.win })
      await d.check(where)
      if (large) await checkLarge(d, where)
      if (perScreen) await perScreen(label, tab)
    }
  }
}

/** Open `n` player profiles from the Roster, checking each. */
export async function openProfiles(d, n = 2, pick = Math.random) {
  if (!(await d.visit('Roster', { checkIt: false })).ok) return 0
  const links = d.win.locator('.shell-main .player-link')
  const total = await links.count().catch(() => 0)
  let opened = 0
  for (let i = 0; i < n && total; i++) {
    const k = Math.floor(pick() * total)
    const name = ((await links.nth(k).textContent().catch(() => '')) || '').trim()
    const before = await viewFingerprint(d.win, { markup: true })
    try { await links.nth(k).click({ timeout: 2500 }) } catch { continue }
    const ms = await d.settle(10000)
    const after = await viewFingerprint(d.win, { markup: true })
    d.screen = 'Player profile'
    d.log.step(`Roster → open player profile "${name}"`)
    await d.collect('Player profile')
    if (before === after) await d.log.add({ kind: 'dead-control', severity: 'high', screen: 'Roster', phase: d.phase, title: 'Clicking a player name does not open his profile', key: 'player-link', detail: name, win: d.win })
    if (ms > d.slowMs) await d.log.add({ kind: 'slow-screen', severity: 'medium', screen: 'Player profile', phase: d.phase, title: `Player profile took ${(ms / 1000).toFixed(1)}s`, key: 'slow', win: d.win })
    await d.check('Player profile')
    // profile tabs
    const tabs = await d.tabLabels()
    for (const t of tabs.slice(0, 8)) {
      const r = await d.clickTab(t)
      if (r.ok) await d.check(`Player profile › ${t}`)
    }
    opened++
    if (!(await d.visit('Roster', { checkIt: false })).ok) break
  }
  return opened
}
