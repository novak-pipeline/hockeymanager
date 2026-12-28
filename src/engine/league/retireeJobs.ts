/**
 * What a retired man wants to do next.
 *
 * Not everyone stays in the game. Whether he wants a job, and which one, comes
 * from who he was as a player: his drive against the league's, what he has left
 * after a long career, his standing in the room, how he read the game. The
 * answer is the same every time anyone asks, so the profile can show it and the
 * job market can act on it. No dice.
 *
 * A retiree works for a club only when that club hires him: the GM from his
 * profile or the Job Market, an AI club in the summer. Nothing here touches a
 * staff; the career layer owns that.
 *
 * Pure: facts in, a plan out.
 */
import type { Personality } from '@domain'
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderStable, stableSeed } from '@engine/story/prose'
import type { StaffMember } from './staff'

export type RetireeTrack = 'coach' | 'scout' | 'frontOffice' | 'out'
export type RetireeRole = Extract<StaffMember['role'], 'headCoach' | 'assistantCoach' | 'assistantGM' | 'scout'>

export interface RetireeFacts {
  playerId: string
  name: string
  position: string
  age: number
  personality: Personality
  /** Room presence, 1-99, when the database has it. */
  leadership?: number
  /** How he read the game: mean of anticipation and vision, 1-99. */
  hockeySense: number
  careerGames: number
  careerPoints: number
  /** Distinct clubs in his career. */
  clubs: number
  /** Seasons wearing the C. */
  captainYears: number
  /** Seasons since his last as a player. Absent: he has just stopped. */
  yearsOut?: number
  /** One of the great men of a club he played for (its books say so). */
  legend?: boolean
}

export interface RetireePlan {
  track: RetireeTrack
  /** The roles he would take, the one he wants most first. Empty when out. */
  roles: RetireeRole[]
  /** Short label for a table cell. */
  wants: string
  /** One honest sentence for the profile. */
  reason: string
  /** Seasons he wants at home before he works again, counted from his last game. */
  away: number
}

export const RETIREE_ROLE_LABEL: Record<RetireeRole, string> = {
  headCoach: 'Head coach',
  assistantCoach: 'Assistant coach',
  assistantGM: 'Assistant GM',
  scout: 'Scout',
}

const TRACK_LABEL: Record<RetireeTrack, string> = {
  coach: 'Wants to coach',
  scout: 'Wants to scout',
  frontOffice: 'Wants a front-office job',
  out: 'Done with the game',
}

/** Past this age nobody is looking for a first job in hockey. */
export const RETIREE_MAX_AGE = 68
/** Men who kept it short leave no name a club would call. */
export const RETIREE_MIN_GAMES = 150

/** His drive, on the scale of the league he played in. */
export function retireeDrive(p: Personality): number {
  return (p.ambition + p.professionalism + p.determination) / 3
}

/** The median drive across a league, read once per save. Mod databases run far
 *  hotter than generated ones, so the question is always "against whom". */
export function medianDrive(all: Personality[]): number {
  if (all.length === 0) return 10.5
  const xs = all.map(retireeDrive).sort((a, b) => a - b)
  return xs[Math.floor(xs.length / 2)]!
}

/** Who he is, each read on 0 to 1: his traits against the league's own middle, his standing in a room, his eye for the game. */
export interface RetireeReads { room: number; sense: number; ambition: number; pro: number; temper: number }
export function retireeReads(f: Pick<RetireeFacts, 'personality' | 'leadership' | 'hockeySense'>, baseline: number): RetireeReads {
  const unit = (v: number): number => Math.max(0, Math.min(1, v))
  const trait = (v: number): number => unit((v - baseline) / 8 + 0.5)
  const p = f.personality
  return {
    room: unit(((f.leadership ?? (p.professionalism + p.determination) * 2.5) - 30) / 60),
    sense: unit((f.hockeySense - 35) / 55),
    ambition: trait(p.ambition), pro: trait(p.professionalism), temper: trait(p.temperament),
  }
}

/** A career everybody in the league knows. */
export const bigName = (f: Pick<RetireeFacts, 'careerGames' | 'careerPoints' | 'position' | 'legend'>): boolean =>
  f.legend === true || f.careerPoints >= 800 || f.careerGames >= 1100 || (f.position === 'G' && f.careerGames >= 650)

/** Seasons at home first. Long careers wait; a driven man is back at the rink in the fall. A big name never is: he takes a year at
 *  least, unless his own GM talks him out of it. */
export function seasonsAway(f: RetireeFacts, baseline: number): number {
  const n = (stableSeed(`away|${f.playerId}`) % 100) / 100 * 3 + (f.careerGames >= 1000 ? 0.7 : 0) + (bigName(f) ? 0.8 : 0)
    - Math.max(0, (retireeDrive(f.personality) - baseline) / 3)
  return Math.max(bigName(f) ? 1 : 0, Math.min(4, Math.round(n)))
}

const YEARS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

const REASON_POOL: ContentVariant[] = [
  { id: 'ret.coach.captain.a', conditions: { why: 'captain' }, text: `{captainYears} seasons with the C. He wants to stay on the bench side of the boards.` },
  { id: 'ret.coach.captain.b', conditions: { why: 'captain' }, text: `He ran a room for {captainYears} seasons as captain and wants to run one from behind the bench.` },
  { id: 'ret.coach.captain.c', conditions: { why: 'captain' }, text: `Captain for {captainYears} seasons. Coaching is the job he has asked about.` },
  { id: 'ret.coach.room.a', conditions: { why: 'room' }, text: `The room listened to him as a player, and he wants a whistle.` },
  { id: 'ret.coach.room.b', conditions: { why: 'room' }, text: `A voice in every room he played in. He wants to coach.` },
  { id: 'ret.coach.room.c', conditions: { why: 'room' }, text: `Teammates came to him before they went to the coach. He would like that job now.` },
  { id: 'ret.coach.pro.a', conditions: { why: 'pro' }, text: `{gp} games of doing things the right way. He wants to teach it.` },
  { id: 'ret.coach.pro.b', conditions: { why: 'pro' }, text: `A serious pro for {gp} games, and he is asking about coaching jobs.` },
  { id: 'ret.coach.pro.c', conditions: { why: 'pro' }, text: `Not ready to leave the rink after {gp} games. He wants to coach.` },
  { id: 'ret.scout.road.a', conditions: { why: 'road' }, text: `{clubs} clubs in {gp} games. He knows the road and wants to scout.` },
  { id: 'ret.scout.road.b', conditions: { why: 'road' }, text: `He saw the league from {clubs} different rooms and wants to keep watching it for a living.` },
  { id: 'ret.scout.road.c', conditions: { why: 'road' }, text: `{clubs} clubs taught him who can play. Scouting suits him.` },
  { id: 'ret.scout.eye.a', conditions: { why: 'eye' }, text: `He always saw the game a step early. He wants to scout it.` },
  { id: 'ret.scout.eye.b', conditions: { why: 'eye' }, text: `No interest in a bench. He wants a seat in the press box and a notebook.` },
  { id: 'ret.scout.eye.c', conditions: { why: 'eye' }, text: `He read the play well for {gp} games and wants to do it for a living.` },
  { id: 'ret.office.driven.a', conditions: { why: 'driven' }, text: `He wants a desk with a say in it, and he has made that known.` },
  { id: 'ret.office.driven.b', conditions: { why: 'driven' }, text: `He wants the front office and a say in who plays.` },
  { id: 'ret.office.driven.c', conditions: { why: 'driven' }, text: `He is not done competing, and he wants to do it from the front office.` },
  { id: 'ret.back.a', conditions: { why: 'back' }, text: `He said he was done with hockey. That was {yearsOut} seasons ago, and now he is asking around.` },
  { id: 'ret.back.b', conditions: { why: 'back' }, text: `{YearsOut} seasons at home. He would like to work in the game again.` },
  { id: 'ret.back.c', conditions: { why: 'back' }, text: `He stayed away from the rink for {yearsOut} seasons and has changed his mind about it.` },
  { id: 'ret.out.long.a', conditions: { why: 'long' }, text: `{gp} games was enough. He has told people he is done with hockey.` },
  { id: 'ret.out.long.b', conditions: { why: 'long' }, text: `He gave the game {gp} games and does not want a job in it.` },
  { id: 'ret.out.long.c', conditions: { why: 'long' }, text: `After {gp} games he is not taking calls about work.` },
  { id: 'ret.out.short.a', conditions: { why: 'short' }, text: `He never got a long look in the league and has moved on.` },
  { id: 'ret.out.short.b', conditions: { why: 'short' }, text: `A short run in the game. He has moved on to something else.` },
  { id: 'ret.out.short.c', conditions: { why: 'short' }, text: `No club is calling, and he is not waiting by the phone.` },
  { id: 'ret.out.drive.a', conditions: { why: 'noDrive' }, text: `He has no interest in staying around the game.` },
  { id: 'ret.out.drive.b', conditions: { why: 'noDrive' }, text: `Hockey was the job, and the job is over. He is not looking for another.` },
  { id: 'ret.out.drive.c', conditions: { why: 'noDrive' }, text: `He has told people he is finished with the rink.` },
]

/** The plan for one man. `baseline` is the league's median drive. */
export function retireePlan(f: RetireeFacts, baseline: number): RetireePlan {
  const p = f.personality
  // A washed-out kid or a man who barely played: nobody is calling.
  const away = seasonsAway(f, baseline)
  if (f.careerGames < RETIREE_MIN_GAMES) {
    return { track: 'out', away, roles: [], wants: 'Out of the game', reason: renderStable(REASON_POOL, { why: 'short' }, `retiree|${f.playerId}`, {}) }
  }
  const lead = f.leadership ?? (p.professionalism + p.determination) * 2.5

  // Does he want to stay? His drive against the league's, a pull from the room,
  // and a career long enough to have had his fill.
  let stay = retireeDrive(p) - baseline + (lead - 60) / 20 + Math.min(2, f.captainYears * 0.5)
  if (f.careerGames >= 1300) stay -= 2
  else if (f.careerGames >= 1000) stay -= 1
  if (f.age >= 41) stay -= 1
  // Some men who were sure they were finished miss it after a few winters.
  const yearsOut = f.yearsOut ?? 0
  const missed = Math.max(0, Math.min(1.6, (yearsOut - 2) * 0.4))
  const cameRound = stay < 0 && stay + missed >= 0
  stay += missed

  const slots = {
    gp: f.careerGames.toLocaleString('en-US'),
    clubs: String(f.clubs),
    captainYears: String(f.captainYears),
    yearsOut: YEARS[yearsOut] ?? String(yearsOut),
    YearsOut: (YEARS[yearsOut] ?? String(yearsOut)).replace(/^./, (c) => c.toUpperCase()),
  }
  const say = (why: string): string => renderStable(REASON_POOL, { why: cameRound ? 'back' : why }, `retiree|${f.playerId}`, slots)

  if (stay < 0) {
    const why = f.careerGames >= 800 ? 'long' : 'noDrive'
    return { track: 'out', away, roles: [], wants: TRACK_LABEL.out, reason: say(why) }
  }

  // Which job.
  const { room, sense, ambition, pro, temper } = retireeReads(f, baseline)
  const coach = room * 0.55 + pro * 0.25 + temper * 0.2 + Math.min(0.3, f.captainYears * 0.1) + (f.position === 'G' ? 0.12 : 0)
  const scout = sense * 0.6 + (1 - ambition) * 0.4 + (f.clubs >= 4 ? 0.15 : 0) + (f.position === 'G' ? 0.05 : 0)
  const office = ambition * 0.55 + pro * 0.2 + sense * 0.25 + (f.careerGames >= 900 ? 0.05 : 0)

  if (coach >= scout && coach >= office) {
    // A first job behind an NHL bench goes to a man the room already answered to.
    const benchReady = (f.captainYears >= 2 || lead >= 75) && f.careerGames >= 600
    const why = f.captainYears >= 2 ? 'captain' : lead >= 70 ? 'room' : 'pro'
    return {
      track: 'coach',
      away,
      roles: benchReady ? ['assistantCoach', 'headCoach'] : ['assistantCoach'],
      wants: TRACK_LABEL.coach,
      reason: say(why),
    }
  }
  if (scout >= office) {
    return { track: 'scout', away, roles: ['scout'], wants: TRACK_LABEL.scout, reason: say(f.clubs >= 4 ? 'road' : 'eye') }
  }
  return { track: 'frontOffice', away, roles: ['assistantGM', 'scout'], wants: TRACK_LABEL.frontOffice, reason: say('driven') }
}
