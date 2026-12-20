/**
 * Controller navigation, the pure part (docs/STEAM-DECK.md §Controls): reading a gamepad into actions (edges and
 * held-direction repeat) and choosing where focus goes next on screen (spatial navigation). No DOM here, so both are
 * unit-tested; src/renderer/hooks/useGamepadNav.ts wires them to the browser Gamepad API and the page.
 *
 * Standard mapping (the Deck under Steam Input presents an Xbox-style pad): 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT,
 * 7 RT, 8 Select/View, 9 Start/Menu, 12-15 D-pad up/down/left/right; axes 0/1 left stick, 2/3 right stick.
 */

export type Dir = 'up' | 'down' | 'left' | 'right'
export type PadAction = Dir | 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'start' | 'select'

export interface Box { left: number; top: number; right: number; bottom: number }

/**
 * The candidate focus should move to from `from` in direction `dir`, or -1. A candidate must lie past the current
 * box's edge in that direction; among those the nearest wins, with sideways distance weighted so a control straight
 * ahead beats a closer one off to the side, and boxes that overlap the current one on the cross axis (same row or
 * column) preferred outright.
 */
export function pickSpatial(from: Box, candidates: readonly Box[], dir: Dir): number {
  const ax = (from.left + from.right) / 2
  const ay = (from.top + from.bottom) / 2
  let best = -1
  let bestScore = Infinity
  for (let i = 0; i < candidates.length; i++) {
    const b = candidates[i]!
    if (b.left === from.left && b.top === from.top && b.right === from.right && b.bottom === from.bottom) continue
    const bx = (b.left + b.right) / 2
    const by = (b.top + b.bottom) / 2
    let main: number
    let cross: number
    let aligned: boolean
    if (dir === 'up') {
      if (b.bottom > from.top + 2) continue
      main = from.top - b.bottom; cross = Math.abs(bx - ax); aligned = b.right > from.left && b.left < from.right
    } else if (dir === 'down') {
      if (b.top < from.bottom - 2) continue
      main = b.top - from.bottom; cross = Math.abs(bx - ax); aligned = b.right > from.left && b.left < from.right
    } else if (dir === 'left') {
      if (b.right > from.left + 2) continue
      main = from.left - b.right; cross = Math.abs(by - ay); aligned = b.bottom > from.top && b.top < from.bottom
    } else {
      if (b.left < from.right - 2) continue
      main = b.left - from.right; cross = Math.abs(by - ay); aligned = b.bottom > from.top && b.top < from.bottom
    }
    const score = Math.max(0, main) + cross * 2.5 + (aligned ? 0 : 400)
    if (score < bestScore) { bestScore = score; best = i }
  }
  return best
}

/** One frame of a gamepad, as the reader needs it. */
export interface PadFrame { buttons: readonly boolean[]; axes: readonly number[] }

const BUTTONS: Array<[number, PadAction]> = [
  [0, 'a'], [1, 'b'], [2, 'x'], [3, 'y'], [4, 'lb'], [5, 'rb'], [6, 'lt'], [7, 'rt'], [8, 'select'], [9, 'start'],
]
const DPAD: Array<[number, Dir]> = [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']]
/** Stick deflection that counts as a direction press. */
export const STICK_THRESHOLD = 0.55
/** Held direction: first repeat after this, then every REPEAT_MS. */
export const REPEAT_DELAY_MS = 380
export const REPEAT_MS = 110

/** The direction the D-pad or left stick holds now (D-pad wins), or null. */
export function heldDir(f: PadFrame): Dir | null {
  for (const [i, d] of DPAD) if (f.buttons[i]) return d
  const x = f.axes[0] ?? 0
  const y = f.axes[1] ?? 0
  if (Math.max(Math.abs(x), Math.abs(y)) < STICK_THRESHOLD) return null
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up')
}

/**
 * Turns successive gamepad frames into actions: a button fires once when pressed; a held direction fires at once,
 * then repeats after a delay, like a key held down.
 */
export class PadReader {
  private prev: boolean[] = []
  private dir: Dir | null = null
  private nextRepeat = 0

  update(f: PadFrame, nowMs: number): PadAction[] {
    const out: PadAction[] = []
    for (const [i, a] of BUTTONS) {
      const down = !!f.buttons[i]
      if (down && !this.prev[i]) out.push(a)
    }
    this.prev = f.buttons.map(Boolean)
    const d = heldDir(f)
    if (d !== this.dir) {
      this.dir = d
      if (d) { out.push(d); this.nextRepeat = nowMs + REPEAT_DELAY_MS }
    } else if (d && nowMs >= this.nextRepeat) {
      out.push(d)
      this.nextRepeat = nowMs + REPEAT_MS
    }
    return out
  }

  /** Right stick: pixels to scroll this frame (dead zone, then a curve that is fine near the middle). */
  static scrollDelta(f: PadFrame, frameMs: number): { dx: number; dy: number } {
    const curve = (v: number): number => (Math.abs(v) < 0.2 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.2) / 0.8) ** 2)
    const speed = 1.6 * frameMs // px per ms at full tilt
    return { dx: curve(f.axes[2] ?? 0) * speed, dy: curve(f.axes[3] ?? 0) * speed }
  }
}

/** Index of the tab to open after a bumper: wraps around; -1 = no tabs. */
export function nextTab(count: number, active: number, step: 1 | -1): number {
  if (count <= 0) return -1
  const from = active < 0 ? (step > 0 ? -1 : 0) : active
  return (from + step + count) % count
}

/** The pad button a keyboard legend stands for (Enter = A, Esc = B, arrows = the D-pad, Space = Start). */
export function padGlyph(key: string): string {
  if (key === 'Enter') return 'A'
  if (key === 'Esc' || key === 'Escape') return 'B'
  if (key === 'Space') return 'Start'
  if (/^[←↑→↓]+$/.test(key)) return 'D-pad'
  if (/^ctrl\+k$/i.test(key)) return 'Select'
  return key
}
