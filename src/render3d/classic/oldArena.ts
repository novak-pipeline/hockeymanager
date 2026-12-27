/**
 * The building in the old looks: boards without a word on them (tape keeps its advertising: the boards were sold by then), a
 * painted fascia in the club's colour where the lit ribbon runs today, and a scoreboard of bulbs instead of screens.
 */
import type { ClassicEra } from '../../domain/classicEra'
import type { BoardClubs, BoardState } from '../scoreboard'
import { DASHER_PERIOD_FT } from '../textures'

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] }
const css = (c: number): string => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`
/** Marks that are the same every time: a number from a number. */
const at = (i: number): number => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }

/** Plain painted boards: joints every eight feet, skate and puck marks, the kick strip along the ice. */
export function plainBoards(era: ClassicEra): HTMLCanvasElement {
  const px = 32, W = DASHER_PERIOD_FT * px, H = Math.round(3.5 * px), [c, x] = canvas(W * 2, H * 2)
  x.scale(2, 2)
  x.fillStyle = era === 'film' ? '#e9e7df' : '#f0efe9'
  x.fillRect(0, 0, W, H)
  const kick = Math.round(0.6 * px)
  x.fillStyle = era === 'film' ? '#b9a35e' : '#d9ac2a'
  x.fillRect(0, H - kick, W, kick)
  x.fillStyle = 'rgba(0,0,0,.2)'
  x.fillRect(0, H - kick, W, 1.5)
  for (let f = 0; f < DASHER_PERIOD_FT; f += 8) {
    x.fillStyle = 'rgba(40,38,34,.5)'; x.fillRect(f * px, 0, 1.6, H)
    x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(f * px + 1.6, 0, 1, H)
    for (const y of [0.18, 0.55]) { x.fillStyle = 'rgba(40,38,34,.45)'; for (const d of [-6, 8]) { x.beginPath(); x.arc(f * px + d, H * y, 1.4, 0, 7); x.fill() } }
  }
  for (let i = 0; i < 420; i++) {
    const y = H * (0.25 + 0.72 * Math.sqrt(at(i * 5)))
    x.fillStyle = `rgba(28,26,24,${(0.04 + at(i * 5 + 1) * 0.16).toFixed(3)})`
    x.beginPath(); x.ellipse(at(i * 5 + 2) * W, y, 2 + at(i * 5 + 3) * 9, 0.7 + at(i * 5 + 4) * 1.6, (at(i * 7) - 0.5) * 0.5, 0, 7); x.fill()
  }
  return c
}

/** The front of the upper stand: painted panels in the club's colour, the same all the way round, so nothing on it moves. */
export function paintedFascia(colour: number): HTMLCanvasElement {
  const [c, x] = canvas(2048, 64)
  x.fillStyle = css(colour); x.fillRect(0, 0, 2048, 64)
  x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 0, 2048, 64)
  x.fillStyle = 'rgba(240,236,224,.8)'; x.fillRect(0, 5, 2048, 4); x.fillRect(0, 55, 2048, 4)
  return c
}

/** A crowd in overcoats, suits and white shirts. */
export const STREET = { home: 0x4c4a4b, homeAccent: 0x6a4c34, homeClub: [], away: 0x565049, awayAccent: 0x3a4356, awayClub: [] }

/** Seven bars a figure, in bulbs: a, b, c, d, e, f, g. */
const BARS: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }
function bulbs(x: CanvasRenderingContext2D, text: string, cx: number, cy: number, h: number): void {
  const w = h * 0.56, gap = h * 0.2, wide = [...text].map((q) => (q === ':' ? h * 0.24 : w)), r = h * 0.042
  let left = cx - (wide.reduce((a, b) => a + b, 0) + gap * (text.length - 1)) / 2
  const dot = (px: number, py: number, on: boolean): void => {
    x.fillStyle = on ? '#ffdf9a' : '#1c1a17'
    x.beginPath(); x.arc(px, py, on ? r * 1.12 : r * 0.8, 0, 7); x.fill()
    if (on) { x.fillStyle = 'rgba(255,200,110,.2)'; x.beginPath(); x.arc(px, py, r * 2, 0, 7); x.fill() }
  }
  const run = (x0: number, y0: number, x1: number, y1: number, on: boolean): void => { for (let i = 0; i < 5; i++) dot(x0 + ((x1 - x0) * i) / 4, y0 + ((y1 - y0) * i) / 4, on) }
  ;[...text].forEach((q, i) => {
    const t = cy - h / 2, m = cy, b = cy + h / 2, l = left, e = left + w
    if (q === ':') { dot(l + h * 0.12, cy - h * 0.18, true); dot(l + h * 0.12, cy + h * 0.18, true) } else {
      const lit = BARS[q] ?? ''
      for (const pass of [false, true]) for (const [k, x0, y0, x1, y1] of [['a', l, t, e, t], ['b', e, t, e, m], ['c', e, m, e, b], ['d', l, b, e, b], ['e', l, m, l, b], ['f', l, t, l, m], ['g', l, m, e, m]] as const) if (lit.includes(k) === pass) run(x0, y0, x1, y1, pass)
    }
    left += wide[i]! + gap
  })
}

/** The whole live picture of the board (scoreboard.ts LIVE: a main face, and a low bar for its ends). It never shouts: a goal is a new figure. */
export function bulbBoard(c: HTMLCanvasElement, s: BoardState, k: BoardClubs, mainH: number): void {
  const x = c.getContext('2d')!, W = c.width, H = mainH
  x.fillStyle = '#12110f'
  x.fillRect(0, 0, W, c.height)
  x.textAlign = 'center'; x.textBaseline = 'middle'
  const word = (t: string, px: number, py: number, size: number, max: number): void => { x.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`; x.fillStyle = '#ece6d6'; x.fillText(t.toUpperCase(), px, py, max) }
  const town = (n: string | undefined, or: string): string => (n ? n.split(' ').slice(0, -1).join(' ') || n : or)
  const clock = s.clock.replace(/[^0-9:]/g, '')
  x.strokeStyle = '#ece6d6'; x.lineWidth = 5; x.strokeRect(14, 14, W - 28, H - 28)
  bulbs(x, clock, W / 2, H * 0.24, 150)
  word(town(k.homeName, 'Home'), W * 0.2, H * 0.52, 58, W * 0.34); word(town(k.awayName, 'Visitors'), W * 0.8, H * 0.52, 58, W * 0.34); word('Period', W / 2, H * 0.56, 44, 220)
  bulbs(x, String(s.homeScore), W * 0.2, H * 0.77, 180); bulbs(x, String(s.awayScore), W * 0.8, H * 0.77, 180); bulbs(x, String(Math.min(9, s.period)), W / 2, H * 0.79, 120)
  bulbs(x, clock, W / 2, H + (c.height - H) / 2, 150)
}
/** What the bulb board shows; painted again only when this changes. */
export const bulbKey = (s: BoardState): string => `bulbs ${s.homeScore}|${s.awayScore}|${s.period}|${s.clock}`
