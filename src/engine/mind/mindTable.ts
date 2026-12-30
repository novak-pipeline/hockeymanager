/**
 * THE MIND'S NUMBERS (docs/PLAYER-WANTS.md): every constant the player's mind uses, in one place, with what it does.
 * Nothing else in src/engine/mind holds a tuning number. Scale: a goal's fit and a belief both run from -1 (as bad as it
 * gets) through 0 (ordinary) to +1. The gap is "stay" minus "leave" on the same scale.
 */

/** What a man can want from his next years. */
export type Goal = 'ring' | 'money' | 'security' | 'role' | 'roots' | 'home' | 'people' | 'prove'
export const GOALS: readonly Goal[] = ['ring', 'money', 'security', 'role', 'roots', 'home', 'people', 'prove']

/** What he believes about his situation. */
export type Belief = 'path' | 'place' | 'word' | 'people' | 'worth'
export const BELIEFS: readonly Belief[] = ['path', 'place', 'word', 'people', 'worth']

/** Taste: how much each goal means to a man before his age and situation. `base`, then the push of each trait from its
 *  middle (-1..1), then `own`: how far one man's private taste runs either side, fixed for life. */
export const TASTE: Record<Goal, { base: number; ambition?: number; loyalty?: number; determination?: number; own: number }> = {
  ring:     { base: 0.7, ambition: 0.15, determination: 0.3, own: 0.4 },
  money:    { base: 0.8, ambition: 0.35, loyalty: -0.25, own: 0.4 },
  security: { base: 0.72, determination: -0.3, own: 0.35 },
  role:     { base: 0.75, ambition: 0.35, own: 0.35 },
  roots:    { base: 0.75, loyalty: 0.5, own: 0.3 },
  home:     { base: 0.6, loyalty: 0.15, own: 0.5 },
  people:   { base: 0.65, loyalty: 0.25, ambition: -0.15, own: 0.4 },
  prove:    { base: 0.55, determination: 0.35, ambition: 0.2, own: 0.35 },
}

/** Age bends each goal: the factor up to and including that age. */
export const BY_AGE: Record<Goal, ReadonlyArray<readonly [number, number]>> = {
  ring:     [[23, 0.6], [26, 0.85], [29, 1], [32, 1.15], [99, 1.25]],
  money:    [[23, 0.95], [29, 1.2], [31, 1.15], [33, 0.95], [99, 0.65]],
  security: [[23, 0.6], [26, 0.85], [28, 1.1], [32, 1.4], [35, 1.15], [99, 0.9]],
  role:     [[23, 1.45], [26, 1.25], [30, 1], [33, 0.95], [99, 0.9]],
  roots:    [[24, 0.5], [28, 0.85], [32, 1.15], [99, 1.3]],
  home:     [[25, 0.5], [29, 0.9], [32, 1.25], [99, 1.6]],
  people:   [[23, 0.9], [30, 1], [99, 1.1]],
  prove:    [[22, 1.2], [27, 1.4], [30, 0.9], [99, 0.4]],
}

/** What has happened to him bends them again. */
export const BY_LIFE = {
  ringWon: 0.5,          // he has a Cup: the next one matters half as much
  ringsWon: 0.4,         // two or more
  ringClose: 1.3,        // lost a final, or a conference final, last spring
  ringNeverOld: 1.12,     // 31 or older without one
  moneyFirst: 1.35,      // has never been paid near his price
  moneyMade: 0.75,       // already among the league's highest paid
  securityHurt: 1.35,    // a long injury in the last year
  securityFringe: 1.2,   // a man who could be out of the league
  roleBlocked: 1.5,      // plays well below where he thinks he belongs
  roleHad: 0.7,          // has the job he wants
  rootsLong: 1.6,        // eight seasons or more with the club
  rootsFair: 1.25,       // five to seven
  rootsNew: 0.35,        // his first or second season here
  rootsCaptain: 1.3,
  rootsDrafted: 1.1,
  peopleTwo: 1.35,       // two close friends in the room, or more
  peopleNone: 0.45,
  proveDown: 1.45,       // a poor year or a long injury behind him, and a deal coming up
  proveRising: 1.15,     // young and getting better
}

/** Days for half the distance between what he believed and what he sees to close. A man learns his minutes in weeks and
 *  a club's direction in months; the GM's word drifts back to "we'll see" over years. */
export const LEARN: Record<Belief, number> = { path: 50, place: 24, word: 500, people: 60, worth: 45 }

/** What he sees when he looks at a club: weights on the roster on paper, the table, the last two springs, the posture. */
export const PATH = { roster: 0.4, table: 0.35, springs: 0.3, contend: 0.1, rebuild: -0.2, rebuildYoung: -0.05, youngUntil: 24 }
/** His place, by how many rungs he plays below (positive) or above where he thinks he belongs. */
export const PLACE = { above: 0.4, level: 0.15, one: -0.35, two: -0.7, three: -0.9, first: 0.1, blocked: -0.12 }
export const PEOPLE = { none: -0.1, one: 0.2, more: 0.4, feud: -0.35, letter: 0.2, mood: 1 / 70 }

export type EventKind =
  | 'rivalIn' | 'rivalOut' | 'heldSpot' | 'kidIn' | 'helpIn' | 'helpOut' | 'friendOut' | 'friendStays' | 'coachOut'
  | 'paidMore' | 'kept' | 'broke' | 'heardBroke' | 'snub' | 'leak' | 'letter' | 'letterLost'
  | 'slump' | 'heater' | 'sat' | 'heard'

/** What an event does: which belief it moves, how far, how many days until half of it has faded, and the goal that
 *  decides how much this man cares. */
export const EVENTS: Record<EventKind, { on: Belief; w: number; fade: number; goal: Goal }> = {
  rivalIn:     { on: 'place', w: -0.32, fade: 60, goal: 'role' },
  rivalOut:    { on: 'place', w: 0.25, fade: 90, goal: 'role' },
  heldSpot:    { on: 'place', w: 0.16, fade: 90, goal: 'role' },
  kidIn:       { on: 'place', w: -0.1, fade: 120, goal: 'role' },
  sat:         { on: 'place', w: -0.2, fade: 60, goal: 'role' },
  helpIn:      { on: 'path', w: 0.24, fade: 120, goal: 'ring' },
  helpOut:     { on: 'path', w: -0.26, fade: 120, goal: 'ring' },
  slump:       { on: 'path', w: -0.14, fade: 35, goal: 'ring' },
  heater:      { on: 'path', w: 0.14, fade: 35, goal: 'ring' },
  friendOut:   { on: 'people', w: -0.35, fade: 120, goal: 'people' },
  friendStays: { on: 'people', w: 0.28, fade: 150, goal: 'people' },
  coachOut:    { on: 'people', w: -0.15, fade: 60, goal: 'role' },
  letter:      { on: 'people', w: 0.3, fade: 365, goal: 'roots' },
  letterLost:  { on: 'people', w: -0.35, fade: 365, goal: 'roots' },
  paidMore:    { on: 'worth', w: 0.25, fade: 200, goal: 'money' },
  kept:        { on: 'word', w: 0.35, fade: 540, goal: 'roots' },
  broke:       { on: 'word', w: -0.6, fade: 900, goal: 'roots' },
  heardBroke:  { on: 'word', w: -0.1, fade: 300, goal: 'roots' },
  snub:        { on: 'word', w: -0.25, fade: 365, goal: 'money' },
  leak:        { on: 'word', w: -0.2, fade: 150, goal: 'roots' },
  heard:       { on: 'word', w: 0.08, fade: 150, goal: 'people' },
}
/** How much more an event means to a man whose goal it touches: `floor` for one who does not care, up to `top`. */
export const REACT = { floor: 0.5, perWeight: 4, top: 1.6, hotTemper: 1.2 }
/** Events kept per man, and how many of one kind. */
export const REMEMBER = { events: 10, sameKind: 3 }

/** Leaving, goal by goal: what an open market would give him, on the scale of -1 to 1. */
export const LEAVE = {
  ring: 0.12,            // he can pick a good club, though not always the best
  money: 0.12, moneyWorth: 0.4, moneyOld: -0.12, oldFrom: 34,
  security: -0.15, securityOld: -0.3, oldRisk: 32,
  role: 0.12, roleFringe: -0.1,
  roots: -0.35,          // times how settled he is
  homeFound: 0.3, homeLeft: -0.6,
  people: -0.1,
  prove: 0.2,
}
export const STAY = { securityPar: 0.08, security: 0.15, rootsBase: 0.15, roots: 0.6, prove: 0.08 }

/**
 * What he thinks July holds for him: how many clubs would call, 0 none to 1 half the league. Anything better elsewhere
 * counts only as far as he thinks somebody will offer it, so a fourth-line man does not leave for a contender that has
 * not phoned. A man few would call is afraid of July; a man everybody wants can afford to see it.
 */
export const CALLS = {
  full: 0.12, none: 1.05,  // his place among the league's jobs (0 the best man, 1 the last job): everybody calls, nobody calls
  oldFrom: 33, oldEach: 0.07, // each year past this, fewer clubs do
  hurt: 0.15, ego: 0.08,   // a long injury; how far an ambitious man flatters himself
  sure: 0.75, least: 0.1,  // from here on he counts on finding it; what a man nobody calls still hopes for
  even: 0.55, risk: 0.34,  // where July neither scares nor tempts him, and how much it can do either
}

export const GAP = {
  scale: 1.6,            // turns the weighted sum into the gap
  inertia: 0.09,         // moving house is work: everybody leans to staying a little
  loyalty: 0.06, ambition: -0.03,
  word: 0.22,            // what the GM's word adds or takes away, whatever he wants
  morale: 0.1,           // a happy or an unhappy man, at the ends
}

/** Where the gap puts him. */
export const LINES = { stay: 0.22, listen: 0.05, market: -0.16, out: -0.3 }
/** He changes his mind slowly: how far past a line he has to be, and how many days between two steps down. */
export const SLOW = { hold: 0.03, daysBetweenSteps: 21 }

export const TABLE = {
  discount: 0.12, discountMax: 0.05, // what a man who wants to stay leaves on the table
  premium: 0.9,          // what each point below the line costs, as a share of his ask
  moneyPar: 0.16, careMin: 0.6, careMax: 2.2, // a man who does not care about money needs far more of it
  premiumMax: 0.6,
  leverage: 0.65,        // a man several clubs would call charges for not being settled: per point short of wanting to stay
  restrictedMax: 0.06,   // a restricted man cannot walk, so he cannot charge for it
  payLever: 0.2,         // the largest overpay the screen calls possible
  rung: 0.4,             // one rung up the lineup, promised or real, on the role scale
  help: 0.35,            // a real addition, promised, on the ring scale
  trustBase: 0.7, trustPer: 0.6, trustMin: 0.1, trustMax: 1.05,
  crowd: 0.15, crowdFree: 2, // each open promise past two makes the next one worth less
  clause: 0.45,          // no-trade protection, on the security and roots scales
  friend: 0.4,
}

export const WAIT = {
  sure: 0.36,            // a man this keen to stay does not wait for anything
  placeBelow: -0.1, pathUnsure: 0.3, worthOver: 0.2, betUntil: 31,
  privatePro: 15, privateShare: 0.3, // professionals who do not talk money during a season
  newCoachDays: 60, arrivedDays: 60,
}

/** Free agents weighing offers (contracts.ts rankOffers): his goals scale the four parts, and the largest pull anything
 *  that is not money may have, as a share of his asking price. */
export const MARKET = { min: 0.35, max: 2.4, pull: 0.03 }

/** Trade consent: how much better the new place must look to him before he gives up the clause. */
export const CONSENT = { bar: 0.12, settled: 0.25, list: 0.0 }
