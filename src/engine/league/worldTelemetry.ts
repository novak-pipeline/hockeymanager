/**
 * WORLD TELEMETRY — a league-wide measurement arm for the economy and the AI
 * front offices (docs/LIVING-WORLD-ECONOMY-AND-AI.md).
 *
 * The career layer ticks these counters as the world moves (AI-to-AI trades by
 * shape and window, free-agent signings, re-signs, offer sheets, floor
 * top-ups). They are pure observation: nothing in the sim ever READS them, so
 * they cannot change an outcome, and they are deliberately NOT persisted — a
 * loaded save starts counting afresh. The autopilot's world-health recorder
 * reads them once a season to judge the league against real-NHL bands.
 */

/** The shape of an AI-to-AI deal — the variety the wire should show. */
export type AiTradeShape =
  | 'rental'      // veteran on a short deal for picks (the classic deadline deal)
  | 'prospectFor' // veteran for a prospect-led return
  | 'hockey'      // player-for-player, need for need
  | 'goalie'      // a goalie changes hands
  | 'capDump'     // salary shed with a sweetener attached
  | 'pickSwap'    // draft-floor pick movement (move up / move down)

export interface SeasonTelemetry {
  year: number
  trades: {
    aiAi: number
    withUser: number
    inSeason: number
    deadlineDay: number
    offseason: number
    byShape: Partial<Record<AiTradeShape, number>>
  }
  faSignings: { ai: number; aiStars: number; user: number }
  resigns: { ai: number }
  /** AI early extensions (a final-year man locked up before June), by when. */
  aiExtensions: { summer: number; fall: number; winter: number }
  offerSheets: { aiAi: number; aiAiWalked: number; atUser: number }
  /** AI clubs that had to top up to the cap floor (one count per signing). */
  floorSignings: number
  /** AI moves that were written up as news with the GM's reasoning. */
  aiMoveStories: number
  /** First contracts. Counted the summer they happen, across the whole league. */
  prospects: {
    signed: number
    /** Of those, on the GM's own club, by whatever route. */
    signedUser: number
    /** ...at the offer screen: the GM's own action, or the deal he handed the AGM there. */
    signedUserAction: number
    /** ...by the AGM, on a man the GM told him to close. */
    signedUserAgm: number
    /** ...at the podium, in a database with no amateur leagues. */
    signedUserDraft: number
    /** The GM's own prospects who lapsed unsigned though their camp would talk. */
    lapsedUserUnsigned: number
    holdouts: number
    returning: number
    lapsed: number
    lapsedToDraft: number
    lapsedToMarket: number
    /** Lapsed because the club did not think he was worth a contract. */
    clubPassed: number
    slides: number
    /** Performance bonuses earned on the GM's books, and what spilled over. */
    bonusEarned: number
    bonusOverage: number
    /** Old rights on veterans abroad that simply came off the list. */
    staleRights: number
    /** Deadline calls stopped by the contract limit alone. */
    limitBlocked: number
    /** Signed and lapsed by draft round, for the sign-rate curve. */
    byRound: Record<number, { signed: number; lapsed: number }>
  }
}

export function emptySeasonTelemetry(year: number): SeasonTelemetry {
  return {
    year,
    trades: { aiAi: 0, withUser: 0, inSeason: 0, deadlineDay: 0, offseason: 0, byShape: {} },
    faSignings: { ai: 0, aiStars: 0, user: 0 },
    resigns: { ai: 0 },
    aiExtensions: { summer: 0, fall: 0, winter: 0 },
    offerSheets: { aiAi: 0, aiAiWalked: 0, atUser: 0 },
    floorSignings: 0,
    aiMoveStories: 0,
    prospects: {
      signed: 0, signedUser: 0, signedUserAction: 0, signedUserAgm: 0, signedUserDraft: 0, lapsedUserUnsigned: 0, holdouts: 0, returning: 0, lapsed: 0, lapsedToDraft: 0,
      lapsedToMarket: 0, clubPassed: 0, slides: 0, bonusEarned: 0, bonusOverage: 0,
      staleRights: 0, limitBlocked: 0, byRound: {},
    },
  }
}

export class WorldTelemetry {
  private readonly seasons = new Map<number, SeasonTelemetry>()

  season(year: number): SeasonTelemetry {
    let s = this.seasons.get(year)
    if (!s) {
      s = emptySeasonTelemetry(year)
      this.seasons.set(year, s)
    }
    return s
  }

  /** Book one completed trade. `window` is where in the calendar it landed. */
  trade(year: number, args: { aiAi: boolean; window: 'inSeason' | 'deadlineDay' | 'offseason'; shape?: AiTradeShape }): void {
    const s = this.season(year)
    if (args.aiAi) s.trades.aiAi++
    else s.trades.withUser++
    s.trades[args.window]++
    if (args.shape) s.trades.byShape[args.shape] = (s.trades.byShape[args.shape] ?? 0) + 1
  }

  all(): SeasonTelemetry[] {
    return [...this.seasons.values()].sort((a, b) => a.year - b.year)
  }
}
