/**
 * What stops a run of simmed days (+7d, To game). The GM ticks the kinds he wants to be stopped for; only something
 * that is NEW since the day before stops the run. Reads only: the days themselves play out the same whatever is ticked.
 */

/** The kinds the GM can tick. */
export interface SimStops {
  /** A club puts an offer on the desk. */
  offers: boolean
  /** One of the men on the roster is lost for a while ({@link STOP_INJURY_GAMES}). */
  injuries: boolean
  /** A player at the door, or a meeting called. The scouts' weekly list does not count: it keeps. */
  mail: boolean
  /** The morning of each of the club's games. */
  gameDay: boolean
}

/** In days out. A bruise that heals in a day or two stops nobody: with those in, a run ended every fourth day. */
export const STOP_INJURY_GAMES = 3

export const NO_STOPS: SimStops = { offers: false, injuries: false, mail: false, gameDay: false }

/** 'gate' is the engine's own: deadline day, the roles stop, a counter-offer, July 1. It cannot be switched off. */
export type SimStopKind = 'offer' | 'injury' | 'talk' | 'meeting' | 'gameDay' | 'gate'

export interface SimStop {
  kind: SimStopKind
  /** The club, the hurt man or the man at the door. */
  who?: string
  /** What is wrong with the hurt man, as the medical room words it. */
  what?: string
  /** Where it is answered (a renderer ScreenId). */
  screen: string
  params?: Record<string, string>
}

/** What stood on the GM's desk at the end of a day. */
export interface DeskState {
  offers: Array<{ id: string; club: string }>
  hurt: Array<{ id: string; name: string; what: string; rating: number }>
  talks: Array<{ id: string; name: string; threadId?: string }>
  meetings: Array<{ key: string; screen: string; params?: Record<string, string> }>
}

/** The first thing that is new since the day before and ticked, or null. */
export function newOnDesk(before: DeskState, after: DeskState, stops: SimStops): SimStop | null {
  if (stops.offers) {
    const had = new Set(before.offers.map((o) => o.id))
    const o = after.offers.find((x) => !had.has(x.id))
    if (o) return { kind: 'offer', who: o.club, screen: 'trades' }
  }
  if (stops.injuries) {
    const had = new Set(before.hurt.map((h) => h.id))
    const h = after.hurt.filter((x) => !had.has(x.id)).sort((a, b) => b.rating - a.rating)[0]
    if (h) return { kind: 'injury', who: h.name, what: h.what, screen: 'teamMedical' }
  }
  if (stops.mail) {
    const met = new Set(before.meetings.map((m) => m.key))
    const m = after.meetings.find((x) => !met.has(x.key))
    if (m) return { kind: 'meeting', screen: m.screen, ...(m.params ? { params: m.params } : {}) }
    const had = new Set(before.talks.map((x) => x.id))
    const who = after.talks.find((x) => !had.has(x.id))
    if (who) return { kind: 'talk', who: who.name, screen: 'phone', ...(who.threadId ? { params: { threadId: who.threadId } } : {}) }
  }
  return null
}

/** One day of a run, for the strip that shows it. */
export interface SimDayResult {
  /** The run ends here: something stopped it, or there is nowhere further to go. */
  over: boolean
  stop?: SimStop
  /** The date the calendar stands on now. */
  date: string
}
