/**
 * The Voices — FEED-V2-1 (docs/THE-FEED-V2.md workstream 1).
 *
 * Players and GMs post on the feed, not just pundits. Every post is grounded
 * in a REAL event the career layer witnessed (a milestone crossed, a call-up,
 * a trade, a leak he read about himself, a meeting in your office) — the
 * living-world rule applied to social media. Scope is deliberately tight:
 * the user's club always has a voice; the rest of the league only through its
 * stars, so the timeline reads like a feed, not a firehose.
 *
 * Tone is real social media — emoji, snark, gratitude — scaled by personality
 * through the Content Engine: a cocky sniper, a quiet vet and a wide-eyed
 * rookie do not sound alike, and nothing repeats verbatim within a season.
 *
 * Pure + deterministic (seeded Rng), JSON-safe. The career layer queues
 * VoiceEvents at the site where things actually happen and publishes the
 * rendered posts on the next story tick.
 */
import type { Player } from '@domain'
import type { Rng } from '@engine/shared/rng'
import {
  markUsed,
  renderTemplate,
  selectVariant,
  type ContentCtx,
  type ContentUse,
  type ContentVariant,
} from '@engine/story/contentEngine'
import type { FeedAuthor, PostFacts, SalienceCandidate, SalienceCtx } from '@engine/story/salience'
import type { GmPersona } from '@engine/league/gmPersona'

/* ────────────────────────── events ────────────────────────── */

export type VoiceEventKind =
  | 'milestone'      // round career number crossed (500 goals, 1,000 points…)
  | 'hatTrick'       // three goals tonight
  | 'firstNhlGoal'   // the first one ever
  | 'goalieGoal'     // a goalie shot it into the empty net
  | 'callup'         // recalled to the NHL
  | 'traded'         // moved between clubs (either direction)
  | 'signed'         // put pen to paper with the user's club
  | 'clinch'         // the club mathematically clinched a playoff berth
  | 'injuryReturn'   // cleared to play after an absence
  | 'scratchGripe'   // healthy-scratched and constitutionally unable to stay quiet
  | 'shopSubtweet'   // the leak broke — he KNOWS his name was out there
  | 'meetingGood'    // a concern resolved well in the GM's office
  | 'gmTrade'        // a rival front office announces its acquisition

/** One real thing that happened, queued by the career layer where it happened.
 *  JSON-safe (persisted in the save until the next story tick publishes it). */
export interface VoiceEvent {
  kind: VoiceEventKind
  /** The man posting (or, for gmTrade, the player being welcomed). */
  playerId?: string
  /** For GM posts: the club whose front office speaks. */
  teamId?: string
  day: number
  year: number
  /** Kind-specific slot facts (numbers AND strings both render as slots). */
  numbers?: Record<string, number | string>
  /** Trade direction relative to the user's club (keys goodbye-post copy). */
  fromUser?: boolean
  toUser?: boolean
  /** Set true at the queue site when the user's org is involved — overrides
   *  the club/star scope check (a man traded AWAY from you still gets his
   *  goodbye post even though he now resolves to another club). */
  relevant?: boolean
}

/* ────────────────────────── authors ────────────────────────── */

export function playerAuthorId(playerId: string): string {
  return `p:${playerId}`
}

export function gmAuthorId(teamId: string): string {
  return `gm:${teamId}`
}

/** Social handle from a real name + jersey number: "Tobias Dahl" #91 →
 *  TDahl91. Multi-word surnames keep every part ("Van Dorp" → VanDorp). */
export function playerHandle(name: string, jerseyNumber?: number): string {
  const parts = name.split(/\s+/).filter(Boolean)
  const first = (parts[0] ?? '').replace(/[^a-zA-Z]/g, '')
  const last = parts.slice(1).join('').replace(/[^a-zA-Z]/g, '')
  const base = parts.length > 1 ? `${first[0] ?? ''}${last}` : first
  return `${base || 'Player'}${jerseyNumber !== undefined ? jerseyNumber : ''}`
}

export function playerAuthorFor(player: Player, teamAbbr?: string): FeedAuthor {
  return {
    id: playerAuthorId(player.id as string),
    name: player.name,
    handle: playerHandle(player.name, player.jerseyNumber),
    kind: 'player',
    outlet: teamAbbr ? `${player.position} · ${teamAbbr}` : player.position,
  }
}

export function clubAuthorId(teamId: string): string {
  return `club:${teamId}`
}

/** Official-account handle: the club's last word plus PR, the shape most real
 *  team accounts use — "Harborview Admirals" → AdmiralsPR. */
export function clubHandle(teamName: string, abbr: string): string {
  const last = (teamName.split(/\s+/).pop() ?? abbr).replace(/[^a-zA-Z]/g, '')
  return `${last || abbr}PR`
}

export function clubAuthorFor(team: { teamId: string; name: string; abbreviation: string; city?: string }): FeedAuthor {
  return {
    id: clubAuthorId(team.teamId),
    name: team.name,
    handle: clubHandle(team.name, team.abbreviation),
    kind: 'club',
    outlet: `Official · ${team.abbreviation}`,
    bio: `The official account of the ${team.name}. Transactions, highlights and the goal horn.`,
  }
}

export function gmAuthorFor(persona: GmPersona, team: { name: string; abbreviation: string }): FeedAuthor {
  const last = (persona.name.split(/\s+/).pop() ?? 'GM').replace(/[^a-zA-Z]/g, '')
  return {
    id: gmAuthorId(persona.teamId),
    name: persona.name,
    handle: `${last}${team.abbreviation}`,
    kind: 'gm',
    outlet: `${team.name} front office`,
  }
}

/* ────────────────────────── the pools (the product) ────────────────────────── */
/* Written to the NARRATIVE-ENGINE.md standard, in a register it never used
 * before: actual social media. Personality keys the register — the Content
 * Engine picks the most specific eligible line, the no-repeat ledger keeps a
 * season from echoing, and every pool carries unconditional fallbacks so no
 * personality ever goes silent. Slots: {name} {first} {last} {team} {abbr}
 * {city} plus per-event facts documented on each pool. */

/** Every ctx key the voice pools may condition on. The dead-content test
 *  guards this list — a condition on anything else can never fire. */
export const VOICE_CTX_KEYS = [
  'ambition', 'professionalism', 'loyalty', 'temperament', 'determination',
  'age', 'morale', 'star',
  // per-event facts:
  'n', 'goals', 'rust', 'years', 'fromUser', 'toUser',
  // gm persona axes (0–100; loyalty2 = the persona's loyalty axis) + stance:
  'aggression', 'patience', 'riskTolerance', 'analyticsLean', 'capDiscipline',
  'pickHoarding', 'loyalty2', 'stance', 'streak',
  // deadline facts (GM_DEADLINE_POOL):
  'hasNeed', 'chip',
] as const

/* ─────────────────────────── the player pools ───────────────────────────
 * A6 (playtest 2026-08-26): "a bit tooo corny", and emoji-heavy. The verdict
 * taken, and the three things actually causing it:
 *
 *  1. STACKED EMOJI. 🎩🎩🎩, 🚨🚨🚨, 😭🙏, 😤➡️😌. Nobody posts like that but
 *     a parody of a hockey player. Hard rule now: at most ONE emoji in a post,
 *     enforced by test, so a future line cannot quietly regress it.
 *  2. ONE EMOTIONAL PITCH. Half the library reached for the crescendo — Mom
 *     and Dad, kid-me, pinch-me. Kept where a nineteen-year-old earns it,
 *     re-pitched everywhere else.
 *  3. AGE DID NOT CARRY. The user's note: "a 19-year-old prospect and a
 *     35-year-old captain do not post alike." Only two pools keyed on age at
 *     all. Every player pool now carries a veteran register (30+): full
 *     sentences, no emoji, understatement — the way men who have done this for
 *     a decade actually write. Also enforced by test.
 *
 * The jokes stay. The cocky sniper is still cocky and the fiery winger still
 * subtweets. What changed is that the volume is no longer identical on every
 * post from every man in the league.
 */

/** Career milestone crossed. Slots: {n} (formatted number), {stat} ("career goals"…). */
const MILESTONE_POOL: ContentVariant[] = [
  { id: 'v.mile.cocky', conditions: { minAmbition: 14, maxProfessionalism: 10 },
    text: `{n} {stat}. and some of you said i was a reach on draft day 🤷‍♂️ keep counting.` },
  { id: 'v.mile.provet', conditions: { minProfessionalism: 14, minAge: 29 },
    text: `Humbled to reach {n} {stat} tonight. Every teammate, coach and trainer along the way owns a piece of that number. Back to work tomorrow.` },
  { id: 'v.mile.vet', conditions: { minAge: 30 },
    text: `{n} {stat}. You stop counting somewhere in your twenties, and then a number like that turns up and you realise how long you have been at this. Grateful to still be at it.` },
  { id: 'v.mile.rookie', conditions: { maxAge: 22 },
    text: `{n} {stat}?? actually surreal. thank you {city} — this one's for the boys 🙏` },
  { id: 'v.mile.loyal', conditions: { minLoyalty: 14 },
    text: `{n} {stat}, every one of them in this jersey. Proud to have done it here.` },
  { id: 'v.mile.fiery', conditions: { maxTemperament: 8 },
    text: `{n}. and i'm not done. not even close.` },
  { id: 'v.mile.grinder', conditions: { minDetermination: 15 },
    text: `{n} {stat}. Nobody handed me a single one of them. See you at the rink at 7.` },
  { id: 'v.mile.rare', conditions: { minN: 500 },
    text: `{n}. Rare air, they tell me. Mostly I am thankful for everyone who has been part of the ride.` },
  { id: 'v.mile.plain',
    text: `{n} {stat} tonight. Grateful. On to the next one.` },
  { id: 'v.mile.plain2',
    text: `Special night. {n} {stat} for the {team}. Thanks for all the messages, everyone.` },
]

/** Three goals tonight. Slots: {goals}. */
const HATTRICK_POOL: ContentVariant[] = [
  { id: 'v.hat.cocky', conditions: { minAmbition: 14, maxProfessionalism: 10 },
    text: `hat trick tonight. shooters shoot 🎩` },
  { id: 'v.hat.cocky2', conditions: { minAmbition: 14, maxTemperament: 9 },
    text: `three for me. their goalie is still looking for the first one. jk. (not really)` },
  { id: 'v.hat.rookie', conditions: { maxAge: 22 },
    text: `A hat trick in this league. Still not totally sure that happened.` },
  { id: 'v.hat.vet', conditions: { minAge: 30 },
    text: `Three tonight. They do not come around often at my age, so I will enjoy this one for about an hour and then we fly.` },
  { id: 'v.hat.pro', conditions: { minProfessionalism: 14 },
    text: `Fun night. Pucks went in. The two points are what actually matters.` },
  { id: 'v.hat.loyal', conditions: { minLoyalty: 14 },
    text: `hat trick at home. {city} you were loud tonight. keeping one of the hats.` },
  { id: 'v.hat.fiery', conditions: { maxTemperament: 8 },
    text: `nice to shut a few people up for a night` },
  { id: 'v.hat.grinder', conditions: { minDetermination: 15 },
    text: `Three goals, but the boys did the work tonight. My job is just to finish it.` },
  { id: 'v.hat.plain',
    text: `Nights like this are why you play the game 🎩 thank you {city}` },
  { id: 'v.hat.plain2',
    text: `Three of them. I genuinely do not know what to say. Thanks {city}.` },
]

/** The first NHL goal ever. */
const GOALIE_GOAL_POOL: ContentVariant[] = [
  { id: 'v.ggoal.kid', conditions: { maxAge: 23 }, text: `i have a goal in this league. as a goalie. i'm never going to shut up about this` },
  { id: 'v.ggoal.vet', conditions: { minAge: 33 }, text: `Waited a long time for that one. The body feels a little younger tonight.` },
  { id: 'v.ggoal.cocky', conditions: { minAmbition: 15 }, text: `I'd like to talk to somebody about some power-play time` },
  { id: 'v.ggoal.fiery', conditions: { maxTemperament: 8 }, text: `leave the net empty and i'm shooting. every time.` },
  { id: 'v.ggoal.pro', conditions: { minProfessionalism: 15 }, text: `We got the win first. That's the job. But yes, I'm keeping the puck.` },
  { id: 'v.ggoal.plain', text: `I scored a goal. I play goalie. Good night.` },
  { id: 'v.ggoal.plain2', text: `You see an empty net at the other end and you think, why not. Well. It went in.` },
  { id: 'v.ggoal.plain3', text: `To the forwards on my team: it's not that hard, boys` },
  { id: 'v.ggoal.plain4', text: `Yes I'm keeping the puck. No you can't hold it.` },
]

const FIRST_GOAL_POOL: ContentVariant[] = [
  { id: 'v.first.rookiecocky', conditions: { maxAge: 22, minAmbition: 14 },
    text: `FIRST BIG-LEAGUE GOAL. been dreaming about that exact shot since i was 6. puck's going in my bag` },
  { id: 'v.first.rookie', conditions: { maxAge: 22 },
    text: `First big-league goal. Can't put it into words. Mom, Dad — that one was for you ❤️` },
  { id: 'v.first.late', conditions: { minAge: 25 },
    text: `Took me longer than most. Don't care. That puck goes on my shelf tonight — first goal in the league. Never stopped believing.` },
  { id: 'v.first.vet', conditions: { minAge: 30 },
    text: `First big-league goal, at thirty. I had more or less made my peace with the idea that it might never come. Turns out you should not make peace with anything.` },
  { id: 'v.first.grinder', conditions: { minDetermination: 15 },
    text: `First goal in the league tonight. To every coach who stayed on the ice with me after practice — that was yours too. Thank you.` },
  { id: 'v.first.fiery', conditions: { maxTemperament: 8 },
    text: `first of many. hopefully.` },
  { id: 'v.first.loyal', conditions: { minLoyalty: 14 },
    text: `First career goal, and it came in a {team} sweater. Exactly how I pictured it.` },
  { id: 'v.first.humble', conditions: { minProfessionalism: 14 },
    text: `First big-league goal. A thousand people helped me get to that moment and I'm thinking about every one of them tonight.` },
  { id: 'v.first.plain',
    text: `That first one 🥹 the puck is already wrapped in tape with the date on it` },
  { id: 'v.first.plain2',
    text: `First one in the league. They say the first is the hardest — here's to many more.` },
]

/** Recalled to the NHL. Slots: {ahl} (farm club abbr). */
const CALLUP_POOL: ContentVariant[] = [
  { id: 'v.call.rookie', conditions: { maxAge: 22 },
    text: `got the call. i'm going up. thank you to everybody on the farm` },
  { id: 'v.call.cocky', conditions: { minAmbition: 14, maxProfessionalism: 10 },
    text: `about time. see you in the bigs 😏` },
  { id: 'v.call.vet', conditions: { minAge: 30 },
    text: `Recalled. I have taken this bus ride in both directions more times than I can count, and it's a lot more fun going this way. Thank you to the boys on the farm.` },
  { id: 'v.call.pro', conditions: { minProfessionalism: 14 },
    text: `Grateful for the opportunity. Thank you to everyone who helped me on the farm. Now I have to stay up here.` },
  { id: 'v.call.grinder', conditions: { minDetermination: 15 },
    text: `Got the call this morning. 6am workouts don't miss. Let's go.` },
  { id: 'v.call.loyal', conditions: { minLoyalty: 14 },
    text: `Dream come true getting the call from the {team}. Thank you to everyone who got me here.` },
  { id: 'v.call.fiery', conditions: { maxTemperament: 8 },
    text: `they finally made the call. been ready.` },
  { id: 'v.call.plain',
    text: `called up 🙌 huge thanks to the boys on the farm, wouldn't be here without you` },
  { id: 'v.call.plain2',
    text: `Phone rang. Bags packed. See you tonight {city}.` },
]

/** Traded. Slots: {fromCity} {fromAbbr} {toCity} {toAbbr}. Condition
 *  fromUser marks a man leaving the user's club (the goodbye that stings). */
const TRADED_POOL: ContentVariant[] = [
  { id: 'v.trade.loyal.fromuser', conditions: { minLoyalty: 14, fromUser: true },
    text: `Didn't think this day would ever come. {fromCity} — you were home. The fans, the staff, my teammates: thank you for everything. I'll never forget it ❤️` },
  { id: 'v.trade.cocky', conditions: { minAmbition: 14, maxProfessionalism: 10 },
    text: `new chapter. {toCity}, you're getting the best version of me. some people are gonna remember what they gave up.` },
  { id: 'v.trade.pro', conditions: { minProfessionalism: 14 },
    text: `Thankful for my time in {fromCity} — they treated me and my family well from day one. See you soon, {toCity}.` },
  { id: 'v.trade.fiery', conditions: { maxTemperament: 8 },
    text: `all i'll say is some people are gonna regret this one. {toCity}, let's work.` },
  { id: 'v.trade.rookie', conditions: { maxAge: 23 },
    text: `Wild day. Thank you {fromCity} for giving me my chance. {toCity} — can't wait to get started 🙏` },
  { id: 'v.trade.vet', conditions: { minAge: 30 },
    text: `Been in this league long enough to know the business. Leaving {fromCity} still stings. Proud of what we built there. {toCity} — let's win.` },
  { id: 'v.trade.vet2', conditions: { minAge: 33 },
    text: `My fourth address in this league. You learn to pack quickly, and to say the important things before you go. {fromCity}, thank you. Genuinely.` },
  { id: 'v.trade.plain',
    text: `Trades are part of the game. Doesn't make them easy. Thank you {fromCity}. Hello {toCity}.` },
  { id: 'v.trade.plain2',
    text: `Emotional day. That's all I've got right now. Thank you, {fromCity}.` },
]

/** Signed with the user's club. Slots: {years}. */
const SIGNED_POOL: ContentVariant[] = [
  { id: 'v.sign.cocky', conditions: { minAmbition: 14, maxProfessionalism: 10 },
    text: `{years} more years. locked in. now we go get what we came for.` },
  { id: 'v.sign.loyal', conditions: { minLoyalty: 14 },
    text: `{city} is home. {years} more years in this sweater — wouldn't want it any other way ❤️` },
  { id: 'v.sign.pro', conditions: { minProfessionalism: 14 },
    text: `Proud to sign with the {team}. Great group, great city. Let's get to work.` },
  { id: 'v.sign.rookie', conditions: { maxAge: 22 },
    text: `Signed my deal today. Kid me wouldn't believe it. Time to earn it.` },
  { id: 'v.sign.vet', conditions: { minAge: 30 },
    text: `Signed for {years}. At this stage you sign where you are wanted and where you can still be useful. Both happen to be true here.` },
  { id: 'v.sign.fiery', conditions: { maxTemperament: 8 },
    text: `deal's done. everyone who said i wasn't worth it — keep watching 😤` },
  { id: 'v.sign.grinder', conditions: { minDetermination: 15 },
    text: `Signed. The contract doesn't score goals — the work does. See you at camp.` },
  { id: 'v.sign.plain',
    text: `Official ✍️ Excited for what comes next with the {team}` },
  { id: 'v.sign.plain2',
    text: `New deal, same hunger. Thank you {city} for wanting me here.` },
]

/** The club clinched a playoff berth. */
const CLINCH_POOL: ContentVariant[] = [
  { id: 'v.clinch.cocky', conditions: { minAmbition: 14, maxProfessionalism: 10 },
    text: `PLAYOFFS. and we're not going just to be there 👀` },
  { id: 'v.clinch.rookie', conditions: { maxAge: 22 },
    text: `my first big-league playoffs. this group is special, i'm telling you` },
  { id: 'v.clinch.vet', conditions: { minAge: 32 },
    text: `You do not get many of these. I have had seasons where March was for booking flights home. Not this one.` },
  { id: 'v.clinch.loyal', conditions: { minLoyalty: 14 },
    text: `This city deserves playoff hockey. {city}, we did this together. Now let's make some noise.` },
  { id: 'v.clinch.pro', conditions: { minProfessionalism: 14 },
    text: `Clinched. Nobody in that room is satisfied — the goal was never just getting in.` },
  { id: 'v.clinch.fiery', conditions: { maxTemperament: 8 },
    text: `we're in. nobody wants to see us in a seven-game series.` },
  { id: 'v.clinch.grinder', conditions: { minDetermination: 15 },
    text: `Every shift since October was for this. And the work is just starting.` },
  { id: 'v.clinch.plain',
    text: `Playoff hockey in {city} 🙌 let's make that building LOUD` },
  { id: 'v.clinch.plain2',
    text: `Clinched. The regular season means nothing now. 16 wins.` },
]

/** Cleared after an injury. Slots: {rust} (games of ring rust, may be 0). */
const RETURN_POOL: ContentVariant[] = [
  { id: 'v.ret.fiery', conditions: { maxTemperament: 8 },
    text: `finally. tired of watching from the press box.` },
  { id: 'v.ret.grinder', conditions: { minDetermination: 15 },
    text: `Cleared. Rehab was the hardest thing I've done in this game. Grateful to the medical staff — see you tonight.` },
  { id: 'v.ret.rookie', conditions: { maxAge: 22 },
    text: `BACK. missed the boys 🥹` },
  { id: 'v.ret.vet', conditions: { minAge: 31 },
    text: `Cleared to play. The body takes longer to answer the phone than it used to. It answered.` },
  { id: 'v.ret.pro', conditions: { minProfessionalism: 14 },
    text: `Good to be back with the group. Thank you to the training staff for getting me right — they don't get enough credit.` },
  { id: 'v.ret.loyal', conditions: { minLoyalty: 14 },
    text: `Missed this city, missed this jersey. Back tonight.` },
  { id: 'v.ret.cocky', conditions: { minAmbition: 14, maxProfessionalism: 10 },
    text: `they survived without me. barely 😏 i'm back.` },
  { id: 'v.ret.plain',
    text: `Back in the lineup tonight. Thank you for every message during the rehab — they mattered.` },
  { id: 'v.ret.plain2',
    text: `Injuries test you in ways the game never does. Back now. That's all that matters.` },
]

/** Healthy-scratched — the vague-post. Only queued for men constitutionally
 *  unable to let it go (fiery temperament or thin loyalty); the pros eat it. */
const SCRATCH_POOL: ContentVariant[] = [
  { id: 'v.scr.fiery', conditions: { maxTemperament: 7 },
    text: `interesting decisions around here lately. that's all i'll say 🤐` },
  { id: 'v.scr.fiery2', conditions: { maxTemperament: 9 },
    text: `guess showing up every night doesn't count for much anymore.` },
  { id: 'v.scr.disloyal', conditions: { maxLoyalty: 8 },
    text: `funny how fast things change around here. taking notes.` },
  { id: 'v.scr.vet', conditions: { minAge: 31 },
    text: `A decade in this league and you still learn something new about it every week. Learned something tonight.` },
  { id: 'v.scr.ambitious', conditions: { minAmbition: 13 },
    text: `i know exactly what i bring. some people apparently don't 🤷` },
  { id: 'v.scr.plain',
    text: `Healthy. Feeling great. Great seats tonight though.` },
  { id: 'v.scr.popcorn',
    text: `press box popcorn is elite at least 🍿` },
  { id: 'v.scr.learn',
    text: `you learn a lot about a place when things get hard. learning a lot lately.` },
  { id: 'v.scr.motivation',
    text: `motivation comes in strange forms. thanks for this one.` },
]

/** The shop leaked — he KNOWS his name was out there. The subtweet. */
const SHOPPED_POOL: ContentVariant[] = [
  { id: 'v.shop.fiery', conditions: { maxTemperament: 8 },
    text: `heard my name's out there. cool. remember this post in April.` },
  { id: 'v.shop.pro', conditions: { minProfessionalism: 14 },
    text: `Not going to comment on rumors. My job is to play hockey. That's exactly what I'll keep doing.` },
  { id: 'v.shop.vet', conditions: { minAge: 31 },
    text: `I have been on the wrong end of one of those phone calls before. You play the next one either way.` },
  { id: 'v.shop.loyal', conditions: { minLoyalty: 14 },
    text: `gave everything to this place. everything. and my name's in trade talks. hockey's a business, right? …right.` },
  { id: 'v.shop.cocky', conditions: { minAmbition: 14, maxProfessionalism: 10 },
    text: `they'd miss me a lot more than i'd miss the drama 🤷‍♂️` },
  { id: 'v.shop.plain',
    text: `you find out who's loyal when your name starts floating around. noted.` },
  { id: 'v.shop.week',
    text: `funny week to be reading the news 🙃` },
  { id: 'v.shop.trust',
    text: `trust is earned in drops and lost in buckets.` },
  { id: 'v.shop.nocaption',
    text: `no caption needed. the people who know, know.` },
]

/** A concern resolved well in the GM's office — the grateful post. */
const MEETING_POOL: ContentVariant[] = [
  { id: 'v.meet.loyal', conditions: { minLoyalty: 14 },
    text: `appreciate the management here more than people know. we talked, we're good.` },
  { id: 'v.meet.pro', conditions: { minProfessionalism: 14 },
    text: `Had a good sit-down with the front office today. Clarity matters in this league. We're aligned on what comes next.` },
  { id: 'v.meet.rookie', conditions: { maxAge: 22 },
    text: `big thanks to the GM for making time for me today 🙏` },
  { id: 'v.meet.fiery', conditions: { maxTemperament: 8 },
    text: `said what i needed to say. he listened. respect 🤝` },
  { id: 'v.meet.vet', conditions: { minAge: 31 },
    text: `Sat down with the GM this morning. I have had that conversation in four buildings now and it is the first time I walked out knowing exactly where I stand.` },
  { id: 'v.meet.grinder', conditions: { minDetermination: 15 },
    text: `Talked with the GM. Now it's on me to hold up my end. Fine by me — that's the fun part.` },
  { id: 'v.meet.ambitious', conditions: { minAmbition: 13 },
    text: `good honest conversation upstairs today. i know where i stand and where this is going. that's all i ever asked for.` },
  { id: 'v.meet.plain',
    text: `air's cleared. love this group. onward.` },
  { id: 'v.meet.plain2',
    text: `communication > everything. good meeting today. back to work.` },
]

/** A rival front office announces its acquisition. Slots: {playerName} {team}
 *  {city}. Conditions ride the LW2 persona axes (0–100). */
const GM_TRADE_POOL: ContentVariant[] = [
  { id: 'v.gmtr.aggr', conditions: { minAggression: 60 },
    text: `We didn't acquire {playerName} to stand still. This move makes us better today — and today is what we care about.` },
  { id: 'v.gmtr.patient', conditions: { minPatience: 60 },
    text: `{playerName} fits how we want to play for years, not weeks. Thrilled to welcome him to {city}.` },
  { id: 'v.gmtr.model', conditions: { minAnalyticsLean: 65 },
    text: `We liked {playerName}'s numbers, and our scouts liked him too. That made it an easy one.` },
  { id: 'v.gmtr.cap', conditions: { minCapDiscipline: 65 },
    text: `{playerName} is a good player on a contract that works for us. That matters in this league.` },
  { id: 'v.gmtr.swing', conditions: { minRiskTolerance: 65 },
    text: `It cost us, and we think he's worth it. Welcome to {city}, {playerName}.` },
  { id: 'v.gmtr.calm', conditions: { maxAggression: 40 },
    text: `We waited for a deal we liked, and this is it. Welcome to {city}, {playerName}.` },
  { id: 'v.gmtr.plain',
    text: `Official: {playerName} joins the {team}. A player we've admired for a long time — proud to get this one done.` },
  { id: 'v.gmtr.plain2',
    text: `Trade complete. {playerName} is one of ours now. We like our group a lot today.` },
]

/** Vote of confidence mid-skid. Slots: {streak} {team} {city}. */
export const GM_CONFIDENCE_POOL: ContentVariant[] = [
  { id: 'v.gmconf.patient', conditions: { minPatience: 60 },
    text: `We've lost {streak} in a row and I'm not changing the plan over it. I put this group together to be judged on a season.` },
  { id: 'v.gmconf.aggr', conditions: { minAggression: 60 },
    text: `{streak} straight losses isn't good enough, and the players have heard that from me. I still believe they get us out of it.` },
  { id: 'v.gmconf.loyal', conditions: { minLoyalty2: 60 },
    text: `I built this roster and I stand by it. {streak} losses don't change what I know about these players.` },
  { id: 'v.gmconf.model', conditions: { minAnalyticsLean: 65 },
    text: `I look at how we play as well as the score, and I don't see a team that should lose {streak} in a row. We stay with this group.` },
  { id: 'v.gmconf.steady', conditions: { maxRiskTolerance: 40 },
    text: `I won't make a trade just to look busy. {streak} losses in a row gets fixed in practice, not on the phone.` },
  { id: 'v.gmconf.chapters', conditions: { minPatience: 75 },
    text: `Ask me about this team at the end of the season. {streak} bad games don't tell you what it is.` },
  { id: 'v.gmconf.plain',
    text: `The coach and the players have my support. We've lost {streak} straight, and I expect us to fix it with the people we have.` },
  { id: 'v.gmconf.plain2',
    text: `There's no shake-up coming. Losing {streak} in a row hurts, and this is still the group I want.` },
]

/** Deadline posturing (WORK-QUEUE O): a GM says something only his club could
 *  say: where it sits, its cap room, the hole it is filling, the man it would
 *  move. Slots: {standing} ("six points clear of the playoff line"), {room}
 *  ("$4.2 million"), {need} ("a top-four defenceman"), {out} ("nine points out
 *  of a playoff spot"), {gamesLeft}, {chip} (the club's best man on the block).
 *  Conditions: stance buy | sell; hasNeed; chip expiring | term. Every slot a
 *  line uses must be filled or the line is not eligible (the caller checks). */
export const GM_DEADLINE_POOL: ContentVariant[] = [
  { id: 'v.gmdl.buy.need.a', conditions: { stance: 'buy', hasNeed: true },
    text: `We're {standing}, and we need {need}. That's no secret in this league. The question is price.` },
  { id: 'v.gmdl.buy.need.b', conditions: { stance: 'buy', hasNeed: true },
    text: `The list is short: {need}. We have {room} in cap space to get it done.` },
  { id: 'v.gmdl.buy.need.c', conditions: { stance: 'buy', hasNeed: true },
    text: `This group is {standing}, but it needs {need} for April. We'll pay a fair price for one.` },
  { id: 'v.gmdl.buy.a', conditions: { stance: 'buy' },
    text: `We're {standing} with {room} under the cap. We'll use some of that room if the right player is there.` },
  { id: 'v.gmdl.buy.b', conditions: { stance: 'buy' },
    text: `{room} in cap space and we're {standing}. I'd be letting this room down if I sat on my hands.` },
  { id: 'v.gmdl.buy.c', conditions: { stance: 'buy' },
    text: `We're {standing}. We'll look at anything that makes us better for a run, but I won't trade our future for a rental.` },
  { id: 'v.gmdl.sell.exp.a', conditions: { stance: 'sell', chip: 'expiring' },
    text: `We're {out}. {chip} is in the last year of his deal. You can connect the dots.` },
  { id: 'v.gmdl.sell.exp.b', conditions: { stance: 'sell', chip: 'expiring' },
    text: `{chip} has been a good player for us. He's also a pending free agent on a team that's {out}. We'll listen.` },
  { id: 'v.gmdl.sell.exp.c', conditions: { stance: 'sell', chip: 'expiring' },
    text: `With his contract up in July and us {out}, I'll take the calls on {chip}.` },
  { id: 'v.gmdl.sell.term.a', conditions: { stance: 'sell', chip: 'term' },
    text: `We're {out}. {chip} has term left, so we don't have to move him. We'll move him for the right return.` },
  { id: 'v.gmdl.sell.term.b', conditions: { stance: 'sell', chip: 'term' },
    text: `{chip} isn't a rental, and his price says so. We're {out}, so I'll listen.` },
  { id: 'v.gmdl.sell.term.c', conditions: { stance: 'sell', chip: 'term' },
    text: `Nobody gets {chip} cheap because we're {out}. He's under contract, and we're happy to keep him.` },
  { id: 'v.gmdl.sell.a', conditions: { stance: 'sell' },
    text: `We're {out} with {gamesLeft} games left. I'm not going to pretend otherwise. Ask about anybody.` },
  { id: 'v.gmdl.sell.b', conditions: { stance: 'sell' },
    text: `{gamesLeft} games to play and we're {out}. We'll listen on our veterans. That's the job right now.` },
  { id: 'v.gmdl.sell.c', conditions: { stance: 'sell' },
    text: `We're {out}. If you want our veterans, bring picks or young players.` },
]

/** What a front office can say at the deadline, read off its club (career builds
 *  it). Null: the club is neither a clear buyer nor a clear seller. */
export interface GmDeadlineFacts {
  stance: 'buy' | 'sell'
  standing?: string
  out?: string
  room: string
  gamesLeft: number
  need?: string
  chip?: string
  chipWhy?: 'expiring' | 'term'
}

/* ────────────────────────── the club accounts (F5) ────────────────────────── */
/* A timeline of only players and pundits is missing the loudest account in
 * hockey: the club itself. Official accounts speak in a register nothing else
 * on the feed uses — all-caps transactions, hashtags, the graphics-department
 * voice — so their presence is what makes the stream read like social media
 * rather than a column. One pool per event kind a club would actually post. */

/** Slots for every club pool: {name} {first} {last} {team} {abbr} {city}
 *  plus the event's own facts ({n} {stat} {goals} {years} {ahl}…). */
const CLUB_SIGNED_POOL: ContentVariant[] = [
  { id: 'c.sign.star', conditions: { star: true },
    text: `HE'S OURS. ✍️ {name} has signed a {years}-year contract with the {team}. #{abbr}` },
  { id: 'c.sign.term', conditions: { minYears: 5 },
    text: `LONG TERM. {name} has signed a {years}-year deal to stay in {city}. Welcome home. #{abbr}` },
  { id: 'c.sign.plain',
    text: `OFFICIAL ✍️ The {team} have signed {name} to a {years}-year contract. #{abbr}` },
  { id: 'c.sign.plain2',
    text: `Roster move: {name} has agreed to terms with the {team}. Full release at {abbr}.com. #{abbr}` },
  { id: 'c.sign.plain3',
    text: `Pen, meet paper. 🖊️ {name} is a {team} player for the next {years}. #{abbr}` },
  { id: 'c.sign.plain4',
    text: `We are pleased to announce that {name} has signed a {years}-year contract. Welcome to {city}, {first}. #{abbr}` },
]

const CLUB_CALLUP_POOL: ContentVariant[] = [
  { id: 'c.call.young', conditions: { maxAge: 22 },
    text: `📞 CALLED UP. {name} is headed to the big club. Enjoy every second of it, kid. #{abbr}` },
  { id: 'c.call.plain',
    text: `ROSTER MOVE 📋 The {team} have recalled {name} from {ahl}. #{abbr}` },
  { id: 'c.call.plain2',
    text: `{last}'s getting the call — {name} recalled from {ahl} ahead of tonight. #{abbr}` },
  { id: 'c.call.plain3',
    text: `Transaction: {name} has been recalled from {ahl} on an emergency basis. #{abbr}` },
  { id: 'c.call.plain4',
    text: `Pack a bag, {first}. ✈️ {name} joins the {team} from {ahl}. #{abbr}` },
]

const CLUB_TRADED_POOL: ContentVariant[] = [
  { id: 'c.trade.star', conditions: { star: true },
    text: `WELCOME TO {city}, {first}. 🤝 The {team} have acquired {name}. #{abbr}` },
  { id: 'c.trade.plain',
    text: `TRADE 🔁 The {team} have acquired {name}. Welcome to {city}. #{abbr}` },
  { id: 'c.trade.plain2',
    text: `New sweater, {first}. {name} joins the {team}. #{abbr}` },
  { id: 'c.trade.plain3',
    text: `TRANSACTION: The {team} have acquired {name}. Terms of the deal are available at {abbr}.com. #{abbr}` },
  { id: 'c.trade.plain4',
    text: `Say hello to {first}. 👋 {name} is a {team} player. #{abbr}` },
]

const CLUB_MILESTONE_POOL: ContentVariant[] = [
  { id: 'c.mile.plain',
    text: `{n} {stat}. 🏒 Take a bow, {name}. #{abbr}` },
  { id: 'c.mile.plain2',
    text: `MILESTONE 🎉 {name} reaches {n} {stat} tonight. What a career. #{abbr}` },
  { id: 'c.mile.plain3',
    text: `{n}.

Congratulations, {first}. 👏 #{abbr}` },
  { id: 'c.mile.plain4',
    text: `{n} {stat} for {name}, and he got there in our sweater. 👏 #{abbr}` },
]

const CLUB_HATTRICK_POOL: ContentVariant[] = [
  { id: 'c.hat.plain',
    text: `HAT TRICK 🎩 {name}. Three goals. Get the hats off the ice. #{abbr}` },
  { id: 'c.hat.plain2',
    text: `{last}. {last}. {last}. 🎩 A {goals}-goal night for {name}. #{abbr}` },
  { id: 'c.hat.plain3',
    text: `Somebody get {first} the puck. 🎩 {goals} goals for {name} tonight. #{abbr}` },
  { id: 'c.hat.plain4',
    text: `Three. For. {last}. 🎩 #{abbr}` },
]

const CLUB_FIRST_GOAL_POOL: ContentVariant[] = [
  { id: 'c.first.plain',
    text: `FIRST CAREER GOAL 🚨 {name}. He'll never forget this one — and neither will {city}. #{abbr}` },
  { id: 'c.first.plain2',
    text: `Get that puck 🥅 {name} scores his first career goal. Congratulations, {first}. #{abbr}` },
  { id: 'c.first.plain3',
    text: `The first of many. 🚨 {name}, first career goal, in a {abbr} sweater. #{abbr}` },
  { id: 'c.first.plain4',
    text: `{first}'s first. 🥹 That puck is going home with him. #{abbr}` },
]

const CLUB_GOALIE_GOAL_POOL: ContentVariant[] = [
  { id: 'c.ggoal.plain', text: `GOALIE GOAL 🚨🚨🚨 {name}, from his own end, into the empty net. #{abbr}` },
  { id: 'c.ggoal.plain2', text: `{name} makes the saves. {name} scores the goals. 🥅 #{abbr}` },
  { id: 'c.ggoal.plain4', text: `Your goal scorer: {name}. Your goalie: also {name}. 🚨 #{abbr}` },
  { id: 'c.ggoal.plain3', text: `Tonight's goal scorers for {team} include the goalie. 🚨 {name}, ladies and gentlemen. #{abbr}` },
]

const CLUB_CLINCH_POOL: ContentVariant[] = [
  { id: 'c.clinch.plain',
    text: `WE'RE IN. 🎟️ The {team} have clinched a playoff berth. Thank you, {city}. #{abbr}` },
  { id: 'c.clinch.plain2',
    text: `PLAYOFF BOUND 🏆 Punch the ticket, {city}. #{abbr}` },
  { id: 'c.clinch.plain3',
    text: `CLINCHED. The {team} are going to the postseason. See you in April, {city}. #{abbr}` },
  { id: 'c.clinch.plain4',
    text: `That's a playoff berth. 🎟️ The work starts now. #{abbr}` },
]

/** Which events the official account posts about — and in what voice. Kinds
 *  absent here stay the player's own business (a healthy scratch griping is
 *  not something the club's graphics department is going to post). */
const CLUB_POOLS: Partial<Record<VoiceEventKind, ContentVariant[]>> = {
  signed: CLUB_SIGNED_POOL,
  callup: CLUB_CALLUP_POOL,
  traded: CLUB_TRADED_POOL,
  milestone: CLUB_MILESTONE_POOL,
  hatTrick: CLUB_HATTRICK_POOL,
  firstNhlGoal: CLUB_FIRST_GOAL_POOL,
  goalieGoal: CLUB_GOALIE_GOAL_POOL,
  clinch: CLUB_CLINCH_POOL,
  // NOT injuryReturn: measured on a live timeline the club account posted
  // "activated from injured reserve" three times in a week, which is exactly
  // the template seam this register exists to avoid. A man's return is his
  // own post; roster minutiae belong in the transactions log.
}

/** Every club pool, for the dead-content integrity test. */
export const CLUB_POOL_LIST: ContentVariant[][] = Object.values(CLUB_POOLS)

/** Max official-club posts per story tick. Clubs post more than people do —
 *  that is what an official account is — but the timeline is still a feed. */
export const CLUB_DAILY_CAP = 2

export const VOICE_POOLS: Record<VoiceEventKind, ContentVariant[]> = {
  milestone: MILESTONE_POOL,
  hatTrick: HATTRICK_POOL,
  firstNhlGoal: FIRST_GOAL_POOL,
  goalieGoal: GOALIE_GOAL_POOL,
  callup: CALLUP_POOL,
  traded: TRADED_POOL,
  signed: SIGNED_POOL,
  clinch: CLINCH_POOL,
  injuryReturn: RETURN_POOL,
  scratchGripe: SCRATCH_POOL,
  shopSubtweet: SHOPPED_POOL,
  meetingGood: MEETING_POOL,
  gmTrade: GM_TRADE_POOL,
}

/* ────────────────────────── building posts ────────────────────────── */

/** How the career layer describes the man behind a playerId. */
export interface VoiceSubject {
  player: Player
  teamId: string
  teamName: string
  abbr: string
  city: string
  isUserClub: boolean
  /** League-star scope: ratedOverall >= 82 (or a league leader). */
  isStar: boolean
}

export interface VoiceGmSubject {
  persona: GmPersona
  teamId: string
  teamName: string
  abbr: string
  city: string
}

export interface VoicePost {
  authorId: string
  handle: string
  channel: 'feed'
  text: string
  facts: PostFacts
  playerId?: string
  teamId?: string
  /** 0–100; drives ordering, the daily cap cut and engagement volume. */
  score: number
}

/**
 * The no-repeat ledger is keyed PER MAN (`<playerId>::<variantId>`), not per
 * pool: a shared pool of nine lines exhausts across a 700-player league in
 * weeks, and once it recycles two different players start saying the exact
 * same sentence — the template seam the whole Content Engine exists to hide.
 * Per-man keys give every player his own fresh pool. The view below lets
 * selectVariant (which matches on bare variant ids) read the namespaced
 * ledger without knowing about the namespace.
 */
function ledgerViewFor(ledger: ContentUse[], owner: string): ContentUse[] {
  const prefix = `${owner}::`
  const out: ContentUse[] = []
  for (const u of ledger) {
    if (u.variantId.startsWith(prefix)) {
      out.push({ variantId: u.variantId.slice(prefix.length), year: u.year, day: u.day })
    }
  }
  return out
}

/** Base newsworthiness per event kind (before the star bump). */
const KIND_SCORE: Record<VoiceEventKind, number> = {
  milestone: 62, hatTrick: 60, firstNhlGoal: 66, goalieGoal: 90, callup: 56, traded: 68,
  signed: 58, clinch: 72, injuryReturn: 52, scratchGripe: 57, shopSubtweet: 64,
  meetingGood: 48, gmTrade: 55,
}

/** Max voice posts published per story tick — the feed stays a feed. */
export const VOICE_DAILY_CAP = 4

function personalityCtx(p: Player): ContentCtx {
  return {
    ambition: p.personality.ambition,
    professionalism: p.personality.professionalism,
    loyalty: p.personality.loyalty,
    temperament: p.personality.temperament,
    determination: p.personality.determination,
    age: p.age,
    morale: p.morale,
  }
}

/**
 * Turn the day's queued VoiceEvents into rendered posts. Scope filter lives
 * here: the user's club always speaks; the rest of the league only through
 * its stars (unless the queue site marked the event user-relevant). Copy is
 * served through the Content Engine — most specific personality match wins,
 * and the shared no-repeat ledger keeps a season from echoing.
 */
export function buildVoicePosts(args: {
  events: VoiceEvent[]
  resolve: (playerId: string) => VoiceSubject | null
  resolveGm: (teamId: string) => VoiceGmSubject | null
  rng: Rng
  ledger: ContentUse[]
  year: number
  day: number
  maxPosts?: number
}): VoicePost[] {
  const { events, resolve, resolveGm, rng, ledger, year, day } = args
  const cap = args.maxPosts ?? VOICE_DAILY_CAP
  const out: VoicePost[] = []

  for (const ev of events) {
    if (ev.kind === 'gmTrade') {
      const gm = ev.teamId ? resolveGm(ev.teamId) : null
      if (!gm) continue
      const acquired = ev.playerId ? resolve(ev.playerId) : null
      const p = gm.persona
      const ctx: ContentCtx = {
        aggression: Math.round(p.aggression * 100),
        patience: Math.round(p.patience * 100),
        riskTolerance: Math.round(p.riskTolerance * 100),
        analyticsLean: Math.round(p.analyticsLean * 100),
        capDiscipline: Math.round(p.capDiscipline * 100),
        pickHoarding: Math.round(p.pickHoarding * 100),
        loyalty2: Math.round(p.loyalty * 100),
      }
      const v = selectVariant({ pool: GM_TRADE_POOL, ctx, rng, ledger: ledgerViewFor(ledger, gm.teamId), year })
      if (!v) continue
      markUsed(ledger, `${gm.teamId}::${v.id}`, year, day)
      const slots: Record<string, string> = {
        playerName: acquired?.player.name ?? String(ev.numbers?.playerName ?? 'our new addition'),
        team: gm.teamName, city: gm.city, abbr: gm.abbr, gmName: p.name,
      }
      out.push({
        authorId: gmAuthorId(gm.teamId),
        handle: gmAuthorFor(p, { name: gm.teamName, abbreviation: gm.abbr }).handle,
        channel: 'feed',
        text: renderTemplate(v.text, slots),
        facts: {
          kind: `voice.gmTrade`,
          teamIds: [gm.teamId],
          ...(ev.playerId !== undefined ? { playerIds: [ev.playerId] } : {}),
          numbers: { ...(ev.numbers ?? {}), day: ev.day },
        },
        teamId: gm.teamId,
        ...(ev.playerId !== undefined ? { playerId: ev.playerId } : {}),
        score: KIND_SCORE.gmTrade + (ev.relevant ? 10 : 0),
      })
      continue
    }

    if (!ev.playerId) continue
    const subject = resolve(ev.playerId)
    if (!subject) continue
    // The locked scope rule: your club always, the rest only its stars —
    // unless the queue site vouched for relevance (your traded-away player).
    if (!subject.isUserClub && !subject.isStar && !ev.relevant) continue

    const pool = VOICE_POOLS[ev.kind]
    const ctx: ContentCtx = {
      ...personalityCtx(subject.player),
      star: subject.isStar,
      ...(ev.fromUser !== undefined ? { fromUser: ev.fromUser } : {}),
      ...(ev.toUser !== undefined ? { toUser: ev.toUser } : {}),
      ...(ev.numbers ?? {}),
    }
    const v = selectVariant({ pool, ctx, rng, ledger: ledgerViewFor(ledger, ev.playerId), year })
    if (!v) continue
    markUsed(ledger, `${ev.playerId}::${v.id}`, year, day)
    const last = subject.player.name.split(' ').slice(-1)[0] ?? subject.player.name
    const first = subject.player.name.split(' ')[0] ?? subject.player.name
    const slots: Record<string, string> = {
      name: subject.player.name, first, last,
      team: subject.teamName, abbr: subject.abbr, city: subject.city,
    }
    for (const [k, val] of Object.entries(ev.numbers ?? {})) {
      slots[k] = typeof val === 'number' ? val.toLocaleString('en-US') : String(val)
    }
    out.push({
      authorId: playerAuthorId(ev.playerId),
      handle: playerHandle(subject.player.name, subject.player.jerseyNumber),
      channel: 'feed',
      text: renderTemplate(v.text, slots),
      facts: {
        kind: `voice.${ev.kind}`,
        playerIds: [ev.playerId],
        teamIds: [subject.teamId],
        numbers: { ...(ev.numbers ?? {}), day: ev.day },
      },
      playerId: ev.playerId,
      teamId: subject.teamId,
      score: Math.min(95, KIND_SCORE[ev.kind] + (subject.isStar ? 12 : 0)),
    })
  }

  return out.sort((a, b) => b.score - a.score).slice(0, cap)
}

/**
 * The official club accounts (F5). Same queued events the player voices read,
 * rendered in the club's own register and published under `club:<teamId>`.
 *
 * Kept OUT of buildVoicePosts deliberately: the player's own post and his
 * club's announcement are two different accounts saying two different things
 * about one event, and each gets its own cap. Same scope rule as the voices —
 * your club always, elsewhere only its stars.
 */
export function buildClubPosts(args: {
  events: VoiceEvent[]
  resolve: (playerId: string) => VoiceSubject | null
  rng: Rng
  ledger: ContentUse[]
  year: number
  day: number
  maxPosts?: number
}): VoicePost[] {
  const { events, resolve, rng, ledger, year, day } = args
  const cap = args.maxPosts ?? CLUB_DAILY_CAP
  const out: VoicePost[] = []

  for (const ev of events) {
    const pool = CLUB_POOLS[ev.kind]
    if (!pool || !ev.playerId) continue
    const subject = resolve(ev.playerId)
    if (!subject) continue
    if (!subject.isUserClub && !subject.isStar && !ev.relevant) continue

    const ctx: ContentCtx = {
      star: subject.isStar,
      age: subject.player.age,
      ...(ev.numbers ?? {}),
    }
    // The ledger is namespaced per CLUB, so two clubs never share a cooldown
    // and never share a sentence in the same week either.
    const owner = clubAuthorId(subject.teamId)
    const v = selectVariant({ pool, ctx, rng, ledger: ledgerViewFor(ledger, owner), year })
    if (!v) continue
    markUsed(ledger, `${owner}::${v.id}`, year, day)
    const first = subject.player.name.split(' ')[0] ?? subject.player.name
    const last = subject.player.name.split(' ').slice(-1)[0] ?? subject.player.name
    const slots: Record<string, string> = {
      name: subject.player.name, first, last,
      team: subject.teamName, abbr: subject.abbr, city: subject.city,
    }
    for (const [k, val] of Object.entries(ev.numbers ?? {})) {
      slots[k] = typeof val === 'number' ? val.toLocaleString('en-US') : String(val)
    }
    out.push({
      authorId: owner,
      handle: clubHandle(subject.teamName, subject.abbr),
      channel: 'feed',
      text: renderTemplate(v.text, slots),
      facts: {
        kind: `club.${ev.kind}`,
        playerIds: [ev.playerId],
        teamIds: [subject.teamId],
        numbers: { ...(ev.numbers ?? {}), day: ev.day },
      },
      playerId: ev.playerId,
      teamId: subject.teamId,
      // Deliberately below the man's own post: when both fire on the same day
      // the human voice leads and the club account backs it up.
      score: Math.max(30, Math.min(88, KIND_SCORE[ev.kind] - 8 + (subject.isUserClub ? 6 : 0))),
    })
  }

  return out.sort((a, b) => b.score - a.score).slice(0, cap)
}

/* ────────────────────────── GM ambient moments ────────────────────────── */

/** Losing-streak bands a front office feels compelled to address. */
const CONFIDENCE_BANDS = [6, 8, 10]

/**
 * GM posts that need no queued event — read straight off league state at the
 * salience pass, and fed through the same novelty gate/budget as pundit posts:
 *  - vote of confidence when an AI club's skid hits a band (6/8/10),
 *  - deadline posturing from the clearest buyers and sellers in the window.
 * The user's own club never posts here — the user IS that front office.
 */
export function detectGmMoments(args: {
  ctx: SalienceCtx
  personaFor: (teamId: string) => GmPersona | null
  deadlineDay: number
  ledger: ContentUse[]
  rng: Rng
  /** The club's deadline facts (WORK-QUEUE O). Absent: no deadline quotes at all. */
  deadlineFacts?: (teamId: string) => GmDeadlineFacts | null
}): SalienceCandidate[] {
  const { ctx, personaFor, deadlineDay, ledger, rng } = args
  const out: SalienceCandidate[] = []

  const gmCtxOf = (p: GmPersona): ContentCtx => ({
    aggression: Math.round(p.aggression * 100),
    patience: Math.round(p.patience * 100),
    riskTolerance: Math.round(p.riskTolerance * 100),
    analyticsLean: Math.round(p.analyticsLean * 100),
    capDiscipline: Math.round(p.capDiscipline * 100),
    pickHoarding: Math.round(p.pickHoarding * 100),
    loyalty2: Math.round(p.loyalty * 100),
  })

  /* Vote of confidence: an AI club's skid reaches a band. */
  for (const [teamId, streak] of ctx.streaks) {
    if (teamId === ctx.userTeamId || streak >= 0) continue
    const len = -streak
    if (!CONFIDENCE_BANDS.includes(len)) continue
    const t = ctx.teams.get(teamId)
    const persona = personaFor(teamId)
    if (!t || !persona) continue
    const v = selectVariant({ pool: GM_CONFIDENCE_POOL, ctx: gmCtxOf(persona), rng, ledger, year: ctx.year })
    if (!v) continue
    markUsed(ledger, v.id, ctx.year, ctx.day)
    out.push({
      key: `gmconf-${teamId}-${ctx.year}-${len}`,
      score: Math.min(78, 44 + len * 3),
      channel: 'feed',
      authorId: gmAuthorId(teamId),
      text: renderTemplate(v.text, { streak: String(len), team: t.name, city: t.city ?? t.name }),
      facts: {
        kind: 'voice.gmConfidence',
        teamIds: [teamId],
        numbers: { streak: len, day: ctx.day },
      },
      teamId,
    })
  }

  /* Deadline posturing: two beats in the window, from the clearest buyers
   * and sellers. Only a club whose facts say something specific posts at all. */
  const postureDays = [deadlineDay - 8, deadlineDay - 2]
  if (postureDays.includes(ctx.day) && args.deadlineFacts) {
    const said: Array<{ teamId: string; rank: number; f: GmDeadlineFacts }> = []
    for (const [teamId, rank] of ctx.currentRanks) {
      if (teamId === ctx.userTeamId) continue
      const f = args.deadlineFacts(teamId)
      if (f) said.push({ teamId, rank, f })
    }
    const buyers = said.filter((x) => x.f.stance === 'buy').sort((a, b) => a.rank - b.rank).slice(0, 3)
    const sellers = said.filter((x) => x.f.stance === 'sell').sort((a, b) => b.rank - a.rank).slice(0, 3)
    for (const { teamId, rank, f } of [...buyers, ...sellers]) {
      const t = ctx.teams.get(teamId)
      const persona = personaFor(teamId)
      if (!t || !persona) continue
      const slots: Record<string, string> = {
        team: t.name, city: t.city ?? t.name, room: f.room, gamesLeft: String(f.gamesLeft),
        ...(f.standing ? { standing: f.standing } : {}),
        ...(f.out ? { out: f.out } : {}),
        ...(f.need ? { need: f.need } : {}),
        ...(f.chip ? { chip: f.chip } : {}),
      }
      const fits = (v: ContentVariant): boolean => [...v.text.matchAll(/\{([a-zA-Z]+)\}/g)].every((m) => slots[m[1]!] !== undefined)
      const v = selectVariant({
        pool: GM_DEADLINE_POOL.filter(fits),
        ctx: { stance: f.stance, hasNeed: !!f.need, chip: f.chip ? (f.chipWhy ?? 'term') : 'none' },
        rng, ledger, year: ctx.year,
      })
      if (!v) continue
      markUsed(ledger, v.id, ctx.year, ctx.day)
      out.push({
        key: `gmdeadline-${f.stance}-${teamId}-${ctx.year}-${ctx.day}`,
        score: 58 + (ctx.day === deadlineDay - 2 ? 6 : 0),
        channel: 'wire',
        authorId: gmAuthorId(teamId),
        text: renderTemplate(v.text, slots),
        facts: {
          kind: 'voice.gmDeadline',
          teamIds: [teamId],
          numbers: {
            rank, day: ctx.day, stance: f.stance, room: f.room, gamesLeft: f.gamesLeft,
            ...(f.standing ? { standing: f.standing } : {}), ...(f.out ? { out: f.out } : {}),
            ...(f.need ? { need: f.need } : {}), ...(f.chip ? { chip: f.chip, chipWhy: f.chipWhy ?? 'term' } : {}),
          },
        },
        teamId,
      })
    }
  }

  return out
}
