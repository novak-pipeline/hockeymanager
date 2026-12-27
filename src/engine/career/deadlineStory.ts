/**
 * DEADLINE DAY, WHY IT HAPPENED: each league deal explained from the state of
 * both clubs the moment before it closed, and what it changes for the GM.
 *
 * Every line picks from a pool in deadlineRoomLines.ts on a fact read off the
 * sim. No fact, no line: a deal with nothing to say carries nothing.
 */
import type { ClubNeed } from '@engine/league/clubNeeds'
import type { BlockReason } from '@engine/league/trades'
import { plural, theClub } from '@engine/story/prose'
import { numberWord } from '@engine/story/wrapped'
import { sayRoom } from './deadlineRoom'
import { DEAL_BUY_POOL, DEAL_SELL_POOL, DEAL_YOU_POOL } from './deadlineRoomLines'
import type { DeadlineDealStory, DeadlineMiss } from './deadlineClock'
import { clockLabel } from './deadlineClock'

export interface StoryClub {
  name: string
  city: string
  posture: 'contend' | 'retool' | 'rebuild'
  /** On the playoff line: points clear (in) or short (out). */
  race: { inSpot: boolean; gap: number; gp: number }
}

export interface StoryFacts {
  key: string
  name: string
  age: number
  group: 'F' | 'D' | 'G'
  buyer: StoryClub
  seller: StoryClub
  /** The buyer's need he answers, read before the trade. */
  need: ClubNeed | null
  /** The man the buyer lost out on earlier today, if he played the same job. */
  missed: DeadlineMiss | null
  reason: BlockReason | null
  years: number
  cap: string
  /** Men at his position the seller carried. */
  bodies: number
  /** A man coming back who answers the seller's own need. */
  back: { name: string; need: string } | null
  futures: boolean
  /** A young regular coming back with years on his deal. */
  young?: { name: string; age: number; years: number } | null
  /** The first-round picks coming back, in words ("a 2031 first"). */
  first?: string | null
  /** The seller put picks in and got nothing back: he paid to move the contract. */
  dump?: boolean
}

const last = (n: string): string => n.split(' ').slice(-1)[0]!
const POSN = { F: 'forwards', D: 'defencemen', G: 'goalies' } as const
const POS = { F: 'forward', D: 'defenceman', G: 'goalie' } as const
const up = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** A need's fact in parts: who is hurt, who is in the job, how many are left. */
export function needParts(why: string): { how: 'hurt' | 'soft' | 'hole'; hurt?: string; man?: string; slot?: string; have?: string } {
  const hurt = /^(.+?) is hurt/.exec(why)
  if (hurt) return { how: 'hurt', hurt: hurt[1]! }
  const soft = /^(.+?) is playing (.+)$/.exec(why)
  if (soft) return { how: 'soft', man: soft[1]!, slot: soft[2]! }
  const backup = /^(.+?) is the backup$/.exec(why)
  if (backup) return { how: 'soft', man: backup[1]!, slot: 'as the backup' }
  return { how: 'hole', have: why }
}

/** Why the buyer and the seller did it. */
export function dealStory(f: StoryFacts, used: Set<string>): DeadlineDealStory {
  const out: DeadlineDealStory = {}
  const club = (c: StoryClub): Record<string, string> => ({ club: theClub(c.name), Club: theClub(c.name, true), city: c.city })
  const base = { name: f.name, last: last(f.name), age: String(f.age) }

  const b = f.buyer
  const gap = plural(Math.abs(b.race.gap), 'point')
  const label = f.need?.label ?? ''
  if (f.need && f.missed) {
    out.buy = sayRoom(DEAL_BUY_POOL, { how: 'lost' }, `${f.key}|b`, { ...base, ...club(b), need: label, lost: last(f.missed.name), at: clockLabel(f.missed.minute).replace(/ [AP]M$/, '') }, used)
  } else if (f.need) {
    const { how, ...parts } = needParts(f.need.why)
    out.buy = sayRoom(DEAL_BUY_POOL, { how }, `${f.key}|b`, { ...base, ...club(b), need: label, ...parts, ...(parts.have ? { Have: up(parts.have) } : {}) } as Record<string, string>, used)
  } else if (b.posture === 'contend' && b.race.gp >= 30 && b.race.gap !== 0) {
    out.buy = sayRoom(DEAL_BUY_POOL, { how: b.race.inSpot ? 'clear' : 'chase' }, `${f.key}|b`, { ...base, ...club(b), gap, Gap: up(gap) }, used)
  } else if (b.posture !== 'contend' && f.age <= 24) {
    out.buy = sayRoom(DEAL_BUY_POOL, { how: 'kid' }, `${f.key}|b`, { ...base, ...club(b) }, used)
  }

  const s = f.seller
  // What came back is the story when it is a real piece; a first only when
  // nothing about the man himself (his cap hit, his age, his mood) says more.
  const why = f.back ? 'swap'
    : f.dump ? 'dump'
    : f.young ? 'young'
    : f.first && (f.reason === null || f.reason === 'expiring') ? 'first'
    : f.reason === 'capSqueeze' ? 'cap'
      : f.reason === 'decline' && f.years <= 0 ? null
        : f.reason ?? (f.futures && s.posture === 'rebuild' ? 'futures' : null)
  if (why && !(why === 'logjam' && f.bodies < (f.group === 'D' ? 7 : 13))) {
    out.sell = sayRoom(DEAL_SELL_POOL, { why }, `${f.key}|s`, {
      ...base, ...club(s), cap: f.cap, years: plural(f.years, 'year').replace(/^\d+/, (n) => numberWord(Number(n))), Years: up(plural(f.years, 'year').replace(/^\d+/, (n) => numberWord(Number(n)))),
      n: numberWord(f.bodies), N: up(numberWord(f.bodies)), posn: POSN[f.group], ...(f.back ? { back: f.back.name, need: f.back.need } : {}),
      ...(why === 'young' ? { back: f.young!.name, backAge: String(f.young!.age), more: `${numberWord(f.young!.years)} more ${f.young!.years === 1 ? 'year' : 'years'}` } : {}),
      ...(why === 'first' ? { first: f.first! } : {}),
    }, used)
  }
  if (!out.buy) delete out.buy
  if (!out.sell) delete out.sell
  return out
}

/** What it changes for the GM: his need, the seller's shelf, the going rate. */
export function dealForYou(f: {
  key: string
  name: string
  group: 'F' | 'D' | 'G'
  seller: string
  /** The GM's own need this man answered, and how many on the block still do. */
  fit: { label: string; left: number } | null
  /** Men at his position the seller still has on the block, and had before. */
  shelf: { before: number; after: number }
  /** What the day's earlier men at his position went for. */
  prices: string[]
}, used: Set<string>): string | undefined {
  const base = { last: last(f.name), pos: POS[f.group], posn: POSN[f.group], seller: theClub(f.seller), Seller: theClub(f.seller, true) }
  const say = (fx: string, slots: Record<string, string>): string => sayRoom(DEAL_YOU_POOL, { fx }, `${f.key}|y`, { ...base, ...slots }, used)
  if (f.fit) {
    const n = f.fit.left === 1 ? 'one man' : `${numberWord(f.fit.left)} men`
    return say(f.fit.left > 0 ? 'fitLeft' : 'fitNone', { need: f.fit.label, left: n, Left: up(n) }) || undefined
  }
  if (f.shelf.before > 0 && f.shelf.after === 0) return say('dry', {}) || undefined
  // A rate needs a couple of sales behind it, and stops being news after four.
  if (f.prices.length === 2 || f.prices.length === 3) {
    const nth = f.prices.length === 2 ? 'third' : 'fourth'
    const prices = `${f.prices.slice(0, -1).join(', ')} and ${f.prices[f.prices.length - 1]}`
    return say('price', { nth, Nth: up(nth), prices, Prices: up(prices) }) || undefined
  }
  return undefined
}
