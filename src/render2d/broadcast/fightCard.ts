/**
 * The FIGHT lower-third's result line (broadcast overlay). Scorebug voice:
 * terse, the fact and nothing else, read off the engine's `fight` event
 * (src/engine/agent/fight.ts): who went down and how, the landed punches, or
 * a draw. Variety by stable hash of the fight, never Math.random.
 *
 * And the card's REASON line, up as the gloves come off: why these two are
 * going, from the facts the engine wrote on the event (`FightEvent.why`): the
 * hit being answered, an earlier hit between the two, the score, a heavy
 * night. Nothing is claimed that the stream does not hold.
 */
import type { FightEvent } from '@domain'

export interface FightCardFacts {
  /** Surnames, as the card prints them. */
  winner: string | null
  loser: string | null
  ending: FightEvent['ending']
  /** Landed punches, the winner's first (home first in a draw). */
  landedW: number
  landedL: number
  /** The hand that put him down (a knockdown only). */
  hand: 'R' | 'L' | null
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/**
 * Result lines per ending. Every line is true for every fight that can pick it:
 * knockdown lines need a winner and the deciding hand, takedown lines a winner,
 * the decision lines a winner who landed more, the draw lines no winner.
 */
const POOL: Record<'knockdown' | 'takedown' | 'decision' | 'edge' | 'draw', Array<(f: FightCardFacts) => string>> = {
  knockdown: [
    (f) => `${f.winner} drops ${f.loser} with a ${f.hand === 'L' ? 'left' : 'right'}`,
    (f) => `${f.loser} goes down. ${f.winner} lands ${f.landedW}`,
    (f) => `${f.winner} by knockdown, ${f.landedW} to ${f.landedL} on landed punches`,
    (f) => `A ${f.hand === 'L' ? 'left' : 'right'} from ${f.winner} puts ${f.loser} on the ice`,
  ],
  takedown: [
    (f) => `${f.winner} wrestles ${f.loser} to the ice`,
    (f) => `${f.loser} goes down in the clinch`,
    (f) => `${f.winner} gets him down. Landed ${f.landedW} to ${f.landedL}`,
    (f) => `Takedown, ${f.winner}`,
  ],
  decision: [
    (f) => `${f.winner} lands ${f.landedW} to ${f.landedL}`,
    (f) => `${f.winner} has the better of it, ${f.landedW} to ${f.landedL} landed`,
    (f) => `Both men spent. Edge ${f.winner}, ${plural(f.landedW, 'punch', 'punches')} landed`,
  ],
  // he had the better of it on the heavier punches, not the count
  edge: [
    (f) => `${f.winner} has the better of it`,
    (f) => `Edge ${f.winner}, the heavier punches`,
    (f) => `${f.winner} lands the harder shots`,
  ],
  draw: [
    (f) => `Even. ${f.landedW} landed apiece`,
    (f) => `Both men spent. ${f.landedW} to ${f.landedL} on landed punches`,
    () => `Nobody wins that one`,
  ],
}

function bucket(f: FightCardFacts): keyof typeof POOL {
  if (!f.winner) return 'draw'
  if (f.ending === 'knockdown' && f.hand) return 'knockdown'
  if (f.ending === 'takedown' || f.ending === 'knockdown') return 'takedown'
  return f.landedW > f.landedL ? 'decision' : 'edge'
}

/** The card's result line (`seed` = a stable hash of the fight). */
export function fightResultLine(f: FightCardFacts, seed: number): string {
  const b = bucket(f)
  let pool = POOL[b]
  // "Even. N landed apiece" only when they really are level.
  if (b === 'draw' && f.landedW !== f.landedL) pool = pool.slice(1)
  return pool[Math.abs(seed) % pool.length]!(f)
}

/** Facts for the card from the engine's event (`surname` maps an id to the printed name). */
export function fightCardFacts(ev: FightEvent, surname: (id: string) => string): FightCardFacts {
  const w = ev.winner as string | null
  const homeWon = w === (ev.home as string)
  const l = w ? (homeWon ? (ev.away as string) : (ev.home as string)) : null
  // the deciding punch: the last landed one before the man went down
  let hand: 'R' | 'L' | null = null
  if (ev.ending === 'knockdown') {
    const down = ev.beats.find((b) => b.kind === 'down')
    for (const b of ev.beats) if (b.kind === 'punch' && b.landed && (!down || b.at <= down.at) && b.by !== down?.by) hand = b.hand ?? null
  }
  return {
    winner: w ? surname(w) : null,
    loser: l ? surname(l) : null,
    ending: ev.ending,
    landedW: w ? (homeWon ? ev.landed.home : ev.landed.away) : ev.landed.home,
    landedL: w ? (homeWon ? ev.landed.away : ev.landed.home) : ev.landed.away,
    hand,
  }
}

// ── why they are fighting ───────────────────────────────────────────────────

export interface FightReasonFacts {
  /** Surnames of the two men (home, away). */
  home: string
  away: string
  /** A code fight: who threw the hit, who took it, who answers; `self` = the man hit answers himself. */
  hit: { by: string; on: string; answerer: string; self: boolean; when: string; penalty: string | null } | null
  /** The last earlier hit between the two tonight. */
  between: { by: string; on: string; when: string; count: number } | null
  /** One club is three or more down: its fighter, the other man, and the score (leader first). */
  blowout: { trailing: string; leading: string; lead: number; trail: number } | null
  /** Hits by both clubs so far tonight. */
  hits: number
  /** The two clubs came in with bad blood (rivalry, earlier meetings: the career's heat ledger). */
  badBlood?: boolean
}
export type FightReasonKind = 'answerMate' | 'answerSelf' | 'between' | 'blowout' | 'badBlood' | 'heavy' | 'plain'

const ORD = ['first', 'second', 'third']
/** " in the second" for an earlier period, "" for the period the fight is in, " in overtime" past the third. */
function whenOf(period: number, fightPeriod: number): string {
  if (period === fightPeriod) return ''
  return period > 3 ? ' in overtime' : ` in the ${ORD[period - 1]}`
}

/** A night counts as heavy from this many hits by the two clubs when the gloves drop. */
export const HEAVY_HITS = 24
/** The clubs "have history" from this much carried heat (heat.ts PAIR_HOT's line). */
export const BAD_BLOOD = 0.3

const REASONS: Record<FightReasonKind, Array<(f: FightReasonFacts) => string>> = {
  // a teammate goes to the hitter
  answerMate: [
    (f) => `${f.hit!.answerer} answers for the hit on ${f.hit!.on}${f.hit!.when}`,
    (f) => `${f.hit!.answerer} goes after ${f.hit!.by} for the hit on ${f.hit!.on}${f.hit!.when}`,
    (f) => `${f.hit!.by} hit ${f.hit!.on}${f.hit!.when}. ${f.hit!.answerer} wants a word`,
    (f) => `${f.hit!.by} has to answer for the hit on ${f.hit!.on}${f.hit!.when}`,
    (f) => `For the hit on ${f.hit!.on}${f.hit!.when}: ${f.hit!.answerer} and ${f.hit!.by}`,
  ],
  // the man who was hit goes himself
  answerSelf: [
    (f) => `${f.hit!.on} goes at ${f.hit!.by} for the hit${f.hit!.when}`,
    (f) => `${f.hit!.by} hit ${f.hit!.on}${f.hit!.when}. ${f.hit!.on} settles it himself`,
    (f) => `${f.hit!.on} answers the hit from ${f.hit!.by}${f.hit!.when} himself`,
    (f) => `${f.hit!.on} wants ${f.hit!.by} for that hit${f.hit!.when}`,
  ],
  // no hit to answer, but one of them has hit the other tonight
  between: [
    (f) => `${f.between!.by} hit ${f.between!.on}${f.between!.when || ' earlier this period'}. Now the gloves are off`,
    (f) => `Unfinished business: ${f.between!.by} caught ${f.between!.on}${f.between!.when || ' earlier this period'}`,
    (f) => `${f.between!.on} and ${f.between!.by} have met already tonight, on a hit${f.between!.when || ' this period'}`,
    (f) => `It started with ${f.between!.by} hitting ${f.between!.on}${f.between!.when || ' earlier this period'}`,
  ],
  blowout: [
    (f) => `Down ${f.blowout!.lead}-${f.blowout!.trail}, ${f.blowout!.trailing} drops the gloves with ${f.blowout!.leading}`,
    (f) => `${f.blowout!.lead}-${f.blowout!.trail} on the board. ${f.blowout!.trailing} and ${f.blowout!.leading} go`,
    (f) => `A ${f.blowout!.lead}-${f.blowout!.trail} game turns ugly: ${f.blowout!.trailing} and ${f.blowout!.leading}`,
    (f) => `${f.blowout!.trailing} and ${f.blowout!.leading} drop them at ${f.blowout!.lead}-${f.blowout!.trail}`,
  ],
  badBlood: [
    (f) => `These clubs do not like each other. ${f.home} and ${f.away} drop the gloves`,
    (f) => `No love lost between these two clubs. ${f.away} and ${f.home} go`,
    (f) => `${f.away} and ${f.home} square off. These clubs have history`,
    (f) => `It was coming between these clubs. ${f.home} and ${f.away}`,
  ],
  heavy: [
    (f) => `${f.hits} hits in this one already. ${f.home} and ${f.away} drop the gloves`,
    (f) => `${f.home} and ${f.away} go. ${f.hits} hits so far tonight`,
    (f) => `A heavy game, ${f.hits} hits, and now ${f.away} and ${f.home}`,
    (f) => `${f.hits} hits and counting. ${f.home} and ${f.away} square off`,
  ],
  plain: [
    (f) => `${f.home} and ${f.away} drop the gloves after the whistle`,
    (f) => `After the whistle, ${f.away} and ${f.home} square off`,
    (f) => `${f.away} and ${f.home} find each other after the whistle`,
    (f) => `Gloves off after the whistle. ${f.home} and ${f.away}`,
  ],
}

/** Which reason the facts support, the most particular first. */
export function fightReasonKind(f: FightReasonFacts): FightReasonKind {
  if (f.hit) return f.hit.self ? 'answerSelf' : 'answerMate'
  if (f.between) return 'between'
  if (f.blowout) return 'blowout'
  if (f.badBlood) return 'badBlood'
  return f.hits >= HEAVY_HITS ? 'heavy' : 'plain'
}

/**
 * The card's reason line. `seed` = a stable hash of the fight; `used` = the
 * reason lines already shown in this game (two fights never read the same:
 * the next variant, then the next kind down, is taken instead).
 */
export function fightReasonLine(f: FightReasonFacts, seed: number, used: ReadonlySet<string> = new Set()): string {
  const first = fightReasonKind(f)
  const order: FightReasonKind[] = [first]
  if (first !== 'between' && f.between) order.push('between')
  if (first !== 'blowout' && f.blowout) order.push('blowout')
  if (first !== 'badBlood' && f.badBlood) order.push('badBlood')
  if (first !== 'heavy' && f.hits >= HEAVY_HITS) order.push('heavy')
  if (first !== 'plain') order.push('plain')
  let fallback = ''
  for (const kind of order) {
    const pool = REASONS[kind]
    for (let i = 0; i < pool.length; i++) {
      const line = pool[(Math.abs(seed) + i) % pool.length]!(f)
      if (!fallback) fallback = line
      if (!used.has(line)) return line
    }
  }
  return fallback
}

/** Reason facts from the engine's event (null: the event carries none, as from the quick sim). */
export function fightReasonFacts(ev: FightEvent, surname: (id: string) => string): FightReasonFacts | null {
  const w = ev.why
  if (!w) return null
  const home = ev.home as string
  const away = ev.away as string
  let hit: FightReasonFacts['hit'] = null
  if (ev.cause === 'code' && w.hit) {
    const by = w.hit.by as string
    const on = w.hit.on as string
    // the answerer is the fighter who did not throw the hit
    const answerer = by === home ? away : home
    hit = { by: surname(by), on: surname(on), answerer: surname(answerer), self: answerer === on, when: whenOf(w.hit.period, ev.period), penalty: w.hit.penalty ?? null }
  }
  const between = w.between ? { by: surname(w.between.by as string), on: surname(w.between.on as string), when: whenOf(w.between.period, ev.period), count: w.between.count } : null
  const diff = w.score.home - w.score.away
  const blowout = Math.abs(diff) >= 3
    ? { trailing: surname(diff > 0 ? away : home), leading: surname(diff > 0 ? home : away), lead: Math.max(w.score.home, w.score.away), trail: Math.min(w.score.home, w.score.away) }
    : null
  return { home: surname(home), away: surname(away), hit, between, blowout, hits: w.hits, ...((w.carried ?? 0) >= BAD_BLOOD ? { badBlood: true } : {}) }
}
