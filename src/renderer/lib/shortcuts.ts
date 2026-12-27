/**
 * Keyboard shortcuts: one table for the whole game (the "?" overlay reads it, hooks/useShortcuts.ts acts on it, and
 * shortcuts.test.ts checks it for clashes). Built on the Steam Deck pass (docs/STEAM-DECK.md §Controls): the
 * controller sends Enter, Escape, Space, the arrows and Ctrl+K into the page, so those keep the meaning the pad gives
 * them, and [ ] / { } are the keyboard's LB/RB and LT/RT.
 */
import type { ScreenId } from '../components/NavContext'
import type { MessageKey } from '../i18n'

export type ShortcutAction =
  | { kind: 'help' }
  | { kind: 'encyclopedia' }
  | { kind: 'save' }
  | { kind: 'back' }
  | { kind: 'tab'; step: 1 | -1 }
  | { kind: 'side'; step: 1 | -1 }
  | { kind: 'go'; screen: ScreenId }
  | { kind: 'builtin' } // handled elsewhere (Space, O, Ctrl+K, Esc); listed so the overlay shows it

export interface Shortcut {
  /** How the overlay prints it. */
  keys: string
  /** What it matches: a KeyboardEvent.key (case-insensitive for letters), with modifiers. */
  key: string
  ctrl?: boolean
  alt?: boolean
  shift?: boolean
  label: MessageKey
  action: ShortcutAction
}

/** In the career, on any screen (not while typing, not under a dialog, not while a game is being watched). */
export const GLOBAL_SHORTCUTS: readonly Shortcut[] = [
  { keys: '?', key: '?', shift: true, label: 'keys.help', action: { kind: 'help' } },
  { keys: 'F1', key: 'F1', label: 'keys.encyclopedia', action: { kind: 'encyclopedia' } },
  { keys: 'Space', key: ' ', label: 'keys.continue', action: { kind: 'builtin' } },
  { keys: 'Ctrl+K', key: 'k', ctrl: true, label: 'keys.palette', action: { kind: 'builtin' } },
  { keys: 'Ctrl+S', key: 's', ctrl: true, label: 'keys.save', action: { kind: 'save' } },
  { keys: 'Esc', key: 'Escape', label: 'keys.close', action: { kind: 'builtin' } },
  { keys: 'Alt+←', key: 'ArrowLeft', alt: true, label: 'keys.backScreen', action: { kind: 'back' } },
  { keys: '[  ]', key: '[', label: 'keys.tabs', action: { kind: 'tab', step: -1 } },
  { keys: '', key: ']', label: 'keys.tabs', action: { kind: 'tab', step: 1 } },
  { keys: '{  }', key: '{', shift: true, label: 'keys.side', action: { kind: 'side', step: -1 } },
  { keys: '', key: '}', shift: true, label: 'keys.side', action: { kind: 'side', step: 1 } },
  { keys: 'O', key: 'o', label: 'keys.office', action: { kind: 'builtin' } },
  { keys: 'H', key: 'h', label: 'keys.goHome', action: { kind: 'go', screen: 'dashboard' } },
  { keys: 'I', key: 'i', label: 'keys.goInbox', action: { kind: 'go', screen: 'inbox' } },
  { keys: 'P', key: 'p', label: 'keys.goPhone', action: { kind: 'go', screen: 'phone' } },
  { keys: 'R', key: 'r', label: 'keys.goRoster', action: { kind: 'go', screen: 'squad' } },
  { keys: 'T', key: 't', label: 'keys.goTactics', action: { kind: 'go', screen: 'tactics' } },
  { keys: 'C', key: 'c', label: 'keys.goCalendar', action: { kind: 'go', screen: 'calendar' } },
  { keys: 'S', key: 's', label: 'keys.goStandings', action: { kind: 'go', screen: 'standings' } },
  { keys: 'X', key: 'x', label: 'keys.goTrades', action: { kind: 'go', screen: 'trades' } },
  { keys: 'F', key: 'f', label: 'keys.goFinances', action: { kind: 'go', screen: 'finances' } },
  { keys: 'N', key: 'n', label: 'keys.goFeed', action: { kind: 'go', screen: 'feed' } },
]

/** Screen-specific keys, shown under "This screen". Each one is handled by the screen itself. */
export const SCREEN_SHORTCUTS: Partial<Record<ScreenId | 'match', ReadonlyArray<{ keys: string; label: MessageKey }>>> = {
  inbox: [{ keys: 'Space', label: 'keys.inboxNext' }],
  scoutingCentre: [
    { keys: '←  →', label: 'keys.reportMove' },
    { keys: 'S', label: 'keys.reportShortlist' },
    { keys: 'L', label: 'keys.reportLook' },
    { keys: 'P', label: 'keys.reportPass' },
    { keys: 'Enter', label: 'keys.reportOpen' },
  ],
  dataHub: [{ keys: 'Esc', label: 'keys.chartClose' }],
  draftLottery: [{ keys: 'Esc', label: 'keys.lotterySkip' }],
  match: [
    { keys: 'Space / K', label: 'keys.matchPause' },
    { keys: 'J  L', label: 'keys.matchSkip10' },
    { keys: '←  →', label: 'keys.matchSkip5' },
    { keys: 'Shift+←  →', label: 'keys.matchSkip30' },
    { keys: ',  .', label: 'keys.matchFrame' },
    { keys: 'F', label: 'keys.matchFull' },
    { keys: 'M', label: 'keys.matchSound' },
    { keys: 'C', label: 'keys.matchClip' },
  ],
}

/** Screens whose own letter keys win over the go-to letters (the scout report triage uses S, L and P). */
export const LETTER_KEYS_OWNED_BY: readonly ScreenId[] = ['scoutingCentre']

/** Keys the controller sends into the page (useGamepadNav KEY_OF) plus Tab: they keep their meaning everywhere. */
export const PAD_KEYS = ['Enter', 'Escape', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'] as const

export interface KeyLike { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }

/** The global shortcut a key press means, if any (builtins are matched too, so callers can skip them). */
export function matchShortcut(e: KeyLike): Shortcut | null {
  const ctrl = !!(e.ctrlKey || e.metaKey)
  for (const s of GLOBAL_SHORTCUTS) {
    const same = s.key.length === 1 ? s.key.toLowerCase() === e.key.toLowerCase() : s.key === e.key
    if (!same) continue
    if (!!s.ctrl !== ctrl || !!s.alt !== !!e.altKey) continue
    // Shift only matters for letters (a typed "?" or "{" is already shifted).
    if (/^[a-z]$/i.test(s.key) && !!s.shift !== !!e.shiftKey) continue
    return s
  }
  return null
}
