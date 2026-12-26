/**
 * The tribute video on the scoreboard: a man's first night back in his old building. First his picture in the club's sweater, his
 * name and his years there, then what he did in it. All of it from the record (engine/story/tenure.ts); painted twice, not sixty times a second.
 */
import type { MomentCue } from '../render2d/broadcast/types'
import { panelColour, type BoardGuest } from './scoreboard'
import type { BoardArt } from './pregame/boardShow'

export type BoardTribute = NonNullable<MomentCue['tribute']>
/** Which of the two pictures is up, `ms` into the video. */
export const tributeScene = (ms: number, holdMs: number): 0 | 1 => (ms < holdMs * 0.55 ? 0 : 1)

const FONT = '"Arial Black", Impact, sans-serif', WHITE = '#e9ecf0'
const n = (v: number): string => v.toLocaleString('en-US')
/** What he did there, as the board writes it: a goalie's goals are not mentioned. */
export function tributeLines(t: BoardTribute): Array<[string, string]> {
  return [[n(t.games), 'GAMES'], ...(t.goalie ? [] : [[n(t.goals), t.goals === 1 ? 'GOAL' : 'GOALS'], [n(t.assists), t.assists === 1 ? 'ASSIST' : 'ASSISTS']] as Array<[string, string]>)]
}

export function tributePicture(t: BoardTribute, scene: 0 | 1, club: { name: string; colour: number; accent?: number | undefined; crest: BoardArt | null }, face: BoardArt | null): BoardGuest {
  const colour = panelColour(club.colour, club.accent)
  const text = (x: CanvasRenderingContext2D, s: string, px: number, py: number, size: number, max: number, c = WHITE): void => {
    x.textAlign = 'center'; x.textBaseline = 'middle'
    x.font = `900 ${size}px ${FONT}`
    x.fillStyle = c
    x.fillText(s, px, py, max)
  }
  const art = (x: CanvasRenderingContext2D, a: BoardArt, px: number, py: number, w: number, h: number, foot = false): void => {
    const k = Math.min(w / a.width, h / a.height), dw = a.width * k, dh = a.height * k
    x.drawImage(a, px + (w - dw) / 2, py + (h - dh) * (foot ? 1 : 0.5), dw, dh)
  }
  return {
    key: `tribute|${t.name}|${scene}|${face ? 1 : 0}${club.crest ? 1 : 0}`,
    live(x, w, h, barY, barH) {
      const g = x.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, colour); g.addColorStop(1, '#0a0d14')
      x.fillStyle = g
      x.fillRect(0, 0, w, h)
      const foot = h * 0.7
      if (scene === 0) {
        if (face) art(x, face, w * 0.02, h * 0.02, w * 0.5, foot - h * 0.02, true)
        if (club.crest) art(x, club.crest, face ? w * 0.56 : w * 0.25, h * 0.06, face ? w * 0.38 : w * 0.5, foot - h * 0.12)
        x.fillStyle = 'rgba(4,6,10,.86)'
        x.fillRect(0, foot, w, h - foot)
        text(x, t.name.toUpperCase(), w / 2, foot + h * 0.1, h * 0.155, w * 0.94)
        text(x, t.years ?? club.name.toUpperCase(), w / 2, foot + h * 0.225, h * 0.1, w * 0.94, '#ffd27a')
      } else {
        const rows = tributeLines(t)
        text(x, t.name.toUpperCase(), w / 2, h * 0.13, h * 0.13, w * 0.94)
        rows.forEach(([v, k], i) => {
          const at = w * ((i + 0.5) / rows.length)
          text(x, v, at, h * 0.45, h * 0.32, w / rows.length - 36)
          text(x, k, at, h * 0.66, h * 0.085, w / rows.length - 36, '#ffd27a')
        })
        x.fillStyle = 'rgba(4,6,10,.86)'
        x.fillRect(0, h * 0.8, w, h * 0.2)
        text(x, club.name.toUpperCase(), w / 2, h * 0.905, h * 0.12, w * 0.94)
      }
      x.fillStyle = colour
      x.fillRect(0, barY, w, barH)
      text(x, t.name.toUpperCase(), w / 2, barY + barH * 0.54, barH * 0.5, w * 0.94)
    },
  }
}
