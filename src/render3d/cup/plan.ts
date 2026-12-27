/** What follows the last horn of a series, put together: the handshake line, and after a Cup final the Cup. Seeded by the game; the facts come from the career. */
import type { Show } from '../pregame/stage'
import { cupStretches, type CupInput } from './cupNight'
import { handshakeStretches } from './handshake'
import { line, type Club, type Side, type Stretch } from './part'

export interface AfterInput {
  home: Club
  away: Club
  winner: Side
  captains: Partial<Record<Side, string>>
  seed: number
  colours: Record<Side, number[]>
  /** The series was the final, and the GM's club was in it. */
  cup?: Pick<CupInput, 'ours' | 'mvp' | 'lap'>
}
/** The last picture stays this long under what comes up over it. */
const HOLD_S = 3, HOLD_CUP_S = 1.4

/** `secs` more of the last stretch: the picture that stays while the final screen comes up. */
function held(l: Stretch[], hold: number): Stretch[] {
  const last = l[l.length - 1]!, n = last.shots.length - 1, share = last.secs / last.shots.reduce((a, q) => a + q.secs, 0)
  return [...l.slice(0, -1), { ...last, secs: last.secs + hold, shots: last.shots.map((q, i) => ({ ...q, secs: q.secs * share + (i === n ? hold : 0) })) }]
}

export function planAfter(o: AfterInput): Show {
  const cup = o.cup, hold = cup?.ours === 'won' ? HOLD_CUP_S : HOLD_S, all = held(cup ? cupStretches({ ...o, ...cup }) : handshakeStretches(o), hold), { parts, shots, secs } = line(all, { home: o.home, away: o.away })
  const homeWon = o.winner === 'home'
  return {
    secs, parts, shots,
    after: { hold, look: { colours: o.colours[o.winner], seed: o.seed, ...(cup && (homeWon || cup.ours === 'won') ? { paper: { from: 0.6, over: cup.ours === 'won' ? 40 : 14 } } : {}) }, crowd: (s) => (homeWon ? (cup ? 0.95 : 0.45) : cup?.ours === 'won' ? 0.3 : 0.12) * (cup ? 1 : 1 - 0.5 * Math.min(1, s / 20)) },
    camera: (s) => { const q = shots.find((c) => s >= c.from && s < c.to) ?? shots[shots.length - 1]!, p = parts.find((c) => s < c.to) ?? parts[parts.length - 1]!; return { pose: q.cam(s - p.from, Math.min(1, (s - q.from) / (q.to - q.from))), cut: q.name } },
  }
}
