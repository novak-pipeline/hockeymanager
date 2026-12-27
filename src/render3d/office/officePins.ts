// The Office — what in the room can be pressed, from which view, and where its label hangs (round 5). Pure data.
//
// Every pin is a real thing in the room with a real destination: the hub draws them as buttons over the picture, so the
// mouse, Tab and Enter all reach the same places. `at` is where the label's dot sits (Blender metres), `glow` where the
// light falls while it is pointed at.
import type { OfficeShotName, Vec3 } from './officeGlide'

export type OfficePinId =
  | 'computer' | 'phone' | 'mail' | 'trophies' | 'board' | 'window' | 'case' | 'wallList'
  | 'boardLines' | 'boardGames' | 'door' | 'tv' | 'tvResult' | 'tvTable' | 'sweater' | 'paper' | 'street'

export interface OfficePinDef {
  id: OfficePinId
  at: Vec3
  glow: Vec3
  from: readonly OfficeShotName[]
  /** glides there; the rest act where they are */
  to?: OfficeShotName
}

export const OFFICE_PINS: readonly OfficePinDef[] = [
  { id: 'computer', at: [-0.4, 1.72, 1.42], glow: [-0.4, 1.25, 1.35], from: ['hero'], to: 'computer' },
  { id: 'phone', at: [0.55, 1.5, 0.98], glow: [0.5, 1.2, 1.15], from: ['hero'], to: 'phone' },
  { id: 'mail', at: [0.89, 1.62, 0.96], glow: [0.85, 1.3, 1.2], from: ['hero'] },
  { id: 'trophies', at: [3.2, -0.35, 2.12], glow: [2.6, 0.05, 1.7], from: ['hero'], to: 'trophies' },
  { id: 'board', at: [-3.46, 1.72, 2.1], glow: [-3.0, 1.72, 1.7], from: ['hero'], to: 'board' },
  { id: 'window', at: [-1.75, 2.95, 1.9], glow: [-1.7, 2.6, 1.6], from: ['hero'], to: 'window' },
  { id: 'case', at: [3.12, 0.05, 0.78], glow: [2.75, 0.05, 1.0], from: ['trophies'] },
  { id: 'wallList', at: [3.2, 0.05, 2.72], glow: [2.75, 0.05, 2.2], from: ['trophies'] },
  { id: 'boardGames', at: [-3.46, 1.44, 1.18], glow: [-3.05, 1.45, 1.6], from: ['board'] },
  { id: 'boardLines', at: [-3.46, 2.06, 1.18], glow: [-3.05, 2.0, 1.6], from: ['board'] },
  { id: 'door', at: [-3.42, -1.25, 1.85], glow: [-3.0, -1.3, 1.6], from: ['board'], to: 'door' },
  { id: 'tv', at: [-1.62, -2.94, 2.0], glow: [-1.62, -2.5, 1.6], from: ['lounge', 'door'], to: 'tv' },
  { id: 'tvResult', at: [-1.35, -2.94, 1.05], glow: [-1.3, -2.55, 1.4], from: ['tv'] },
  { id: 'tvTable', at: [-2.12, -2.94, 1.05], glow: [-2.1, -2.55, 1.4], from: ['tv'] },
  { id: 'sweater', at: [-0.33, -2.92, 2.12], glow: [-0.33, -2.45, 1.7], from: ['lounge', 'tv'] },
  { id: 'paper', at: [1.52, -1.55, 0.5], glow: [1.5, -1.6, 0.85], from: ['lounge'] },
]

/** The order the views stand in along the dock, and for the arrow keys. */
export const DOCK: readonly OfficeShotName[] = ['hero', 'phone', 'trophies', 'window', 'board', 'door', 'tv', 'lounge']

export const pinsFrom = (shot: OfficeShotName): OfficePinDef[] => OFFICE_PINS.filter((p) => p.from.includes(shot))

/** The next view along the dock (−1 back, +1 on), skipping the ones this art build lacks; it wraps. */
export function dockStep(from: OfficeShotName, step: 1 | -1, has: (s: OfficeShotName) => boolean): OfficeShotName {
  const list = DOCK.filter(has)
  const i = list.indexOf(from)
  return list[(Math.max(0, i) + step + list.length) % list.length] ?? 'hero'
}

/**
 * Labels that would sit on top of each other: the later one steps down until there is room. Screen px; `h` is a label's
 * height. Order is kept, so a pin never swaps sides with its neighbour while the camera sways.
 */
export function spread<T extends { x: number; y: number; w: number }>(pins: T[], h: number): T[] {
  const out: T[] = []
  for (const p of pins) {
    let y = p.y
    for (let guard = 0; guard < 12; guard++) {
      const hit = out.find((q) => Math.abs(q.x - p.x) < (q.w + p.w) / 2 && Math.abs(q.y - y) < h)
      if (!hit) break
      y = hit.y + h
    }
    out.push({ ...p, y })
  }
  return out
}
