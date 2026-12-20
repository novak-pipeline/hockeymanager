/**
 * Controller support (docs/STEAM-DECK.md §Controls), through the browser Gamepad API: no install, no native module.
 * Mounted once at the root, so the title screen, the shell, dialogs and the match viewer all answer the pad.
 *
 * Every press is first offered to the page as the key it stands for (D-pad = arrow keys, B = Escape, Start = Space,
 * A = Enter when nothing has focus). A screen that already handles that key (a menu, the inbox, a dialog closing on Escape, the match
 * viewer skipping on arrows) takes it; only a press nobody took falls through to the pad's own behaviour:
 *   D-pad / left stick  move focus to the nearest control that way (spatial navigation)
 *   A                   press the focused control
 *   B                   close the dialog, else go back a screen
 *   LB / RB             previous / next page tab;  LT / RT  previous / next sidebar destination
 *   Start               Continue;  Select  the command palette (Ctrl+K)
 *   right stick         scroll
 * While the pad is in use the page carries `pad-nav` on <html>, which draws a thick focus ring; the mouse clears it.
 */
import { useEffect, useState } from 'react'
import { PadReader, nextTab, pickSpatial, type Dir, type PadAction, type PadFrame } from '../lib/padNav'

const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])',
  'textarea:not([disabled])', 'summary', '[tabindex]:not([tabindex="-1"])', '[role="button"]', '[role="tab"]',
  '[role="option"]', '[role="menuitem"]',
].join(', ')

function visible(el: HTMLElement): boolean {
  if (el.closest('[inert], [aria-hidden="true"]')) return false
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return false
  const cs = getComputedStyle(el)
  return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05
}

/** The topmost open dialog, else the whole page: focus never leaves a modal. */
export function scope(): HTMLElement {
  const modals = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"], .modal-backdrop, [role="dialog"]')).filter(visible)
  return modals[modals.length - 1] ?? document.body
}

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(visible)
}

const KEY_OF: Partial<Record<PadAction, { key: string; code: string; ctrlKey?: boolean }>> = {
  up: { key: 'ArrowUp', code: 'ArrowUp' }, down: { key: 'ArrowDown', code: 'ArrowDown' },
  left: { key: 'ArrowLeft', code: 'ArrowLeft' }, right: { key: 'ArrowRight', code: 'ArrowRight' },
  a: { key: 'Enter', code: 'Enter' }, b: { key: 'Escape', code: 'Escape' }, start: { key: ' ', code: 'Space' },
  select: { key: 'k', code: 'KeyK', ctrlKey: true },
}

/** Offer the press to the page as a key; true when a handler took it. */
function offerKey(a: PadAction): boolean {
  const k = KEY_OF[a]
  if (!k) return false
  const target = (document.activeElement as HTMLElement | null) ?? document.body
  const ev = new KeyboardEvent('keydown', { ...k, bubbles: true, cancelable: true })
  target.dispatchEvent(ev)
  target.dispatchEvent(new KeyboardEvent('keyup', { ...k, bubbles: true, cancelable: true }))
  return ev.defaultPrevented
}

function moveFocus(dir: Dir): void {
  const root = scope()
  const items = focusables(root)
  if (!items.length) return
  const cur = document.activeElement as HTMLElement | null
  if (!cur || cur === document.body || !root.contains(cur) || !items.includes(cur)) {
    // Nothing focused yet: start at the most useful thing on screen (a dialog's first control, else Continue).
    const start = root === document.body ? (document.querySelector<HTMLElement>('.topnav-actions .btn-hero') ?? items[0]!) : items[0]!
    start.focus(); start.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    return
  }
  const i = pickSpatial(cur.getBoundingClientRect(), items.map((n) => n.getBoundingClientRect()), dir)
  if (i < 0) return
  const next = items[i]!
  next.focus({ preventScroll: true })
  next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function press(): void {
  const cur = document.activeElement as HTMLElement | null
  if (!cur || cur === document.body) { moveFocus('down'); return }
  // In a text field A is Enter (the palette picks its row, a search runs); typing is Steam's keyboard (Steam + X).
  if (cur instanceof HTMLInputElement && /^(text|search|number|email|password)$/.test(cur.type)) { offerKey('a'); return }
  if (cur instanceof HTMLSelectElement) { cur.showPicker?.(); return }
  cur.click()
}

export function back(): void {
  const btn = document.querySelector<HTMLElement>('.topnav button[aria-label="Back"], .topnav-back, .mk-back')
  if (btn && visible(btn) && !(btn as HTMLButtonElement).disabled) btn.click()
}

export function clickRel(selector: string, activeSel: string, step: 1 | -1): void {
  const tabs = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(visible)
  const i = nextTab(tabs.length, tabs.findIndex((t) => t.matches(activeSel)), step)
  if (i < 0) return
  tabs[i]!.click()
  tabs[i]!.focus({ preventScroll: true })
}

function cont(): void {
  // The overlay's own buttons first (the topbar's Continue sits under its backdrop), then the topbar.
  for (const sel of ['[aria-label="Continue to the next day"]', '[aria-label="Play the game"]', '.topnav-actions .btn-hero']) {
    const b = document.querySelector<HTMLButtonElement>(sel)
    if (b && visible(b) && !b.disabled) { b.click(); return }
  }
}

function act(a: PadAction): void {
  document.documentElement.classList.add('pad-nav')
  // A presses what has focus (an Enter offered to the page would also reach screen-wide Enter shortcuts).
  const focused = document.activeElement && document.activeElement !== document.body
  if (a === 'a' && focused) { press(); return }
  // B with a dialog up only ever closes the dialog (its Escape handler may not mark the key as taken).
  const hadDialog = a === 'b' && scope() !== document.body
  if (offerKey(a) || hadDialog) return
  switch (a) {
    case 'up': case 'down': case 'left': case 'right': moveFocus(a); break
    case 'a': press(); break
    case 'b': back(); break
    case 'lb': clickRel('.subtabbar .subtab:not([disabled])', '.active', -1); break
    case 'rb': clickRel('.subtabbar .subtab:not([disabled])', '.active', 1); break
    case 'lt': clickRel('.sidebar-item', '.active', -1); break
    case 'rt': clickRel('.sidebar-item', '.active', 1); break
    case 'start': cont(); break
    default: break
  }
}

/** The scroller the right stick moves: the focused control's nearest scrolling box, else the main pane. */
function scroller(axis: 'x' | 'y'): HTMLElement | null {
  const can = (el: HTMLElement): boolean => {
    const cs = getComputedStyle(el)
    return axis === 'y'
      ? /auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1
      : /auto|scroll/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1
  }
  for (let el = document.activeElement as HTMLElement | null; el && el !== document.body; el = el.parentElement) if (can(el)) return el
  if (axis === 'x') {
    // A wide table on screen (the stats pages) scrolls sideways even before anything in it has focus.
    return Array.from(document.querySelectorAll<HTMLElement>('.shell-main *')).find((el) => visible(el) && can(el)) ?? null
  }
  return document.querySelector<HTMLElement>('.shell-main') ?? (document.scrollingElement as HTMLElement | null)
}

export function useGamepadNav(): void {
  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return
    const reader = new PadReader()
    let raf = 0
    let last = performance.now()
    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick)
      const pads = navigator.getGamepads()
      const pad = Array.from(pads).find((p): p is Gamepad => !!p && p.connected)
      const frameMs = Math.min(50, now - last)
      last = now
      if (!pad) return
      const frame: PadFrame = { buttons: pad.buttons.map((b) => b.pressed || b.value > 0.5), axes: pad.axes }
      for (const a of reader.update(frame, now)) act(a)
      const { dx, dy } = PadReader.scrollDelta(frame, frameMs)
      if (dy) scroller('y')?.scrollBy({ top: dy })
      if (dx) scroller('x')?.scrollBy({ left: dx })
    }
    raf = requestAnimationFrame(tick)
    const mouse = (): void => document.documentElement.classList.remove('pad-nav')
    window.addEventListener('mousedown', mouse, true)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('mousedown', mouse, true) }
  }, [])
}

/** True while the controller is in use (the pad-nav class is on <html>): key legends show pad buttons instead. */
export function usePadActive(): boolean {
  const [on, setOn] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('pad-nav'))
  useEffect(() => {
    const el = document.documentElement
    const mo = new MutationObserver(() => setOn(el.classList.contains('pad-nav')))
    mo.observe(el, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [])
  return on
}

/**
 * Keyboard and controller reach for click-only things (docs/STEAM-DECK.md §Controls): every sortable column header
 * (th.sortable, on every table in the game), every href-less a.link and any element marked data-reach gets a tab stop, and Enter or Space on
 * it clicks it, as on a button. One observer for the whole app instead of a tabIndex at forty call sites.
 */
const REACH = 'th.sortable, [data-reach], a.link:not([href])'
export function useKeyboardReach(): void {
  useEffect(() => {
    const mark = (root: ParentNode): void => {
      for (const el of Array.from(root.querySelectorAll<HTMLElement>(REACH))) {
        if (!el.hasAttribute('tabindex')) el.tabIndex = 0
        if (!el.hasAttribute('role') && el.tagName !== 'TH') el.setAttribute('role', 'button')
      }
    }
    mark(document)
    const mo = new MutationObserver((recs) => {
      for (const r of recs) for (const n of Array.from(r.addedNodes)) if (n instanceof HTMLElement) { if (n.matches(REACH)) mark(n.parentElement ?? n); else mark(n) }
    })
    mo.observe(document.body, { childList: true, subtree: true })
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      const el = e.target as HTMLElement | null
      if (!el || !el.matches?.(REACH)) return
      e.preventDefault()
      e.stopPropagation() // Space on a focused header sorts; it must not also press Continue
      el.click()
    }
    window.addEventListener('keydown', onKey, true)
    return () => { mo.disconnect(); window.removeEventListener('keydown', onKey, true) }
  }, [])
}
