/**
 * The first-season mentor (docs/MENTOR.md): the assistant GM walks a new GM
 * through his first year, one short note at the moment each thing first
 * matters — the inbox and the desk on day one, the re-signing window when it
 * opens, the board's mandate, July 1, camp cuts and waivers, the lines before
 * opening night, the first staff meeting, the first player at the door, the
 * trade market, the deadline, the playoffs — then signs off.
 *
 * Rules:
 *  - Never blocks play. A note is a card beside the game, never a gate; the
 *    Continue button does not know it exists. Autopilot never reads it.
 *  - One at a time. Several notes can come due on one day; they queue, and the
 *    card shows the first with "1 of 3".
 *  - Each note fires once per career, at most. A note whose moment passes
 *    before the GM reads it (free agency closes) is withdrawn quietly.
 *  - Every claim comes from the facts passed in: the AGM names the board's
 *    actual mandate, the real deadline date, the real count of expiring deals.
 *
 * Pure and JSON-safe. The career owns the state (`CareerSnapshot.mentor`,
 * additive: a save without it loads with the mentor off) and builds the facts.
 */
import { plural } from '@engine/story/prose'

/** The mentor's saved state. JSON-safe. */
export interface MentorState {
  /** The GM's switch (new career: his choice, default on; old saves: off). */
  enabled: boolean
  /** The first season the GM plays (a summer takeover: next year's season). */
  startedYear: number
  /** Notes waiting to be read, oldest first. The card shows the first. */
  active: string[]
  /** Every note that ever fired (read, dismissed or withdrawn): never again. */
  fired: string[]
  /** The farewell was read: the mentor is done for this career. */
  finished?: true
}

export function freshMentorState(enabled: boolean, startedYear: number): MentorState {
  return { enabled, startedYear, active: [], fired: [] }
}

/** Defensive load: anything malformed reads as an old save (mentor off). */
export function hydrateMentorState(raw: unknown, year: number): MentorState {
  if (!raw || typeof raw !== 'object') return freshMentorState(false, year)
  const r = raw as Partial<MentorState>
  return {
    enabled: r.enabled === true,
    startedYear: typeof r.startedYear === 'number' ? r.startedYear : year,
    active: Array.isArray(r.active) ? r.active.filter((x): x is string => typeof x === 'string') : [],
    fired: Array.isArray(r.fired) ? r.fired.filter((x): x is string => typeof x === 'string') : [],
    ...(r.finished ? { finished: true as const } : {}),
  }
}

/**
 * What the career knows today, in the plain terms a note may cite. Built by
 * the career from the same state the dashboard reads (no new sim values).
 */
export interface MentorFacts {
  year: number
  phase: 'regularSeason' | 'playoffs' | 'offseason'
  /** Summer stage when phase is offseason. */
  offseasonStage?: 'awards' | 'draft' | 'resign' | 'freeAgency' | 'preseason'
  /** Games the user's club has played this regular season. */
  gamesPlayed: number
  /** Regular-season games per club. */
  seasonGames: number
  teamName: string
  agmName: string
  coachName: string
  /** The owner's mandate in his words, if one is set. */
  mandateText?: string
  /** Contracts the GM must decide on this summer (dashboard "decisions"). */
  summerDecisions: number
  /** Expiring deals in the organisation this June (cheap farm depth aside). */
  expiringDeals?: number
  /** Cap space as prose ("$4.2 million"). */
  capSpace: string
  /** NHL roster count and the regular-season limit. */
  rosterCount: number
  rosterMax: number
  campPending: boolean
  staffMeetingDue: boolean
  /** Players other clubs have put on waivers, claimable now. */
  waiverClaims: number
  /** Conversations waiting on the GM (players, agents, the coach). */
  openConversations: number
  /** Trade offers rival GMs have tabled. */
  tradeOffers: number
  /** Match days until the trade deadline (null once it has passed / no deadline). */
  daysToDeadline: number | null
  /** "March 6". */
  deadlineDate?: string
  /** The user's club is alive in the playoffs. */
  inPlayoffs: boolean
  /** Series wins it takes to lift the Cup (rounds × 4), when the bracket is set. */
  cupWins?: number
  /** Games in a full playoff series; left out, seven. */
  bestOf?: number
  /** The playoffs are on and the user's club is not in them (missed or out). */
  outOfPlayoffs: boolean
  /** An off-ice storyline has reached the desk (storylines.ts). */
  storylineLive: boolean
}

/** Where "Show me" goes. `screen` is a renderer ScreenId. */
export interface MentorShowMe {
  screen: string
  params?: Record<string, string>
  label: string
}

interface MentorTipDef {
  id: string
  /** Due when this holds (and every earlier-ordered prerequisite is met). */
  when: (f: MentorFacts, st: MentorState) => boolean
  /** Still worth reading. When it stops holding, an unread note is withdrawn. */
  stillTrue?: (f: MentorFacts) => boolean
  title: (f: MentorFacts) => string
  body: (f: MentorFacts) => string
  showMe?: (f: MentorFacts) => MentorShowMe | undefined
}

const read = (st: MentorState, id: string): boolean => st.fired.includes(id) && !st.active.includes(id)
/**
 * The mentor's year: the takeover summer (the calendar still carries the season
 * just finished, so `year` is one short) and then the first season itself.
 */
export function inFirstYear(f: Pick<MentorFacts, 'year' | 'phase'>, st: Pick<MentorState, 'startedYear'>): boolean {
  return f.phase === 'offseason' ? f.year === st.startedYear - 1 : f.year === st.startedYear
}
/** The summer after the first season, or anything later. */
export function afterFirstYear(f: Pick<MentorFacts, 'year' | 'phase'>, st: Pick<MentorState, 'startedYear'>): boolean {
  return f.phase === 'offseason' ? f.year >= st.startedYear : f.year > st.startedYear
}
const firstSeason = inFirstYear
/** Before his first real game: the only time "First morning" and a tour of the desk are not late. */
const early = (f: Pick<MentorFacts, 'phase' | 'gamesPlayed'>): boolean => f.phase === 'offseason' || (f.phase === 'regularSeason' && f.gamesPlayed === 0)

/**
 * The notes, in the order a first year meets them. Voice: the AGM (clipped,
 * practical, a little dry; skill §3). Two to four sentences each. No numbers
 * the facts don't carry.
 */
export const MENTOR_TIPS: readonly MentorTipDef[] = [
  {
    id: 'welcome',
    when: (f) => early(f),
    stillTrue: (f) => early(f),
    title: () => `First morning`,
    body: (f) =>
      `${f.agmName}, assistant GM. I'll keep this short and keep it coming as things come up. ` +
      `Everything that needs you lands in the inbox: mail from the owner, agents, scouts, the coach. ` +
      `Continue moves the calendar a day or a stage at a time, and nothing happens until you press it.`,
    showMe: () => ({ screen: 'inbox', label: 'Open the inbox' }),
  },
  {
    id: 'desk',
    when: (f, st) => read(st, 'welcome') && early(f),
    stillTrue: (f) => early(f),
    title: () => `The desk`,
    body: () =>
      `The dashboard is the morning paper: next game, last result, your mail, who's hurt, where we sit. ` +
      `Anything with a name on it opens. When a meeting or a decision is holding the calendar, the Continue button says so in plain words.`,
    showMe: () => ({ screen: 'dashboard', label: 'Show the dashboard' }),
  },
  {
    id: 'board',
    when: (f, st) => read(st, 'desk') && !!f.mandateText,
    title: () => `What the board wants`,
    body: (f) =>
      `The owner's mandate for this year, in his words: "${(f.mandateText ?? '').trim()}" ` +
      `That's the bar they judge you against when the season ends. They speak up three times a year, before the season, at the deadline and at the end, ` +
      `and their confidence moves with the standings in between.`,
    showMe: () => ({ screen: 'board', label: 'Open the board room' }),
  },
  {
    id: 'resign',
    // With no deal running out there is nothing to teach: an empty window gets no note.
    when: (f, st) => firstSeason(f, st) && f.phase === 'offseason' && f.offseasonStage === 'resign' && f.expiringDeals !== 0 && read(st, 'desk'),
    stillTrue: (f) => f.phase === 'offseason' && f.offseasonStage === 'resign' && f.expiringDeals !== 0,
    title: () => `The re-signing window`,
    body: (f) =>
      (f.summerDecisions > 0
        ? `You've got ${plural(f.summerDecisions, 'contract decision')} before July 1. `
        : `Every expiring deal we hold is listed on the offseason desk. `) +
      `Restricted guys need a qualifying offer by the deadline or they walk for nothing. ` +
      `Unrestricted guys you either sign now or watch go to market.`,
    showMe: () => ({ screen: 'offseason', label: 'Open the offseason desk' }),
  },
  {
    id: 'freeAgency',
    when: (f, st) => firstSeason(f, st) && f.phase === 'offseason' && f.offseasonStage === 'freeAgency',
    stillTrue: (f) => f.phase === 'offseason' && f.offseasonStage === 'freeAgency',
    title: () => `July 1`,
    body: (f) =>
      `The market's open and we've got ${f.capSpace} of cap space. ` +
      `An offer isn't a signature: good players take a few days and compare. ` +
      `Every club has the same ceiling, so the edge is paying the right guy, not the most guys.`,
    showMe: () => ({ screen: 'faMarket', label: 'Open the free-agent market' }),
  },
  {
    id: 'camp',
    when: (f, st) => firstSeason(f, st) && f.campPending,
    stillTrue: (f) => f.campPending,
    title: () => `Camp and cut day`,
    body: (f) =>
      (f.rosterCount > f.rosterMax
        ? `Camp is open with ${f.rosterCount} on the big-club roster and the limit on opening night is ${f.rosterMax}, so ${f.rosterCount - f.rosterMax} ${f.rosterCount - f.rosterMax === 1 ? 'has' : 'have'} to go. `
        : `Camp is open with ${f.rosterCount} on the big-club roster, inside the ${f.rosterMax}-man limit for opening night, but camp battles still decide who dresses. `) +
      `Young guys and anyone on a two-way deal can go down to the farm freely. ` +
      `A veteran on a one-way deal has to clear waivers first, and another club can claim him and his contract.`,
    showMe: () => ({ screen: 'squad', label: 'Open the squad' }),
  },
  {
    id: 'lines',
    // After cut day, not on camp day one: the lines are only his once the 23 are set.
    when: (f, st) => firstSeason(f, st) && f.phase === 'regularSeason' && f.gamesPlayed === 0 && !f.campPending,
    stillTrue: (f) => f.phase === 'regularSeason' && f.gamesPlayed <= 1,
    title: () => `Lines before opening night`,
    body: (f) =>
      `${f.coachName} has the lines built. On Tactics you pick how much he does: keep the best men dressed, or only fill gaps and leave the lines to you. ` +
      `The power play and penalty kill units are on the same screen, and he plays the units you set.`,
    showMe: () => ({ screen: 'tactics', label: 'Open Tactics' }),
  },
  {
    id: 'firstGame',
    when: (f, st) => firstSeason(f, st) && f.phase === 'regularSeason' && f.gamesPlayed >= 1,
    stillTrue: (f) => f.phase === 'regularSeason' && f.gamesPlayed <= 6,
    title: () => `One in the books`,
    body: () =>
      `Every result lands in the inbox with the write-up, and the box score lives in the Match Center. ` +
      `On a game day you can watch it on the ice, follow the gamecast, or let it sim and read about it after.`,
    showMe: () => ({ screen: 'matchcenter', label: 'Open the Match Center' }),
  },
  {
    id: 'waivers',
    when: (f, st) => firstSeason(f, st) && f.waiverClaims > 0 && f.phase !== 'offseason',
    stillTrue: (f) => f.waiverClaims > 0,
    title: () => `Somebody's on waivers`,
    body: (f) =>
      `${f.waiverClaims === 1 ? 'A player another club put on waivers is' : `${f.waiverClaims} players other clubs put on waivers are`} on the wire right now. ` +
      `We get the first look. A claim costs a roster spot and puts his contract on our cap. ` +
      `Pass, and the other clubs get their turn, worst record first.`,
    showMe: () => ({ screen: 'waivers', label: 'Open the waiver wire' }),
  },
  {
    id: 'staffMeeting',
    when: (f, st) => firstSeason(f, st) && f.staffMeetingDue,
    stillTrue: (f) => f.staffMeetingDue,
    title: () => `The staff meeting`,
    body: (f) =>
      `${f.coachName} and the staff want the room. They bring what they've seen, who's tired, who's cold, who's pushing, and ask you to make the calls. ` +
      `Sit in and the decisions are yours. Send me instead and I'll take the sensible option on each one.`,
    showMe: () => ({ screen: 'staffBriefing', label: 'Go to the meeting' }),
  },
  {
    id: 'conversations',
    when: (f, st) => firstSeason(f, st) && f.openConversations > 0,
    stillTrue: (f) => f.openConversations > 0,
    title: () => `Someone wants a word`,
    body: () =>
      `Players and agents ring you, the coach comes to your door, and it all happens on the Phone page. You can ask before you answer. ` +
      `There's rarely a free choice: what you say gets remembered, by him and by the room. ` +
      `Leave one sitting for a week and the man takes the silence as your answer.`,
    showMe: () => ({ screen: 'phone', label: 'Open the phone' }),
  },
  {
    id: 'storylines',
    when: (f, st) => firstSeason(f, st) && f.storylineLive && read(st, 'conversations'),
    title: () => `Stories run longer than a day`,
    body: () =>
      `Some of these don't end when you answer. A slump, a contract year, two guys who can't stand each other: they play out over weeks, and what you said comes back up. ` +
      `The live ones sit on the dashboard and on each player's page.`,
    showMe: () => ({ screen: 'dashboard', label: 'Show the dashboard' }),
  },
  {
    id: 'trades',
    when: (f, st) => firstSeason(f, st) && f.phase === 'regularSeason' && (f.gamesPlayed >= 10 || f.tradeOffers > 0),
    stillTrue: (f) => f.phase === 'regularSeason' && (f.daysToDeadline ?? 0) > 0,
    title: () => `The trade market`,
    body: (f) =>
      `Rival GMs will call with offers, and you can call them. Build a deal on the Trades screen and you'll see how the other side reads it before you send it. ` +
      `${f.deadlineDate ? `The market closes at the deadline, ${f.deadlineDate}.` : 'The market closes at the deadline.'}`,
    showMe: () => ({ screen: 'trades', label: 'Open Trades' }),
  },
  {
    id: 'deadline',
    when: (f, st) => firstSeason(f, st) && f.phase === 'regularSeason' && f.daysToDeadline !== null && f.daysToDeadline <= 14 && f.daysToDeadline > 0,
    stillTrue: (f) => f.phase === 'regularSeason' && f.daysToDeadline !== null && f.daysToDeadline > 0,
    title: () => `Deadline in two weeks`,
    body: (f) =>
      `The deadline is ${f.deadlineDate ?? 'two weeks out'}. After that the roster you have is the roster you finish with. ` +
      `Buyers pay for rentals, sellers collect picks, and on the day itself the phone does not stop. Decide which one we are before then.`,
    showMe: () => ({ screen: 'trades', label: 'Open Trades' }),
  },
  {
    id: 'playoffs',
    when: (f, st) => firstSeason(f, st) && f.phase === 'playoffs' && f.inPlayoffs,
    stillTrue: (f) => f.phase === 'playoffs',
    title: () => `The second season`,
    body: (f) =>
      `We're in. ${f.cupWins ? `${f.cupWins} wins for the Cup, best of ${f.bestOf === 5 ? 'five' : 'seven'} every round, ` : 'Best of seven every round, '}and the bracket doesn't reseed. ` +
      `${f.coachName} shortens the bench this time of year. If you want a man in or out, the lines are still yours.`,
    showMe: () => ({ screen: 'playoffs', label: 'Open the bracket' }),
  },
  {
    id: 'missedPlayoffs',
    when: (f, st) => firstSeason(f, st) && f.phase === 'playoffs' && f.outOfPlayoffs && !st.fired.includes('playoffs'),
    stillTrue: (f) => f.phase === 'playoffs',
    title: () => `Golf season`,
    body: () =>
      `We're out. The rest of the playoffs run without us, and you can sim through them from the Continue button. ` +
      `The summer is where this gets fixed: the lottery, the draft, the re-signing window, July 1.`,
    showMe: () => ({ screen: 'playoffs', label: 'Open the bracket' }),
  },
  {
    id: 'farewell',
    when: (f, st) => afterFirstYear(f, st),
    title: () => `You've got it from here`,
    body: (f) =>
      `That's a full year in charge of the ${f.teamName}. You've seen every part of the calendar once, so I'll stop leaving notes on your desk. ` +
      `I'm still down the hall for the meetings you send me to.`,
  },
]

/** All note ids, for tests and the settings copy. */
export const MENTOR_TIP_IDS: readonly string[] = MENTOR_TIPS.map((t) => t.id)

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "2027-03-06" → "March 6". */
export function longDate(iso: string): string {
  const m = Number(iso.slice(5, 7))
  const d = Number(iso.slice(8, 10))
  return m >= 1 && m <= 12 && d >= 1 ? `${MONTH_NAMES[m - 1]} ${d}` : iso
}


/**
 * Advance the mentor for today: withdraw notes whose moment passed, queue the
 * ones that just came due. Mutates `st`. A no-op when off or finished.
 */
export function tickMentor(st: MentorState, f: MentorFacts): void {
  if (!st.enabled || st.finished) return
  // Withdraw an unread note whose moment has passed.
  st.active = st.active.filter((id) => {
    const def = MENTOR_TIPS.find((t) => t.id === id)
    return !!def && (!def.stillTrue || def.stillTrue(f))
  })
  // The year is over: unread notes go, and only the farewell is left.
  if (afterFirstYear(f, st)) {
    st.active = st.active.filter((id) => id === 'farewell')
    if (!st.fired.includes('farewell')) { st.fired.push('farewell'); st.active.push('farewell') }
    return
  }
  for (const def of MENTOR_TIPS) {
    if (def.id === 'farewell') continue
    if (st.fired.includes(def.id)) continue
    if (!def.when(f, st)) continue
    st.fired.push(def.id)
    st.active.push(def.id)
  }
}

/** The GM read a note ("Got it"). The farewell ends the mentor. */
export function dismissMentorTip(st: MentorState, id: string): boolean {
  if (!st.active.includes(id)) return false
  st.active = st.active.filter((x) => x !== id)
  if (id === 'farewell') st.finished = true
  return true
}

/** The switch. Turning it off clears the desk; turning it on resumes unread moments. */
export function setMentorEnabled(st: MentorState, on: boolean): void {
  st.enabled = on
  if (!on) st.active = []
}

/* ─────────────────────────── view ─────────────────────────── */

export interface MentorTipView {
  id: string
  title: string
  body: string
  /** The AGM's name (the speaker). */
  speaker: string
  showMe?: MentorShowMe
}

export interface MentorView {
  enabled: boolean
  /** The career's mentor year is over and the farewell was read. */
  finished: boolean
  /** Unread notes, oldest first. The card shows the first. */
  tips: MentorTipView[]
}

export function mentorView(st: MentorState, f: MentorFacts): MentorView {
  const tips: MentorTipView[] = []
  if (st.enabled && !st.finished) {
    for (const id of st.active) {
      const def = MENTOR_TIPS.find((t) => t.id === id)
      if (!def) continue
      const show = def.showMe?.(f)
      tips.push({ id, title: def.title(f), body: def.body(f), speaker: f.agmName, ...(show ? { showMe: show } : {}) })
    }
  }
  return { enabled: st.enabled, finished: !!st.finished, tips }
}
