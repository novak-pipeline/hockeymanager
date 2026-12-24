/**
 * The postgame write-up (A5) — a short story of the game, told from the box
 * score and the event stream.
 *
 * WHERE IT LIVES, and why. It is a field on the postgame receipt, rendered as
 * a lede directly under the score and directly above "The turning point" —
 * NOT a separate screen and NOT an inbox item. Three reasons:
 *
 *  - The receipt is already the ritual the GM stops for. A second surface for
 *    the same game means a second click for something he is already looking at.
 *  - The same playtest that asked for the write-up (A5) asked for the inbox to
 *    be curated by value (A8). Eighty-two automatic match stories a season is
 *    the exact clutter that complaint is about.
 *  - "The turning point" was liked and stays its own labelled one-liner. The
 *    write-up sets the scene; the turning point names the moment. They read as
 *    a pair, and they only read as a pair if they sit together.
 *
 * WHAT IT SAYS. Two sentences, always: the SHAPE of the game (a rally, a
 * collapse, a siege, a track meet, a night the goalie stole) and the man who
 * decided it. Then, occasionally, a third: a RARE thing that actually
 * happened — a shorthanded goal, an empty-netter into a one-goal game, a
 * defenceman winning it in overtime, someone scoring inside the first minute.
 * Those fire only when the stream really contains them, so a wacky sentence is
 * always a receipt for a wacky event, never decoration.
 *
 * Pure and deterministic: a function of the box score plus a stable game key,
 * so re-opening the receipt shows the same story.
 */
import type { ContentVariant } from './contentEngine'
import { renderTemplate } from './contentEngine'
import { pickStable, playoffSafePool, plural, possessive } from './prose'
import { spellLeads } from './gameWhy'

export interface MatchReportGoal {
  /** 1..3 regulation, 4+ overtime. */
  period: number
  /** Seconds elapsed WITHIN the period. */
  t: number
  byUser: boolean
  scorerName: string
  /** 'C' | 'W' | 'D' | 'G' — a blue-line or goalie goal is its own story. */
  scorerPosition: string
  strength: 'ev' | 'pp' | 'sh' | 'en'
  /** Positions of the assisting players, for the goalie-assist case. */
  assistPositions: string[]
  assistNames: string[]
}

export interface MatchReportInput {
  /** Stable id for the game — keys which authored frame this game draws. */
  gameId: string
  userAbbr: string
  oppAbbr: string
  won: boolean
  playoff: boolean
  decidedBy: 'regulation' | 'overtime' | 'shootout'
  /** Chronological. Excludes the shootout decider (it is not a stream goal). */
  goals: MatchReportGoal[]
  userGoals: number
  oppGoals: number
  userShots: number
  oppShots: number
  /** The user club's starter, if he faced shots. */
  goalie?: { name: string; saves: number; shotsAgainst: number; goalsAgainst: number }
  /** The opposing starter, for the nights he was the story. */
  oppGoalie?: { name: string; saves: number; shotsAgainst: number }
  /** First star, whoever it belonged to. */
  firstStarName?: string
  firstStarLine?: string
  /** Penalty minutes both ways — a genuinely ugly night is a story. */
  penaltyMinutes?: number
}

/* ────────────────────────── reading the game ────────────────────────── */

interface Shape {
  maxDeficit: number
  maxLead: number
  margin: number
  ledFromFirstGoal: boolean
  neverTrailed: boolean
  /** Led after EVERY goal: scored first and never even tied again. */
  wireToWire: boolean
}

function readShape(inp: MatchReportInput): Shape {
  let us = 0
  let them = 0
  let maxDeficit = 0
  let maxLead = 0
  let neverTrailed = true
  let wireToWire = inp.goals.length > 0
  for (const g of inp.goals) {
    if (g.byUser) us++
    else them++
    if (them - us > maxDeficit) maxDeficit = them - us
    if (them > us) neverTrailed = false
    // "wire-to-wire" is a lie the moment the game is level again (F-30)
    if (us <= them) wireToWire = false
    if (us - them > maxLead) maxLead = us - them
  }
  return {
    maxDeficit,
    maxLead,
    margin: Math.abs(inp.userGoals - inp.oppGoals),
    ledFromFirstGoal: inp.goals.length > 0 && inp.goals[0]!.byUser,
    neverTrailed,
    wireToWire,
  }
}

/**
 * The game-winning goal by the NHL rule: the winner's goal that put them one
 * ahead of the LOSER'S FINAL total (in a 4-3 game, the winner's 4th goal).
 * The old "last go-ahead goal" named the wrong man whenever the winner went
 * ahead, was caught, and pulled away again (F-30). A shootout decider is not
 * a stream goal, so a shootout game has no GWG here (null → first star).
 */
export function decisiveScorer(inp: MatchReportInput): MatchReportGoal | null {
  const userWon = inp.userGoals > inp.oppGoals
  const loserFinal = userWon ? inp.oppGoals : inp.userGoals
  let n = 0
  for (const g of inp.goals) {
    if (g.byUser !== userWon) continue
    n++
    if (n === loserFinal + 1) return g
  }
  return null
}

function clockOf(g: MatchReportGoal): string {
  const m = Math.floor(g.t / 60)
  const s = Math.floor(g.t % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

/* ────────────────────────── the shape pool ──────────────────────────
 * Slots: {us} {them} {margin} {ourGoals} {theirGoals} {shots} {oppShots}
 *        {goalie} {saves} {shotsAgainst} {oppGoalie} {oppSaves} {deficit}
 *        {lead} {star} {starLine}
 */
const SHAPE_POOL: ContentVariant[] = [
  /* ── rallies ── */
  { id: 'mr.comeback.big', conditions: { won: true, minDeficit: 3 }, text: `The {us} were down three and won it {ourGoals}-{theirGoals}. You don't see many of those in a season.` },
  { id: 'mr.comeback.big.b', conditions: { won: true, minDeficit: 3 }, text: `Down {deficit}, and the {us} still won. {ourGoals}-{theirGoals} over the {them}.` },
  { id: 'mr.comeback.ot', conditions: { won: true, minDeficit: 2, decidedBy: 'overtime' }, text: `The {us} were down {deficit}, tied it, and won in overtime, {ourGoals}-{theirGoals}.` },
  { id: 'mr.comeback', conditions: { won: true, minDeficit: 2 }, text: `The {us} came back from {deficit} down to beat the {them} {ourGoals}-{theirGoals}.` },
  { id: 'mr.comeback.b', conditions: { won: true, minDeficit: 2 }, text: `{deficit} down at one point, and the {us} won it anyway. {ourGoals}-{theirGoals}.` },
  { id: 'mr.comeback.c', conditions: { won: true, minDeficit: 2 }, text: `The {them} led by {deficit} and lost. The {us} took it {ourGoals}-{theirGoals}.` },
  /* ── collapses ── */
  { id: 'mr.blown.big', conditions: { won: false, minLead: 3 }, text: `The {us} led by {lead} and lost {theirGoals}-{ourGoals}. That will be the first thing on the video.` },
  { id: 'mr.blown', conditions: { won: false, minLead: 2 }, text: `The {us} had a {lead}-goal lead and lost it. {theirGoals}-{ourGoals} to the {them}.` },
  { id: 'mr.blown.b', conditions: { won: false, minLead: 2 }, text: `Up by {lead}, and the {us} couldn't hold on. The {them} won {theirGoals}-{ourGoals}.` },
  { id: 'mr.blown.c', conditions: { won: false, minLead: 2 }, text: `A {theirGoals}-{ourGoals} loss, and the {us} led it by {lead}.` },
  /* ── the goalie ── */
  { id: 'mr.steal', conditions: { won: true, minGoalieSteal: 1 }, text: `{goalie} won this one. He stopped {saves} of {shotsAgainst}, and the {us} were outshot {oppShots}-{shots}.` },
  { id: 'mr.steal.b', conditions: { won: true, minGoalieSteal: 1 }, text: `The {them} had {oppShots} shots to {shots} and lost. {goalie} made {saves} saves.` },
  { id: 'mr.robbed', conditions: { won: false, minOppGoalieSteal: 1 }, text: `{oppGoalie} beat the {us}. He faced {shots} shots, stopped {oppSaves}, and the {them} won {theirGoals}-{ourGoals}.` },
  { id: 'mr.robbed.b', conditions: { won: false, minOppGoalieSteal: 1 }, text: `The {us} outshot the {them} {shots}-{oppShots} and lost {theirGoals}-{ourGoals}. {oppGoalie} made {oppSaves} saves.` },
  { id: 'mr.shelled', conditions: { won: false, minGoalsAgainst: 6 }, text: `The {us} gave up {theirGoals} tonight. It ended {theirGoals}-{ourGoals} for the {them}.` },
  { id: 'mr.shelled.b', conditions: { won: false, minGoalsAgainst: 6 }, text: `{theirGoals} goals against. The {them} win it {theirGoals}-{ourGoals}.` },
  { id: 'mr.shelled.c', conditions: { won: false, minGoalsAgainst: 6 }, text: `You won't win many when you give up {theirGoals}. The {us} lost {theirGoals}-{ourGoals} to the {them}.` },
  /* ── shutouts ── */
  { id: 'mr.shutout.for', conditions: { won: true, cleanSheet: true }, text: `A shutout for {goalie}, who stopped all {shotsAgainst}. {ourGoals}-{theirGoals} for the {us}.` },
  { id: 'mr.shutout.for.b', conditions: { won: true, cleanSheet: true }, text: `The {them} never got one past {goalie}. {shotsAgainst} shots, {shotsAgainst} saves, and a {ourGoals}-{theirGoals} win.` },
  { id: 'mr.shutout.against', conditions: { won: false, blanked: true }, text: `The {us} had {shots} shots and didn't score. The {them} won {theirGoals}-{ourGoals}.` },
  { id: 'mr.shutout.against.b', conditions: { won: false, blanked: true }, text: `Shut out by the {them}, {theirGoals}-{ourGoals}. {shots} shots and no goals.` },
  /* ── blowouts ── */
  { id: 'mr.rout.for', conditions: { won: true, minMargin: 4 }, text: `The {us} beat the {them} by {margin}, {ourGoals}-{theirGoals}. Nights like that are fun for the whole bench.` },
  { id: 'mr.rout.for.b', conditions: { won: true, minMargin: 4 }, text: `An easy one by the end. {ourGoals}-{theirGoals} for the {us}.` },
  { id: 'mr.rout.against', conditions: { won: false, minMargin: 4 }, text: `The {them} beat the {us} {theirGoals}-{ourGoals}. It was as bad as it sounds.` },
  { id: 'mr.rout.against.b', conditions: { won: false, minMargin: 4 }, text: `A bad one. The {us} lost by {margin}, {theirGoals}-{ourGoals}.` },
  /* ── track meet ── */
  { id: 'mr.trackmeet', conditions: { minTotalGoals: 10 }, text: `{totalGoals} goals tonight. A good one to watch, unless you're a goalie. {ourGoals}-{theirGoals}.` },
  /* ── the tight ones ── */
  { id: 'mr.so', conditions: { decidedBy: 'shootout' }, text: `It went to a shootout. {ourGoals}-{theirGoals} at the end of it.` },
  { id: 'mr.so.b', conditions: { decidedBy: 'shootout' }, text: `Tied after overtime, so the shootout settled it. {ourGoals}-{theirGoals}.` },
  { id: 'mr.ot.win', conditions: { won: true, decidedBy: 'overtime' }, text: `The {us} beat the {them} {ourGoals}-{theirGoals} in overtime.` },
  { id: 'mr.ot.win.b', conditions: { won: true, decidedBy: 'overtime' }, text: `It took overtime, and the {us} got the winner. {ourGoals}-{theirGoals}.` },
  { id: 'mr.ot.loss', conditions: { won: false, decidedBy: 'overtime' }, text: `The {us} lost {theirGoals}-{ourGoals} in overtime. They get one point for it.` },
  { id: 'mr.ot.loss.b', conditions: { won: false, decidedBy: 'overtime' }, text: `One point for the {us}. The {them} won it in overtime, {theirGoals}-{ourGoals}.` },
  { id: 'mr.playoff.tight', conditions: { playoff: true, maxMargin: 1 }, text: `{ourGoals}-{theirGoals}, and there wasn't much between them. There rarely is in the playoffs.` },
  { id: 'mr.wire', conditions: { won: true, neverTrailed: true, wireToWire: true }, text: `The {us} scored first and led the rest of the way. {ourGoals}-{theirGoals} over the {them}.` },
  { id: 'mr.wire.b', conditions: { won: true, neverTrailed: true, wireToWire: true }, text: `The {them} never got even. The {us} scored first and won {ourGoals}-{theirGoals}.` },
  { id: 'mr.wire.c', conditions: { won: true, neverTrailed: true, wireToWire: true }, text: `A {ourGoals}-{theirGoals} win, and the {us} were in front from the first goal on.` },
  { id: 'mr.wire.d', conditions: { won: true, neverTrailed: true, wireToWire: true }, text: `The {us} got the first goal and never gave the lead back. {ourGoals}-{theirGoals}.` },
  /* ── generic fallbacks ── */
  { id: 'mr.win.a', conditions: { won: true }, text: `Two points. The {us} beat the {them} {ourGoals}-{theirGoals}.` },
  { id: 'mr.win.b', conditions: { won: true }, text: `The {us} beat the {them} {ourGoals}-{theirGoals}.` },
  { id: 'mr.win.c', conditions: { won: true }, text: `A {ourGoals}-{theirGoals} win for the {us}, and they had to work for it.` },
  { id: 'mr.win.d', conditions: { won: true }, text: `{ourGoals}-{theirGoals} for the {us}. The {them} were in it for a good part of the night.` },
  { id: 'mr.loss.a', conditions: { won: false }, text: `The {them} beat the {us} {theirGoals}-{ourGoals}.` },
  { id: 'mr.loss.b', conditions: { won: false }, text: `A {theirGoals}-{ourGoals} loss for the {us}.` },
  { id: 'mr.loss.c', conditions: { won: false }, text: `The {us} lost {theirGoals}-{ourGoals} to the {them}.` },
  { id: 'mr.loss.d', conditions: { won: false }, text: `{theirGoals}-{ourGoals} to the {them}. The {us} didn't do enough to win it.` },
  { id: 'mr.any', text: `{ourGoals}-{theirGoals} against the {them}.` },
]

/* Playoff siblings for the shapes whose words only hold in the regular
 * season (points, three-on-three). In a playoff game the regular-season
 * lines are dropped by playoffSafePool and these take their places, at the
 * same conditions, so the pool's specificity is unchanged. */
const SHAPE_PLAYOFF_POOL: ContentVariant[] = [
  { id: 'mr.po.comeback.ot', conditions: { won: true, minDeficit: 2, decidedBy: 'overtime' }, text: `The {us} were down {deficit} in a playoff game and won it in overtime, {ourGoals}-{theirGoals}.` },
  { id: 'mr.po.steal', conditions: { won: true, minGoalieSteal: 1 }, text: `{goalie} got the {us} this one. {saves} saves on {shotsAgainst}, and they were outshot {oppShots}-{shots}.` },
  { id: 'mr.po.ot.win', conditions: { won: true, decidedBy: 'overtime' }, text: `The {us} scored in sudden death. {ourGoals}-{theirGoals} in overtime.` },
  { id: 'mr.po.ot.win.b', conditions: { won: true, decidedBy: 'overtime' }, text: `Overtime, five on five, next goal wins. The {us} got it, {ourGoals}-{theirGoals}.` },
  { id: 'mr.po.ot.loss', conditions: { won: false, decidedBy: 'overtime' }, text: `One goal in overtime, and it went the wrong way. The {us} lose {theirGoals}-{ourGoals}.` },
  { id: 'mr.po.ot.loss.b', conditions: { won: false, decidedBy: 'overtime' }, text: `The {them} scored in overtime. {theirGoals}-{ourGoals}, and the {us} have to go again.` },
  { id: 'mr.po.wire', conditions: { won: true, neverTrailed: true, wireToWire: true }, text: `The {us} scored first and never trailed. {ourGoals}-{theirGoals} in a playoff game is a good night.` },
  { id: 'mr.po.win.a', conditions: { won: true }, text: `The {us} beat the {them} {ourGoals}-{theirGoals}. A playoff win is a playoff win.` },
  { id: 'mr.po.win.b', conditions: { won: true }, text: `The {us} take this one {ourGoals}-{theirGoals}.` },
  { id: 'mr.po.loss.a', conditions: { won: false }, text: `The {them} win it {theirGoals}-{ourGoals}.` },
  { id: 'mr.po.loss.b', conditions: { won: false }, text: `A {theirGoals}-{ourGoals} loss. The {us} needed that one.` },
]

const RARE_PLAYOFF_POOL: ContentVariant[] = [
  { id: 'mr.po.rare.dGoal', conditions: { kind: 'defencemanOtWinner' }, text: `It was a defenceman who ended it: {name}.` },
]

/* ────────────────────────── the decider sentence ────────────────────── */

const DECIDER_POOL: ContentVariant[] = [
  { id: 'mr.dec.ot', conditions: { period: 4 }, text: `{scorer} scored the winner.` },
  { id: 'mr.dec.ot.b', conditions: { period: 4 }, text: `The winner was {scorerPoss}, {clock} into the extra period.` },
  { id: 'mr.dec.d', conditions: { pos: 'D' }, text: `The winner came from a defenceman: {scorer}, at {clock} of the {ordinal}.` },
  { id: 'mr.dec.d.b', conditions: { pos: 'D' }, text: `{scorer} had the winner from the back end, at {clock} of the {ordinal}.` },
  { id: 'mr.dec.pp', conditions: { strength: 'pp' }, text: `{scorer} got the winner on the power play, at {clock} of the {ordinal}.` },
  { id: 'mr.dec.pp.b', conditions: { strength: 'pp' }, text: `The winner was a power-play goal, {scorerPoss}, at {clock} of the {ordinal}.` },
  { id: 'mr.dec.third', conditions: { period: 3 }, text: `{scorer} scored the winner at {clock} of the third.` },
  { id: 'mr.dec.third.b', conditions: { period: 3 }, text: `{scorerPoss} goal at {clock} of the third was the winner.` },
  { id: 'mr.dec.third.c', conditions: { period: 3 }, text: `The winner came at {clock} of the third, from {scorer}.` },
  { id: 'mr.dec.early', conditions: { period: 1 }, text: `{scorer} had the winner, and it came in the first period.` },
  { id: 'mr.dec.early.b', conditions: { period: 1 }, text: `The winner was {scorerPoss}, back at {clock} of the first.` },
  { id: 'mr.dec.early.c', conditions: { period: 1 }, text: `{scorerPoss} first-period goal held up as the winner.` },
  { id: 'mr.dec.a', text: `{scorer} scored the winner at {clock} of the {ordinal}.` },
  { id: 'mr.dec.b', text: `The winner was {scorerPoss}, at {clock} of the {ordinal}.` },
  { id: 'mr.dec.c', text: `{scorerPoss} goal at {clock} of the {ordinal} was the winner.` },
]

const STAR_POOL: ContentVariant[] = [
  { id: 'mr.star.a', text: `{star} was the first star: {starLine}.` },
  { id: 'mr.star.b', text: `First star went to {star} ({starLine}).` },
  { id: 'mr.star.c', text: `{star} took the first star with {starLine}.` },
]

/* ────────────────────────── the rare beat ──────────────────────────
 * Every one of these is a receipt: it only renders when the stream actually
 * contained the thing. Slots: {name} {clock} {ordinal} {us} {them} {n}
 */
const RARE_POOL: ContentVariant[] = [
  { id: 'mr.rare.goalieAssist', conditions: { kind: 'goalieAssist' }, text: `{name} got an assist out of it, and he's the goalie.` },
  { id: 'mr.rare.shorty', conditions: { kind: 'shorthanded' }, text: `There was a shorthanded goal: {name}, at {clock} of the {ordinal}.` },
  { id: 'mr.rare.shorty.b', conditions: { kind: 'shorthanded' }, text: `{name} scored a man down, at {clock} of the {ordinal}.` },
  { id: 'mr.rare.shorty.c', conditions: { kind: 'shorthanded' }, text: `{namePoss} goal came while killing a penalty, at {clock} of the {ordinal}.` },
  { id: 'mr.rare.shorty.d', conditions: { kind: 'shorthanded' }, text: `{name} scored on the penalty kill, at {clock} of the {ordinal}.` },
  { id: 'mr.rare.shorty.e', conditions: { kind: 'shorthanded' }, text: `The {ordinal} had a shorthanded goal in it, from {name} at {clock}.` },
  { id: 'mr.rare.shortyBoth', conditions: { kind: 'shorthandedBoth' }, text: `More than one shorthanded goal in this one. Somebody's power play had a bad night.` },
  { id: 'mr.rare.shortyBoth.b', conditions: { kind: 'shorthandedBoth' }, text: `More than one goal came shorthanded. You don't see that every week.` },
  { id: 'mr.rare.opener', conditions: { kind: 'openingMinute' }, text: `{name} scored {n} seconds into the game. Some people were still finding their seats.` },
  { id: 'mr.rare.opener.b', conditions: { kind: 'openingMinute' }, text: `The first goal came after {n} seconds, from {name}.` },
  { id: 'mr.rare.buzzer', conditions: { kind: 'buzzer' }, text: `{name} scored with {nSec} left in the {ordinal}.` },
  { id: 'mr.rare.hatTrick4', conditions: { kind: 'fourGoals' }, text: `{name} scored four.` },
  { id: 'mr.rare.emptyDagger', conditions: { kind: 'emptyDagger' }, text: `{name} put one in the empty net.` },
  { id: 'mr.rare.emptyDagger.b', conditions: { kind: 'emptyDagger' }, text: `The empty-net goal was {namePoss}.` },
  { id: 'mr.rare.flurry', conditions: { kind: 'flurry' }, text: `The {team} scored three goals in {n} seconds.` },
  { id: 'mr.rare.flurry.b', conditions: { kind: 'flurry' }, text: `It took the {team} {n} seconds to score three. That was most of the game right there.` },
  { id: 'mr.rare.dGoal', conditions: { kind: 'defencemanOtWinner' }, text: `Three-on-three, and it was a defenceman who ended it: {name}.` },
  { id: 'mr.rare.penalties', conditions: { kind: 'penaltyFest' }, text: `{n} penalty minutes between them. The refs had a long night.` },
  { id: 'mr.rare.multiOt', conditions: { kind: 'multiOt' }, text: `It took more than one overtime. Everybody will be tired tomorrow.` },
]

/* ────────────────────────── rare detection ────────────────────────── */

interface RareBeat {
  /** Whose goal it was. */
  byUser: boolean
  kind: string
  name: string
  clock: string
  ordinal: string
  n: string
}

const ORDINALS = ['first', 'second', 'third', 'overtime', 'second overtime', 'third overtime']

function ordinalOf(period: number): string {
  return ORDINALS[Math.min(period, ORDINALS.length) - 1] ?? 'overtime'
}

/**
 * The single most notable low-percentage thing in this game, or null on an
 * ordinary night. Ordered by how rarely each actually happens, so the rarest
 * available beat is the one that gets told.
 */
export function detectRareBeat(inp: MatchReportInput): RareBeat | null {
  const mk = (kind: string, g?: MatchReportGoal, n = ''): RareBeat => ({
    kind,
    name: g?.scorerName ?? '',
    byUser: g?.byUser ?? true,
    clock: g ? clockOf(g) : '',
    ordinal: g ? ordinalOf(g.period) : '',
    n,
  })

  // A goaltender credited with an assist. Genuinely rare, and delightful.
  const goalieHelper = inp.goals.find((g) => g.assistPositions.includes('G'))
  if (goalieHelper) {
    const idx = goalieHelper.assistPositions.indexOf('G')
    const name = goalieHelper.assistNames[idx] ?? ''
    if (name) return { ...mk('goalieAssist', goalieHelper), name }
  }

  // Four goals by one man.
  const byScorer = new Map<string, MatchReportGoal[]>()
  for (const g of inp.goals) {
    const list = byScorer.get(g.scorerName) ?? []
    list.push(g)
    byScorer.set(g.scorerName, list)
  }
  for (const [name, list] of byScorer) {
    if (list.length >= 4) return { ...mk('fourGoals', list[0]!), name }
  }

  // A defenceman winning it in overtime.
  const otWinner = inp.goals.find((g) => g.period >= 4)
  if (otWinner && otWinner.scorerPosition === 'D') return mk('defencemanOtWinner', otWinner)

  // Multi-overtime (playoffs only produce these).
  if (inp.goals.some((g) => g.period >= 5)) return mk('multiOt')

  // Shorthanded goals.
  const shorties = inp.goals.filter((g) => g.strength === 'sh')
  if (shorties.length >= 2) return mk('shorthandedBoth', shorties[0]!)
  if (shorties.length === 1) return mk('shorthanded', shorties[0]!)

  // Three goals by one side inside two minutes.
  for (let i = 0; i + 2 < inp.goals.length; i++) {
    const a = inp.goals[i]!
    const c = inp.goals[i + 2]!
    const b = inp.goals[i + 1]!
    if (a.period !== c.period || a.byUser !== b.byUser || a.byUser !== c.byUser) continue
    const gap = c.t - a.t
    if (gap >= 0 && gap <= 120) return mk('flurry', a, String(Math.max(1, Math.round(gap))))
  }

  // Inside the first minute of the game.
  const opener = inp.goals[0]
  if (opener && opener.period === 1 && opener.t < 60) return mk('openingMinute', opener, String(Math.round(opener.t)))

  // An empty-netter that closed out a one-goal game.
  const empty = inp.goals.find((g) => g.strength === 'en')
  if (empty && Math.abs(inp.userGoals - inp.oppGoals) <= 2) return mk('emptyDagger', empty)

  // A goal in the last ten seconds of a period.
  const buzzer = inp.goals.find((g) => g.period <= 3 && g.t >= 1190)
  if (buzzer) return mk('buzzer', buzzer, String(Math.max(1, Math.round(1200 - buzzer.t))))

  // An ugly night.
  if ((inp.penaltyMinutes ?? 0) >= 60) return mk('penaltyFest', undefined, String(inp.penaltyMinutes))

  return null
}

/* ────────────────────────── assembly ────────────────────────── */

/**
 * The write-up: shape, decider, and — when the game earned one — the rare
 * thing that happened. Empty string is never returned; the shape pool has an
 * unconditional fallback.
 */
export function buildMatchReport(inp: MatchReportInput): string {
  const shape = readShape(inp)
  const g = inp.goalie
  const og = inp.oppGoalie
  const goalieSteal =
    inp.won && g && g.shotsAgainst >= 32 && g.saves / Math.max(1, g.shotsAgainst) >= 0.93 && inp.oppShots > inp.userShots + 5
  const oppSteal =
    !inp.won && og && og.shotsAgainst >= 32 && og.saves / Math.max(1, og.shotsAgainst) >= 0.93 && inp.userShots > inp.oppShots + 5

  const ctx: Record<string, string | number | boolean> = {
    won: inp.won,
    playoff: inp.playoff,
    decidedBy: inp.decidedBy,
    deficit: shape.maxDeficit,
    lead: shape.maxLead,
    margin: shape.margin,
    totalGoals: inp.userGoals + inp.oppGoals,
    goalsAgainst: inp.oppGoals,
    cleanSheet: inp.oppGoals === 0,
    blanked: inp.userGoals === 0,
    neverTrailed: shape.neverTrailed,
    ledFromFirstGoal: shape.ledFromFirstGoal,
    wireToWire: shape.wireToWire,
    goalieSteal: goalieSteal ? 1 : 0,
    oppGoalieSteal: oppSteal ? 1 : 0,
  }

  const slots: Record<string, string> = {
    us: inp.userAbbr,
    them: inp.oppAbbr,
    ourGoals: String(inp.userGoals),
    theirGoals: String(inp.oppGoals),
    margin: String(shape.margin),
    deficit: String(shape.maxDeficit),
    lead: String(shape.maxLead),
    totalGoals: String(inp.userGoals + inp.oppGoals),
    shots: String(inp.userShots),
    oppShots: String(inp.oppShots),
    goalie: g?.name ?? 'the goaltender',
    saves: String(g?.saves ?? 0),
    shotsAgainst: String(g?.shotsAgainst ?? 0),
    oppGoalie: og?.name ?? 'the other goaltender',
    oppSaves: String(og?.saves ?? 0),
    star: inp.firstStarName ?? '',
    starLine: inp.firstStarLine ?? '',
  }

  const parts: string[] = []
  const shapePool = inp.playoff ? [...playoffSafePool(SHAPE_POOL, true), ...SHAPE_PLAYOFF_POOL] : SHAPE_POOL
  const shapeV = pickStable(shapePool, ctx, `shape|${inp.gameId}`)
  if (shapeV) parts.push(spellLeads(renderTemplate(shapeV.text, slots)))

  // The decider, or — when no goal decided it (a shootout, a scoreless
  // regulation) — the first star instead.
  const dec = decisiveScorer(inp)
  if (dec) {
    const decV = pickStable(
      DECIDER_POOL,
      { period: dec.period, pos: dec.scorerPosition, strength: dec.strength },
      `dec|${inp.gameId}`
    )
    if (decV) {
      parts.push(
        renderTemplate(decV.text, {
          scorer: dec.scorerName,
          scorerPoss: possessive(dec.scorerName),
          clock: clockOf(dec),
          ordinal: ordinalOf(dec.period),
        })
      )
    }
  } else if (inp.firstStarName) {
    const starV = pickStable(STAR_POOL, {}, `star|${inp.gameId}`)
    if (starV) parts.push(renderTemplate(starV.text, slots))
  }

  const rare = detectRareBeat(inp)
  // The winner already told is not told again ("Tkachuk scored the winner at 9:00. Tkachuk scored shorthanded at 9:00").
  if (rare?.kind === 'shorthanded' && dec?.strength === 'sh') {
    parts.push(`${dec.scorerName} scored it while killing a penalty.`)
  } else if (rare) {
    const rarePool = inp.playoff ? [...playoffSafePool(RARE_POOL, true), ...RARE_PLAYOFF_POOL] : RARE_POOL
    const rareV = pickStable(rarePool, { kind: rare.kind }, `rare|${inp.gameId}`)
    if (rareV) {
      parts.push(
        renderTemplate(rareV.text, { name: rare.name, namePoss: possessive(rare.name), clock: rare.clock, ordinal: rare.ordinal, n: rare.n, nSec: plural(Number(rare.n) || 0, 'second'), team: rare.byUser ? inp.userAbbr : inp.oppAbbr })
      )
    }
  }

  return parts.filter((p) => p.trim().length > 0).join(' ').replace(/\bof the overtime\b/g, 'of overtime')
}
