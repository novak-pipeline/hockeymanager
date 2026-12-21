/**
 * The words on players crossing between the NHL and the leagues around it:
 * the agent's June call about an offer from home, the wire item when a man
 * signs back in Europe, and the spring college free-agent market.
 *
 * Rendered through {@link renderStable} keyed by player and year, so a mail
 * reads the same every time it is opened. Slots come from sim facts only. No
 * hidden ratings. Sibling variants sit at equal specificity (game-writing skill).
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderStable } from '@engine/story/prose'

const pool = (prefix: string, lines: string[], conditions?: Record<string, string>): ContentVariant[] =>
  lines.map((text, i) => ({ id: `${prefix}.${i}`, text, ...(conditions ? { conditions } : {}) }))

/* ───────────── June: the agent calls about an offer from home ───────────── */

const HOME_WARN_HEAD = pool('hw.h', [
  `{club} want {last} back home`,
  `{last} has an offer from {club}`,
  `{club} call about {last}`,
  `{last}'s camp: {club} are offering`,
])

const HOME_WARN = pool('hw.b', [
  `{agent} called this morning. {club} have offered {name} {years} in the {league}, a bigger role than he has here and a chance to play at home. "He'd rather stay, but he's not going to the open market to find out. If he isn't signed by June 30, he takes it."`,
  `{name}'s agent, {agent}, says {club} of the {league} have made a real offer: {years}, top of their lineup. "He likes it here. He also likes being wanted. Get something done by June 30 or he's going home."`,
  `{club} have been in touch with {agent} about {name}. It's {years} in the {league}. {agent} was plain about it: "No July 1 shopping. We sign with you before the window closes, or he signs there."`,
  `An offer from home for {name}: {club}, {league}, {years}. {agent} says the family is pulling for it. "Make it worth his while to stay and we'll listen. June 30 is the day."`,
])

/* ───────────── July 1: he went ───────────── */

const HOME_SIGNED_HEAD = pool('hs.h', [
  `{name} signs with {club}`,
  `{name} heads home to {club}`,
  `{club} land {name}`,
  `{name} takes {club}'s offer`,
])

const HOME_SIGNED = pool('hs.b', [
  `{name}, {age}, has signed a {term} deal with {club} of the {league}. {lastLine} He chose home over the July market.`,
  `{club} have signed {name} for {years}. {lastLine} He did not wait for July 1.`,
  `{name} is going home. The {age}-year-old signed for {years} with {club}. {lastLine}`,
  `{name} is a {club} player now: {years} in the {league}, signed before NHL free agency opened. {lastLine}`,
])

const HOME_SIGNED_YOURS = pool('hsy.b', [
  `{name} signed with {club} this morning: {years} in the {league}. He was yours until June 30. {agent} had told you what the offer was.`,
  `June 30 came and went without a deal, so {name} took {club}'s offer: {years} in the {league}. The spot he leaves is yours to fill.`,
  `{agent} confirmed it: {name} signs with {club}, {years}. He played {gpLine} for you last season.`,
])

export function homeWarning(key: string, s: { name: string; last: string; club: string; league: string; agent: string; years: string }): { headline: string; body: string } {
  return {
    headline: renderStable(HOME_WARN_HEAD, {}, `hwh-${key}`, s),
    body: renderStable(HOME_WARN, {}, `hw-${key}`, s),
  }
}

export function homeSigned(key: string, s: { name: string; age: string; club: string; league: string; years: string; term: string; lastLine: string }): { headline: string; body: string } {
  return {
    headline: renderStable(HOME_SIGNED_HEAD, {}, `hsh-${key}`, s),
    body: renderStable(HOME_SIGNED, {}, `hs-${key}`, s),
  }
}

export function homeSignedYours(key: string, s: { name: string; club: string; league: string; years: string; agent: string; gpLine: string }): { headline: string; body: string } {
  return {
    headline: renderStable(HOME_SIGNED_HEAD, {}, `hsh-${key}`, { ...s, age: '', term: '' }),
    body: renderStable(HOME_SIGNED_YOURS, {}, `hsy-${key}`, s),
  }
}

/** "a two-year deal" / "one year" phrasing. */
export function termWords(years: number, deal = false): string {
  const n = years === 1 ? 'one' : years === 2 ? 'two' : years === 3 ? 'three' : String(years)
  return deal ? `${n}-year` : `${n} ${years === 1 ? 'year' : 'years'}`
}

/* ───────────── April: college free agency ───────────── */

const COLLEGE_OPEN_HEAD = pool('co.h', [
  `College free agency is open: {count} undrafted players`,
  `{count} college free agents on the market`,
  `The college season is over. {count} free agents to look at`,
])

const COLLEGE_OPEN = pool('co.b', [
  `{agm} has the list. Undrafted, done with school or leaving early, free to sign with anyone: {names}. Clubs will start signing them on {date}. Anyone we want, we talk to before then.`,
  `{champ} won the national title, and that's the gun going off. These are the undrafted players worth a first contract: {names}. Most of them sign somewhere by {date}. {agm} can set up the calls.`,
  `Every NHL club got the same list this morning: {names}. Nobody holds their rights. Expect the deals to land around {date}, so if one of them fits, now is when we call.`,
])

const COLLEGE_SIGNED_HEAD = pool('cs.h', [
  `{count} college free agents sign`,
  `College market: {count} first contracts`,
  `{count} undrafted college players turn pro`,
])

const COLLEGE_SIGNED = pool('cs.b', [
  `The college market moved today: {list}. {rest}`,
  `Signed out of school, all on entry-level deals: {list}. {rest}`,
  `{list}. That's most of this spring's undrafted college class gone. {rest}`,
])

const COLLEGE_LOST = pool('cl.b', [
  `{name} signed with {club} today. You were talking to {agent}, but nothing was agreed, and {club} put a first contract in front of him first.`,
  `{agent} called to say {name} is going to {club}. "We liked your pitch. They had paper ready." He reports to {farm}.`,
  `No deal, so {name} took {club}'s offer: an entry-level contract, starting with {farm}.`,
])

export function collegeOpen(key: string, s: { count: string; names: string; date: string; agm: string; champ: string }): { headline: string; body: string } {
  return {
    headline: renderStable(COLLEGE_OPEN_HEAD, {}, `coh-${key}`, s),
    body: renderStable(COLLEGE_OPEN, {}, `co-${key}`, s),
  }
}

export function collegeSigned(key: string, s: { count: string; list: string; rest: string }): { headline: string; body: string } {
  return {
    headline: renderStable(COLLEGE_SIGNED_HEAD, {}, `csh-${key}`, s),
    body: renderStable(COLLEGE_SIGNED, {}, `cs-${key}`, s).trim(),
  }
}

export function collegeLost(key: string, s: { name: string; club: string; agent: string; farm: string }): { headline: string; body: string } {
  return {
    headline: `${s.name} signs with ${s.club}`,
    body: renderStable(COLLEGE_LOST, {}, `cl-${key}`, s),
  }
}

/* ───────────── April: a drafted senior's college career is over ───────────── */

const SENIOR_DONE = pool('sd', [
  `{name} ({pos}, {age}) played his last game for {school}: four years, and his eligibility is spent. You hold his rights until {date}. Sign him by then or he's a free agent. {agm} can close him from his profile, or you can do the deal yourself.`,
  `That's four years done for {name} at {school}. He's out of college, and your rights to him run out on {date}. Get a first contract done before then or anyone can sign him. {agm} will close it if you tell him to.`,
  `{school}'s season is over and so is {name}'s college career. The {pos}, {age}, is yours to sign until {date}. After that he goes to market. Talk to his camp, or have {agm} close him.`,
])

/** Mail to the GM: his drafted senior has left college and the thirty days are running. */
export function collegeSeniorDone(key: string, s: { name: string; pos: string; age: string; school: string; date: string; agm: string }): { headline: string; body: string } {
  return {
    headline: `${s.name} is done at ${s.school}`,
    body: renderStable(SENIOR_DONE, {}, `sd-${key}`, s),
  }
}
