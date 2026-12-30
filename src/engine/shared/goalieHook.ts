/**
 * The hook: a coach takes a goalie who is getting shelled out of the net (Max, 2026-12-30: "Yes coaches should pull a goalie if they're
 * shelled"). One rule for the quick sim and both watched engines, asked after every goal that went in on him.
 *
 * NHL, season totals: appearances in relief were 6.1, 6.7 and 5.3 % of starts in 2022-23 to 2024-25 (injuries included). It costs none of
 * the game's own dice: the draw is a hash of the moment and his name.
 */
import type { PlayerId } from '@domain'
import { goalieDraw } from './goalieGoal'

export const GOALIE_HOOK = {
  on: true,
  /** The odds by goals against (index), before the rest. Nobody goes for one or two. */
  byGoals: [0, 0, 0, 0.1, 0.3, 0.5, 0.75, 0.9],
  /** Saves he should have made: goals over what his shots let in at a normal .900. Under `from` it isn't on him. */
  overFrom: 1.2, overFull: 3.2,
  /** By period: early there is a game to save, late the backup is sent in only when it is gone. */
  byPeriod: [0, 1.35, 1.1, 0.55],
  /** Ahead or level he is trusted; two or more down is when it happens. Index: goals behind, 0 to 4. */
  byDeficit: [0.05, 0.35, 0.8, 1.1, 1.25],
  /** The playoffs: the starter gets a longer leash. */
  playoff: 0.7,
  /** Minutes left in the third under which nobody bothers. */
  lateS: 240,
}

export interface HookSpot {
  goalsAgainst: number
  shotsAgainst: number
  /** Goals his side is behind (negative: ahead). */
  behind: number
  period: number
  /** Seconds into the period. */
  t: number
  playoffs: boolean
}

export function hookOdds(h: HookSpot): number {
  const H = GOALIE_HOOK
  if (!H.on || h.period > 3 || (h.period === 3 && 1200 - h.t < H.lateS)) return 0
  const over = h.goalsAgainst - h.shotsAgainst * 0.1
  const blame = Math.max(0, Math.min(1, (over - H.overFrom) / (H.overFull - H.overFrom)))
  const at = <T>(xs: readonly T[], i: number): T => xs[Math.max(0, Math.min(i, xs.length - 1))]!
  return Math.min(0.97, at(H.byGoals, h.goalsAgainst) * blame * at(H.byPeriod, h.period) * at(H.byDeficit, h.behind) * (h.playoffs ? H.playoff : 1))
}

/** Does he go, after this goal? `id`: the man in net. */
export function hooked(h: HookSpot, seed: number, id: string): boolean {
  const p = hookOdds(h)
  return p > 0 && goalieDraw((seed % 100000) + h.period * 1200 + h.t, `${id}:hook`) < p
}

/** Who was in net at each goal: enough to say whose win and whose loss it is. */
export interface NetLog { at: number; home: boolean; homeNet: PlayerId; awayNet: PlayerId }

/**
 * The goalies of record: the two in net when the winner went in (the winners' goal number losers + 1), as the NHL credits them. With no
 * such goal (a shootout) it is the two who finished.
 */
export function decisionOf(log: readonly NetLog[], homeGoals: number, awayGoals: number, end: { homeNet: PlayerId; awayNet: PlayerId }): { win: PlayerId; loss: PlayerId } {
  const homeWon = homeGoals > awayGoals
  const at = log.filter((g) => g.home === homeWon).sort((a, b) => a.at - b.at)[Math.min(homeGoals, awayGoals)] ?? end
  return homeWon ? { win: at.homeNet, loss: at.awayNet } : { win: at.awayNet, loss: at.homeNet }
}
