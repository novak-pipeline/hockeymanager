/**
 * What the building does when somebody scores. The lamp behind the net goes for either side; the rest is for the home club
 * alone: the ribbon board and the bands turn to its colour and shout its name, and two broad soft beams of that colour go
 * round the stands. A few seconds, no strobe (nothing here changes faster than about once a second), and the ice stays as
 * lit as it was.
 */
import { mulberry32 } from './rng'

export const GOAL_SHOW = { inS: 0.5, holdS: 5.2, outS: 1.8, lapS: 5.2 } as const

export interface GoalShow {
  /** 0..1: how far the building has gone over to the club's colour. */
  on: number
  /** Where the two beams point round the bowl (rad). */
  turn: number
}

/** `s` seconds after a goal. */
export function goalShow(s: number, home: boolean): GoalShow {
  const S = GOAL_SHOW, turn = (s / S.lapS) * Math.PI * 2
  if (!home || !(s >= 0) || s > S.inS + S.holdS + S.outS) return { on: 0, turn: 0 }
  const ease = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
  return { on: ease(s / S.inS) * (1 - ease((s - S.inS - S.holdS) / S.outS)), turn }
}

/** The ribbon while it lasts: the club's colour from end to end, GOAL and its name by turns. */
export function buildGoalRibbonCanvas(colour: string, name: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 64
  const x = c.getContext('2d')
  if (!x) throw new Error('2D canvas unavailable')
  const rng = mulberry32(0x90a1), n = name ? 4 : 8, w = c.width / n
  x.fillStyle = colour
  x.fillRect(0, 0, c.width, c.height)
  // slanted bars running through it
  for (let i = 0; i < 32; i++) {
    const at = i * 64, s = 18 + rng() * 16
    x.fillStyle = i % 2 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.16)'
    x.beginPath(); x.moveTo(at, 64); x.lineTo(at + 24, 0); x.lineTo(at + 24 + s, 0); x.lineTo(at + s, 64); x.fill()
  }
  x.fillStyle = '#ffffff'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.font = 'italic 900 50px "Arial Black", Impact, sans-serif'
  for (let i = 0; i < n; i++) x.fillText(name && i % 2 ? name.toUpperCase() : 'GOAL', (i + 0.5) * w, 34, w - 40)
  return c
}
