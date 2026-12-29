/**
 * What the scoreboard shows before the game: the warm-up clock, the last three seconds before the lights, the home crest, and
 * each starter as he is called. When each is up is in show.ts; the object, its screens and its own
 * score picture are scoreboard.ts, which calls `live` and `under` only when the key changes. Everything on it is the game's own.
 */
import { panelColour, type BoardGuest } from '../scoreboard'

/** What is up now. `man` is an id: his name and number come from the game. */
export type BoardNow = { kind: 'clock'; left: number } | { kind: 'count'; left: number } | { kind: 'crest' } | { kind: 'man'; id: string } | { kind: 'honour'; id: string; name: string; number: number; years: string; rows: ReadonlyArray<readonly [string, string]>; of: string }
export type BoardArt = CanvasImageSource & { width: number; height: number }
export interface BoardFacts {
  home: string
  colour: number
  accent: number
  crest: BoardArt | null
  man: (id: string) => { name: string; number?: number | undefined } | undefined
  /** His portrait, once it has been loaded. */
  face: (id: string) => BoardArt | null
}

const WHITE = '#e9ecf0', FONT = '"Arial Black", Impact, sans-serif'
export const clockText = (left: number): string => { const s = Math.max(0, Math.ceil(left - 1e-6)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** Changes when the picture does (a portrait or the crest may load late), never more than once a second within one kind. */
export function boardKeyOf(n: BoardNow, f: BoardFacts): string {
  if (n.kind === 'clock' || n.kind === 'count') return `${n.kind}|${clockText(n.left)}`
  if (n.kind === 'honour') return `honour|${n.id}|${f.face(n.id) ? 1 : 0}`
  return n.kind === 'man' ? `man|${n.id}|${f.face(n.id) ? 1 : 0}${f.crest ? 1 : 0}` : `crest|${f.crest ? 1 : 0}`
}

export function boardPicture(n: BoardNow, f: BoardFacts): BoardGuest & Required<Pick<BoardGuest, 'under'>> {
  const colour = panelColour(f.colour, f.accent), man = n.kind === 'man' ? f.man(n.id) : n.kind === 'honour' ? n : undefined, face = n.kind === 'man' || n.kind === 'honour' ? f.face(n.id) : null
  const number = man?.number === undefined ? '' : String(man.number)
  const count = n.kind === 'count' ? String(Math.max(1, Math.ceil(n.left - 1e-6))) : ''
  const text = (x: CanvasRenderingContext2D, t: string, px: number, py: number, size: number, max: number, c = WHITE): void => {
    x.textAlign = 'center'; x.textBaseline = 'middle'
    x.font = `900 ${size}px ${FONT}`
    x.fillStyle = c
    x.fillText(t, px, py, max)
  }
  const wash = (x: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number): void => {
    const g = x.createLinearGradient(0, y0, 0, y0 + h)
    g.addColorStop(0, colour); g.addColorStop(1, '#0a0d14')
    x.fillStyle = g
    x.fillRect(x0, y0, w, h)
  }
  const art = (x: CanvasRenderingContext2D, a: BoardArt, px: number, py: number, w: number, h: number, foot = false): void => {
    const k = Math.min(w / a.width, h / a.height), dw = a.width * k, dh = a.height * k
    x.drawImage(a, px + (w - dw) / 2, py + (h - dh) * (foot ? 1 : 0.5), dw, dh)
  }
  const crest = (x: CanvasRenderingContext2D, px: number, py: number, w: number, h: number): void => {
    if (f.crest) art(x, f.crest, px, py, w, h)
    else text(x, (f.home.trim()[0] ?? 'H').toUpperCase(), px + w / 2, py + h * 0.53, h * 0.8, w)
  }
  return {
    key: boardKeyOf(n, f),
    live(x, w, h, barY, barH) {
      x.fillStyle = '#05070b'
      x.fillRect(0, 0, w, barY + barH)
      if (n.kind === 'clock') {
        wash(x, 0, 0, w, h * 0.27)
        text(x, 'WARM-UP', w / 2, h * 0.145, h * 0.17, w * 0.9)
        text(x, clockText(n.left), w / 2, h * 0.64, h * 0.62, w * 0.92, '#ffd27a')
      } else if (n.kind === 'count') {
        wash(x, 0, 0, w, h)
        text(x, count, w / 2, h * 0.53, h * 0.98, w * 0.9)
      } else if (n.kind === 'crest' || !man) {
        wash(x, 0, 0, w, h)
        crest(x, w * 0.1, h * 0.04, w * 0.8, h * 0.72)
        x.fillStyle = 'rgba(4,6,10,.82)'
        x.fillRect(0, h * 0.79, w, h * 0.21)
        text(x, f.home.toUpperCase(), w / 2, h * 0.9, h * 0.145, w * 0.94)
      } else if (n.kind === 'honour') {
        // the man whose number goes up: his face (or the number alone as large as it goes), his name, his years here and what he did
        wash(x, 0, 0, w, h)
        const top = h * 0.5, l = face ? w * 0.4 : 0, mid = l + (w - l) / 2, room = w - l
        if (face) art(x, face, w * 0.02, h * 0.02, l, top - h * 0.02, true)
        text(x, number, mid, top * 0.53, top * 0.94, room * 0.86)
        x.fillStyle = 'rgba(4,6,10,.86)'
        x.fillRect(0, top, w, h - top)
        text(x, n.name.toUpperCase(), w / 2, h * 0.575, h * 0.125, w * 0.94)
        text(x, `${n.years}  ·  ${n.of}`.toUpperCase(), w / 2, h * 0.68, h * 0.06, w * 0.92, '#ffd27a')
        n.rows.forEach(([k, v], i) => {
          const px = (w * (i + 0.5)) / n.rows.length
          text(x, v, px, h * 0.82, h * 0.15, (w / n.rows.length) * 0.88)
          text(x, k.toUpperCase(), px, h * 0.935, h * 0.058, (w / n.rows.length) * 0.88, '#aeb6c2')
        })
      } else {
        // his face, his number as large as it goes beside it, his name across the foot
        wash(x, 0, 0, w, h)
        const foot = h * 0.74
        if (face) art(x, face, w * 0.03, h * 0.02, w * 0.46, foot - h * 0.02, true)
        else crest(x, w * 0.05, h * 0.06, w * 0.42, foot - h * 0.12)
        text(x, number, w * 0.73, foot * 0.54, h * 0.62, w * 0.44)
        x.fillStyle = 'rgba(4,6,10,.86)'
        x.fillRect(0, foot, w, h - foot)
        text(x, man.name.toUpperCase(), w / 2, foot + (h - foot) * 0.54, h * 0.2, w * 0.94)
      }
      // the ends' low bar
      wash(x, 0, barY, w, barH)
      text(x, n.kind === 'clock' ? clockText(n.left) : n.kind === 'count' ? count : man ? man.name.toUpperCase() : f.home.toUpperCase(), w / 2, barY + barH * 0.54, barH * 0.62, w * 0.94)
    },
    under(x, w, h) {
      // (a disc: the corners are cut off)
      x.fillStyle = '#05070b'
      x.fillRect(0, 0, w, h)
      wash(x, 0, 0, w, h)
      if (n.kind === 'count') text(x, count, w / 2, h * 0.53, h * 0.72, w * 0.7)
      else if (n.kind === 'clock') text(x, clockText(n.left), w / 2, h * 0.52, h * 0.3, w * 0.84, '#ffd27a')
      else if (man && number) text(x, number, w / 2, h * 0.53, h * 0.52, w * 0.74)
      else crest(x, w * 0.18, h * 0.18, w * 0.64, h * 0.64)
    },
  }
}
