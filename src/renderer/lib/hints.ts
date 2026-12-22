/**
 * CONTEXTUAL HINTS (EXCELLENCE B1.3, docs/FIRST-HOUR.md): one line the first
 * time a player meets a key screen or decision, pointing at the real control.
 * Not a tutorial mode. A player who already knows the game never reads one:
 * a hint waits a beat before it shows, and if he acts in that beat (any click
 * or key) it is filed as seen without ever appearing. Once seen, dismissed or
 * acted on, it never comes back. One switch turns them all off.
 *
 * App setting (localStorage, like the language), not part of a career: a
 * player who learned the trade screen in one career knows it in the next.
 * The first-season mentor (docs/MENTOR.md) is the in-career, calendar-driven
 * half of onboarding; hints are the screen-driven half and never repeat it.
 */
import { useSyncExternalStore } from 'react'
import type { MessageKey } from '../i18n'

export interface HintDef {
  id: string
  /** Screens (renderer ScreenIds) the hint belongs to. */
  screens: readonly string[]
  /** CSS selectors for the control it points at, tried in order. */
  anchor?: readonly string[]
  /** Only show when the anchor is on screen (the decision is actually up). */
  requireAnchor?: boolean
  /** Hold the hint while this is on screen (the mentor's note already teaches it). */
  quietWhile?: string
  text: MessageKey
}

/**
 * The key first encounters, in the order a first summer meets them. Anchors
 * are `data-hint` attributes on the real control where a class would be
 * ambiguous.
 */
export const HINTS: readonly HintDef[] = [
  { id: 'continue', screens: ['dashboard'], anchor: ['.btn-hero'], requireAnchor: true, quietWhile: '.mentor-card', text: 'hint.continue' },
  { id: 'needsMe', screens: ['inbox'], anchor: ['[data-hint="needsMe"]'], requireAnchor: true, text: 'hint.needsMe' },
  { id: 'devCamp', screens: ['devCamp'], anchor: ['[data-hint="devCampRun"]'], requireAnchor: true, text: 'hint.devCamp' },
  { id: 'resign', screens: ['offseason'], anchor: ['[data-hint="resign"]'], text: 'hint.resign' },
  { id: 'faMarket', screens: ['faMarket'], anchor: ['table.table'], text: 'hint.faMarket' },
  { id: 'cuts', screens: ['trainingCamp'], anchor: ['[data-hint="breakCamp"]'], requireAnchor: true, text: 'hint.cuts' },
  { id: 'lines', screens: ['tactics'], anchor: ['.rink-token'], requireAnchor: true, text: 'hint.lines' },
  { id: 'boardMeeting', screens: ['boardMeeting'], anchor: ['[data-hint="sendAgm"]'], requireAnchor: true, text: 'hint.boardMeeting' },
  { id: 'trades', screens: ['trades'], anchor: ['.trade-assets'], text: 'hint.trades' },
  { id: 'squad', screens: ['squad'], anchor: ['table.table'], text: 'hint.squad' },
  // Max, 2026-12-21: keep 'Trigger man' and the other system specialties, but say how they differ from a role.
  { id: 'specialty', screens: ['player'], anchor: ['[data-hint="systemSpecialty"]'], requireAnchor: true, text: 'hint.specialty' },
]

/** How long a screen sits untouched before its hint shows. */
export const HINT_DWELL_MS = 2600

const LS_SEEN = 'hm.hints.seen'
const LS_OFF = 'hm.hints.off'

function readSeen(): Set<string> {
  try {
    const raw = globalThis.localStorage?.getItem(LS_SEEN)
    const arr = raw ? (JSON.parse(raw) as unknown) : []
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}
function readOff(): boolean {
  try { return globalThis.localStorage?.getItem(LS_OFF) === '1' } catch { return false }
}

interface HintStore { seen: ReadonlySet<string>; enabled: boolean }
let state: HintStore = { seen: readSeen(), enabled: !readOff() }
const listeners = new Set<() => void>()
const emit = (): void => { for (const l of listeners) l() }

function persist(): void {
  try {
    globalThis.localStorage?.setItem(LS_SEEN, JSON.stringify([...state.seen]))
    if (state.enabled) globalThis.localStorage?.removeItem(LS_OFF)
    else globalThis.localStorage?.setItem(LS_OFF, '1')
  } catch { /* private mode / tests */ }
}

export function hintState(): HintStore { return state }

/** File a hint as seen (read, dismissed, or the player acted first). Never shows again. */
export function markHintSeen(id: string): void {
  if (state.seen.has(id)) return
  state = { ...state, seen: new Set([...state.seen, id]) }
  persist()
  emit()
}

export function setHintsEnabled(on: boolean): void {
  if (state.enabled === on) return
  state = { ...state, enabled: on }
  persist()
  emit()
}

/** Settings → "Show hints again". */
export function resetHints(): void {
  state = { seen: new Set(), enabled: true }
  persist()
  emit()
}

export function useHints(): HintStore {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    () => state,
    () => state,
  )
}

/**
 * The hint this screen should offer now: the first one registered for it that
 * has not been seen and whose anchor (when required) is on screen.
 */
export function pickHint(
  screen: string,
  st: HintStore,
  anchorPresent: (selectors: readonly string[]) => boolean,
  defs: readonly HintDef[] = HINTS,
): HintDef | null {
  if (!st.enabled) return null
  for (const h of defs) {
    if (!h.screens.includes(screen) || st.seen.has(h.id)) continue
    if (h.requireAnchor && (!h.anchor || !anchorPresent(h.anchor))) continue
    return h
  }
  return null
}

/** Test hook: reload from storage. */
export function _reloadHintsForTest(): void {
  state = { seen: readSeen(), enabled: !readOff() }
  emit()
}
