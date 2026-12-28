/**
 * Match night (P6, B6.1–B6.3) — the pure presentation logic behind the
 * pregame frame and the postgame receipts for SIMMED user games.
 *
 * Everything here is a deterministic function of real sim state: the keys to
 * the game cite actual special-teams percentages, form and streaks; the turning
 * point is picked from the goals that actually happened; the persistent-moment
 * detector decides what tonight wrote into the World Chronicle. No Rng, no
 * wall-clock — the career layer supplies the facts, this module ranks and
 * phrases them.
 */

import { plural, renderStable, stableSeed, theClub } from '@engine/story/prose'
import type { ContentVariant } from '@engine/story/contentEngine'
import type { MatchKeyView, ThreeStarView, TurningPointView } from './views'

/* ────────────────────────── keys to the game (B6.1) ────────────────────────── */

/** One club's aggregates for key derivation — all real season numbers. */
export interface MatchKeySide {
  abbr: string
  gamesPlayed: number
  goalsFor: number
  goalsAgainst: number
  /** Special teams as 0–1 fractions with sample sizes. */
  ppPct: number
  ppOpportunities: number
  pkPct: number
  timesShorthanded: number
  /** Win/loss streak: +3 = won 3 straight, -2 = lost 2 straight. */
  streak: number
}

export interface MatchKeysArgs {
  user: MatchKeySide
  opp: MatchKeySide
  /** Opponent's most dangerous scorer right now (top points, form-weighted). */
  oppHotScorer: { name: string; goals: number; assists: number; form: number } | null
  /** Projected starters with season save % and recent game-rating average. */
  userGoalie: { name: string; svPct: number; shotsFaced: number; last5Avg: number | null } | null
  oppGoalie: { name: string; svPct: number; shotsFaced: number; last5Avg: number | null } | null
  home: boolean
}

const pct = (f: number): string => `${(f * 100).toFixed(1)}%`
/** Save percentage the way hockey prints it: ".915", and a perfect night as "1.000" (not ".1000"). */
const sv = (f: number): string => {
  const r = Math.round(Math.max(0, f) * 1000)
  return r >= 1000 ? '1.000' : `.${r.toString().padStart(3, '0')}`
}

/**
 * Rank every real, sample-backed delta between the clubs and return the top
 * 2–3 as "keys to the game". Deterministic; every detail cites the numbers it
 * was derived from (asserted by tests).
 */
export function buildMatchKeys(args: MatchKeysArgs): MatchKeyView[] {
  const { user, opp } = args
  const cands: Array<{ score: number; key: MatchKeyView }> = []
  // The coach's closing line per key. One fixed tail per branch printed 45-73
  // times a season (writing audit 2026-10); a stable pick per matchup and
  // game count varies it without flickering on re-render.
  const gameKey = `${user.abbr}|${opp.abbr}|${user.gamesPlayed}`
  const say = (slot: string, opts: string[]): string => opts[stableSeed(`${gameKey}|${slot}`) % opts.length]!

  // Special-teams collision: their PP vs our PK (and the reverse) — cite both
  // percentages. Needs a real sample on both sides of the matchup.
  if (opp.ppOpportunities >= 8 && user.timesShorthanded >= 8) {
    const heat = opp.ppPct - (1 - user.pkPct) // + = their PP outruns what our PK concedes
    cands.push({
      score: 2 + Math.abs(heat) * 8 + opp.ppPct * 4,
      key: {
        title: `Their power play vs your kill`,
        detail:
          `${opp.abbr} convert ${pct(opp.ppPct)} of their chances; your penalty kill holds ${pct(user.pkPct)}. ` +
          (opp.ppPct >= 0.22
            ? say('ppHot', [`Stay out of the box. This is where they hurt you.`, `Every penalty tonight is a chance for them. Keep the sticks down.`, `Don't give that unit a look.`])
            : say('ppCold', [`Discipline keeps this a non-factor.`, `Their power play isn't the worry tonight.`, `Take a penalty if you must; that unit hasn't punished many.`, `The kill can handle this one.`])),
      },
    })
  }
  if (user.ppOpportunities >= 8 && opp.timesShorthanded >= 8) {
    cands.push({
      score: 2 + user.ppPct * 6 + (1 - opp.pkPct) * 6,
      key: {
        title: `Your power play vs their kill`,
        detail:
          `Your unit runs at ${pct(user.ppPct)}; ${opp.abbr}'s kill survives ${pct(opp.pkPct)}. ` +
          (opp.pkPct < 0.78
            ? say('pkLeaks', [`Draw penalties. Their kill leaks.`, `Get to the net and make them take penalties.`, `Their kill gives up goals. Make them defend shorthanded.`])
            : say('pkStingy', [`Five-on-five may decide it; their kill is stingy.`, `Don't count on the power play to bail you out.`, `Their kill is good. Win it at even strength.`, `Power-play goals will be hard to come by.`])),
      },
    })
  }

  // The hot hand on the other bench.
  const hs = args.oppHotScorer
  if (hs && (hs.form >= 2 || hs.goals + hs.assists >= 10)) {
    cands.push({
      score: 1.5 + Math.max(0, hs.form) + (hs.goals + hs.assists) / 20,
      key: {
        title: `Contain ${hs.name}`,
        detail:
          `${hs.name} has ${plural(hs.goals, 'goal')} and ${plural(hs.assists, 'assist')} this season` +
          (hs.form >= 2
            ? say('hsHot', [`, and he's running hot right now. Hard-match him.`, `. He's on a heater; put your best checkers on him.`, `, and he's been better lately. Don't give him the middle.`])
            : say('hsCold', [`. He drives their offense.`, `. Take him away and they have to find goals elsewhere.`, `. Most of what they do goes through him.`, `. Know where he is every shift.`])),
      },
    })
  }

  // Goalie form, both creases (recent game-rating window over a real sample).
  const g = args.userGoalie
  if (g && g.shotsFaced >= 60 && g.last5Avg !== null) {
    const hot = g.last5Avg >= 7
    const cold = g.last5Avg < 5.5
    if (hot || cold) {
      cands.push({
        score: 1 + Math.abs(g.last5Avg - 6.2),
        key: {
          title: hot ? `${g.name} is standing tall` : `Your crease is shaky`,
          detail:
            `${g.name} carries a ${sv(g.svPct)} save percentage, rating ${g.last5Avg.toFixed(1)} over his last starts. ` +
            (hot ? say('ugHot', [`He's been the backbone. Lean on him.`, `Keep the shots to the outside and he'll keep stopping them.`, `He's playing well. Don't hang him out to dry.`])
                : say('ugCold', [`He needs goal support tonight.`, `Help him: clear the rebounds and block shots.`, `Score early and take the pressure off him.`])),
        },
      })
    }
  }
  const og = args.oppGoalie
  if (og && og.shotsFaced >= 60 && og.last5Avg !== null && (og.last5Avg >= 7 || og.last5Avg < 5.5)) {
    const hot = og.last5Avg >= 7
    cands.push({
      score: 0.9 + Math.abs(og.last5Avg - 6.2),
      key: {
        title: hot ? `Beating ${og.name} won't be easy` : `Test ${og.name} early`,
        detail:
          `${og.name} sits at ${sv(og.svPct)} on the season, rating ${og.last5Avg.toFixed(1)} over his last starts. ` +
          (hot ? say('ogHot', [`Traffic and second chances. Clean looks die in his glove.`, `Get bodies in front. He's not giving up the first shot.`, `He's seeing everything. Take his eyes away.`])
              : say('ogCold', [`He's been beatable. Shoot from everywhere.`, `Get pucks on net early and often.`, `Test him from distance in the first period.`])),
      },
    })
  }

  // Streaks — either bench arriving on a run (or a skid).
  if (Math.abs(opp.streak) >= 3) {
    const w = opp.streak > 0
    cands.push({
      score: 0.8 + Math.abs(opp.streak) * 0.4,
      key: {
        title: w ? `${opp.abbr} arrive on a heater` : `${opp.abbr} are wounded`,
        detail: w
          ? `They've won ${opp.streak} straight. Weather the first ten minutes; a team like that feeds on an early goal.`
          : `They've lost ${Math.abs(opp.streak)} in a row. Bury them early before belief creeps back in.`,
      },
    })
  }
  if (Math.abs(user.streak) >= 3) {
    const w = user.streak > 0
    cands.push({
      score: 0.7 + Math.abs(user.streak) * 0.35,
      key: {
        title: w ? `Protect the run` : `Stop the slide`,
        detail: w
          ? `Your club has won ${user.streak} straight. Keep it simple: start on time, defend the middle.`
          : `${Math.abs(user.streak)} losses in a row. The first goal tonight is worth double to this room.`,
      },
    })
  }

  // Fallback: the five-on-five margins — always citable once games exist.
  if (user.gamesPlayed >= 3 && opp.gamesPlayed >= 3) {
    const uGf = user.goalsFor / user.gamesPlayed
    const oGa = opp.goalsAgainst / opp.gamesPlayed
    cands.push({
      score: 0.5 + Math.abs(uGf - oGa) * 0.3,
      key: {
        title: `The margins`,
        detail: `You score ${uGf.toFixed(1)} a game; ${opp.abbr} concede ${oGa.toFixed(2)}. ${
          uGf > oGa ? `The chances will be there. Finish them.` : `Expect a tight-checking night; special teams may decide it.`
        }`,
      },
    })
  }

  // Opening stretch: nothing sample-backed yet — say so honestly.
  if (cands.length === 0) {
    cands.push({
      score: 1,
      key: {
        title: `No tape yet`,
        detail: `${plural(user.gamesPlayed, 'game')} played, so there is no book on either side yet. ${
          args.home ? `Use home ice: last change and the matchups are yours.` : `On the road, keep the first period simple.`
        }`,
      },
    })
  }

  return cands
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((c) => c.key)
}

/* ────────────────────────── turning point (B6.2) ────────────────────────── */

export interface TurningPointGoal {
  period: number
  /**
   * Seconds elapsed WITHIN the period (0–1200 in regulation).
   *
   * NB the GameEvent stream carries `t` as ABSOLUTE game seconds
   * (quickSim.ts absOf()), despite the older comment on GameEvent claiming
   * otherwise — a 3rd-period goal arrives as ~3500, not ~500. The career layer
   * converts before calling, so the prose here can say "18:30 of period 3"
   * instead of the nonsensical "58:30 into period 3".
   */
  t: number
  scorerName: string
  byUser: boolean
}

function clockOf(t: number): string {
  const m = Math.floor(t / 60)
  const s = Math.floor(t % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

/**
 * The biggest goal of the night by score-state swing: state transitions are
 * weighted (breaking a tie > extending a lead), lateness multiplies, and the
 * eventual game-winner gets a bonus. Ties go to the later goal. Returns null
 * only for a goalless game (shootout decisions cite the SO itself).
 */
export function findTurningPoint(
  goals: TurningPointGoal[],
  won: boolean,
  decidedBy: 'regulation' | 'overtime' | 'shootout'
): TurningPointView | null {
  if (goals.length === 0) return null

  // Identify the game-winning goal (regulation/OT): the goal that put the
  // winning side ahead for good. Under a shootout the score ends level — none.
  let gwgIndex = -1
  if (decidedBy !== 'shootout') {
    let us = 0
    let them = 0
    const finalUs = goals.filter((g) => g.byUser).length
    const finalThem = goals.length - finalUs
    const winnerIsUser = finalUs > finalThem
    for (let i = 0; i < goals.length; i++) {
      if (goals[i]!.byUser) us++
      else them++
      const winnerLeads = winnerIsUser ? us > them : them > us
      if (winnerLeads && gwgIndex === -1) gwgIndex = i
      if (!winnerLeads) gwgIndex = -1
    }
  }

  let best = -1
  let bestScore = -Infinity
  let us = 0
  let them = 0
  for (let i = 0; i < goals.length; i++) {
    const g = goals[i]!
    const before = us - them // user-perspective diff before this goal
    if (g.byUser) us++
    else them++
    // Transition weight, from the SCORING side's perspective.
    const diffBefore = g.byUser ? before : -before
    let w: number
    if (diffBefore === 0) w = 3 // broke a tie
    else if (diffBefore === -1) w = 2.5 // equalizer
    else if (diffBefore < -1) w = 1.2 // cutting into a deficit
    else if (diffBefore === 1) w = 1.5 // 1 → 2, the insurance goal
    else w = 0.5 // padding
    const lateness = g.period >= 4 ? 3 : g.period === 3 ? 2 : g.period === 2 ? 1.3 : 1
    let score = w * lateness
    if (i === gwgIndex) score += 2
    if (score >= bestScore) {
      // >= : the later of equal swings is the one people remember
      bestScore = score
      best = i
    }
  }

  const g = goals[best]!
  // Reconstruct the state before the chosen goal for phrasing.
  let u = 0
  let t = 0
  for (let i = 0; i < best; i++) {
    if (goals[i]!.byUser) u++
    else t++
  }
  const scoringSideDiff = g.byUser ? u - t : t - u
  const where = g.period >= 4 ? 'in overtime' : `at ${clockOf(g.t)} of period ${g.period}`
  // The same goal reads differently from your bench than from theirs, so the
  // phrasing is written from the GM's chair: ours is a swing, theirs is a wound.
  const ours = g.byUser
  const phrase =
    g.period >= 4
      ? ours
        ? `${g.scorerName} won it in overtime.`
        : `${g.scorerName} won it for them in overtime. You leave with one point.`
      : best === gwgIndex && scoringSideDiff === 0
        ? ours
          ? `${g.scorerName}'s go-ahead goal ${where} broke the ${u}–${t} tie, and they never drew level again.`
          : `${g.scorerName} broke the ${u}–${t} tie ${where}, and you never got it back.`
        : scoringSideDiff === 0
          ? ours
            ? `${g.scorerName} broke the ${u}–${t} tie ${where}.`
            : `${g.scorerName} broke the ${u}–${t} tie ${where} — against the run of play or not, it hurt.`
          : scoringSideDiff === -1
            ? ours
              ? `${g.scorerName}'s equalizer ${where} ${won ? 'flipped the night' : 'got you level, but it did not last'}.`
              : `${g.scorerName} pulled them level ${where}${won ? ' — a scare you survived' : ', and the night turned there'}.`
            : scoringSideDiff < -1
              ? ours
                ? `${g.scorerName} started the pushback ${where}, down ${Math.abs(scoringSideDiff)}.`
                : `${g.scorerName} got them within ${Math.abs(scoringSideDiff) - 1} ${where}, and the lead stopped feeling safe.`
              : ours
                ? `${g.scorerName}'s insurance goal ${where} put it out of reach.`
                : `${g.scorerName}'s goal ${where} put it out of reach.`
  return { period: g.period, clock: clockOf(g.t), scorerName: g.scorerName, text: phrase }
}

/* ────────────────────────── three stars (B6.2) ────────────────────────── */

export interface RatedGameLine {
  playerId: string
  name: string
  teamAbbr: string
  isGoalie: boolean
  goals: number
  assists: number
  shots: number
  saves: number
  shotsAgainst: number
  /** Game rating 0–10 (same scale the squad screen shows). */
  rating: number
}

function statLineOf(l: RatedGameLine): string {
  if (l.isGoalie) {
    const svp = l.shotsAgainst > 0 ? l.saves / l.shotsAgainst : 0
    return `${l.saves} sv on ${l.shotsAgainst} (${sv(svp)})`
  }
  const parts: string[] = []
  if (l.goals > 0) parts.push(`${l.goals} G`)
  if (l.assists > 0) parts.push(`${l.assists} A`)
  if (parts.length === 0) parts.push(`${l.shots} ${l.shots === 1 ? 'shot' : 'shots'}`)
  return parts.join(', ')
}

/**
 * Rank every participant by game rating → three stars.
 *
 * The rating scale saturates at 9.5 (playerRating.ts), so on a big night several
 * players genuinely tie at the ceiling and the tiebreaks do the real ordering:
 * points first, then GOALS (2G-1A is a bigger night than 1G-2A at equal points),
 * then saves for a goalie who tied on an empty scoresheet, then name for
 * determinism.
 */
export function threeStars(lines: RatedGameLine[]): ThreeStarView[] {
  return [...lines]
    .sort(
      (a, b) =>
        b.rating - a.rating ||
        b.goals + b.assists - (a.goals + a.assists) ||
        b.goals - a.goals ||
        b.saves - a.saves ||
        a.name.localeCompare(b.name)
    )
    .slice(0, 3)
    .map((l) => ({
      playerId: l.playerId,
      name: l.name,
      teamAbbr: l.teamAbbr,
      statLine: statLineOf(l),
      rating: Math.round(l.rating * 10) / 10,
    }))
}

/* ────────────────────────── persistent moment (B6.3) ────────────────────────── */

export interface PersistentMomentArgs {
  won: boolean
  oppAbbr: string
  /** True when tonight carried rivalry heat (gameIntensity factor > 0). */
  rivalry: boolean
  /** User players who scored tonight with ZERO prior NHL goals. */
  firstGoalScorers: Array<{ playerId: string; name: string; age: number }>
  /** The user's goalie tonight (most shots faced). */
  goalie: { playerId: string; name: string; saves: number; shotsAgainst: number } | null
  /** A fight involving one of ours, when one happened. */
  fight: { ourId: string; ourName: string; theirName: string } | null
  /** Optional colour for the storyline: the opponent's full name and the
   *  final score. Absent, the lines fall back to the abbreviation. */
  oppName?: string
  goalsFor?: number
  goalsAgainst?: number
}

/*
 * The storylines, as a beat writer files them: the fact, then one detail.
 * Slots: {name} {age} {opp} {score} {saves} {shots} {svp} {their}; {opp} carries its article (theClub). Conditions:
 * won (bool), scored (a final score is known). Siblings at equal specificity.
 */
const FIRST_GOAL_POOL: ContentVariant[] = [
  { id: 'fg.w.a', conditions: { won: true, scored: true }, text: `{name} scored his first career goal in a {score} win over {opp}. He is {age}.` },
  { id: 'fg.w.b', conditions: { won: true, scored: true }, text: `First career goal for {name}, {age}, and it came in a win: {score} over {opp}.` },
  { id: 'fg.w.c', conditions: { won: true, scored: true }, text: `{name} has his first goal in the league. The {age}-year-old scored against {opp}, and the team won it {score}.` },
  { id: 'fg.w.d', conditions: { won: true, scored: true }, text: `The trainers kept the puck. {name}, {age}, scored his first career goal in the {score} win over {opp}.` },
  { id: 'fg.l.a', conditions: { won: false, scored: true }, text: `{name} scored his first career goal against {opp}. The {score} loss took some of the shine off it.` },
  { id: 'fg.l.b', conditions: { won: false, scored: true }, text: `First career goal for {name}, {age}, on a night that ended {score} for {opp}.` },
  { id: 'fg.l.c', conditions: { won: false, scored: true }, text: `{name} will keep the puck, if not the result. His first career goal came in a {score} loss to {opp}.` },
  { id: 'fg.x.a', text: `{name}, {age}, scored his first goal in the league against {opp}.` },
  { id: 'fg.x.b', text: `First career goal for {name}. He is {age}, and it came against {opp}.` },
]

/** `close`: won by a goal or two, the only night a goalie can be said to have won it. A 6-1 win is his good night, not his theft. */
const GOALIE_STEAL_POOL: ContentVariant[] = [
  { id: 'gs.c.a', conditions: { close: true }, text: `{name} stopped {saves} of {shots} ({svp}) and the team needed every one. It ended {score} against {opp}.` },
  { id: 'gs.c.b', conditions: { close: true }, text: `{saves} saves on {shots} shots for {name} in a {score} win over {opp}. The skaters owe him one.` },
  { id: 'gs.c.c', conditions: { close: true }, text: `{name} faced {shots} shots from {opp} and stopped {saves}. That was the game: {score}.` },
  { id: 'gs.c.d', conditions: { close: true }, text: `A {svp} night for {name}: {saves} saves, and a {score} win over {opp} with his name on it.` },
  { id: 'gs.w.a', conditions: { close: false }, text: `{name} stopped {saves} of {shots} ({svp}) in the win over {opp}.` },
  { id: 'gs.w.b', conditions: { close: false }, text: `{saves} saves on {shots} shots for {name}, and a win over {opp}.` },
  { id: 'gs.w.c', conditions: { close: false }, text: `{opp} got {shots} shots through to {name}. He stopped {saves}.` },
  { id: 'gs.w.d', conditions: { close: false }, text: `A {svp} night for {name}: {saves} saves against {opp}, and the win.` },
]

const RIVAL_SCRAP_POOL: ContentVariant[] = [
  { id: 'rs.a', text: `{name} dropped the gloves with {their} in the rivalry game against {opp}.` },
  { id: 'rs.b', text: `{name} and {their} fought against {opp}. The rivalry had a lot of that tonight.` },
  { id: 'rs.c', text: `{name} took on {their}. Nobody expected a game against {opp} to stay quiet, and it didn't.` },
]

export interface PersistentMoment {
  kind: 'firstGoal' | 'goalieSteal' | 'rivalScrap'
  playerIds: string[]
  /** Chronicle headline — one factual line. */
  headline: string
  /** Receipt storyline — the "this one goes in the books" phrasing. */
  storyline: string
}

/**
 * Decide whether tonight earned a PERSISTENT storyline (B6.3) — one per game,
 * highest priority wins: a first NHL goal outranks a goalie steal outranks a
 * scrap in a rivalry game. Returns null on an ordinary night.
 */
export function detectPersistentMoment(args: PersistentMomentArgs): PersistentMoment | null {
  // the full name reads with its article ("against the San Jose Sharks"); an abbreviation stands alone
  const opp = args.oppName ? theClub(args.oppName) : args.oppAbbr
  const score = args.goalsFor !== undefined && args.goalsAgainst !== undefined
    ? `${Math.max(args.goalsFor, args.goalsAgainst)}–${Math.min(args.goalsFor, args.goalsAgainst)}`
    : null
  const fg = args.firstGoalScorers[0]
  if (fg) {
    return {
      kind: 'firstGoal',
      playerIds: [fg.playerId],
      headline: `${fg.name} scores his first career goal vs ${args.oppAbbr}`,
      storyline: renderStable(FIRST_GOAL_POOL, { won: args.won, scored: score !== null }, `fg|${fg.playerId}`, {
        name: fg.name, age: String(fg.age), opp: opp, score: score ?? '',
      }),
    }
  }
  const g = args.goalie
  if (
    args.won &&
    g &&
    g.shotsAgainst >= 30 &&
    g.saves / g.shotsAgainst >= 0.95
  ) {
    const svp = sv(g.saves / g.shotsAgainst)
    const close = score !== null && args.goalsFor! - args.goalsAgainst! <= 2
    return {
      kind: 'goalieSteal',
      playerIds: [g.playerId],
      headline: `${g.name} ${close ? 'steals one' : 'shines'} vs ${args.oppAbbr}: ${g.saves} of ${g.shotsAgainst} (${svp})`,
      storyline: renderStable(GOALIE_STEAL_POOL, { close }, `gs|${g.playerId}|${g.saves}|${g.shotsAgainst}`, {
        name: g.name, saves: String(g.saves), shots: String(g.shotsAgainst), svp, opp, score: score ?? '',
      }),
    }
  }
  const f = args.fight
  if (f && args.rivalry) {
    return {
      kind: 'rivalScrap',
      playerIds: [f.ourId],
      headline: `${f.ourName} drops the gloves with ${f.theirName} as tempers boil vs ${args.oppAbbr}`,
      storyline: renderStable(RIVAL_SCRAP_POOL, {}, `rs|${f.ourId}|${f.theirName}`, { name: f.ourName, their: f.theirName, opp }),
    }
  }
  return null
}
