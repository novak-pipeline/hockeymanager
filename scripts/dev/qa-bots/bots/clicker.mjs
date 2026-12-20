/**
 * CLICKER bot — in its own scratch career, visits every screen and tab in every
 * period of the year and presses every enabled button once (per screen, per
 * label). It reports buttons that do nothing, controls it cannot click, modals
 * it cannot close, and everything the shared checks catch along the way.
 *
 * Safety: it never presses save/load/delete/quit/new-career (NEVER_PRESS) or
 * the calendar controls (ADVANCES — the timeline owns those), and it answers
 * every confirm dialog it opens with Cancel/Close, so a "Release" or "Fire"
 * button is opened and backed out of, not carried out. Its career lives in its
 * own HOCKEY_USER_DATA folder and is thrown away after the run.
 */
import { playYear } from '../lib/year.mjs'
import { viewFingerprint, modalState } from '../lib/detect.mjs'
import { tour, checkLarge } from './common.mjs'
import { NEVER_PRESS, ADVANCES } from '../lib/drive.mjs'

/** Never even opened by the clicker: they leave the shell or change the world for good. */
const CLICKER_SKIP = /office|^back$|go back|settings|watch|gamecast|live|mark all read|hide the ticker|sim entire|auto-?draft|accept|send official offer|table the offer|table offer|sign the|sign him|match$|tender|settle|qualify|^pass$|let him walk|walk away|release|waive|buy ?out|retire|send down|call up|trade him|hire|fire|ask the coach/i

export async function runClicker(d, { seed, clubIndex, budgetMs, days, perScreenMax = 15 }) {
  const career = await d.startCareer({ seed, clubIndex })
  const clicked = new Set()

  async function activeSidebar() {
    return d.win.evaluate(() => (document.querySelector('nav.sidebar button.sidebar-item.active .sidebar-label')?.textContent || '').trim()).catch(() => '')
  }

  /** Get back to screen `label` (and tab) after a click wandered off. */
  async function back(label, tab) {
    await d.closeModalIfAny()
    if ((await activeSidebar()) !== label) await d.visit(label, { checkIt: false })
    if (tab) await d.clickTab(tab)
  }

  async function clickAll(label, tab) {
    const where = tab ? `${label} › ${tab}` : label
    let pressed = 0
    for (let pass = 0; pass < perScreenMax && pressed < perScreenMax; pass++) {
      if (d.deadline && Date.now() > d.deadline) break
      // A press conference or call that arrived on its own is answered first,
      // so it is never mistaken for a dialog this click opened.
      await d.closeModalIfAny()
      // Fresh candidate list each time: the screen re-renders after clicks.
      const cands = await d.win.evaluate(() => {
        const out = []
        const main = document.querySelector('.shell-main')
        if (!main) return out
        let i = 0
        for (const b of main.querySelectorAll('button, [role="tab"], [role="button"]')) {
          b.removeAttribute('data-qa-btn')
          if (b.disabled || b.getAttribute('aria-disabled') === 'true') continue
          if (!b.getClientRects().length) continue
          const cs = getComputedStyle(b)
          if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue
          if (b.closest('nav.subtabbar, .tabs, details:not([open])')) continue // tabs are toured separately
          // already-selected filters/toggles: pressing them again is a legitimate no-op
          if (/\b(active|on|selected|chip-accent)\b/.test(String(b.className)) || b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-checked') === 'true') continue
          const label = (b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)
          if (!label) continue
          b.setAttribute('data-qa-btn', String(i))
          // Name links (players, clubs, staff) are one control repeated per row.
          const link = /player-link|team-link|club-link|staff-link|link/.test(String(b.className)) ? String(b.className).match(/[a-z]+-link|link/)[0] : ''
          out.push({ i: i++, label, link })
        }
        return out
      }).catch(() => [])
      const keyOf = (c) => {
        if (!c.link) return `${where}|${c.label.replace(/\d+/g, 'N')}`
        // two of each kind of name link per screen, not one per row
        const used = [...clicked].filter((k) => k.startsWith(`${where}|@${c.link}#`)).length
        return used >= 2 ? `${where}|@${c.link}#0` : `${where}|@${c.link}#${used}`
      }
      const next = cands.find((c) => {
        const key = keyOf(c)
        return !clicked.has(key) && !NEVER_PRESS.test(c.label) && !ADVANCES.test(c.label) && !CLICKER_SKIP.test(c.label)
      })
      if (!next) break
      clicked.add(keyOf(next))
      const el = d.win.locator(`[data-qa-btn="${next.i}"]`)
      const before = await viewFingerprint(d.win, { markup: true })
      const dateBefore = (await d.top()).date
      try {
        await el.click({ timeout: 2000 })
      } catch (e) {
        const msg = String(e.message ?? e).split('\n').find((l) => /intercepts pointer events/.test(l)) ?? String(e.message ?? e).split('\n')[0]
        await d.log.add({ kind: 'dead-control', severity: 'medium', screen: where, phase: d.phase, title: `Button "${next.label}" cannot be clicked`, key: `cant-click ${next.label}`, detail: msg.slice(0, 300), win: d.win })
        continue
      }
      pressed++
      d.log.counters.controlsClicked++
      d.log.step(`On ${where}: click "${next.label}"`)
      await d.settle(5000)
      const { excerpt } = await d.collect(where)
      const m = await modalState(d.win)
      const after = await viewFingerprint(d.win, { markup: true })
      const toast = await d.win.locator('.toast').count().catch(() => 0)
      if (m.open) {
        // A dialog/menu opened: check it, then back out without choosing.
        await d.check(`${where} → "${next.label}" dialog`)
        const closed = await d.closeModal()
        await d.settle(1500)
        const still = await modalState(d.win)
        if (still.open && still.text === m.text) {
          await d.log.add({ kind: 'dead-end', severity: 'high', screen: where, phase: d.phase, title: `Dialog opened by "${next.label}" cannot be closed (Close/Cancel/Esc)`, key: `stuck-modal ${next.label}`, detail: `buttons: ${JSON.stringify(still.buttons)}; closed=${closed}`, win: d.win, console: excerpt })
          await d.answerModal('first') // last resort, keep the bot moving
        }
      } else if (after === before && !toast) {
        await d.log.add({ kind: 'dead-control', severity: 'medium', screen: where, phase: d.phase, title: `Button "${next.label}" does nothing`, key: `noop ${next.label}`, detail: 'no change to the screen, no dialog, no toast after the click', win: d.win })
      } else {
        await d.check(`${where} → after "${next.label}"`, { layout: false })
      }
      if ((await d.top()).date !== dateBefore) d.log.step(`(note: "${next.label}" moved the calendar)`)
      if ((await activeSidebar()) !== label) await back(label, tab)
    }
    return pressed
  }

  const res = await playYear(d, {
    budgetMs,
    days,
    gateStyle: 'delegate',
    onPeriod: async (period) => {
      d.log.step(`CLICK SWEEP: ${period}`)
      let screens = 0
      await tour(d, {
        perScreen: async (label, tab) => {
          screens++
          await clickAll(label, tab)
          // one 1920×1080 layout check per screen per period
          if (!tab) await checkLarge(d, label)
        },
      })
      d.log.step(`CLICK SWEEP done: ${screens} screens`)
      await d.goHome()
    },
  })
  return { club: career.club, ...res }
}
