/**
 * RETIREMENT TALKS: one of the GM's own men has decided to stop, and he tells
 * the GM before he tells anybody else (Max, 2026-12-27: "player that plans on
 * retiring reach out to you first, with option to give them a job but its not
 * guaranteed they will want one in retirement").
 *
 * The GM can wish him well, offer him a job in the organisation, or ask him for
 * one more year. What he answers comes from who he is: what he wants to do next
 * (retireeJobs.ts), the job on offer, his years with the club, how the GM has
 * treated him, his age, his money and his family. The odds are never shown.
 *
 * Pure: facts and one roll in, an answer and its reason out.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import type { RetireePlan, RetireeRole } from './retireeJobs'

export type LeavingWhy = 'hurt' | 'cup' | 'minutes' | 'age' | 'body'

/** Why he is stopping, off the season he just had. */
export function leavingWhy(f: { hurt: boolean; wonCup: boolean; age: number; games: number; clubGames: number }): LeavingWhy {
  if (f.hurt) return 'hurt'
  if (f.wonCup) return 'cup'
  if (f.games < f.clubGames * 0.55) return 'minutes'
  return f.age >= 39 ? 'age' : 'body'
}

export interface RetireeMind {
  plan: Pick<RetireePlan, 'track' | 'roles'>
  age: number
  determination: number
  ambition: number
  /** The league's median for a trait. */
  baseline: number
  gamesHere: number
  /** Promises the GM kept to him, less the ones he broke. */
  word: number
  morale: number
  /** His last salary as a share of the cap: a rich man does not need the work. */
  payShare: number
  /** How hard home pulls, 0-1, and whether home is another country. */
  family: number
  abroad: boolean
  /** Seasons since he stopped, when the GM rings him later. Absent: he is stopping now. */
  yearsOut?: number
}

export type JobNo = 'done' | 'role' | 'family' | 'money' | 'treated'
export type JobYes = 'club' | 'role' | 'game'
export type JobAnswer = { yes: true; why: JobYes } | { yes: false; why: JobNo }

const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x))

/** Does he take the job? */
export function jobAnswer(m: RetireeMind, role: RetireeRole | 'adviser', roll: number): JobAnswer {
  // A few days a week for the club that made him: anybody can want that, and it leaves him at home most nights.
  const light = role === 'adviser'
  const wants = light ? 0.7 : m.plan.roles[0] === role ? 1.3 : m.plan.roles.includes(role) ? 0.7 : 0
  const against: Record<JobNo, number> = {
    // A man is surest of it on the day he stops.
    done: m.plan.track === 'out' ? Math.max(0.5, 1.9 - 0.4 * (m.yearsOut ?? 0)) : 0,
    role: !light && m.plan.track !== 'out' && wants === 0 ? 1.1 : 0,
    family: m.family * (m.abroad ? 1.3 : 0.8) * (light ? 0.6 : 1) + (m.age >= 41 ? 0.2 : 0),
    money: Math.min(0.7, m.payShare * 7),
    treated: Math.max(0, -m.word * 0.6) + Math.max(0, (50 - m.morale) / 50),
  }
  const pull = wants + Math.min(1, m.gamesHere / 400) * 0.9 + Math.max(0, m.word) * 0.4 + Math.max(0, (m.morale - 50) / 50) * 0.5
    + (m.ambition - m.baseline) / 12
  const total = pull - Object.values(against).reduce((a, b) => a + b, 0)
  if (roll < sigmoid(total * 1.4)) return { yes: true, why: m.gamesHere >= 300 ? 'club' : wants >= 1 ? 'role' : 'game' }
  const why = (Object.keys(against) as JobNo[]).sort((a, b) => against[b] - against[a])[0]!
  return { yes: false, why }
}

/** Does he play one more year when his GM asks? */
export function oneMoreYear(m: RetireeMind, f: { why: LeavingWhy; contender: boolean }, roll: number): boolean {
  const s = (38 - m.age) * 0.35 + (m.determination - m.baseline) / 5 + (f.contender ? 0.6 : 0)
    + Math.min(1, m.gamesHere / 400) * 0.4 + m.word * 0.3 + (m.morale - 50) / 60
    - (f.why === 'hurt' ? 1.4 : f.why === 'cup' ? 0.7 : f.why === 'minutes' ? 0.2 : 0) - m.family * 0.8 - 0.5
  return roll < sigmoid(s)
}

const v = (id: string, conditions: ContentVariant['conditions'], text: string): ContentVariant => ({ id, ...(conditions ? { conditions } : {}), text })

/** He tells the GM. First person: this is what he says. Slots: {age} {gp} {here} {team} {games}. */
export const LEAVING_POOL: ContentVariant[] = [
  v('rtk.hurt.a', { why: 'hurt' }, `I wanted you to hear it from me first. I'm finished. I've been getting treatment every morning just to skate, and I can't do another summer of it. That's {gp} games. It'll have to be enough.`),
  v('rtk.hurt.b', { why: 'hurt' }, `I haven't told the guys yet. The doctors say I could come back, and I told them I won't. I'm {age}. I'd like to be able to skate with my kids one day.`),
  v('rtk.hurt.c', { why: 'hurt' }, `This injury made the decision for me. I'm retiring. I didn't want you to read it somewhere, so you're the first call.`),
  v('rtk.cup.a', { why: 'cup' }, `I'm not going to top that. We won it, I'm {age}, and I'd like that to be the last game I ever played. Nobody else knows yet.`),
  v('rtk.cup.b', { why: 'cup' }, `I made up my mind on the ice, with the thing in my hands. That was the last one. {gp} games, and I get to go out a champion. I wanted to tell you before anybody.`),
  v('rtk.cup.c', { why: 'cup' }, `How many guys get to leave like this? I'm retiring. You should have the summer to plan for it, so I came to you first.`),
  v('rtk.min.a', { why: 'minutes' }, `I dressed for {games} games this year. I know what that means, and I don't want to hang around for ten. I'm calling it a career.`),
  v('rtk.min.b', { why: 'minutes' }, `I used to be annoyed when I sat out. This year I caught myself being fine with it. That's how I knew. I'm done, and you're the first person I've told here.`),
  v('rtk.min.c', { why: 'minutes' }, `{games} games this season. The kids are faster and they need the ice. I'm retiring, and I'd rather say it to you than have you say it to me.`),
  v('rtk.age.a', { why: 'age' }, `I'm {age}. I've been telling my wife "one more year" for a while now, and this time I didn't say it. I'm retiring. You're the first to know.`),
  v('rtk.age.b', { why: 'age' }, `{gp} games. I looked it up last night, which is probably a sign. I'm hanging them up, and I wanted you to know before the league does.`),
  v('rtk.age.c', { why: 'age' }, `I cleaned out my stall this week and took everything. I think you can guess. {age} is old enough. I'm done playing.`),
  v('rtk.body.a', { why: 'body' }, `I can still play. I just can't get ready to play any more, not eighty times a year. I'm retiring. I haven't told anyone else in the room.`),
  v('rtk.body.b', { why: 'body' }, `It takes me until noon to feel right after a game now. I'm {age}, I've had {gp} of them, and I'm going to stop. I wanted to say it to you myself before it gets out.`),
  v('rtk.body.c', { why: 'body' }, `I've thought about it since the last game and I keep landing in the same place. I'm finished. You should hear it before the papers do.`),
]

/** His answer to a job. ctx: yes 'yes' | 'no', why. Slots: {job} ("an assistant coach"), {rather}, {last}. */
export const JOB_ANSWER_POOL: ContentVariant[] = [
  v('rjb.y.club.a', { yes: 'yes', why: 'club' }, `"I didn't want to work anywhere else. When do I start?"`),
  v('rjb.y.club.b', { yes: 'yes', why: 'club' }, `"I know every person in this building. Yes. I'd like that a lot."`),
  v('rjb.y.club.c', { yes: 'yes', why: 'club' }, `"I was hoping you'd ask. I'm not ready to hand in my parking pass."`),
  v('rjb.y.role.a', { yes: 'yes', why: 'role' }, `"That's the job I wanted. I'll be there in July."`),
  v('rjb.y.role.b', { yes: 'yes', why: 'role' }, `"I've been thinking about exactly that for two years. Yes."`),
  v('rjb.y.role.c', { yes: 'yes', why: 'role' }, `"You mean it? Then yes. I'll do it properly."`),
  v('rjb.y.game.a', { yes: 'yes', why: 'game' }, `"I wouldn't know what to do with myself in October anyway. All right, I'm in."`),
  v('rjb.y.game.b', { yes: 'yes', why: 'game' }, `"I'd have to learn it from the start. I can do that. Yes."`),
  v('rjb.y.game.c', { yes: 'yes', why: 'game' }, `"It keeps me at the rink. That's all I need to hear."`),
  v('rjb.n.done.a', { yes: 'no', why: 'done' }, `"Thank you, but no. When I say I'm done, I mean with all of it."`),
  v('rjb.n.done.b', { yes: 'no', why: 'done' }, `"That's kind. I don't want to be at a rink next winter. Not in any job."`),
  v('rjb.n.done.c', { yes: 'no', why: 'done' }, `"No. I've lived by a schedule on a wall since I was sixteen. I want to see what a February is like."`),
  v('rjb.n.role.a', { yes: 'no', why: 'role' }, `"I don't see myself as {job}. If I stay in the game I'd want to be {rather}."`),
  v('rjb.n.role.b', { yes: 'no', why: 'role' }, `"Not that one. I'd be bad at it and we'd both know by Christmas. Being {rather}, that I'd think about."`),
  v('rjb.n.role.c', { yes: 'no', why: 'role' }, `"I appreciate it, but {job} isn't me. I always pictured myself as {rather}."`),
  v('rjb.n.fam.a', { yes: 'no', why: 'family' }, `"I promised them at home. They've moved for me enough times. I can't come back and say I took another job."`),
  v('rjb.n.fam.b', { yes: 'no', why: 'family' }, `"Ask me and I'd say yes. Ask my family and it's no, and it's their turn."`),
  v('rjb.n.fam.c', { yes: 'no', why: 'family' }, `"I've missed too many birthdays for this game already. I'm going home."`),
  v('rjb.n.mon.a', { yes: 'no', why: 'money' }, `"I've been lucky. I don't need to work, and I'd be taking the job from somebody who does. No, but thank you."`),
  v('rjb.n.mon.b', { yes: 'no', why: 'money' }, `"The game paid me well enough that I get to pick what I do next. I don't think I'd pick this. Not now."`),
  v('rjb.n.mon.c', { yes: 'no', why: 'money' }, `"I don't have to do anything next year. I'd like to find out what that's like."`),
  v('rjb.n.tre.a', { yes: 'no', why: 'treated' }, `"I don't think you and I would work well together. Let's leave it there."`),
  v('rjb.n.tre.b', { yes: 'no', why: 'treated' }, `"After this last year? No. I came to tell you because it's the right way to do it, that's all."`),
  v('rjb.n.tre.c', { yes: 'no', why: 'treated' }, `"I'll pass. I haven't been happy here for a while, and I think you know that."`),
]

/** His answer to one more year. ctx: yes, signed ('yes' = he is under contract). */
export const ONE_MORE_POOL: ContentVariant[] = [
  v('rom.y.s.a', { yes: 'yes', signed: 'yes' }, `"One more. I'll play out the contract. Don't tell anyone I was in here."`),
  v('rom.y.s.b', { yes: 'yes', signed: 'yes' }, `"You really want me back? All right. I'm under contract, so I'll see you at camp."`),
  v('rom.y.s.c', { yes: 'yes', signed: 'yes' }, `"I had the speech written and everything. Fine. One more year."`),
  v('rom.y.u.a', { yes: 'yes', signed: 'no' }, `"One more, then. I need a contract, so call my agent. I won't make it hard."`),
  v('rom.y.u.b', { yes: 'yes', signed: 'no' }, `"If you want me, I'll play. My deal is up, so you'll have to put it on paper."`),
  v('rom.y.u.c', { yes: 'yes', signed: 'no' }, `"I had the speech written and everything. Fine. Send my agent something and I'll skate this summer."`),
  v('rom.n.a', { yes: 'no' }, `"It means something that you asked. But no. I'd be doing it for you and not for me."`),
  v('rom.n.b', { yes: 'no' }, `"No. If I had one more in me I wouldn't be sitting here."`),
  v('rom.n.c', { yes: 'no' }, `"I went over that a hundred times before I came to you. I'm done playing."`),
]
