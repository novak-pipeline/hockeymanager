import type { PlayerId, TeamId } from './ids'

/**
 * Draft-pick ownership and draft-day state. Picks are tradeable assets; the
 * pick's slot in the order is determined by `originalTeamId`'s finish, while
 * `ownerTeamId` makes the selection. Lives on the Career, JSON-safe for saves.
 */

export interface DraftPick {
  year: number
  /** 1-based round. */
  round: number
  /** Team whose standings position determines this pick's slot. */
  originalTeamId: TeamId
  /** Current owner (changes via trades). */
  ownerTeamId: TeamId
  /** Set once this draft's order is known (after the lottery): the pick's
   *  overall number. Absent before that and on every future-year pick. */
  overall?: number
  /** With the order known, what the pick is worth at that slot on the trade
   *  currency: steep at the top (the Perri table), tilted by how good the men
   *  expected to be there are. `pickValue` returns it as is. */
  slotValue?: number
}

export interface DraftSelection {
  /** 1-based overall pick number. */
  overallPick: number
  teamId: TeamId
  playerId: PlayerId
}

export interface DraftState {
  year: number
  /** Full pick order across all rounds, worst regular-season finish first. */
  order: DraftPick[]
  /** Selections made so far; parallel prefix of `order`. */
  selections: DraftSelection[]
  /** The public board on draft morning, for grading: the class's men and their
   *  ranks, the same the draft board shows. Filed before the first pick because a
   *  drafted man leaves the board. Optional: absent on saves from before it. */
  publicBoard?: Array<[string, number]>
  /** 'analyst' = the published board; 'proxy' = built from public reads, on
   *  saves from before the draft board's own list was filed. */
  publicBoardKind?: 'analyst' | 'proxy'
  /** What the GM's own scouts had said by draft morning. Optional. */
  scoutReads?: DraftScoutReadRef[]
}

/** The GM's scouts' read on a prospect, as it stood on draft morning. */
export interface DraftScoutReadRef {
  playerId: string
  name: string
  scoutName: string | null
  role: string
  high: boolean
}

/** Offseason proceeds through these stages in order. */
export type OffseasonStage = 'awards' | 'draft' | 'resign' | 'freeAgency' | 'preseason'

export interface OffseasonState {
  /** The season year that just ended. */
  year: number
  stage: OffseasonStage
  /** Populated during the 'draft' stage. */
  draft: DraftState | null
  /** Day counter within the free-agency window (signings resolve day by day). */
  faDay: number
  /** Day counter within the June re-signing window (offers are answered over
   *  days, offer sheets run a live match clock). Optional so saves written
   *  before the window existed load as day 0. */
  resignDay?: number
  /** PHASE 0: which dated beat of the awards stage we are on (0/absent = not
   *  yet run; 1 lottery, 2 combine, 3 awards night). Optional for saves. */
  summerBeat?: number
  /** The lottery is drawn but the GM has neither watched it nor pressed past
   *  it: the result is nobody's to know yet (Career.revealLottery). */
  lotteryHeld?: boolean
  /** The night the Final ended. No beat of the summer is dated before it. */
  finalISO?: string
  /** The trophy winners as announced. Settled once: rookies stop being rookies when the season is archived. */
  awardWinners?: Array<{ award: string; playerId: string; value: string }>
  /** Free agency has closed: the market week is over and only the roster stop
   *  stands between the GM and camp. Optional for saves. */
  marketClosed?: boolean
  /** The emergency fill ran and even it could not reach the legal minimum, so
   *  the roster stop stands down rather than trap him. Optional for saves. */
  rosterStopWaived?: boolean
  /** First-hour pass: where the late summer stands once the market has
   *  closed (stage 'preseason'). 0 = the day the market closed, 1 = August 15
   *  (the college rights deadline, a stop only when the GM has kids on it),
   *  2 = September 14, the eve of camp. Absent = 2: saves written before the
   *  late-summer stops existed land on the eve of camp as they always did. */
  lateSummerBeat?: number
  /** The June 1 rights deadline has been run this summer. Optional for saves. */
  juneRightsRun?: boolean
  /** Offseason 3.0: the free-agent class as it stood at the market's open,
   *  richest ask first. A man's place in it sets his decision day (the top of
   *  the class goes on July 1 — the frenzy), stable as the pool thins.
   *  Optional: absent on older saves (the ask-based day is the fallback). */
  faClassOrder?: string[]
  /** Offseason 3.0: the July wire — every free-agent signing this summer, in
   *  order, with how many clubs bid and the reason he gave. Optional. */
  faWire?: FaWireEntry[]
  /** What each free agent's camp has already done with his market this summer:
   *  taken its one extra night, gone back to the runner-up for more
   *  (faDecision.ts: each happens once a man). Optional: absent on older saves. */
  faMemo?: Record<string, { extended?: true; leveraged?: true }>
}

export interface FaWireEntry {
  day: number
  playerId: string
  name: string
  position: string
  teamId: string
  teamAbbr: string
  salary: number
  years: number
  suitors?: number
  reason?: string
  /** True when he signed with the GM's club. */
  yours?: boolean
}
