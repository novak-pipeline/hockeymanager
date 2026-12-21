/**
 * SELECTION DAY — the news the world writes when national teams are named.
 *
 * The owner asked whether he can see who makes the World Juniors or the
 * Olympic team. This turns a named field into wire stories a beat writer would
 * file, built only from the facts the career hands in (the named roster, clubs,
 * ages, this season's line, last year's roster, who turned an invitation down):
 *
 *  - one story per major nation (the strongest two in the field; it was five,
 *    and five tournaments a year made 47 near-identical roster stories), naming the
 *    roster's size and shape, the players it is built around and one telling
 *    fact (returning players, first call-ups, how many play in the NHL);
 *  - a single roundup for every other nation, two names each;
 *  - one story for the league-wide close calls left at home;
 *  - World Championship: one story on the invitations turned down;
 *  - the GM's own men: one story naming those picked, one per man cut or who
 *    declined (capped), and any nation outside the top two that carries one of
 *    his players gets its own story too.
 *
 * Volume is capped ({@link SELECTION_CAPS}) so a selection day is a handful of
 * wire items, not one per country. Variation comes from authored pools picked
 * with pickStable, keyed by event + nation, so the same day always reads the
 * same and adjacent stories differ.
 *
 * Pure. No ratings ever reach the prose: "built around" is decided by the
 * caller's rank order, never printed.
 */
import type { IntlEventKind } from '@domain'
import type { ContentVariant } from '@engine/story/contentEngine'
import { pickStable, possessive, prosaicList, plural, stableSeed } from '@engine/story/prose'
import { renderTemplate } from '@engine/story/contentEngine'

export const SELECTION_CAPS = {
  /** Individual stories for the strongest nations in the field. */
  majorNations: 2,
  /** Extra nation stories for a nation outside the top two carrying your men. */
  yourNations: 4,
  /** League-wide close calls named in the snubs story. */
  snubsNamed: 3,
  /** Your own men cut, one story each. */
  yourSnubs: 3,
  /** Your own men who turned the invitation down, one story each. */
  yourDeclines: 3,
  /** Declines named in the World Championship story. */
  declinesNamed: 4,
} as const

/** The most items one selection day can produce. */
export const SELECTION_MAX_ITEMS =
  SELECTION_CAPS.majorNations + SELECTION_CAPS.yourNations + 1 /* roundup */ + 1 /* snubs */ +
  1 /* yours named */ + SELECTION_CAPS.yourSnubs + 1 /* declines */ + SELECTION_CAPS.yourDeclines

export interface SquadPlayerFact {
  playerId: string
  name: string
  position: string
  age: number
  /** Club abbreviation ("EDM", "Frölunda" → "FHC"). */
  club: string
  /** League the club plays in ("NHL", "SHL", "OHL"). */
  league: string
  isYours: boolean
  /** On this nation's roster at the same event last year. */
  returning: boolean
  /** Never capped at senior level before (senior events only). */
  firstCap: boolean
}

export interface NationSquadFact {
  nation: string
  /** Best first: the order the caller ranks the roster (not printed). */
  players: SquadPlayerFact[]
  /** Invited players who said no (World Championship). */
  declinedCount: number
  /** This save has last year's roster of this nation at this event (so
   *  "returning" is a fact, not a guess). */
  lastYearKnown: boolean
}

export interface SnubFact {
  playerId: string
  name: string
  nation: string
  position: string
  club: string
  isYours: boolean
  /** "41 points in 58 games", when he has a season line. */
  seasonLine?: string
  /** The last man taken at his position group: who got the place. */
  tookPlace?: { name: string; club: string }
}

export interface DeclineFact {
  playerId: string
  name: string
  nation: string
  club: string
  age: number
  reason: 'injury' | 'fatigue' | 'veteran' | 'contract' | 'personal'
  isYours: boolean
}

export interface IntlNewsDraft {
  headline: string
  body: string
  playerId?: string
  /** 0–100; ≥ 55 reaches the inbox as high priority. */
  salience: number
  /** Other-club routine: folds into the day's "Around the league" digest. */
  digest: boolean
  /** Which kind of story (tests count these). */
  kind: 'nation' | 'roundup' | 'snubs' | 'yoursNamed' | 'yourSnub' | 'declines' | 'yourDecline'
}

/* ─────────────────────────── pools ─────────────────────────── */

const v = (id: string, text: string, conditions?: Record<string, string | number | boolean>): ContentVariant =>
  conditions ? { id, text, conditions } : { id, text }

const NATION_HEADLINE: ContentVariant[] = [
  v('nh1', '{nation} name {count} for the {event}'),
  v('nh2', '{nationPoss} {event} roster is out'),
  v('nh3', '{star1} heads {nationPoss} {event} roster'),
  v('nh4', '{nation} pick their {event} team'),
  v('nh5', '{nation} set their {event} roster'),
  v('nh6', '{nationPoss} {event} team: {star1} and {more}'),
]

const NATION_LEDE: ContentVariant[] = [
  v('nl1', '{nation} named {count} players for the {event}: {fwd} forwards, {def} defencemen and {gk} goalies.'),
  v('nl2', '{nation} will take {fwd} forwards, {def} defencemen and {gk} goalies to the {event}, which runs {dates}.'),
  v('nl3', 'The {nation} roster for the {event} is {count} names long.'),
  v('nl4', '{count} players will wear {nationPoss} sweater at the {event} ({dates}).'),
  v('nl5', '{nation} have their {count} for the {event}.'),
]

const NATION_STARS: ContentVariant[] = [
  v('ns1', 'It is built around {stars}.'),
  v('ns2', 'The names other teams will game-plan for: {stars}.'),
  v('ns3', '{star1Full} leads the group, with {star2Full} and {star3Full} behind him.', { minStars: 3 }),
  v('ns4', 'Start with {star1Full}. Then {star2Full} and {star3Full}.', { minStars: 3 }),
  v('ns5', 'The top of the lineup is {stars}.'),
  v('ns6', '{stars} carry the load.'),
]

const SENIOR_FACT: ContentVariant[] = [
  v('sf1', '{nhl} of the {count} play in the league.', { seniorMix: 'mixed' }),
  v('sf5', 'The league supplies {nhl} of them; the other {nonNhl} play in {leagues}.', { seniorMix: 'mixed' }),
  v('sf2', 'All but {nonNhl} play in the league.', { seniorMix: 'most' }),
  v('sf6', '{nhl} of the {count} are big-league players.', { seniorMix: 'most' }),
  v('sf3', 'Every player on it plays in the league.', { seniorMix: 'all' }),
  v('sf4', 'All {count} are big-leaguers.', { seniorMix: 'all' }),
  v('sf7', 'Not one of them plays in the league; the roster comes from {leagues}.', { seniorMix: 'none' }),
  v('sf8', 'It is a roster from {leagues}, without a big-leaguer.', { seniorMix: 'none' }),
]

const WC_FACT: ContentVariant[] = [
  v('wf1', '{nhl} come from league clubs whose seasons are over; the rest play in {leagues}.', { wcMix: 'mixed' }),
  v('wf2', '{nhl} of the {count} play in the league. The others come from {leagues}.', { wcMix: 'mixed' }),
  v('wf5', 'All {count} come from league clubs whose seasons are over.', { wcMix: 'all' }),
  v('wf6', 'Every player on it is from a league club out of the playoffs.', { wcMix: 'all' }),
  v('wf3', 'No big-leaguer made this one. The roster comes from {leagues}.', { wcMix: 'none' }),
  v('wf4', 'It is a roster from {leagues}, with no big-leaguers on it.', { wcMix: 'none' }),
]

/** Buckets by what last year's roster tells us ('unknown' = no record of last
 *  year's tournament in this save — then nothing is claimed about it). */
const YOUTH_FACT: ContentVariant[] = [
  v('yf1', '{returning} played in this tournament last year.', { youthFact: 'many' }),
  v('yf2', '{returning} of them are back from last year.', { youthFact: 'many' }),
  v('yf3', '{returningNames} {isAre} back from last year.', { youthFact: 'few' }),
  v('yf4', 'Back from last year: {returningNames}.', { youthFact: 'few' }),
  v('yf5', 'Nobody on it played in this tournament last year. The youngest is {youngest}, {youngestAge}.', { youthFact: 'none' }),
  v('yf6', 'An entirely new group from last year. {youngest}, {youngestAge}, is the youngest.', { youthFact: 'none' }),
  v('yf7', 'The youngest is {youngest}, {youngestAge}.', { youthFact: 'unknown' }),
  v('yf8', '{youngest}, {youngestAge}, is the youngest player on it.', { youthFact: 'unknown' }),
]

const FIRST_CAP_FACT: ContentVariant[] = [
  v('fc1', '{firstCaps} will play for {nation} for the first time.', { minFirstCaps: 2 }),
  v('fc2', '{firstCapNames} {firstCapVerb} a first call-up.', { minFirstCaps: 1, maxFirstCaps: 2 }),
]

const ROUNDUP_HEADLINE: ContentVariant[] = [
  v('rh1', 'The rest of the {event} field'),
  v('rh2', 'More {event} rosters'),
  v('rh3', 'Around the {event} field'),
  v('rh4', '{event}: the rest of the rosters'),
]

const SNUB_HEADLINE: ContentVariant[] = [
  v('sh1', '{name1} left off {nationPoss} {event} roster', { minSnubs: 1, maxSnubs: 1 }),
  v('sh2', 'No {event} place for {name1}', { minSnubs: 1, maxSnubs: 1 }),
  v('sh3', '{name1} and {nOthers} {othersWord} miss the {event} cut', { minSnubs: 2 }),
  v('sh4', 'The {event} snubs: {name1} heads the list', { minSnubs: 2 }),
  v('sh5', 'Staying home from the {event}: {name1} and {nOthers} {othersWord}', { minSnubs: 2 }),
]

const SNUB_LINE: ContentVariant[] = [
  v('sl1', '{name} ({club}) did not make {nationPoss} roster{season}.'),
  v('sl2', '{nation} left out {name} ({club}){season}.'),
  v('sl3', '{name} ({club}) is staying home{season}.'),
  v('sl4', 'There is no place on {nationPoss} roster for {name} ({club}){season}.'),
]

const YOURS_NAMED_HEADLINE: ContentVariant[] = [
  v('yn1', '{name1} named to {nationPoss} {event} roster', { maxN: 1 }),
  v('yn2', '{name1} makes {nationPoss} {event} team', { maxN: 1 }),
  v('yn3', '{name1} is going to the {event}', { maxN: 1 }),
  v('yn4', '{n} of your players named for the {event}', { minN: 2 }),
  v('yn5', 'Your {event} contingent: {n} players', { minN: 2 }),
  v('yn6', '{event}: {n} of yours are going', { minN: 2 }),
]

const YOURS_NAMED_BODY: ContentVariant[] = [
  v('yb1', '{who} {haveHas} been named for the {event}, which runs {dates}.'),
  v('yb2', 'Selected for the {event} ({dates}): {who}.'),
  v('yb3', 'The {event} runs {dates}. Named from your organisation: {who}.'),
]

const YOUR_SNUB_HEADLINE: ContentVariant[] = [
  v('ys1', '{name} left off {nationPoss} {event} roster'),
  v('ys2', '{name} misses the {event} cut'),
  v('ys3', 'No {event} spot for {name}'),
]

const YOUR_SNUB_BODY: ContentVariant[] = [
  v('yt1', '{nation} named their {event} roster and {name} is not on it.{took}'),
  v('yt2', '{name} was in the running for {nationPoss} {event} team and did not make it.{took}'),
  v('yt3', '{nationPoss} {event} roster is out, without {name}.{took}'),
]

const DECLINE_HEADLINE: ContentVariant[] = [
  v('dh1', '{name1} turns down the World Championship', { maxN: 1 }),
  v('dh2', '{name1} passes on the World Championship', { maxN: 1 }),
  v('dh3', 'World Championship: {n} players say no', { minN: 2 }),
  v('dh4', '{name1} and {nOthers} {othersWord} decline World Championship invitations', { minN: 2 }),
  v('dh5', 'The World Championship regrets: {name1} and {nOthers} {othersWord}', { minN: 2 }),
]

const DECLINE_REASON: Record<DeclineFact['reason'], ContentVariant[]> = {
  injury: [
    v('di1', '{name} ({club}) is still injured.'),
    v('di2', '{name} ({club}) has not recovered from his injury.'),
    v('di3', '{name} ({club}) is hurt and stays home.'),
  ],
  fatigue: [
    v('df1', '{name} ({club}) is worn down after the season and passed.'),
    v('df2', '{name} ({club}) asked for the rest.'),
    v('df3', 'A long season has {name} ({club}) staying home.'),
  ],
  veteran: [
    v('dv1', '{name}, {age}, is giving it a miss at this stage of his career.'),
    v('dv2', '{name} ({club}), {age}, said no this year.'),
    v('dv3', 'At {age}, {name} ({club}) is keeping his summer.'),
  ],
  contract: [
    v('dc1', '{name} ({club}) has an expiring contract and is not risking an injury before free agency.'),
    v('dc2', 'With his contract up, {name} ({club}) passed.'),
    v('dc3', '{name} ({club}) is heading into a contract summer and said no.'),
  ],
  personal: [
    v('dp1', '{name} ({club}) declined for personal reasons.'),
    v('dp2', '{name} ({club}) said no.'),
    v('dp3', '{name} ({club}) will not play.'),
  ],
}

const YOUR_DECLINE_HEADLINE: ContentVariant[] = [
  v('yd1', '{name} declines the World Championship'),
  v('yd2', '{name} says no to {nation}'),
  v('yd3', '{name} will not play at the World Championship'),
]

/* ─────────────────────────── helpers ─────────────────────────── */

const isF = (pos: string): boolean => pos === 'C' || pos === 'W' || pos === 'LW' || pos === 'RW' || pos === 'F'

function pick(pool: ContentVariant[], ctx: Record<string, string | number | boolean>, key: string, slots: Record<string, string>): string {
  const choice = pickStable(pool, ctx, key)
  return choice ? renderTemplate(choice.text, slots) : ''
}

function withClub(p: { name: string; club: string }): string {
  return p.club ? `${p.name} (${p.club})` : p.name
}

/* ─────────────────────────── the builder ─────────────────────────── */

export function selectionNews(args: {
  kind: IntlEventKind
  /** "2026 World Juniors". */
  eventLabel: string
  /** "Dec 26 – Jan 5". */
  dates: string
  /** The named field, strongest nation first. */
  squads: NationSquadFact[]
  /** Close calls left at home, most notable first. */
  snubs: SnubFact[]
  declines: DeclineFact[]
}): IntlNewsDraft[] {
  const { kind, eventLabel: event, dates } = args
  const youth = kind === 'worldJuniors' || kind === 'u18Worlds' || kind === 'u18Summer'
  const wc = kind === 'worldChampionship'
  const out: IntlNewsDraft[] = []
  const key = (k: string): string => `${event}:${k}`

  /* ── nation stories ── */
  const major = args.squads.slice(0, SELECTION_CAPS.majorNations)
  const yourExtra = args.squads.slice(SELECTION_CAPS.majorNations).filter((s) => s.players.some((p) => p.isYours)).slice(0, SELECTION_CAPS.yourNations)
  const storied = new Set([...major, ...yourExtra].map((s) => s.nation))
  // Unconditional lines rotate from a stable start, so stories filed the same
  // day never share a headline, a lede or a second sentence.
  const turn = (pool: ContentVariant[], part: string, i: number, slots: Record<string, string>, three: boolean): string => {
    const open = pool.filter((x) => three || !x.conditions)
    return renderTemplate(open[(stableSeed(key(part)) + i) % open.length]!.text, slots)
  }
  for (const [at, sq] of [...major, ...yourExtra].entries()) {
    const ps = sq.players
    if (ps.length === 0) continue
    const stars = ps.slice(0, 3)
    const fwd = ps.filter((p) => isF(p.position)).length
    const gk = ps.filter((p) => p.position === 'G').length
    const def = ps.length - fwd - gk
    const nhl = ps.filter((p) => p.league === 'NHL').length
    const leagues = [...new Map(ps.filter((p) => p.league !== 'NHL' && p.league).map((p) => [p.league, ps.filter((x) => x.league === p.league).length])).entries()]
      .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l]) => l)
    const returning = ps.filter((p) => p.returning)
    const youngest = [...ps].sort((a, b) => a.age - b.age || (a.name < b.name ? -1 : 1))[0]!
    const firstCaps = ps.filter((p) => p.firstCap)
    const yours = ps.filter((p) => p.isYours)
    const slots: Record<string, string> = {
      nation: sq.nation, nationPoss: possessive(sq.nation), event, dates,
      count: String(ps.length), fwd: String(fwd), def: String(def), gk: String(gk),
      star1: stars[0]!.name, more: plural(ps.length - 1, 'other'),
      stars: prosaicList(stars.map(withClub)),
      star1Full: withClub(stars[0]!), star2Full: stars[1] ? withClub(stars[1]) : '', star3Full: stars[2] ? withClub(stars[2]) : '',
      nhl: String(nhl), nonNhl: String(ps.length - nhl), leagues: prosaicList(leagues.length > 0 ? leagues : ['other leagues']),
      returning: String(returning.length), returningNames: prosaicList(returning.map((p) => p.name)),
      isAre: returning.length === 1 ? 'is' : 'are',
      youngest: youngest.name, youngestAge: String(youngest.age),
      firstCaps: String(firstCaps.length), firstCapNames: prosaicList(firstCaps.map((p) => p.name)),
      firstCapVerb: firstCaps.length === 1 ? 'gets' : 'get',
    }
    const ctx = {
      minStars: stars.length, stars: stars.length, allNhl: nhl === ps.length, nonNhl: ps.length - nhl, nhl,
      wcMix: nhl === ps.length ? 'all' : nhl === 0 ? 'none' : 'mixed',
      seniorMix: nhl === ps.length ? 'all' : nhl === 0 ? 'none' : ps.length - nhl <= 3 ? 'most' : 'mixed',
      returning: returning.length, firstCaps: firstCaps.length,
      youthFact: !sq.lastYearKnown ? 'unknown' : returning.length >= 4 ? 'many' : returning.length >= 1 ? 'few' : 'none',
    }
    const k = (part: string): string => key(`${sq.nation}:${part}`)
    const sentences = [
      turn(NATION_LEDE, 'lede', at, slots, true),
      turn(NATION_STARS, 'stars', at, slots, stars.length >= 3),
    ]
    if (youth) sentences.push(pick(YOUTH_FACT, ctx, k('fact'), slots))
    else if (wc) sentences.push(pick(WC_FACT, ctx, k('fact'), slots))
    else {
      sentences.push(pick(SENIOR_FACT, ctx, k('fact'), slots))
      if (firstCaps.length > 0) sentences.push(pick(FIRST_CAP_FACT, ctx, k('caps'), slots))
    }
    if (wc && sq.declinedCount > 0) sentences.push(`${plural(sq.declinedCount, 'invited player')} turned it down.`)
    if (yours.length > 0) sentences.push(`Yours on it: ${prosaicList(yours.map((p) => p.name))}.`)
    // Wire copy: in the news, folded into the day's digest in the inbox (your
    // men's own stories below are the mail).
    out.push({
      kind: 'nation',
      headline: turn(NATION_HEADLINE, 'head', at, slots, true),
      body: sentences.filter(Boolean).join(' '),
      salience: yours.length > 0 ? 40 : 35,
      digest: true,
    })
  }

  /* ── the rest of the field, one name each ── */
  const rest = args.squads.filter((s) => !storied.has(s.nation) && s.players.length > 0)
  if (rest.length > 0) {
    const parts = rest.map((s) => `${s.nation}: ${prosaicList(s.players.slice(0, 2).map(withClub))}.`)
    const slots = { event, n: String(rest.length) }
    out.push({
      kind: 'roundup',
      headline: pick(ROUNDUP_HEADLINE, {}, key('roundup'), slots),
      body: parts.join('\n'),
      salience: 30,
      digest: true,
    })
  }

  /* ── close calls across the league ── */
  const leagueSnubs = args.snubs.filter((s) => !s.isYours).slice(0, SELECTION_CAPS.snubsNamed)
  if (leagueSnubs.length > 0) {
    const first = leagueSnubs[0]!
    const nOthers = leagueSnubs.length - 1
    const ctx = { snubs: leagueSnubs.length, minSnubs: leagueSnubs.length }
    const slots = { name1: first.name, nationPoss: possessive(first.nation), event, nOthers: String(nOthers), othersWord: nOthers === 1 ? 'other' : 'others' }
    // One phrasing per name: rotate through the pool from a stable start.
    const at = stableSeed(key('snubLines'))
    const lines = leagueSnubs.map((s, i) => renderTemplate(SNUB_LINE[(at + i) % SNUB_LINE.length]!.text, {
      name: s.name, club: s.club, nation: s.nation, nationPoss: possessive(s.nation),
      season: s.seasonLine ? ` after ${s.seasonLine}` : '',
    }))
    out.push({
      kind: 'snubs',
      headline: pick(SNUB_HEADLINE, ctx, key('snubs'), slots),
      body: lines.join(' '),
      playerId: first.playerId,
      salience: 35,
      digest: true,
    })
  }

  /* ── World Championship: who said no ── */
  if (wc) {
    const named = args.declines.filter((d) => !d.isYours).slice(0, SELECTION_CAPS.declinesNamed)
    if (named.length > 0) {
      const nOthers = named.length - 1
      const slots = { name1: named[0]!.name, n: String(named.length), nOthers: String(nOthers), othersWord: nOthers === 1 ? 'other' : 'others' }
      const ctx = { n: named.length, minN: named.length, maxN: named.length }
      const at = stableSeed(key('declineLines'))
      const lines = named.map((d, i) => {
        const pool = DECLINE_REASON[d.reason]
        return renderTemplate(pool[(at + i) % pool.length]!.text, { name: d.name, club: d.club, age: String(d.age) })
      })
      const total = args.declines.length
      out.push({
        kind: 'declines',
        headline: pick(DECLINE_HEADLINE, ctx, key('declines'), slots),
        body: lines.join(' ') + (total > named.length ? ` ${total - named.length} more turned down their invitations.` : ''),
        playerId: named[0]!.playerId,
        salience: 35,
        digest: true,
      })
    }
  }

  /* ── your own men ── */
  const yoursNamed = args.squads.flatMap((s) => s.players.filter((p) => p.isYours).map((p) => ({ p, nation: s.nation })))
  if (yoursNamed.length > 0) {
    const first = yoursNamed[0]!
    const ctx = { n: yoursNamed.length, minN: yoursNamed.length, maxN: yoursNamed.length }
    const slots = {
      name1: first.p.name, nationPoss: possessive(first.nation), event, dates, n: String(yoursNamed.length),
      who: prosaicList(yoursNamed.map(({ p, nation }) => `${p.name} (${nation})`)),
      haveHas: yoursNamed.length === 1 ? 'has' : 'have',
    }
    out.push({
      kind: 'yoursNamed',
      headline: pick(YOURS_NAMED_HEADLINE, ctx, key('yours'), slots),
      body: pick(YOURS_NAMED_BODY, {}, key('yoursBody'), slots),
      playerId: first.p.playerId,
      salience: 60,
      digest: false,
    })
  }
  for (const s of args.snubs.filter((x) => x.isYours).slice(0, SELECTION_CAPS.yourSnubs)) {
    const slots = {
      name: s.name, nation: s.nation, nationPoss: possessive(s.nation), event,
      took: s.tookPlace ? ` The last ${s.position === 'G' ? 'goalie' : s.position === 'D' ? 'defenceman' : 'forward'} taken was ${withClub(s.tookPlace)}.` : '',
    }
    out.push({
      kind: 'yourSnub',
      headline: pick(YOUR_SNUB_HEADLINE, {}, key(`ysnub:${s.playerId}`), slots),
      body: pick(YOUR_SNUB_BODY, {}, key(`ysnubBody:${s.playerId}`), slots),
      playerId: s.playerId,
      salience: 55,
      digest: false,
    })
  }
  if (wc) {
    for (const d of args.declines.filter((x) => x.isYours).slice(0, SELECTION_CAPS.yourDeclines)) {
      const slots = { name: d.name, nation: d.nation, club: d.club, age: String(d.age) }
      out.push({
        kind: 'yourDecline',
        headline: pick(YOUR_DECLINE_HEADLINE, {}, key(`ydecl:${d.playerId}`), slots),
        body: `${d.nation} invited him to the ${event}. ${pick(DECLINE_REASON[d.reason], {}, key(`ydeclBody:${d.playerId}`), slots)}`,
        playerId: d.playerId,
        salience: 50,
        digest: false,
      })
    }
  }
  return out
}
