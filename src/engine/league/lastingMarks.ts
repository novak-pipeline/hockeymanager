/**
 * LASTING MARKS: the rare night or year that changes a man for good (docs/HOCKEY-SOUL.md).
 *
 * Four kinds, each earned from something the sim really held, each at most once a career:
 *  - bigGame:   he won the Cup with a goal, ended a Game 7 in overtime, shut a club out in a Game 7, or was the
 *               playoff MVP. A little more in every playoff game from then on ({@link BIG_GAME_EDGE}).
 *  - raisedCup: captain of a champion. The room listens to him more, and so does a club looking for a coach one day.
 *  - cameBack:  out for {@link COMEBACK_MISSED} of his club's games or more with one injury, then
 *               {@link COMEBACK_PLAYED} games played. More determined.
 *  - soldOn:    traded by the club he had given {@link SOLD_SEASONS} seasons or more, without asking out. Less loyal.
 *
 * Pure. The career decides when each one has happened.
 */
import type { Player } from '@domain'

export type MarkKind = 'bigGame' | 'raisedCup' | 'cameBack' | 'soldOn'
export type MarkWhy = 'cupGoal' | 'gameSevenGoal' | 'gameSevenShutout' | 'playoffMvp' | 'captain' | 'injury' | 'trade'

export interface PlayerMark {
  kind: MarkKind
  why: MarkWhy
  year: number
  /** The club he did it for (or, for a trade, the club that sent him away). */
  teamId: string
  /** The club on the other side of the night. */
  oppId?: string
  /** Games missed hurt, or seasons given to the club. */
  n?: number
}

/** On his ratings in a playoff game. Small: about a tenth of a goal over a long spring. */
export const BIG_GAME_EDGE = 0.015
/** Club games really missed. An injury heals by the league day, so the longest ones cost a man 14 to 20 of these. */
export const COMEBACK_MISSED = 14
export const COMEBACK_PLAYED = 40
export const SOLD_SEASONS = 10

export const hasMark = (p: Pick<Player, 'marks'>, kind: MarkKind): boolean => (p.marks ?? []).some((m) => m.kind === kind)

const up = (v: number, by: number, hi: number): number => Math.max(v, Math.min(hi, v + by))

/** Give him the mark and what comes with it. False when he already carries one of its kind. */
export function addMark(p: Player, mark: PlayerMark): boolean {
  if (hasMark(p, mark.kind)) return false
  p.marks = [...(p.marks ?? []), mark]
  if (mark.kind === 'raisedCup') {
    // Where the database has no leadership of its own, the room reads his character instead (lockerRoom.ts).
    if (p.leadership !== undefined) p.leadership = up(p.leadership, 8, 95)
    else p.personality.professionalism = up(p.personality.professionalism, 2, 20)
    p.personality.determination = up(p.personality.determination, p.leadership !== undefined ? 1 : 2, 20)
  } else if (mark.kind === 'cameBack') {
    p.personality.determination = up(p.personality.determination, 2, 20)
  } else if (mark.kind === 'soldOn') {
    p.personality.loyalty = Math.min(p.personality.loyalty, Math.max(1, p.personality.loyalty - 4))
  }
  return true
}

/** The playoffs, as the sim should see a man who has done it before. Everybody else comes back untouched. */
export function playoffMen(base: (id: Player['id']) => Player): (id: Player['id']) => Player {
  const cache = new Map<Player['id'], Player>()
  return (id) => {
    const hit = cache.get(id)
    if (hit) return hit
    const p = base(id)
    let out = p
    if (p.position !== 'G' && hasMark(p, 'bigGame')) {
      const composites = { ...p.composites }
      for (const k of Object.keys(composites) as Array<keyof typeof composites>) composites[k] = Math.min(99, composites[k] * (1 + BIG_GAME_EDGE))
      out = { ...p, composites }
    }
    cache.set(id, out)
    return out
  }
}

/** Seasons in a row he has given a club, the one being played included. `lines` oldest first. */
export function seasonsInARow(lines: ReadonlyArray<{ season: number; clubs: readonly string[] }>, club: string, unrecorded: ReadonlySet<number> = new Set()): number {
  let n = 0
  let want: number | null = null
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!
    // A year nobody wrote down (an imported history can stop a season early) neither counts nor breaks the run.
    while (want !== null && want > l.season && unrecorded.has(want)) want--
    if (want !== null && l.season !== want) break
    if (!l.clubs.includes(club)) break
    n++
    want = l.season - 1
  }
  return n
}
