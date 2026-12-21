/**
 * International tournaments, told over their real window (loop audit F18).
 *
 * The World Juniors used to resolve on its first day: "Canada win gold" on
 * Dec 26 while the calendar painted the tournament through Jan 5. The
 * tournament is still simulated in one go (the result is fixed the day it
 * opens, which keeps it deterministic and save-safe), but the WORLD only
 * learns it round by round: the opening, the knockout field, the semi-final
 * four, the final pairing, and the gold on the last day. Medals, awards,
 * stats and scouting land with the final, not before it.
 *
 * Every beat is derived from the finished record's placing order, which IS
 * the bracket: places 1–4 are the semi-finalists (1–2 the finalists, 3–4 the
 * bronze game), 5–8 the quarter-final losers, the rest went out in the group.
 * Pure; JSON-safe output.
 */
import type { IntlEventKind, IntlEventRecord, IntlPlayerLine } from '@domain'

export interface IntlBeat {
  /** Match day (from Oct 1) the beat is published on. */
  day: number
  headline: string
  body: string
}

/** Days from the opening to the final, per event. */
export const INTL_LENGTH_DAYS: Record<IntlEventKind, number> = {
  worldJuniors: 10, // Dec 26 → Jan 5
  olympics: 16,
  nationsCup: 9,
  u18Worlds: 10, // Apr 23 → May 3
  worldChampionship: 16, // May 15 → May 31
  u18Summer: 5, // Aug 4 → Aug 9
}

/** The bracket a finished record was played to (from its kind and field). */
export function intlFormat(kind: IntlEventKind, nations: number): 'groupsToQuarters' | 'groupsToSemis' | 'roundRobinFinal' {
  if (kind === 'nationsCup' || nations < 8) return 'roundRobinFinal'
  if (kind === 'u18Summer') return 'groupsToSemis'
  return 'groupsToQuarters'
}

function list(xs: readonly string[]): string {
  if (xs.length <= 1) return xs[0] ?? ''
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`
}

/** "Your players: X (Canada), Y (Sweden)" for the men of yours whose nation is in `nations`. */
function yoursIn(nations: readonly string[], yours: readonly IntlPlayerLine[]): string {
  const alive = yours.filter((l) => nations.includes(l.nation))
  return alive.map((l) => `${l.name} (${l.nation})`).join(', ')
}

/* ── one beat per round (the live tournament publishes each as its round ends) ── */

type Yours = readonly IntlPlayerLine[]

export function intlOpenBeat(kind: IntlEventKind, eventLabel: string, nations: number, yours: Yours): Omit<IntlBeat, 'day'> {
  const len = INTL_LENGTH_DAYS[kind]
  const yourLine = yours.length > 0
    ? ` Your players there: ${yours.map((l) => `${l.name} (${l.nation})`).join(', ')}.`
    : ''
  return {
    headline: `The ${eventLabel} ${kind === 'worldJuniors' || kind === 'olympics' || kind === 'u18Worlds' ? 'open' : 'opens'}`,
    body: `${nations} nations, ${len + 1} days, one gold medal.${yourLine}`,
  }
}

/** The quarter-final field is set. `outAfter`: where the rest went out. */
export function intlQuartersBeat(eventLabel: string, qf: readonly string[], out: readonly string[], yours: Yours, outAfter: 'group' | 'qualification' = 'group'): Omit<IntlBeat, 'day'> {
  const alive = yoursIn(qf, yours)
  const gone = yoursIn(out, yours)
  const where = outAfter === 'group' ? 'after the group stage' : 'after the qualification round'
  return {
    headline: `${eventLabel}: the quarter-finals are set`,
    body: `Eight nations go on: ${list(qf)}.` +
      (out.length > 0 ? ` ${list(out)} ${out.length === 1 ? 'is' : 'are'} out ${where}.` : '') +
      (alive ? ` Still playing for you: ${alive}.` : '') +
      (gone ? ` Heading home: ${gone}.` : ''),
  }
}

/** The semi-final four after the quarter-finals. */
export function intlSemisBeat(eventLabel: string, sf: readonly string[], qfOut: readonly string[], yours: Yours): Omit<IntlBeat, 'day'> {
  const alive = yoursIn(sf, yours)
  const gone = yoursIn(qfOut, yours)
  return {
    headline: `${eventLabel}: ${list(sf)} reach the semi-finals`,
    body: `The quarter-finals sent ${list(qfOut)} home.` +
      (alive ? ` Still playing for you: ${alive}.` : '') +
      (gone ? ` Out in the quarters: ${gone}.` : ''),
  }
}

/** The semi-final four straight from the groups (no quarter-finals). */
export function intlSemisFromGroupsBeat(eventLabel: string, sf: readonly string[], out: readonly string[], yours: Yours): Omit<IntlBeat, 'day'> {
  const alive = yoursIn(sf, yours)
  const gone = yoursIn(out, yours)
  return {
    headline: `${eventLabel}: ${list(sf)} reach the semi-finals`,
    body: `The group stage is over.${out.length > 0 ? ` ${list(out)} ${out.length === 1 ? 'goes' : 'go'} home.` : ''}` +
      (alive ? ` Still playing for you: ${alive}.` : '') +
      (gone ? ` Heading home: ${gone}.` : ''),
  }
}

/** The final pairing (and the bronze game, when there is one). */
export function intlFinalBeat(kind: IntlEventKind, finalists: readonly [string, string], bronze: readonly [string, string] | null, yours: Yours, after: 'roundRobin' | 'semis', out: readonly string[] = []): Omit<IntlBeat, 'day'> {
  const [a, b] = finalists
  const inFinal = yoursIn([a, b], yours)
  if (after === 'roundRobin') {
    if (kind === 'nationsCup') {
      return {
        headline: `${a} and ${b} meet for the Nations Cup`,
        body: `The round robin is done. ${a} and ${b} play the final tomorrow; ` +
          `${list(out)} ${out.length === 1 ? 'is' : 'are'} out.`,
      }
    }
    return {
      headline: `${a} and ${b} play for gold`,
      body: `The round robin is done. ${a} and ${b} meet in the final tomorrow` +
        (bronze ? `; ${bronze[0]} and ${bronze[1]} play for bronze.` : '.') +
        (inFinal ? ` In the final for you: ${inFinal}.` : ''),
    }
  }
  return {
    headline: `${a} and ${b} play for ${kind === 'olympics' ? 'Olympic gold' : 'gold'}`,
    body: `${a} and ${b} won their semi-finals and meet in the final tomorrow.` +
      (bronze ? ` ${bronze[0]} and ${bronze[1]} play for bronze.` : '') +
      (inFinal ? ` In the final for you: ${inFinal}.` : ''),
  }
}

/**
 * The beats between the opening and the final (the final itself is the
 * existing result story, published by the career when it applies the event).
 * Read from a finished record: a save from before tournaments were played day
 * by day still carries its result and is told this way.
 */
export function intlStageBeats(args: {
  kind: IntlEventKind
  record: IntlEventRecord
  eventLabel: string
  startDay: number
  /** Lines of the GM's own players at the tournament (any nation). */
  yours: readonly IntlPlayerLine[]
}): IntlBeat[] {
  const { kind, record: r, eventLabel, startDay, yours } = args
  const s = r.standings
  const len = INTL_LENGTH_DAYS[kind]
  const beats: IntlBeat[] = []
  const nations = s.length
  beats.push({ day: startDay, ...intlOpenBeat(kind, eventLabel, nations, yours) })

  const format = intlFormat(kind, nations)
  if (format === 'roundRobinFinal') {
    if (s.length >= 2) {
      beats.push({
        day: startDay + len - 1,
        ...intlFinalBeat(kind, [s[0]!, s[1]!], kind !== 'nationsCup' && s.length >= 4 ? [s[2]!, s[3]!] : null, yours, 'roundRobin', s.slice(2)),
      })
    }
    return beats
  }

  if (format === 'groupsToSemis') {
    beats.push({ day: startDay + Math.round(len * 0.6), ...intlSemisFromGroupsBeat(eventLabel, s.slice(0, 4), s.slice(4), yours) })
    beats.push({ day: startDay + len - 1, ...intlFinalBeat(kind, [s[0]!, s[1]!], [s[2]!, s[3]!], yours, 'semis') })
    return beats
  }

  const qf = s.slice(0, 8)
  if (qf.length === 8) beats.push({ day: startDay + Math.round(len * 0.5), ...intlQuartersBeat(eventLabel, qf, s.slice(8), yours) })
  const sf = s.slice(0, 4)
  if (sf.length === 4) {
    beats.push({ day: startDay + Math.round(len * 0.7), ...intlSemisBeat(eventLabel, sf, s.slice(4, 8), yours) })
    beats.push({ day: startDay + len - 1, ...intlFinalBeat(kind, [s[0]!, s[1]!], [s[2]!, s[3]!], yours, 'semis') })
  }
  return beats
}
