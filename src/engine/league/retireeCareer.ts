/**
 * A PLAYER'S SECOND CAREER: what he is worth in a staff job, how the years make him better at it, and when he is ready for
 * the next rung (docs/handoff/RETIREES-TO-STAFF.md; Max, 2026-12-27: "we need work on retired players transitioning to
 * staff").
 *
 * How good he can get follows from who he was: the room for a bench, the eye for scouting, drive and sense for an office.
 * How good he is today follows from the seasons he has put in. A great player starts as green as anybody.
 *
 * Pure: facts in, numbers and words out. The career keeps the record and moves the men.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { stableSeed } from '@engine/story/prose'
import type { RetireeReads, RetireeRole } from './retireeJobs'

/** 'adviser' is the GM's own club legend (adviser.ts): on his record, and no step on any ladder. */
export type SecondJob = RetireeRole | 'gm' | 'adviser'

export interface SecondStint {
  role: SecondJob
  teamId: string
  /** The first season he worked in it. */
  from: number
  /** The last one. Absent: he has the job now. */
  to?: number
  /** At a club outside the league (retireeWorld.ts): he has the job, and would still come if an NHL club called. Additive. */
  world?: true
}

/** On the save, additive: one row for every former player who ever took a job. */
export interface SecondCareer {
  playerId: string
  path: SecondStint[]
}

/** What an old player said the last time the GM rang him. One call a season. On the save, additive. */
export interface OldPlayerCall { playerId: string; season: number; yes: boolean; line: string }

type Line = 'bench' | 'scout' | 'office' | 'none'
const LINE: Record<SecondJob, Line> = { headCoach: 'bench', assistantCoach: 'bench', scout: 'scout', assistantGM: 'office', gm: 'office', adviser: 'none' }
/** What a season in one line of work teaches a man about another. */
const TEACHES: Record<Line, Record<Line, number>> = {
  bench: { bench: 1, scout: 0.25, office: 0.25, none: 0 },
  scout: { bench: 0.25, scout: 1, office: 0.6, none: 0 },
  office: { bench: 0.25, scout: 0.6, office: 1, none: 0 },
  none: { bench: 0, scout: 0, office: 0, none: 0 },
}

/** Full seasons put in before `season`. */
export function seasonsWorked(path: readonly SecondStint[], season: number, roles?: readonly SecondJob[]): number {
  return path.reduce((n, s) => n + ((roles ? !roles.includes(s.role) : s.role === 'adviser') ? 0 : Math.max(0, (s.to !== undefined ? s.to + 1 : season) - s.from)), 0)
}

/** Seasons that count toward this job. */
export function seasonsToward(path: readonly SecondStint[], season: number, role: SecondJob): number {
  // (a smaller league teaches the same work, a little slower)
  return path.reduce((n, s) => n + Math.max(0, (s.to !== undefined ? s.to + 1 : season) - s.from) * TEACHES[LINE[s.role]][LINE[role]] * (s.world ? 0.8 : 1), 0)
}

/** How well he suits the job, 0 to 1. */
export function aptitude(r: RetireeReads, role: SecondJob, f: { captainYears: number; clubs: number }): number {
  const x = LINE[role] === 'bench' ? r.room * 0.42 + r.pro * 0.22 + r.temper * 0.14 + r.sense * 0.22 + Math.min(0.12, f.captainYears * 0.03)
    : LINE[role] === 'scout' ? r.sense * 0.55 + r.temper * 0.2 + r.pro * 0.25 + (f.clubs >= 4 ? 0.08 : 0)
      : r.sense * 0.3 + r.ambition * 0.25 + r.pro * 0.25 + r.room * 0.2
  return Math.max(0, Math.min(1, x))
}

const learned = (n: number): number => 1 - Math.exp(-n / 5)
const clamp = (n: number, lo: number, hi: number): number => Math.round(Math.max(lo, Math.min(hi, n)))

/** 40 to 90: how good he is at the job with this many seasons behind him. The same man always comes out the same. */
export function secondRating(id: string, role: SecondJob, apt: number, seasons: number): number {
  const roll = (k: string): number => (stableSeed(`second|${id}|${LINE[role]}|${k}`) % 1000) / 1000 - 0.5
  // One man in twelve is good at it from the first day. He is no better than the others in the end, only sooner.
  const natural = stableSeed(`natural|${id}|${LINE[role]}`) % 12 === 0 ? 10 : 0
  // A bench of his own, or a front office, is the harder job to walk into.
  const start = 43 + apt * 17 + roll('start') * 8 + natural - (role === 'headCoach' || role === 'assistantGM' ? 3 : 0)
  const best = Math.max(start + 4, 57 + apt * 27 + roll('best') * 14)
  return clamp(start + (best - start) * learned(seasons), 40, 90)
}

/** 30 to 95: his eye. He brings most of it from the ice; the road sharpens it. */
export function secondJudgment(base: number, role: SecondJob, seasons: number): number {
  return clamp(base + Math.max(0, 95 - base) * (LINE[role] === 'bench' ? 0.2 : 0.4) * learned(seasons), 30, 95)
}

/** Seasons behind a bench before a man is trusted with one of his own. */
export const BENCH_SEASONS = 3
/** Seasons scouting or in an office before a club makes him assistant GM, and before he runs one. A big name is given a start sooner. */
export const AGM_SEASONS = 4
export const GM_SEASONS = 7
export const readyForAgm = (path: readonly SecondStint[], season: number, big: boolean): boolean =>
  seasonsToward(path, season, 'assistantGM') >= (big ? AGM_SEASONS * 0.6 * 0.5 : AGM_SEASONS * 0.6)
export const readyForGm = (path: readonly SecondStint[], season: number, big: boolean): boolean =>
  seasonsWorked(path, season, ['assistantGM', 'gm']) >= 2 && seasonsWorked(path, season) >= (big ? GM_SEASONS - 3 : GM_SEASONS)

/* ───────────────────────── words ───────────────────────── */

const v = (id: string, conditions: ContentVariant['conditions'], text: string, text2?: string): ContentVariant =>
  ({ id, ...(conditions ? { conditions } : {}), text, ...(text2 ? { text2 } : {}) })

/** He moves up at another club. ctx: rung 'agm' | 'gm', ours. Slots: {name} {last} {team} {gp} {seasons} ("six seasons"), {was} ("a scout"), {ours}, {old}, {style} (a label that takes no article). */
export const LADDER_POOL: ContentVariant[] = [
  v('lad.agm.a', { rung: 'agm', ours: false }, `{team} name {name} assistant GM`, `He played {gp} games in the league, then worked {seasons} on staff. His last job was as {was}.`),
  v('lad.agm.b', { rung: 'agm', ours: false }, `{name} moves up to assistant GM`, `{last} has {seasons} of staff work behind him since he stopped playing. The {team} give him the office next to the general manager's.`),
  v('lad.agm.c', { rung: 'agm', ours: false }, `A desk for {name} with the {team}`, `He's their new assistant GM. He was {was} until this summer, and a player for {gp} games before that.`),
  v('lad.agm.ours.a', { rung: 'agm', ours: true }, `{name} is an assistant GM now`, `The {team} promoted him after {seasons} on staff. He played {ours} games for us.`),
  v('lad.agm.ours.b', { rung: 'agm', ours: true }, `One of ours moves up: {name}`, `Assistant GM of the {team}. {last} had {ours} games here before he went into staff work.`),
  v('lad.agm.ours.c', { rung: 'agm', ours: true }, `{team} make {name} assistant GM`, `You'll be hearing his voice on trade calls. He was {was} until this summer, and he played {ours} games for this club.`),
  v('lad.gm.a', { rung: 'gm', ours: false }, `{team} name {name} general manager`, `{last} played {gp} games in the league and worked {seasons} on staff to get here. He replaces {old}. The book on him: {style}.`),
  v('lad.gm.b', { rung: 'gm', ours: false }, `{name} gets the {team} job`, `He takes over from {old}. {gp} games as a player, {seasons} on staff, and now a team to run. The word around the league: {style}.`),
  v('lad.gm.c', { rung: 'gm', ours: false }, `From the ice to the big chair: {name}`, `The {team} hire {last} to replace {old}. He was {was} last season. What other clubs say of him: {style}.`),
  v('lad.gm.ours.a', { rung: 'gm', ours: true }, `{name} is the new {team} GM`, `He played {ours} games for us. Now he sits across the table: he replaces {old}. The book on him: {style}.`),
  v('lad.gm.ours.b', { rung: 'gm', ours: true }, `One of ours runs the {team}: {name}`, `{last} takes over from {old} after {seasons} on staff. He had {ours} games here as a player. The word around the league: {style}.`),
  v('lad.gm.ours.c', { rung: 'gm', ours: true }, `{team} hand {name} the keys`, `He replaces {old}. {ours} of his {gp} games were for this club. What other clubs say of him: {style}.`),
]

/** The line under a head coach's hiring when he used to play. ctx: ours. Slots: {last} {gp} {seasons} {ours}. */
export const BENCH_TAIL_POOL: ContentVariant[] = [
  v('bnt.a', { ours: false }, `{last} played {gp} games in the league and has worked {seasons} on staff since.`),
  v('bnt.b', { ours: false }, `He spent {seasons} on staff to get here, after {gp} games as a player.`),
  v('bnt.c', { ours: false }, `{gp} games on the ice, {seasons} on staff, and now a bench of his own for {last}.`),
  v('bnt.ours.a', { ours: true }, `{last} played {ours} games for us, and has worked {seasons} on staff since he stopped.`),
  v('bnt.ours.b', { ours: true }, `You know {last}: {ours} games here as a player. He spent {seasons} on staff to get this job.`),
  v('bnt.ours.c', { ours: true }, `{ours} of his {gp} games were for this club. {last} has {seasons} of staff work behind him.`),
]

/** The GM rings a man who played for him. ctx: yes 'yes' | 'no', why. Slots: {job} {rather} ("a scout"). */
export const OLD_PLAYER_CALL_POOL: ContentVariant[] = [
  v('opc.y.club.a', { yes: 'yes', why: 'club' }, `"For you? Yes. I still drive past the rink the long way."`),
  v('opc.y.club.b', { yes: 'yes', why: 'club' }, `"I wouldn't do it for another club. When do you want me there?"`),
  v('opc.y.club.c', { yes: 'yes', why: 'club' }, `"I kept my key card, you know. I'm in."`),
  v('opc.y.role.a', { yes: 'yes', why: 'role' }, `"That's the one I'd have asked for. Yes."`),
  v('opc.y.role.b', { yes: 'yes', why: 'role' }, `"I've been hoping somebody would think of me for that. Yes."`),
  v('opc.y.role.c', { yes: 'yes', why: 'role' }, `"I'd be {job}? All right. Send me the paper."`),
  v('opc.y.game.a', { yes: 'yes', why: 'game' }, `"I've run out of things to fix in the garage. Yes, I'll come."`),
  v('opc.y.game.b', { yes: 'yes', why: 'game' }, `"I'd have to start from zero. That's fine. I've done it before."`),
  v('opc.y.game.c', { yes: 'yes', why: 'game' }, `"I miss it more than I thought I would. Yes."`),
  // An adviser has no whistle to learn and no road to live on.
  v('opc.y.game.la', { yes: 'yes', why: 'game', light: true }, `"I don't need a title. If you've got something for me to do, I'll come in."`),
  v('opc.y.game.lb', { yes: 'yes', why: 'game', light: true }, `"A few days a week? I can do that. Yes."`),
  v('opc.y.game.lc', { yes: 'yes', why: 'game', light: true }, `"Give me real work and I'm yours. I won't come in to shake hands."`),
  v('opc.n.fam.la', { yes: 'no', why: 'family', light: true }, `"I've only just got to know my own kids. No."`),
  v('opc.n.fam.lb', { yes: 'no', why: 'family', light: true }, `"We've settled down here, and I like it. I'm staying home."`),
  v('opc.n.fam.lc', { yes: 'no', why: 'family', light: true }, `"You had me for all those winters. My family gets these ones."`),
  v('opc.n.rest.a', { yes: 'no', why: 'rest' }, `"Not yet. I promised myself a winter without a schedule. Ask me next year."`),
  v('opc.n.rest.b', { yes: 'no', why: 'rest' }, `"It's too soon. I still wake up at game time. Try me again in a year."`),
  v('opc.n.rest.c', { yes: 'no', why: 'rest' }, `"I'm not ready to go back in a rink every day. I will be, just not this season."`),
  v('opc.n.done.a', { yes: 'no', why: 'done' }, `"It's good to hear from you. But I meant it. I'm done with hockey."`),
  v('opc.n.done.b', { yes: 'no', why: 'done' }, `"No. I watch on television and I turn it off when I like. I'm keeping it that way."`),
  v('opc.n.done.c', { yes: 'no', why: 'done' }, `"You're kind to ask. I don't want another job in the game."`),
  v('opc.n.fam.a', { yes: 'no', why: 'family' }, `"I make breakfast here now. They'd never forgive me. No."`),
  v('opc.n.fam.b', { yes: 'no', why: 'family' }, `"We've finally stopped moving. I can't ask them to start again."`),
  v('opc.n.fam.c', { yes: 'no', why: 'family' }, `"I'd be on the road for half the winter again. My family has had enough of that."`),
  v('opc.n.mon.a', { yes: 'no', why: 'money' }, `"I don't need the work, and somebody else does. Give it to him."`),
  v('opc.n.mon.b', { yes: 'no', why: 'money' }, `"I'm all right for money. If I came back it would have to be for something I couldn't stop thinking about, and this isn't it."`),
  v('opc.n.mon.c', { yes: 'no', why: 'money' }, `"I get to say no to things these days. I'm going to say no to this one."`),
  v('opc.n.role.a', { yes: 'no', why: 'role' }, `"Not as {job}. If it was {rather}, we could talk."`),
  v('opc.n.role.b', { yes: 'no', why: 'role' }, `"Me, {job}? No. I've thought about being {rather}, though."`),
  v('opc.n.role.c', { yes: 'no', why: 'role' }, `"That's not the job for me. Being {rather}, that I'd think about."`),
  v('opc.n.tre.a', { yes: 'no', why: 'treated' }, `"You broke your word to me when I played for you. No."`),
  v('opc.n.tre.b', { yes: 'no', why: 'treated' }, `"I remember what you promised me, and what I got. Find somebody else."`),
  v('opc.n.tre.c', { yes: 'no', why: 'treated' }, `"I don't think so. You told me one thing and did another, and I haven't forgotten it."`),
]

/** An old player of the club rings the GM looking for work. ctx: want. Slots: {here} {years} ("two seasons"). */
export const OLD_PLAYER_RINGS_POOL: ContentVariant[] = [
  v('opr.coach.a', { want: 'coach' }, `It's been {years} since I stopped, and I've started drawing drills on the backs of envelopes. I want to coach. I'll take whatever job you have on the bench, and I'd like it to be yours. You know me: {here} games in your sweater.`),
  v('opr.coach.b', { want: 'coach' }, `I'm calling you first. I'm ready to work again, and I want to coach. I know I'd be starting at the bottom. After {here} games for you I didn't want to ask anybody else before I asked you.`),
  v('opr.coach.c', { want: 'coach' }, `Do you need an assistant? I've had {years} at home and I'm no use there. I'd like to come back and work with the players.`),
  v('opr.scout.a', { want: 'scout' }, `I've been going to junior games on my own, buying a ticket and everything. I may as well get paid for it. Have you got room for a scout who played {here} games for you?`),
  v('opr.scout.b', { want: 'scout' }, `It's been {years}. I'd like to scout, and I'd like to do it for the club I played for. I'll drive anywhere you send me.`),
  v('opr.scout.c', { want: 'scout' }, `I still can't watch a game without taking notes. If you're looking for a scout, I'm looking for a job. I wanted to try you before I tried the others.`),
  v('opr.office.a', { want: 'frontOffice' }, `I want to learn your side of it. The office, the contracts, the drafts. I had {here} games for you as a player, and I'd like to start with you. Scouting is fine if that's what you have.`),
  v('opr.office.b', { want: 'frontOffice' }, `One day I'd like your job. I'm told I have to begin somewhere, so I'm calling. It's been {years} since I played, and I'm ready to put in the hours.`),
  v('opr.office.c', { want: 'frontOffice' }, `I've had {years} to think about what comes next, and it's a front office. I'd rather learn it from you than from a stranger. Is there anything?`),
]
