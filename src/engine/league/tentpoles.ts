/**
 * Calendar tentpoles — the dramatic fixed-date events that give a season its
 * spine: trade-deadline day, draft lottery, scouting combine, and the post-
 * season national tournament (World Championship equivalent).
 *
 * Design constraints:
 *  - All state is JSON-safe: no Maps, no class instances, no functions.
 *  - All randomness flows through the injected seeded Rng; no Math.random.
 *  - Functions return news-seed objects; the caller (Career) pushes them.
 *  - RULESET-AWARE: deadline/draft/tournament existence is passed as arguments,
 *    not hardcoded, so a transfer-window mode reuses this module unchanged.
 *  - Additive field in CareerSnapshot (optional, never breaks old saves).
 */

import { injurySpell } from '@engine/story/injuryTime'
import type { DraftPick, Player, PlayerId, Team, TeamId } from '@domain'
import { overall } from '@engine/ratings/composites'
import type { Rng } from '@engine/shared/rng'
import { executeTrade, isRental, pickValue, playerValue } from './trades'
import type { ContentUse, ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { pickFresh, pickStable, possessive } from '@engine/story/prose'

/* ────────────────────────────────────────────────────────────────── helpers */

const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v

/* ═══════════════════════════════════════════════════ state interfaces */

/** A player whose name is being mentioned as a potential trade target. */
export interface TradeRumor {
  playerId: string
  teamId: string
  /** 0–100; rises approaching the deadline. */
  heat: number
  sinceDay: number
}

export interface CombineRow {
  playerId: string
  /** 1–10 sprint score derived from speed/acceleration + noise. */
  sprint: number
  /** 1–10 agility score derived from agility/balance + noise. */
  agility: number
  /** 1–10 strength score. */
  strength: number
  interview: 'impressive' | 'solid' | 'concerning'
  /** True when combine pushed this player up scouts' boards. */
  riser: boolean
  /** True when combine pushed this player down scouts' boards. */
  faller: boolean
  /** The GM's club's knowledge of him going into the week and coming out of
   *  it (0-100): the gain the sim really applied. Optional/additive. */
  knowBefore?: number
  knowAfter?: number
}

export interface CombineResults {
  rows: CombineRow[]
  /** Prospects the GM's club sat down with at the combine. Optional/additive. */
  interviewed?: string[]
}

export type TournamentEffect = 'inspired' | 'fatigued' | 'injured'

export interface TournamentReturnEffect {
  playerId: string
  effect: TournamentEffect
}

export interface TournamentState {
  year: number
  /** Two fictional nation names. */
  teamA: string
  teamB: string
  /** 'teamA' | 'teamB' | 'draw' (unlikely but possible). */
  medalResult: 'teamA' | 'teamB' | 'draw'
  /** Player IDs selected to represent their nations. */
  selectedPlayerIds: string[]
  /** Player IDs who were borderline and missed selection. */
  snubbedPlayerIds: string[]
  returnEffects: TournamentReturnEffect[]
}

/**
 * The full tentpoles save-state. Optional field in CareerSnapshot so older
 * saves load cleanly (Career falls back to createInitialTentpolesState).
 */
export interface TentpolesState {
  rumors: TradeRumor[]
  lotteryDone: boolean
  combine: CombineResults | null
  tournament: TournamentState | null
  /**
   * Keys of one-shot news events already emitted this season (e.g.
   * "deadline-recap-2026", "lottery-2026"). Prevents duplicate headlines.
   */
  emittedKeys: string[]
}

/* ───────────────────────────────── news seed shape (returned to caller) */

export interface NewsSeed {
  category: 'trade' | 'draft' | 'league' | 'injury' | 'award' | 'milestone'
  headline: string
  body: string
  playerId?: string
  teamId?: string
  /** A8: how far this beat travels. 'ambient' = speculation, never the inbox;
   *  'ownClub' = league colour, mail only when it is one of your men. */
  reach?: 'ambient' | 'ownClub'
}

/** Arc seed returned alongside news so the story layer can pick it up. */
export interface ArcSeed {
  kind: 'tradeRumor'
  playerIds: string[]
  teamIds: string[]
  summary: string
}

/* ═══════════════════════════════════════════════════ initial state */

export function createInitialTentpolesState(): TentpolesState {
  return {
    rumors: [],
    lotteryDone: false,
    combine: null,
    tournament: null,
    emittedKeys: []
  }
}

/* ═══════════════════════════════════════════════════ trade rumor engine */

/**
 * Team strength rank (1 = weakest) computed from mean roster overall.
 * Sellers are bottom-half clubs; contenders are top-quarter clubs.
 */
function teamStrengths(
  teams: Map<TeamId, Team>,
  players: Map<PlayerId, Player>,
  ovrMemo?: Map<Player, number>,
): Map<string, number> {
  const means: Array<[string, number]> = []
  for (const t of teams.values()) {
    let total = 0, n = 0
    for (const id of t.roster) {
      const p = players.get(id)
      if (p) {
        const o = overall(p.composites, p.position)
        ovrMemo?.set(p, o)
        total += o; n++
      }
    }
    means.push([t.id as string, n === 0 ? 0 : total / n])
  }
  // Sort ascending so index 0 = weakest
  means.sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
  return new Map(means.map(([id], i) => [id, i + 1]))
}

const RUMOR_SPAWN_CHANCE = 0.12  // per seller player per tick
/** The run-up to the deadline the rumour rates were tuned on (the 60-game
 *  calendar's deadline day). A longer run-up slows them in proportion. */
const RUMOR_RUNWAY_DAYS = 90

export interface TickRumorsArgs {
  state: TentpolesState
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  userTeamId: string
  deadlineDay: number
  day: number
  year: number
  rng: Rng
  /** The GM's own division: a new rumour there is always worth a post. Absent: every club. */
  near?: (teamId: string) => boolean
  /** True once a club's playoff race really is over in the standings. "They're out
   *  of it" is only ever said then. Absent: every seller counts as out. */
  outOfRace?: (teamId: string) => boolean
  /** He really has asked his club for a trade. Only then does a line say so. Absent: nobody has. */
  asked?: (playerId: string) => boolean
  /** The save's shared no-repeat ledger. Absent: a stable pick. */
  ledger?: ContentUse[]
}

export interface TickRumorsResult {
  newsSeeds: NewsSeed[]
  arcSeeds: ArcSeed[]
}

/**
 * Advance trade rumors one match day.
 *
 * New rumors spawn for:
 *  - Stars (overall >= 75) on bottom-third teams (sellers)
 *  - Players with expiring contracts (yearsRemaining === 1) who are aged ≥ 28
 *  - Unhappy players (morale < 35)
 *
 * Heat rises by (daysToDeadline < 20 ? 8 : 3) per tick, clamped to 100.
 * A player with heat > 60 takes a small morale hit (-2), representing
 * distraction from trade talk.
 *
 * Rumors expire when the deadline passes (day > deadlineDay).
 */
/* ─────────────────────── the rumour mill's vocabulary ───────────────────
 * A4/A8: "Expiring deal adds intrigue: {name} may not be back at {team}" was
 * one of the two lines the playtest named as clutter, and its partner —
 * "Trade talk heats up: {name} close to leaving {team}?" — printed 193 times
 * over four simmed seasons. Both are now authored pools, selected
 * most-specific-first and tie-broken by a stable per-player key, so a given
 * man's rumour reads one way all deadline and two men's rumours never read
 * the same. Both are also tagged `reach: 'ambient'` — the mill belongs on the
 * Feed, and the trade itself is what reaches the desk.
 *
 * Slots: {name} {team} {abbr}
 */
export const RUMOR_SPAWN_POOL: ContentVariant[] = [
  // Slots: {name} {last} {team} {abbr} {age} {pos} {cap}. Conditions: why,
  // plus rich (cap hit ≥ $5M) so "an expensive contract" is only ever said of
  // one (audit F11: it was said of near-minimum depth players).
  { id: 'rum.unhappy.a', conditions: { why: 'unhappy', asked: true },
    text: `{name} unhappy at {team}, asking for a trade`,
    text2: `{name} has asked {team} to move him. Clubs with cap room are already returning calls.` },
  { id: 'rum.unhappy.b', conditions: { why: 'unhappy', asked: true, rich: true },
    text: `{name} wants out of {team}`,
    text2: `{name} has made it clear to {team} that he wants a trade. At {cap} a season, he won't be easy to move.` },
  { id: 'rum.unhappy.b2', conditions: { why: 'unhappy', asked: true, rich: false },
    text: `{name} wants out of {team}`,
    text2: `{name} has told {team} he wants a trade. At {cap}, there's a market for a {age}-year-old {pos} if they want to use it.` },
  { id: 'rum.unhappy.c', conditions: { why: 'unhappy', asked: true },
    text: `Word from {team}: {name} has asked for a move`,
    text2: `{name} wants a trade. {team} would rather he hadn't said so out loud, and every rival GM now knows anyway.` },
  // Unhappy, and nobody has asked for anything: the line says only what can be seen.
  { id: 'rum.unhappy.q1', conditions: { why: 'unhappy', asked: false },
    text: `{name} is not happy at {team}, and other clubs have noticed`,
    text2: `{name} hasn't asked for a trade. Clubs with cap room are calling {team} about him anyway.` },
  { id: 'rum.unhappy.q2', conditions: { why: 'unhappy', asked: false },
    text: `Clubs are asking {team} about {name}`,
    text2: `The {age}-year-old {pos} has been unhappy for a while. He makes {cap} a season, and {team} haven't said he's available.` },
  { id: 'rum.unhappy.q3', conditions: { why: 'unhappy', asked: false },
    text: `Things aren't right between {name} and {team}`,
    text2: `Nobody has asked for a trade. {team} are getting calls about their {pos} all the same.` },
  { id: 'rum.expiring.a', conditions: { why: 'expiring' },
    text: `{namePoss} deal runs out, and {team} have a decision`,
    text2: `{name} is {age} with one year left and no extension talk anyone will confirm. Clubs shopping for a rental have him on the list.` },
  { id: 'rum.expiring.b', conditions: { why: 'expiring' },
    text: `Is this the last season {name} spends at {team}?`,
    text2: `One year left on the deal, and {team} haven't moved to extend {name}. The rest of the league has noticed.` },
  { id: 'rum.expiring.c', conditions: { why: 'expiring' },
    text: `{team} may be running out of time on {name}`,
    text2: `Extend him, trade him, or lose him for nothing in July. {team} haven't picked one for {name} yet.` },
  { id: 'rum.seller.a', conditions: { why: 'seller' },
    text: `{team} open to offers for {name}`,
    text2: `{team} are near the bottom and {name} is worth something. They'd listen. Interest is early.` },
  { id: 'rum.seller.b', conditions: { why: 'seller' },
    text: `{name} is the prize on a {team} roster going nowhere`,
    text2: `{team} are out of it and {name} is the piece that would help somebody else. The calls have started.` },
  { id: 'rum.seller.c', conditions: { why: 'seller' },
    text: `Rivals circle {name} as {team} slip out of it`,
    text2: `The standings have made the call for {team}. They're listening on {name}, a {age}-year-old {pos} at {cap}.` },
  { id: 'rum.any',
    text: `{name} linked with a move away from {team}`,
    text2: `{team} would take a call on {name}. Nothing is close, and nothing has been denied either.` },
]

export const RUMOR_HOT_POOL: ContentVariant[] = [
  // The mill at a boil. Every man whose heat crosses the line reads one of
  // these, so the pool is deep and every line carries a fact about HIM
  // ({age} {pos} {cap}) instead of "are believed to be in contact" (178× a
  // season before the 2026-10 pass). Siblings at equal specificity.
  { id: 'rum.hot.a',
    text: `Trade talk heats up: {name} close to leaving {team}?`,
    text2: `The calls about {name} have picked up. {team} have had more than one serious conversation about the {age}-year-old.` },
  { id: 'rum.hot.c',
    text: `{name} to a rival of {team}? The calls are getting serious`,
    text2: `{team} have gone from listening on {name} to negotiating. Nobody involved is saying much in public.` },
  { id: 'rum.hot.d',
    text: `{team} said to be closing in on a deal for {name}`,
    text2: `Nobody will put a name to the other club yet. For {name}, it's moved from speculation to logistics.` },
  { id: 'rum.hot.f',
    text: `{team} set a price on {name}`,
    text2: `A {age}-year-old {pos} at {cap}. {team} have told callers what it takes, and at least one club didn't hang up.` },
  { id: 'rum.hot.i',
    text: `{abbr} listening on {name}, and the line is busy`,
    text2: `{team} have had enough calls about {name} that the conversation has turned to what comes back. A {pos} at {cap} fits a lot of rosters.` },
  { id: 'rum.hot.j',
    text: `{name} has played his way onto the market`,
    text2: `{team} didn't plan to move {name}. The offers changed that, and now they're comparing them.` },
  // 2026-12-21: six more at the same level, so a season of hot rumours with
  // no special reason behind them doesn't run each line nine times.
  { id: 'rum.hot.k',
    text: `{abbr} have offers on {name}`,
    text2: `More than one club has put something concrete in front of {team} for {name}. The {age}-year-old {pos} is still theirs, for now.` },
  { id: 'rum.hot.l',
    text: `{namePoss} name keeps coming up`,
    text2: `Every call to {team} lately seems to end on {name}. They haven't hung up on any of them.` },
  { id: 'rum.hot.m',
    text: `What would it take to get {name} out of {team}?`,
    text2: `Enough clubs have asked that {team} now have an answer ready. A {pos} at {cap} doesn't come cheap.` },
  { id: 'rum.hot.n',
    text: `{team} are shopping {name}, and the interest is real`,
    text2: `It started as one or two calls. Now {team} are trading counter-offers on the {age}-year-old.` },
  { id: 'rum.hot.o',
    text: `The {name} talks have moved past the first call`,
    text2: `{team} know what the clubs asking about {name} will pay. The question left is whether any of it is enough.` },
  { id: 'rum.hot.p',
    text: `A deal for {name} is closer than {team} will say`,
    text2: `Publicly, {team} aren't shopping anyone. The phone says otherwise: {name}, {age}, {cap} a season, has buyers.` },
  // 2026-12-20: situation-specific lines, picked first when they fit. They say
  // WHY he is on the block, so two hot rumours a week don't read alike.
  { id: 'rum.hot.unhappy.a', conditions: { why: 'unhappy', asked: true },
    text: `{name} still wants out, and {team} are running out of reasons to say no`,
    text2: `The trade request hasn't gone away. {team} have taken offers on {name} to the coaching staff, which is a step they hadn't taken before.` },
  { id: 'rum.hot.unhappy.b', conditions: { why: 'unhappy', asked: true },
    text: `{team} and {name}: the stand-off is nearly over`,
    text2: `{name} wants a fresh start and has said so. {team} want a return that doesn't look like a giveaway. The gap between those is what's being worked on.` },
  { id: 'rum.hot.unhappy.c', conditions: { why: 'unhappy', asked: true, vet: true },
    text: `A {age}-year-old {pos} who wants to win somewhere else`,
    text2: `{name} doesn't have many seasons left to waste on a team going sideways, and {team} know it. Contenders have asked what he'd cost.` },
  { id: 'rum.hot.unhappy.d', conditions: { why: 'unhappy', asked: true, young: true },
    text: `{name} is {age} and already wants a new address`,
    text2: `{team} drafted around him and planned around him. Now {name} wants out, and the clubs calling want to know if the asking price came down with the mood.` },
  { id: 'rum.hot.unhappy.q1', conditions: { why: 'unhappy', asked: false },
    text: `{team} are listening to offers for {name}`,
    text2: `{name} is unhappy and hasn't asked to go. {team} are weighing whether to move him before he does.` },
  { id: 'rum.hot.unhappy.q2', conditions: { why: 'unhappy', asked: false },
    text: `The calls about {name} are getting serious`,
    text2: `He's {age}, he makes {cap} a season, and it hasn't gone well for him at {team} lately. {team} have told clubs what they'd want back.` },
  { id: 'rum.hot.unhappy.q3', conditions: { why: 'unhappy', asked: false },
    text: `{name} and {team}: fix it or trade him`,
    text2: `The {pos} hasn't asked for a trade. {team} know he isn't happy, and they're taking calls on him.` },
  { id: 'rum.hot.expiring.a', conditions: { why: 'expiring' },
    text: `{team} won't let {name} walk for nothing`,
    text2: `No extension, one year left, and the deadline close. {team} would rather take a pick for {name} now than watch him sign elsewhere in July.` },
  { id: 'rum.hot.expiring.b', conditions: { why: 'expiring', rich: true },
    text: `{name} is the biggest rental on the board`,
    text2: `At {cap} for what's left of this season, {name} only fits teams that cleared room. {team} have heard from the ones that did.` },
  { id: 'rum.hot.expiring.c', conditions: { why: 'expiring', vet: true },
    text: `{name} could be a deadline add for a contender`,
    text2: `A {age}-year-old {pos} on an expiring deal is the oldest trade in the book. {team} are taking calls on {name} and the price is a pick and a prospect.` },
  { id: 'rum.hot.expiring.d', conditions: { why: 'expiring', pos: 'D' },
    text: `Contenders want a defenceman, and {name} is on the last year of his deal`,
    text2: `Every playoff team says it needs another defenceman at the deadline. {team} have one with a year left, and they've been answering the phone about {name}.` },
  { id: 'rum.hot.expiring.e', conditions: { why: 'expiring', pos: 'G' },
    text: `Goalie market: {name} is the one being shopped`,
    text2: `Goalies who can carry a stretch run rarely come up at the deadline. {team} have {name} on the last year of his deal, and they'll trade him if the return is right.` },
  { id: 'rum.hot.seller.a', conditions: { why: 'seller' },
    text: `{team} are sellers, and {name} is what they're selling`,
    text2: `The playoff race is over for {team}. The best thing they can get out of this season is a return for {name}, and they're trying to get it before the deadline.` },
  { id: 'rum.hot.seller.b', conditions: { why: 'seller', young: true },
    text: `{team} would move {name}, but only for a haul`,
    text2: `{name} is {age}, so {team} aren't in a hurry. They'll listen, though, and the clubs calling know the price starts with a first-round pick.` },
  { id: 'rum.hot.seller.c', conditions: { why: 'seller', pos: 'C' },
    text: `A top centre on a bad team: {name} draws calls`,
    text2: `Centres who can play against the other team's best don't come up often at the deadline. {team} have one in {name}, and they're out of the race.` },
  { id: 'rum.hot.seller.d', conditions: { why: 'seller', rich: true },
    text: `{team} would trade {name}, but somebody has to fit {cap}`,
    text2: `The interest in {name} is real. The cap is the problem: a buyer has to send money back or have room for {cap}, and only a few do.` },
  // Siblings, so every specific situation has at least three ways to read.
  { id: 'rum.hot.unhappy.c2', conditions: { why: 'unhappy', asked: true, vet: true },
    text: `{name} wants one more real shot, and not at {team}`,
    text2: `At {age}, {name} has asked to go somewhere with a chance this spring. {team} have started listening to the clubs that can offer him one.` },
  { id: 'rum.hot.unhappy.c3', conditions: { why: 'unhappy', asked: true, vet: true },
    text: `{team} weigh what a {age}-year-old {name} is still worth`,
    text2: `{name} wants out, and the return for a {pos} his age shrinks every week. {team} know they can't wait much longer.` },
  { id: 'rum.hot.unhappy.d2', conditions: { why: 'unhappy', asked: true, young: true },
    text: `{team} won't give {name} away, whatever he wants`,
    text2: `{name} is {age}, unhappy and under contract. {team} are listening, but the clubs calling have been told a kid this young costs real assets.` },
  { id: 'rum.hot.unhappy.d3', conditions: { why: 'unhappy', asked: true, young: true },
    text: `Can {team} fix it with {name}, or is it time?`,
    text2: `The meetings haven't changed his mind. {name} still wants a trade, and {team} have started taking the calls seriously.` },
  { id: 'rum.hot.expiring.b2', conditions: { why: 'expiring', rich: true },
    text: `{team} would eat money to move {name}`,
    text2: `{name} costs {cap} and the deal ends in summer. The clubs who want him want {team} to keep part of that, and {team} haven't said no.` },
  { id: 'rum.hot.expiring.b3', conditions: { why: 'expiring', rich: true },
    text: `Only a few contenders can afford {name}`,
    text2: `The cap does the sorting on a {cap} rental. {team} have a short list of clubs that can fit {name}, and they're working it.` },
  { id: 'rum.hot.expiring.c2', conditions: { why: 'expiring', vet: true },
    text: `{name} might be playing his last games for {team}`,
    text2: `{age}, a year left, no talk of an extension. {team} have a {pos} contenders like for the spring, and the calls about {name} are coming in.` },
  { id: 'rum.hot.expiring.c3', conditions: { why: 'expiring', vet: true },
    text: `Experience for sale: {team} shop {name}`,
    text2: `Contenders like a {age}-year-old who has been through a playoff run before. {team} have one on an expiring deal in {name}.` },
  { id: 'rum.hot.expiring.d2', conditions: { why: 'expiring', pos: 'D' },
    text: `{name} would fit a contender's third pair`,
    text2: `A {pos} on the last year of his deal is easy to slot in. {team} have taken calls on {name} from more than one playoff team.` },
  { id: 'rum.hot.expiring.d3', conditions: { why: 'expiring', pos: 'D' },
    text: `{team} test the market for {name}`,
    text2: `No extension yet for {name}, and {team} have asked around about what a {age}-year-old {pos} brings back.` },
  { id: 'rum.hot.expiring.e2', conditions: { why: 'expiring', pos: 'G' },
    text: `{team} would move {name} for the right return`,
    text2: `{name} is in the last year of his deal and {team} have another goalie they want to look at. The clubs calling want a stretch-run netminder.` },
  { id: 'rum.hot.expiring.e3', conditions: { why: 'expiring', pos: 'G' },
    text: `A goalie on an expiring deal: {name} draws interest`,
    text2: `{team} haven't extended {name}, and a {age}-year-old goalie at {cap} is a cheap insurance policy for somebody's playoff run.` },
  { id: 'rum.hot.seller.b2', conditions: { why: 'seller', young: true },
    text: `{name} isn't untouchable, but close`,
    text2: `{team} are out of the race and {name} is {age}. They'll listen, and they'll want a young player or a first back before they say yes.` },
  { id: 'rum.hot.seller.b3', conditions: { why: 'seller', young: true },
    text: `Rebuilding {team} get calls on {name}`,
    text2: `Clubs have asked whether a rebuild includes {name}. {team} say he's part of it, unless an offer changes their mind.` },
  { id: 'rum.hot.seller.c2', conditions: { why: 'seller', pos: 'C' },
    text: `{team} listening on {name}, and contenders need centres`,
    text2: `A contender short down the middle could do worse than {name}. {team} are out of it and open to moving him.` },
  { id: 'rum.hot.seller.c3', conditions: { why: 'seller', pos: 'C' },
    text: `{name} would change a contender's top six`,
    text2: `{team} are sellers and {name} is a {age}-year-old {pos} at {cap}. The list of clubs short down the middle is long.` },
  { id: 'rum.hot.seller.d2', conditions: { why: 'seller', rich: true },
    text: `{team} would retain salary to move {name}`,
    text2: `{name} costs {cap}, and a lot of buyers can't fit that. {team} have said they'd keep part of it if the return is right.` },
  { id: 'rum.hot.seller.d3', conditions: { why: 'seller', rich: true },
    text: `The {cap} question hanging over {name}`,
    text2: `{team} want to move {name}, and the clubs that want him have asked how much salary comes with him. The answer decides where he goes.` },
]

/** Slot fills for a rumour about one man: his age, position and cap hit
 *  give every line something true and specific to say. */
function rumorSlotsFor(p: Player, team: Team): Record<string, string> {
  const pos = p.position === 'D' ? 'defenceman' : p.position === 'G' ? 'goalie' : p.position === 'C' ? 'centre' : 'winger'
  const m = p.contract.salary / 1_000_000
  const cap = m >= 1 ? `$${m.toFixed(m >= 10 ? 0 : 1).replace(/\.0$/, '')} million` : `$${Math.round(p.contract.salary / 1000)}K`
  return {
    name: p.name, last: p.name.split(' ').slice(-1)[0] ?? p.name, team: team.name, abbr: team.abbreviation,
    namePoss: possessive(p.name), teamPoss: possessive(team.name), age: String(p.age), pos, cap,
  }
}

/** One rumour line: fresh against the season's ledger when there is one. */
function rumorLine(args: TickRumorsArgs, pool: ContentVariant[], ctx: Record<string, string | boolean>, key: string, slots: Record<string, string>): ContentVariant {
  const v = args.ledger ? pickFresh(pool, ctx, key, slots, { ledger: args.ledger, year: args.year, day: args.day }) : pickStable(pool, ctx, key)
  return v ?? pool[pool.length - 1]!
}

export function tickRumors(args: TickRumorsArgs): TickRumorsResult {
  const { state, teams, players, userTeamId, deadlineDay, day, year, rng } = args
  const newsSeeds: NewsSeed[] = []
  const arcSeeds: ArcSeed[] = []

  // Past the deadline: purge all rumors
  if (day > deadlineDay) {
    state.rumors = []
    return { newsSeeds, arcSeeds }
  }

  // PERF: every player's overall is computed once per tick (the strength
  // table needs them all) and reused by the spawn pass below.
  const ovrMemo = new Map<Player, number>()
  const strengths = teamStrengths(teams, players, ovrMemo)
  const totalTeams = teams.size
  const sellerThreshold = Math.ceil(totalTeams / 3)   // bottom third are sellers
  const daysToDeadline = Math.max(0, deadlineDay - day)
  // A rumour runs its course over the same SHARE of the run-up to the deadline
  // whatever the calendar: the rates were set on a ~90-day run-up, and an
  // 82-game calendar's ~138 days kept a name in hot rumour (and docking his
  // morale) half as long again, which turned a club's stars unhappy by midwinter.
  const pace = Math.min(1, RUMOR_RUNWAY_DAYS / Math.max(1, deadlineDay))
  const heatRise = (daysToDeadline < 20 ? 8 : 3 * pace)

  // Existing rumor ids
  const rumorSet = new Set(state.rumors.map((r) => r.playerId))

  // Cap how many NEW rumor stories hit the inbox per tick, and only surface
  // genuinely notable ones, so the feed isn't flooded with dozens of identical
  // "expiring deal" items about depth players. Rumor STATE still tracks them all.
  const MAX_RUMOR_NEWS_PER_TICK = 3
  let rumorNewsEmitted = 0

  // ── spawn new rumors ────────────────────────────────────────────────────
  for (const team of teams.values()) {
    const teamId = team.id as string
    if (teamId === userTeamId) continue
    const rank = strengths.get(teamId) ?? totalTeams
    const isSeller = rank <= sellerThreshold

    for (const pid of team.roster) {
      const p = players.get(pid)
      if (!p || rumorSet.has(pid as string)) continue

      const ovr = ovrMemo.get(p) ?? overall(p.composites, p.position)
      const isStar = ovr >= 75
      const isExpiring = p.contract.yearsRemaining === 1 && p.age >= 28
      const isUnhappy = p.morale < 35
      const eligible = (isSeller && isStar) || isExpiring || isUnhappy

      if (!eligible) continue
      if (!rng.chance(RUMOR_SPAWN_CHANCE)) continue

      const rumor: TradeRumor = {
        playerId: pid as string,
        teamId,
        heat: rng.range(15, 35),
        sinceDay: day
      }
      state.rumors.push(rumor)
      rumorSet.add(pid as string)

      const why = isUnhappy ? 'unhappy' : isExpiring ? 'expiring' : 'seller'
      const rumorSlots = rumorSlotsFor(p, team)

      // Only the notable rumors are told, and only a few per day: a good player in
      // the GM's division, a star anywhere. A seller's star is a post once that
      // club is out of the race, not on opening night (prose audit 2026-12-21: 60 a
      // season, half of them "out of it" in October). The Rumour Mill has them all.
      const close = args.near?.(teamId) ?? true
      const newsworthy = (ovr >= 82 || (close && (isUnhappy || ovr >= 78)))
        && (why !== 'seller' || (args.outOfRace?.(teamId) ?? true))
      if (newsworthy && rumorNewsEmitted < MAX_RUMOR_NEWS_PER_TICK) {
        rumorNewsEmitted++
        const spawnV = rumorLine(args, RUMOR_SPAWN_POOL, { why, asked: args.asked?.(pid as string) === true, rich: p.contract.salary >= 5_000_000 }, `rum|${pid as string}|${year}`, rumorSlots)
        const headline = renderTemplate(spawnV.text, rumorSlots)
        const body = renderTemplate(spawnV.text2 ?? '', rumorSlots)
        newsSeeds.push({
          category: 'trade',
          headline,
          body,
          playerId: pid as string,
          teamId,
          // A8: "interest is described as early-stage" is, by its own
          // admission, not news. It belongs on the Feed; the trade is the mail.
          reach: 'ambient',
        })
      }

      arcSeeds.push({
        kind: 'tradeRumor',
        playerIds: [pid as string],
        teamIds: [teamId],
        summary: `${p.name} linked to move from ${team.name}`
      })
    }
  }

  // ── advance heat + morale effects ──────────────────────────────────────
  // PERF: emittedKeys grows all career long; a Set gives the same membership
  // answer in O(1). Pushes still go to the array (the saved shape).
  const emitted = new Set(state.emittedKeys)
  const stale = new Set<string>()
  for (const rumor of state.rumors) {
    rumor.heat = clamp(rumor.heat + heatRise, 0, 100)

    const p = players.get(rumor.playerId as PlayerId)
    if (p && rumor.heat > 60) {
      p.morale = clamp(p.morale - 2 * pace, 0, 100)
    }

    // Escalate to deadline rumor news once heat crosses 70
    const hotKey = `rumor-hot-${rumor.playerId}-${year}`
    if (rumor.heat >= 70 && !emitted.has(hotKey)) {
      state.emittedKeys.push(hotKey)
      emitted.add(hotKey)
      const team = teams.get(rumor.teamId as TeamId)
      // The boil is news for a man worth talking about: an unhappy player or a
      // real contributor. A depth rental reaching heat 70 is tracked (and his
      // morale still feels it) without a post; prose audit 2026-12-21 had the
      // expiring-veteran lines at 25 a season each.
      const hotOvr = p ? (ovrMemo.get(p) ?? overall(p.composites, p.position)) : 0
      if (p && team && (hotOvr >= 80 || ((args.near?.(rumor.teamId) ?? true) && (p.morale < 35 || hotOvr >= 72)))) {
        const hotSlots = rumorSlotsFor(p, team)
        // Why he is on the block today, so the line says it.
        const rank = strengths.get(rumor.teamId) ?? totalTeams
        // "Expiring" (the rental lines) only for a man who can walk in July: a
        // young player at the end of his deal stays his club's restricted FA.
        const why = p.morale < 35 ? 'unhappy' : p.contract.yearsRemaining === 1 && isRental(p) ? 'expiring' : rank <= sellerThreshold && (args.outOfRace?.(rumor.teamId) ?? true) ? 'seller' : 'any'
        const hotCtx = {
          why, asked: args.asked?.(rumor.playerId) === true, pos: p.position, rich: p.contract.salary >= 5_000_000,
          vet: p.age >= 31, young: p.age <= 24,
        }
        const hotV = rumorLine(args, RUMOR_HOT_POOL, hotCtx, `hot|${rumor.playerId}|${year}`, hotSlots)
        newsSeeds.push({
          category: 'trade',
          headline: renderTemplate(hotV.text, hotSlots),
          body: renderTemplate(hotV.text2 ?? '', hotSlots),
          playerId: rumor.playerId,
          teamId: rumor.teamId,
          reach: 'ambient',
        })
      }
    }

    // Remove stale rumors for players who are no longer on the team
    const team = teams.get(rumor.teamId as TeamId)
    if (!team || !team.roster.includes(rumor.playerId as PlayerId)) {
      stale.add(rumor.playerId)
    }
  }
  if (stale.size) state.rumors = state.rumors.filter((r) => !stale.has(r.playerId))

  return { newsSeeds, arcSeeds }
}

/* ═══════════════════════════════════════════════════ deadline day */

export interface ExecutedTradeSummary {
  teamA: string
  teamB: string
  /** Names of what team A gave away. */
  aGave: string[]
  /** Names of what team B gave away. */
  bGave: string[]
}

export interface DeadlineDayArgs {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  picks: DraftPick[]
  userTeamId: string
  year: number
  rng: Rng
  /** The real NHL team ids — deadline deals happen only between these, never with
   *  AHL affiliates or junior/overseas clubs. Absent ⇒ all teams (legacy/tests). */
  nhlTeamIds?: ReadonlySet<string>
}

export interface DeadlineDayResult {
  trades: ExecutedTradeSummary[]
  newsSeeds: NewsSeed[]
}

/** Grade a team's trade result given value delta. */
function tradeGrade(valueDelta: number, baseValue: number): string {
  if (baseValue <= 0) return 'C'
  const pct = valueDelta / baseValue
  if (pct >= 0.12) return 'A'
  if (pct >= 0.04) return 'B'
  if (pct >= -0.04) return 'C'
  if (pct >= -0.12) return 'D'
  return 'F'
}

/**
 * Simulate a flurry of AI-to-AI deadline trades.
 *
 * Strategy:
 *  - 2–5 trades execute.
 *  - Each trade matches a seller (bottom-third by strength) to a contender
 *    (top-quarter by strength).
 *  - Sellers move their most-rumored (or highest-value expiring) star to a
 *    contender in exchange for picks and prospects.
 *  - Value parity is enforced within ±15% of the departing player's value.
 *  - No-trade-clause players are excluded.
 *  - The user's team participates only as a bystander (this is AI-to-AI).
 */
export function runDeadlineDay(args: DeadlineDayArgs): DeadlineDayResult {
  const { teams, players, picks, userTeamId, year, rng, nhlTeamIds } = args
  const newsSeeds: NewsSeed[] = []
  const trades: ExecutedTradeSummary[] = []

  // Only real NHL clubs make deadline deals — never AHL affiliates or junior/
  // overseas teams. Strength thresholds are computed over the NHL set alone.
  const isNhl = (id: string): boolean => (nhlTeamIds ? nhlTeamIds.has(id) : true)
  const nhlIds = [...teams.keys()].map((id) => id as string).filter(isNhl)
  const strengths = teamStrengths(teams, players)
  const totalTeams = nhlIds.length
  const sellerThreshold = Math.ceil(totalTeams / 3)
  const contenderThreshold = Math.floor(totalTeams * 0.75) // top-quarter

  const sellerIds = nhlIds
    .filter((id) => id !== userTeamId && (strengths.get(id) ?? 0) <= sellerThreshold)
  const contenderIds = nhlIds
    .filter((id) => id !== userTeamId && (strengths.get(id) ?? 0) > contenderThreshold)

  // NHL-only strength rank for pick valuation: 1 = strongest (picks last, so its
  // pick is worth least). `strengths` runs 1 = weakest … N = strongest over ALL
  // tiers, so sort the NHL set by it descending and index from the top.
  const nhlStrengthRank = new Map<string, number>(
    [...nhlIds]
      .sort((a, b) => (strengths.get(b) ?? 0) - (strengths.get(a) ?? 0))
      .map((id, i) => [id, i + 1])
  )

  if (sellerIds.length === 0 || contenderIds.length === 0) {
    newsSeeds.push({
      category: 'trade',
      headline: 'Quiet deadline day across the league',
      body: 'Despite the hype, the trade deadline passed without major moves.'
    })
    return { trades, newsSeeds }
  }

  const tradeCount = rng.range(2, 5)
  const usedSellers = new Set<string>()
  const usedContenders = new Set<string>()
  const usedPlayerIds = new Set<string>()

  for (let attempt = 0; attempt < tradeCount * 3 && trades.length < tradeCount; attempt++) {
    const availSellers = sellerIds.filter((id) => !usedSellers.has(id))
    const availContenders = contenderIds.filter((id) => !usedContenders.has(id))
    if (availSellers.length === 0 || availContenders.length === 0) break

    const sellerId = rng.pick(availSellers)
    const contenderId = rng.pick(availContenders)
    const seller = teams.get(sellerId as TeamId)
    const contender = teams.get(contenderId as TeamId)
    if (!seller || !contender) continue

    // Find the seller's best tradeable player (no NTC, not injured, not used)
    const tradeable = seller.roster
      .map((id) => players.get(id))
      .filter((p): p is Player =>
        p !== undefined &&
        !p.contract.noTradeClause &&
        p.injuryStatus === null &&
        !usedPlayerIds.has(p.id as string)
      )
      .map((p) => ({ p, v: playerValue(p) }))
      .sort((a, b) => b.v - a.v || (a.p.id < b.p.id ? -1 : 1))

    if (tradeable.length === 0) continue
    const target = tradeable[0]!
    const targetValue = target.v

    // Build return package from contender: picks + younger players within ±15%
    const aim = targetValue
    const lo = aim * 0.85
    const hi = aim * 1.15

    // Candidate players from contender (no NTC, no injury, not the returning player)
    const contenderPlayers = contender.roster
      .map((id) => players.get(id))
      .filter((p): p is Player =>
        p !== undefined &&
        !p.contract.noTradeClause &&
        p.injuryStatus === null &&
        !usedPlayerIds.has(p.id as string) &&
        p.age <= 26  // contenders prefer to give prospects, not stars
      )
      .map((p) => ({ p, v: playerValue(p) }))
      .sort((a, b) => b.v - a.v || (a.p.id < b.p.id ? -1 : 1))

    // Candidate picks from contender — Perri-curve value on the SAME scale as
    // playerValue (one currency), using the original club's NHL strength rank so
    // a weak team's pick (it lands earlier) is worth more. Replaces the old
    // hardcoded R1≈90 estimate that ran ~3× hotter than the player scale and let
    // a middling player fetch multiple 1st-round picks.
    const contenderPicks = picks
      .filter((pk) => pk.ownerTeamId === (contenderId as TeamId))
      .map((pk) => ({
        pk,
        v: pickValue(pk, { year, teamStrengthRank: nhlStrengthRank.get(pk.originalTeamId as string) }),
      }))
      .sort((a, b) => b.v - a.v)

    // Greedy fill
    const chosenPlayers: Player[] = []
    const chosenPicks: DraftPick[] = []
    let total = 0

    for (const cp of contenderPicks) {
      if (total >= lo) break
      if (total + cp.v <= hi * 1.05) {
        chosenPicks.push(cp.pk)
        total += cp.v
      }
    }

    if (total < lo) {
      for (const cp of contenderPlayers) {
        if (total >= lo) break
        if (total + cp.v <= hi * 1.1) {
          chosenPlayers.push(cp.p)
          total += cp.v
        }
      }
    }

    if (total < lo || total > hi * 1.2) continue

    // Check cap fit for contender receiving high-salary star
    const inSalary = target.p.contract.salary
    const outSalary = chosenPlayers.reduce((s, p) => s + p.contract.salary, 0)
    const contenderCapAfter = contender.finances.capUsed + inSalary - outSalary
    if (contenderCapAfter > contender.finances.salaryCap) continue

    // Execute
    try {
      executeTrade({
        teams,
        players,
        teamA: sellerId as TeamId,
        teamB: contenderId as TeamId,
        aGivesPlayerIds: [target.p.id],
        aGivesPicks: [],
        bGivesPlayerIds: chosenPlayers.map((p) => p.id),
        bGivesPicks: chosenPicks,
        allPicks: picks
      })
    } catch {
      // Validation failed (e.g. race condition); skip this trade
      continue
    }

    // Mark used
    usedSellers.add(sellerId)
    usedContenders.add(contenderId)
    usedPlayerIds.add(target.p.id as string)
    for (const p of chosenPlayers) usedPlayerIds.add(p.id as string)

    const summary: ExecutedTradeSummary = {
      teamA: seller.name,
      teamB: contender.name,
      aGave: [target.p.name],
      bGave: [
        ...chosenPlayers.map((p) => p.name),
        ...chosenPicks.map((pk) => `${pk.year} R${pk.round} pick`)
      ]
    }
    trades.push(summary)

    // Grade teams
    const sellerGrade = tradeGrade(total - targetValue, targetValue)
    const contenderGrade = tradeGrade(targetValue - total, total)

    const detailLines = summary.bGave.length === 0
      ? `${contender.name} get ${target.p.name} for nothing.`
      : `${seller.name} receive ${summary.bGave.join(', ')} in return.`

    newsSeeds.push({
      category: 'trade',
      headline: `TRADE: ${target.p.name} dealt from ${seller.name} to ${contender.name}`,
      body: `${contender.name} bolster their roster ahead of the playoffs. ${detailLines} Trade grades: ${seller.name} ${sellerGrade}, ${contender.name} ${contenderGrade}.`,
      playerId: target.p.id as string,
      teamId: contenderId
    })
  }

  // Day-recap with grades
  if (trades.length > 0) {
    const teamMentions = [...new Set(trades.flatMap((t) => [t.teamA, t.teamB]))]
    newsSeeds.push({
      category: 'trade',
      headline: `Deadline day recap: ${trades.length} trade${trades.length > 1 ? 's' : ''} reshuffled the league`,
      body: `Teams involved: ${teamMentions.join(', ')}. Full analysis in today's inbox.`
    })
  } else {
    newsSeeds.push({
      category: 'trade',
      headline: 'Quiet deadline day across the league',
      body: 'Despite pre-deadline speculation, no major trades were completed.'
    })
  }

  return { trades, newsSeeds }
}

/* ═══════════════════════════════════════════════════ draft lottery */

export interface RunLotteryArgs {
  /** Team IDs sorted worst to best (index 0 = worst record). */
  nonPlayoffTeamIds: TeamId[]
  rng: Rng
  year: number
  /** A team's display name for the news. News text must never show a raw team id. */
  nameOf?: (id: TeamId) => string
}

export interface RunLotteryResult {
  /** Full draft order (first-pick team at index 0). */
  order: TeamId[]
  /** Drama: a team jumped up from their expected slot. */
  movedUp: { teamId: TeamId; from: number; to: number } | null
  newsSeeds: NewsSeed[]
  /** The club whose ball came out, and the clubs that were in the draw with
   *  their share of it (percent), worst record first. Additive. */
  winner?: TeamId
  /** Every club in the lottery, worst record first: its share of the first
   *  draw, and its true chance of picking first and of picking second. */
  pool?: Array<{ teamId: TeamId; odds: number; first?: number; second?: number }>
  /** The draws as made, first draw first: who won it, where its record had
   *  it (1 = worst) and where it picks. */
  draws?: Array<{ teamId: TeamId; seed: number; pick: number }>
}

/**
 * The first draw's odds for sixteen clubs that missed the playoffs, worst
 * record first (percent, sums to 100). A league with a different number of
 * lottery clubs gets the same curve resampled (`lotteryDrawOdds`).
 */
export const LOTTERY_ODDS: readonly number[] = [18.5, 13.5, 11.5, 9.5, 8.5, 7.5, 6.5, 6.0, 5.0, 3.5, 3.0, 2.5, 2.0, 1.5, 0.5, 0.5]

/** A draw winner moves up this many places at most. */
export const LOTTERY_MAX_JUMP = 10

/** The first draw's odds for `n` lottery clubs, worst record first, in
 *  percent to one decimal, summing to exactly 100. */
export function lotteryDrawOdds(n: number): number[] {
  if (n <= 0) return []
  if (n === LOTTERY_ODDS.length) return [...LOTTERY_ODDS]
  const base = LOTTERY_ODDS
  // Cumulative share of the draw held by the worst fraction x of the clubs.
  const cum = (x: number): number => {
    const t = Math.min(base.length, Math.max(0, x * base.length))
    const k = Math.floor(t)
    let s = 0
    for (let i = 0; i < k; i++) s += base[i]!
    return s + (k < base.length ? base[k]! * (t - k) : 0)
  }
  const tenths = Array.from({ length: n }, (_, i) => Math.round((cum((i + 1) / n) - cum(i / n)) * 10))
  tenths[0] = tenths[0]! + (1000 - tenths.reduce((a, b) => a + b, 0))
  return tenths.map((t) => t / 10)
}

/**
 * The order the lottery leaves, as seed indices (0 = worst record), given who
 * won the first draw and who won the second. A winner moves up at most
 * LOTTERY_MAX_JUMP places; the first draw is for first overall, the second for
 * second overall, and the second winner never jumps the first.
 */
export function lotteryOrder(n: number, first: number, second: number | null): number[] {
  const order = Array.from({ length: n }, (_, i) => i)
  const place = (seed: number, target: number): number => {
    const cur = order.indexOf(seed)
    const to = Math.min(cur, target)
    order.splice(cur, 1)
    order.splice(to, 0, seed)
    return to
  }
  const t1 = place(first, Math.max(0, first - LOTTERY_MAX_JUMP))
  if (second !== null && second !== first) {
    let target = Math.max(1, second - LOTTERY_MAX_JUMP)
    if (t1 > 0 && target <= t1 && order.indexOf(second) > t1) target = t1 + 1
    place(second, target)
  }
  return order
}

/** Who can win the second draw: everyone but the first winner and the club
 *  already holding first overall. */
function secondDrawField(n: number, first: number): number[] {
  const holder = lotteryOrder(n, first, null)[0]!
  return Array.from({ length: n }, (_, i) => i).filter((i) => i !== first && i !== holder)
}

/**
 * The lottery's true odds for `n` clubs, worst record first, in percent:
 * `draw` = share of the first draw; `first` / `second` = chance of leaving the
 * night with the first / second overall pick. Exact, by enumerating both draws.
 */
export function lotteryOdds(n: number): { draw: number[]; first: number[]; second: number[] } {
  const draw = lotteryDrawOdds(n)
  const first = new Array<number>(n).fill(0)
  const second = new Array<number>(n).fill(0)
  for (let a = 0; a < n; a++) {
    const pa = draw[a]! / 100
    if (pa === 0) continue
    const field = secondDrawField(n, a)
    const fieldW = field.reduce((s, i) => s + draw[i]!, 0)
    const outcomes: Array<{ b: number | null; p: number }> = field.length === 0 || fieldW === 0
      ? [{ b: null, p: pa }]
      : field.map((b) => ({ b, p: pa * (draw[b]! / fieldW) }))
    for (const o of outcomes) {
      const order = lotteryOrder(n, a, o.b)
      first[order[0]!]! += o.p * 100
      if (n > 1) second[order[1]!]! += o.p * 100
    }
  }
  const r1 = (x: number): number => Math.round(x * 10) / 10
  return { draw, first: first.map(r1), second: second.map(r1) }
}

function weightedIndex(rng: Rng, indices: number[], weights: number[]): number {
  const total = indices.reduce((s, i) => s + weights[i]!, 0)
  let roll = rng.float(0, total)
  for (const i of indices) {
    roll -= weights[i]!
    if (roll <= 0) return i
  }
  return indices[indices.length - 1]!
}

/**
 * The draft lottery. Every club that missed the playoffs is in it and no one
 * else. Odds fall steeply from the worst record (LOTTERY_ODDS). Two draws are
 * made: the first for first overall, the second for second overall. A winner
 * moves up at most ten places, so only the eleven worst records can pick
 * first; when a club further up wins the first draw it moves up ten and the
 * worst record keeps the first pick. Nobody can drop more than two places.
 */
export function runLottery(args: RunLotteryArgs): RunLotteryResult {
  const { nonPlayoffTeamIds, rng, year } = args
  const newsSeeds: NewsSeed[] = []
  const n = nonPlayoffTeamIds.length

  if (n === 0) {
    return { order: [], movedUp: null, newsSeeds }
  }

  const odds = lotteryOdds(n)
  const all = Array.from({ length: n }, (_, i) => i)
  const w1 = weightedIndex(rng, all, odds.draw)
  const field = secondDrawField(n, w1)
  const w2 = field.length > 0 ? weightedIndex(rng, field, odds.draw) : null
  const seedOrder = lotteryOrder(n, w1, w2)
  const order: TeamId[] = seedOrder.map((i) => nonPlayoffTeamIds[i]!)

  const slotOf = (i: number): number => seedOrder.indexOf(i) + 1
  const winner = nonPlayoffTeamIds[w1]!
  const draws: NonNullable<RunLotteryResult['draws']> = [{ teamId: winner, seed: w1 + 1, pick: slotOf(w1) }]
  if (w2 !== null) draws.push({ teamId: nonPlayoffTeamIds[w2]!, seed: w2 + 1, pick: slotOf(w2) })

  let movedUp: RunLotteryResult['movedUp'] = null
  if (w1 + 1 - slotOf(w1) >= 3) movedUp = { teamId: winner, from: w1 + 1, to: slotOf(w1) }

  const pool = nonPlayoffTeamIds.map((teamId, i) => ({ teamId, odds: odds.draw[i]!, first: odds.first[i]!, second: odds.second[i]! }))
  newsSeeds.push(...lotteryNews({
    year, seedTeamIds: nonPlayoffTeamIds, orderTeamIds: order, draws, drawOdds: odds.draw,
    ...(args.nameOf ? { nameOf: args.nameOf } : {}),
  }))
  return { order, movedUp, newsSeeds, winner, pool, draws }
}

export interface LotteryNewsArgs {
  year: number
  /** The clubs in the draw, worst record first. */
  seedTeamIds: TeamId[]
  /** The same clubs by the pick they came out with. */
  orderTeamIds: TeamId[]
  /** The draws as made, first draw first (`seed` 1 = worst record). */
  draws: Array<{ teamId: string; seed: number; pick: number }>
  /** Share of the draw by seed, percent. */
  drawOdds: readonly number[]
  nameOf?: (id: TeamId) => string
  /** A new club was given its place in the draw: the seeds are odds, not the clubs' records. */
  seeded?: boolean
  /** Who holds this club's first-round pick now. Absent or the club itself = it kept it. */
  ownerOf?: (id: TeamId) => TeamId | undefined
}

/**
 * The lottery's news, written from the draw. The ball is the club's whose
 * record earned it; the pick is the club's that OWNS it, and that club gets
 * the headline when the pick was traded.
 */
export function lotteryNews(args: LotteryNewsArgs): NewsSeed[] {
  const { year, seedTeamIds, orderTeamIds, draws, drawOdds } = args
  const d1 = draws[0]
  if (!d1) return []
  const d2 = draws[1] ?? null
  const nm = (id: TeamId | string): string => args.nameOf?.(id as TeamId) ?? (id as string)
  const holder = (id: TeamId | string): string => (args.ownerOf?.(id as TeamId) ?? id) as string
  const traded = (id: TeamId | string): boolean => holder(id) !== id
  const slotOf = (id: string): number => orderTeamIds.findIndex((t) => (t as string) === id) + 1
  const w1 = d1.teamId
  const w2 = d2?.teamId ?? null
  const worst = seedTeamIds[0] as string
  const first = orderTeamIds[0] as string
  const worstRecord = (seed: number): string => args.seeded ? (seed === 1 ? 'the best odds' : `the ${ordinal(seed)}-best odds`) : (seed === 1 ? 'the worst record' : `the ${ordinal(seed)}-worst record`)
  const pct = `${drawOdds[d1.seed - 1]}%`
  const secondLine = !d2
    ? ''
    : d2.pick < d2.seed
      ? ` ${nm(d2.teamId)} won the second draw and move up from ${ordinal(d2.seed)} to ${ordinal(d2.pick)}.`
      : ` ${nm(d2.teamId)} won the second draw and pick ${ordinal(d2.pick)}.`
  if (args.seeded) {
    const whose = (id: string): string => (traded(id) ? `${nm(holder(id))}, who own ${possessive(nm(id))} pick,` : nm(id))
    const lines = [`${nm(w1)} went into the lottery with ${worstRecord(d1.seed)}, ${pct} of the draw, and their ball came out first: ${whose(w1)} pick ${ordinal(slotOf(w1))}.`]
    if (w2) lines.push(`${possessive(nm(w2))} ball won the second draw: ${whose(w2)} pick ${ordinal(slotOf(w2))}.`)
    if (first !== w1 && first !== w2) lines.push(`${whose(first)} pick first.`)
    return [{
      category: 'draft', teamId: holder(w1), body: lines.join(' '),
      headline: d1.pick === 1 ? `${nm(holder(w1))} win the ${year} draft lottery` : `${nm(w1)} win the first lottery draw and move up to ${ordinal(d1.pick)}`,
    }]
  }
  if ([first, w1, worst, ...(w2 ? [w2] : [])].some(traded)) {
    // A traded pick is in the story: say whose ball it was and who picks.
    const picks = (id: string): string => traded(id)
      ? `${nm(holder(id))} own the pick and choose ${ordinal(slotOf(id))}`
      : `they pick ${ordinal(slotOf(id))}`
    const said = new Set([w1, ...(w2 ? [w2] : [])])
    const headline = traded(w1)
      ? d1.pick === 1
        ? `${nm(holder(w1))} win the ${year} draft lottery with ${possessive(nm(w1))} pick`
        : `${nm(holder(w1))} move up to ${ordinal(d1.pick)} with ${possessive(nm(w1))} lottery ball`
      : d1.pick === 1 && d1.seed === 1
        ? `${year} draft lottery: ${nm(w1)} keep the first pick`
        : d1.pick === 1
          ? `${nm(w1)} win the ${year} draft lottery from ${worstRecord(d1.seed)}`
          : `${nm(w1)} win the first lottery draw and move up to ${ordinal(d1.pick)}`
    const lines = [`${possessive(nm(w1))} ball came out first, off ${worstRecord(d1.seed)} and ${pct} of the draw: ${picks(w1)}.`]
    if (w2) lines.push(`${possessive(nm(w2))} ball won the second draw: ${picks(w2)}.`)
    for (const id of [first, worst]) {
      if (said.has(id)) continue
      said.add(id)
      lines.push(id === worst
        ? `${nm(id)} had the worst record: ${picks(id)}.`
        : `The first pick stays where ${possessive(nm(id))} record put it: ${picks(id)}.`)
    }
    return [{ category: 'draft', headline, body: lines.join(' '), teamId: holder(w1) }]
  }
  if (d1.pick === 1 && d1.seed === 1) {
    return [{
      category: 'draft',
      headline: `${year} draft lottery: ${nm(w1)} keep the first pick`,
      body: `${nm(w1)} finished with the worst record, held ${pct} of the draw, and the first ball out was theirs.${secondLine}`,
      teamId: w1,
    }]
  }
  if (d1.pick === 1) {
    return [{
      category: 'draft',
      headline: `${nm(w1)} win the ${year} draft lottery from ${worstRecord(d1.seed)}`,
      body: w2 === worst
        ? `${nm(w1)} went into the lottery with ${pct} of the draw and came out with the first pick. ${nm(worst)} had the worst record, won the second draw and will pick ${ordinal(slotOf(worst))}.`
        : `${nm(w1)} went into the lottery with ${pct} of the draw and came out with the first pick. ${nm(worst)} had the worst record and will pick ${ordinal(slotOf(worst))}.${secondLine}`,
      teamId: w1,
    }]
  }
  return [{
    category: 'draft',
    headline: `${nm(w1)} win the first lottery draw and move up to ${ordinal(d1.pick)}`,
    body: `A lottery winner moves up ten places at most, so ${nm(w1)} go from ${ordinal(d1.seed)} to ${ordinal(d1.pick)} in the ${year} draft and ${nm(first)} keep the first pick.${secondLine}`,
    teamId: w1,
  }]
}

/* ═══════════════════════════════════════════════════ scouting combine */

export interface CombineProspect {
  playerId: string
  name: string
  position: string
  rank: number
}

export interface RunCombineArgs {
  prospects: CombineProspect[]
  players: Map<PlayerId, Player>
  rng: Rng
  year: number
}

export interface RunCombineResult {
  combine: CombineResults
  newsSeeds: NewsSeed[]
  /** [playerId, +10..+20] boosts passed back to the scouting system. */
  knowledgeBoosts: Array<[string, number]>
}

/** A riser tested in the top eighth of the field... */
export const RISER_TEST_PCT = 0.125
/** ...from at least this much further down the public lists (share of the field). */
export const MOVER_GAP_PCT = 0.15
/** A faller was in the top quarter of the lists and tested in the bottom 40%. */
export const FALLER_LIST_PCT = 0.25
export const FALLER_TEST_PCT = 0.6

/**
 * Sim the pre-draft scouting combine.
 *
 * Tests are derived from true attributes + gaussian noise, normalized to 1–10.
 * 2–3 players become risers (combine outperformed expectations) or fallers.
 */
export function runCombine(args: RunCombineArgs): RunCombineResult {
  const { prospects, players, rng, year } = args
  const newsSeeds: NewsSeed[] = []
  const knowledgeBoosts: Array<[string, number]> = []

  if (prospects.length === 0) {
    return { combine: { rows: [] }, newsSeeds, knowledgeBoosts }
  }

  // Derive a 1–10 physical test score from two player attributes + noise
  const testScore = (v1: number, v2: number): number => {
    const base = (v1 + v2) / 2  // 0–100
    const noise = rng.normal(0, 6)
    return clamp(Math.round((base + noise) / 10), 1, 10)
  }

  // Interview result thresholds: personality professionalism + composure. Professionalism is a 1-20
  // personality trait and composure a 0-100 rating: put both on 0-100 before averaging (the raw mix scored
  // nine kids in ten "concerning" and nobody "impressive"; Max, 2026-12-21). Measured on generated classes:
  // about 11% impressive, 17% concerning, and half of the kids with poor professionalism (5 or less) concerning.
  const interviewResult = (p: Player): CombineRow['interview'] => {
    const score = (p.personality.professionalism * 5 + p.ratings.mental.composure) / 2
    const roll = rng.normal(score, 10)
    if (roll >= 72) return 'impressive'
    if (roll >= 30) return 'solid'
    return 'concerning'
  }

  // Build rows
  const rows: CombineRow[] = []
  for (const prospect of prospects) {
    const p = players.get(prospect.playerId as PlayerId)
    if (!p) {
      rows.push({
        playerId: prospect.playerId,
        sprint: rng.range(4, 7),
        agility: rng.range(4, 7),
        strength: rng.range(4, 7),
        interview: 'solid',
        riser: false,
        faller: false
      })
      continue
    }
    rows.push({
      playerId: prospect.playerId,
      sprint: testScore(p.ratings.physical.speed, p.ratings.physical.acceleration),
      agility: testScore(p.ratings.physical.agility, p.ratings.physical.balance),
      strength: testScore(p.ratings.physical.strength, p.ratings.physical.stamina),
      interview: interviewResult(p),
      riser: false,
      faller: false
    })
  }

  // Sort rows by composite score descending to identify risers/fallers vs. rank
  const scoredRows = rows.map((row) => ({
    row,
    prospect: prospects.find((pr) => pr.playerId === row.playerId)!,
    combineScore: row.sprint + row.agility + row.strength
  }))
  // Order by combine score
  const byScore = [...scoredRows].sort((a, b) => b.combineScore - a.combineScore)

  // Assign riser/faller labels: players who moved significantly vs. their rank
  let risersLeft = rng.range(2, 3)
  let fallersLeft = rng.range(2, 3)
  const riserPlayerIds: string[] = []
  const fallerPlayerIds: string[] = []

  // A riser tested with the best of the field from well down the lists; a
  // faller is a highly ranked man who tested in the bottom of it. (The rule
  // used to compare raw places, which called a man who tested 10th of 250 a
  // faller because the lists had him 4th.) The widest gaps are named first.
  const field = byScore.length
  const placed = byScore.map((s, i) => ({
    ...s,
    testPct: (i + 1) / field,
    listPct: s.prospect ? Math.min(1, s.prospect.rank / field) : 1,
  })).filter((s) => !!s.prospect)
  const risers = placed
    .filter((s) => s.testPct <= RISER_TEST_PCT && s.listPct - s.testPct >= MOVER_GAP_PCT)
    .sort((a, b) => (b.listPct - b.testPct) - (a.listPct - a.testPct))
  const fallers = placed
    .filter((s) => s.testPct >= FALLER_TEST_PCT && s.listPct <= FALLER_LIST_PCT)
    .sort((a, b) => (b.testPct - b.listPct) - (a.testPct - a.listPct))
  for (const s of risers) {
    if (risersLeft <= 0) break
    s.row.riser = true
    risersLeft--
    riserPlayerIds.push(s.prospect.playerId)
  }
  for (const s of fallers) {
    if (fallersLeft <= 0) break
    s.row.faller = true
    fallersLeft--
    fallerPlayerIds.push(s.prospect.playerId)
  }

  // Knowledge boosts for all combine attendees
  for (const row of rows) {
    const boost = rng.range(10, 20)
    knowledgeBoosts.push([row.playerId, boost])
  }

  // News seeds
  newsSeeds.push({
    category: 'draft',
    headline: `${year} Scouting Combine underway — ${prospects.length} prospects tested`,
    body: `Scouts gathered to put the top ${year} draft prospects through their paces. Sprint, agility, strength, and interview sessions complete.`
  })

  for (const pid of riserPlayerIds) {
    const pr = prospects.find((p) => p.playerId === pid)
    const row = rows.find((r) => r.playerId === pid)
    if (pr && row) {
      newsSeeds.push({
        category: 'draft',
        headline: `Combine riser: ${pr.name} impresses scouts with elite testing`,
        body: `No. ${pr.rank} prospect ${pr.name} tested well above his draft ranking.`,
        playerId: pid
      })
    }
  }

  for (const pid of fallerPlayerIds) {
    const pr = prospects.find((p) => p.playerId === pid)
    const row = rows.find((r) => r.playerId === pid)
    if (pr && row) {
      const concern = row.interview === 'concerning' ? ' An interview that left questions unanswered only adds to the uncertainty.' : ''
      newsSeeds.push({
        category: 'draft',
        headline: `Combine concern: ${pr.name} raises questions ahead of draft`,
        body: `${pr.name} (ranked #${pr.rank}) had a disappointing combine, with scouts noting subpar physical testing.${concern}`,
        playerId: pid
      })
    }
  }

  return { combine: { rows }, newsSeeds, knowledgeBoosts }
}

/* ═══════════════════════════════════════════════════ national tournament */

/** Two fictional national teams for the Worlds tournament. */
const FICTIONAL_NATIONS: Array<[string, string]> = [
  ['Valoria', 'Normark'],
  ['Stenhavn', 'Krakozia'],
  ['Ironfjord', 'Solmark'],
  ['Westheim', 'Ostmark'],
  ['Brynholt', 'Skalsvik']
]

export interface TournamentEligiblePlayer {
  player: Player
  teamId: TeamId
}

export interface RunTournamentArgs {
  eligible: TournamentEligiblePlayer[]
  userTeamId: string
  rng: Rng
  year: number
}

export interface RunTournamentResult {
  tournament: TournamentState
  newsSeeds: NewsSeed[]
}

/**
 * Simulate the post-season World Championship for non-playoff (or eliminated) players.
 *
 * - Selects ~25 players for each of two fictional national squads based on overall rating.
 * - Borderline user players are flagged as snubs if they just missed the cut.
 * - Simulates a brief tournament result from aggregate squad strength.
 * - Applies return effects: inspired / fatigued / injured to participants.
 */
export function runTournament(args: RunTournamentArgs): RunTournamentResult {
  const { eligible, userTeamId, rng, year } = args
  const newsSeeds: NewsSeed[] = []

  const nationsIndex = rng.int(FICTIONAL_NATIONS.length)
  const [teamAName, teamBName] = FICTIONAL_NATIONS[nationsIndex]!

  const SQUAD_SIZE = 23

  // Sort eligible by overall descending to form a selection pool
  const sorted = [...eligible].sort((a, b) => {
    const ovA = overall(a.player.composites, a.player.position)
    const ovB = overall(b.player.composites, b.player.position)
    return ovB - ovA || (a.player.id < b.player.id ? -1 : 1)
  })

  const maxSelectable = SQUAD_SIZE * 2
  const selectionPool = sorted.slice(0, maxSelectable)
  const snubPool = sorted.slice(maxSelectable, maxSelectable + 6) // borderline snubs

  // Assign alternately to each squad (best player to A, second to B, etc.)
  const squadA: Player[] = []
  const squadB: Player[] = []
  for (let i = 0; i < selectionPool.length; i++) {
    const ep = selectionPool[i]!
    if (i % 2 === 0) squadA.push(ep.player)
    else squadB.push(ep.player)
  }

  const selectedPlayerIds = selectionPool.map((ep) => ep.player.id as string)
  const snubbedPlayerIds = snubPool.map((ep) => ep.player.id as string)

  // User players in the tournament
  const userSelectees = selectionPool.filter((ep) => ep.teamId === (userTeamId as TeamId))
  const userSnubs = snubPool.filter((ep) => ep.teamId === (userTeamId as TeamId))

  // News: user player selections
  for (const ep of userSelectees) {
    newsSeeds.push({
      category: 'award',
      headline: `${ep.player.name} selected for ${year} World Championship`,
      body: `${ep.player.name} made the World Championship roster.`,
      playerId: ep.player.id as string,
      teamId: userTeamId
    })
  }

  // News: user player snubs (if any)
  for (const ep of userSnubs) {
    newsSeeds.push({
      category: 'league',
      headline: `${ep.player.name} misses World Championship selection — a snub?`,
      body: `${ep.player.name} missed the cut for the World Championship.`,
      playerId: ep.player.id as string,
      teamId: userTeamId
    })
  }

  // Sim the medal result: aggregate strength determines probability
  const strengthA = squadA.reduce(
    (s, p) => s + overall(p.composites, p.position),
    0
  ) / Math.max(1, squadA.length)
  const strengthB = squadB.reduce(
    (s, p) => s + overall(p.composites, p.position),
    0
  ) / Math.max(1, squadB.length)

  const total = strengthA + strengthB
  const pA = total > 0 ? strengthA / total : 0.5
  const roll = rng.next()
  let medalResult: TournamentState['medalResult']
  let winner: string
  if (Math.abs(pA - 0.5) < 0.01 && rng.chance(0.04)) {
    medalResult = 'draw'
    winner = 'Neither team'
  } else if (roll < pA) {
    medalResult = 'teamA'
    winner = teamAName
  } else {
    medalResult = 'teamB'
    winner = teamBName
  }

  // News: final
  const loser = winner === teamAName ? teamBName : winner === teamBName ? teamAName : 'both nations'
  newsSeeds.push({
    category: 'league',
    headline: medalResult === 'draw'
      ? `${teamAName} and ${teamBName} share gold in dramatic final`
      : `${winner} claim gold at the ${year} World Championship`,
    body: medalResult === 'draw'
      ? `${teamAName} and ${teamBName} tied in the final. Both nations share the honor.`
      : `${winner} defeated ${loser} to be crowned champions.`
  })

  // Return effects for participants
  const returnEffects: TournamentReturnEffect[] = []
  for (const ep of selectionPool) {
    const p = ep.player

    // Gold-medal squad members get an inspiration bonus with higher probability
    const inWinningSquad = (medalResult === 'teamA' && squadA.includes(p)) ||
                            (medalResult === 'teamB' && squadB.includes(p))
    const inspireChance = inWinningSquad ? 0.55 : 0.25
    const fatigueChance = 0.35
    const injureChance = 0.06  // worlds is physical — 6% per participant

    const roll2 = rng.next()
    let effect: TournamentEffect
    if (roll2 < injureChance) {
      effect = 'injured'
    } else if (roll2 < injureChance + fatigueChance) {
      effect = 'fatigued'
    } else if (roll2 < injureChance + fatigueChance + inspireChance) {
      effect = 'inspired'
    } else {
      // No effect: skip adding to returnEffects
      continue
    }

    returnEffects.push({ playerId: p.id as string, effect })

    // Apply effects to the player objects directly
    if (effect === 'inspired') {
      p.morale = clamp(p.morale + rng.range(5, 12), 0, 100)
      p.form = clamp(p.form + rng.range(2, 4), -10, 10)
    } else if (effect === 'fatigued') {
      p.fatigue = clamp(p.fatigue + rng.range(10, 20), 0, 100)
    } else {
      // injured
      const games = rng.range(2, 5)
      p.injuryStatus = {
        kind: 'lowerBody',
        gamesRemaining: games,
        description: 'tweaked groin (Worlds)'
      }
      newsSeeds.push({
        category: 'injury',
        headline: `${p.name} returns from Worlds with a tweaked groin`,
        body: `${p.name} picked up a lower-body injury at the World Championship. The team expects him to miss ${injurySpell(games)}.`,
        playerId: p.id as string
      })
    }
  }

  const tournament: TournamentState = {
    year,
    teamA: teamAName,
    teamB: teamBName,
    medalResult,
    selectedPlayerIds,
    snubbedPlayerIds,
    returnEffects
  }

  return { tournament, newsSeeds }
}

/* ═══════════════════════════════════════════════════ small utilities */

function ordinal(n: number): string {
  if (n === 1) return '1st'
  if (n === 2) return '2nd'
  if (n === 3) return '3rd'
  return `${n}th`
}
