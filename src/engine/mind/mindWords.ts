/**
 * What a man's mind sounds like (game-writing skill): his wants, where he stands and why, what would move him, and what
 * his side says across the table. Every line is chosen by the fact that decided it (mind.ts), so a reason on screen is the
 * reason he acts on. No numbers from the mind, no percentages, no ratings.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderStable } from '@engine/story/prose'
import type { Driver, GoalWhy, Lever, Mind, MindFacts, WaitWhy } from './mind'
import type { Goal } from './mindTable'

const pool = (prefix: string, lines: string[]): ContentVariant[] => lines.map((text, i) => ({ id: `mind.${prefix}.${i}`, text }))
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const num = (n: number): string => NUM[n] ?? String(n)
const last = (n: string): string => n.trim().split(/\s+/).slice(1).join(' ') || n

export const GOAL_LABEL: Record<Goal, string> = {
  ring: 'Winning a Cup', money: 'Being paid his worth', security: 'Years and security', role: 'A bigger job', roots: 'Staying where he is',
  home: 'Going home', people: 'The people around him', prove: 'Betting on himself',
}
/** A man who has the job he wants does not want a bigger one. */
export const goalLabel = (key: Goal, f: Pick<MindFacts, 'rung' | 'self'>): string => key === 'role' && f.rung <= f.self ? 'Keeping his job' : GOAL_LABEL[key]

const WHY: Record<GoalWhy, string[]> = {
  ringNever: ['He is {age} and has never won one.', '{Age} years old, no Cup, and he counts the springs he has left.'],
  ringClose: ['He got close last spring and lost.', 'Last spring ended a round or two short, and it has stayed with him.'],
  ringHunger: ['He has not won a Cup yet.', 'No Cup so far. He wants to play for one.'],
  ringAgain: ['He has won it before and wants the feeling again.', 'He has a ring. He would like company for it.'],
  moneyFirst: ['His pay is well under what men like him earn.', 'He has never been paid near what he brings.'],
  moneyLast: ['At {age}, the next deal is likely his last big one.', 'This is the contract that has to carry him. He is {age}.'],
  moneyWorth: ['He wants what the market pays men like him.', 'He knows what others at his level make.'],
  securityHurt: ['A long injury has him thinking about years, not dollars.', 'He has been hurt, and he wants the next deal to last.'],
  securityFringe: ['A job in this league is not a given for him.', 'He knows how fast a man at his level is out of work.'],
  securityAge: ['He is {age} and wants the years settled.', 'At {age} he would rather have term than a big year.'],
  security: ['He would sleep better with some years on paper.', 'He likes to know where he will be playing.'],
  roleBlocked: ['He plays {rung} and thinks he belongs higher.', 'He is on {rung}. He sees himself above it.', 'He is {out} and thinks he can play here.'],
  roleYoung: ['He is {age} and wants the ice time to grow.', 'He is {age}. Minutes matter more to him than anything on paper.'],
  role: ['He wants to matter in the lineup.', 'He wants a job that counts, no lower than {rung}.'],
  rootsHome: ['He is playing close to where he grew up.', 'He is from around here, and it matters to him.'],
  rootsCaptain: ['He wears the C here.', 'He is the captain, and this is his team.'],
  rootsLong: ['This is season {seasonth} for him here.', 'He has {years} seasons in with this club.'],
  roots: ['He likes it here and does not enjoy moving.', 'He would rather not pack up again.'],
  homeClub: ['The {homeClub} play near where he grew up.', 'He grew up near the {homeClub}.'],
  homeLand: ['The {homeOffer} want him back home.', 'There is a place for him at home with the {homeOffer}.'],
  peopleFriends: ['{friend} is a close friend in that room.', 'He and {friend} are close.'],
  people: ['Who he sits next to matters to him.', 'He wants a room he likes walking into.'],
  proveDown: ['He has a hard year to put behind him.', 'He wants to show the last year was not him.'],
  proveRising: ['He is {age}, getting better, and thinks the price goes up.', 'He believes his best number is still to come.'],
  prove: ['He backs himself to be worth more in a year or two.', 'A short deal does not scare him.'],
}

/** Every slot the lines use, from the facts alone. */
export function slotsOf(f: MindFacts): Record<string, string> {
  const rungWord = f.goalie ? (f.rung === 1 ? "the starter's job" : "the backup's job") : ['the first', 'the second', 'the third', 'the fourth'][Math.min(3, f.rung - 1)]!
  // Not in the line-up at all: no line to name, and the lines that name one are not used.
  const out = f.rung > (f.goalie ? 2 : f.outAt ?? 4)
  const spring = f.club.springs[0]
  const n = f.seasons + (f.season === 'games' || f.season === 'playoffs' ? 1 : 0)
  return {
    name: f.name, last: last(f.name), age: String(f.age), Age: String(f.age), club: f.club.name, years: f.seasons >= 4 ? num(f.seasons) : '', seasonth: num(Math.max(1, n)),
    rung: out ? '' : rungWord, out: out ? (f.farm ? 'on the farm' : f.goalie ? 'the third goalie' : 'out of the lineup') : '', ahead: f.ahead?.name ?? '', aheadUntil: f.ahead?.until ? String(f.ahead.until) : '',
    friend: f.friends[0] ?? '', homeClub: f.homeClub?.name ?? '', homeOffer: f.homeOffer ?? '',
    spring: spring === undefined ? '' : spring >= 1 ? 'won the Cup' : spring >= 0.8 ? 'lost the final' : spring >= 0.55 ? 'lost in the conference final' : spring >= 0.3 ? 'went out in the second round' : spring >= 0 ? 'went out in the first round' : 'missed the playoffs',
    due: f.promise ? f.promise.due : '', promise: f.promise ? f.promise.text : '',
  }
}
/** "the second line" for a forward, "the second pair" for a defenceman. */
const say = (f: MindFacts, isD: boolean, lines: string[], key: string, extra: Record<string, string> = {}): string => {
  const sl = { ...slotsOf(f), ...extra }
  if (!f.goalie && sl.rung) sl.rung = `${sl.rung} ${isD ? 'pair' : 'line'}`
  // A line that needs a name the facts do not have is never picked.
  const ok = lines.filter((t) => [...t.matchAll(/\{(\w+)\}/g)].every((m) => sl[m[1]!] !== undefined && sl[m[1]!] !== ''))
  return renderStable(pool(key.split('|')[0]!, ok.length ? ok : ['']), {}, `${f.id}|${key}`, sl)
}

export const wantWhy = (f: MindFacts, isD: boolean, why: GoalWhy): string => say(f, isD, WHY[why], `why.${why}`)

/* ───────────────────────── why he stays, why he goes ───────────────────────── */

type Tone = 'stay' | 'go'
const PULL: Record<Driver, Record<Tone, string[]>> = {
  ring: {
    stay: ['He thinks the {club} can win.', 'He looks at this roster and sees a run in it.', 'He believes a Cup is possible here.'],
    go: ['He does not see the {club} winning any time soon.', 'He wants to win, and he does not see it coming here.', 'He has looked at where the {club} are headed, and it is not where he wants to spend his next years.'],
  },
  money: {
    stay: ['The market has little to offer him that you cannot.', 'He is not chasing the last dollar.'],
    go: ['He thinks the open market will pay him more.', 'He wants to hear what others would pay.', 'He believes July would bring a bigger number than June.'],
  },
  security: {
    stay: ['He would rather have a deal in hand than wait for July.', 'He does not want to gamble with his next contract.', 'He wants to know where he will be next year, and here is fine with him.', 'He has no interest in a summer without a contract.', 'He is {age} and would like this settled.'],
    go: ['He wants more years than he expects to get here.', 'He is looking for the longest deal he can find.'],
  },
  role: {
    stay: ['He has a job he likes here.', 'He is on {rung}, and that is what he came to play.', 'He likes his minutes.'],
    go: ['He is stuck on {rung} and thinks he can play higher somewhere else.', '{ahead} is ahead of him and he does not see that changing.', 'He wants a bigger job than {rung}.', 'He is {out} and thinks he can play regularly somewhere else.'],
  },
  roots: {
    stay: ['His life is here. He has {years} seasons in with the {club}.', 'He is settled and does not want to move.', 'This is his club, and he would like to keep it that way.'],
    go: ['Nothing ties him to the place yet.', 'He has not been here long enough for it to feel like home.'],
  },
  home: {
    stay: ['He is from around here, and that counts.', 'He plays close to where he grew up and does not want to give that up.'],
    go: ['He would like to play closer to where he grew up, and the {homeClub} are there.', 'The {homeOffer} have offered him a way home.'],
  },
  people: {
    stay: ['He likes this room.', '{friend} is here, and so are the people he likes playing with.'],
    go: ['The room is not what it was for him.', 'He has nobody close to him left in there.'],
  },
  prove: {
    stay: ['He thinks this is a good place to show what he is.', 'He can raise his price here as well as anywhere.'],
    go: ['He thinks he will be worth more in a year and wants to keep his hands free.', 'He would rather bet on himself than sign early.'],
  },
  word: {
    stay: ['You have kept your word with him.', 'He trusts what you tell him.'],
    go: ['He does not trust what he is told here.', 'He has heard promises from you before.'],
  },
  mood: {
    stay: ['He is happy at the rink.', 'He is enjoying his hockey.'],
    go: ['He has not been happy for a while.', 'He is not enjoying it here right now.'],
  },
}
/** What the event behind a belief adds, when there is one. */
const EVENT_LINE: Record<string, string[]> = {
  rivalIn: ['You brought in {x} at his position, and he read it as a sign.', '{x} arrived and plays where he plays.'],
  rivalOut: ['{x} left, and he sees the room that opened.', 'With {x} gone there is a spot he wants.'],
  heldSpot: ['He worried about his place for a while. His minutes have held.', 'He kept his job through the changes.'],
  kidIn: ['He has noticed {x} coming through behind him.'],
  sat: ['He has been scratched, and he has not forgotten it.'],
  helpIn: ['Bringing in {x} told him you are going for it.', 'He liked the {x} move.'],
  helpOut: ['Losing {x} told him where this is going.', 'He did not like seeing {x} leave.'],
  slump: ['The last few weeks of results have not helped.'],
  heater: ['The run you have been on has helped.'],
  friendOut: ['{x} is gone, and they were close.', 'He lost a friend in the room when {x} left.'],
  friendStays: ['{x} signed on again, and that helped.'],
  coachOut: ['The coach who played him is gone.'],
  letter: ['The letter on his sweater means something to him.'],
  letterLost: ['You took the letter off his sweater.'],
  paidMore: ['{x} makes more than he does, and he can count.', 'He saw what {x} got.'],
  kept: ['You told him something once and did it.'],
  broke: ['You made him a promise and did not keep it.'],
  heardBroke: ['He heard about a promise you broke to a teammate.'],
  snub: ['Talks with his agent broke off once already.'],
  leak: ['He has read his own name in trade talk.'],
  heard: ['He was glad you sat down with him.'],
}

/** He has the job he wants and still leans away over it: it is the next months he does not trust. */
const UNSURE = ['He has the minutes now. He does not trust them to last.', 'He is not sure his job here is safe.', 'He thinks somebody else could have his spot by next year.']
/** Few clubs would call him, or many would, and that is what decides it. */
const FEW = ['He is not sure who else would call.', 'He does not want to be the man still looking in August.', 'He knows how quickly the jobs go in July.', 'He would rather sign here than wait for a phone to ring.']
const MANY = ['Plenty of clubs would call him on July 1, and he knows it.', 'He would have his pick of clubs in July.', 'He wants to hear what others would pay.']
/** The one or two sentences that say why he stands where he does. The same facts that decided it. */
export function reasonLine(f: MindFacts, isD: boolean, m: Mind): string {
  const staying = m.stance === 'stay' || m.stance === 'listen'
  const d = staying ? m.forStay : m.forGo
  const base = say(f, isD, !staying && d === 'role' && f.rung <= f.self ? UNSURE : f.free && staying && d === 'security' && f.calls < 0.4 ? FEW : f.free && !staying && d === 'money' && f.calls > 0.8 ? MANY : PULL[d][staying ? 'stay' : 'go'], `pull.${d}.${staying ? 's' : 'g'}|${f.on >> 6}`)
  const ev = m.event ? say(f, isD, EVENT_LINE[m.event.k] ?? [], `event.${m.event.k}|${m.event.on}`, { x: m.event.x ?? '' }) : ''
  return ev ? `${base} ${ev}` : base
}

/* ───────────────────────── where he stands ───────────────────────── */

export const STANCE_LABEL = { stay: 'Wants to stay', listen: 'Will listen', wait: 'Not ready to talk', market: 'Leaning to the market', gone: 'Not coming back', bridge: 'Wants a short deal', unsure: 'Not saying', home: 'Has an offer from home', retire: 'Retiring', holds: 'Wants something settled first' } as const
export type StanceLabel = keyof typeof STANCE_LABEL

export function stanceKey(f: MindFacts, m: Mind): StanceLabel {
  if (m.option === 'retire') return 'retire'
  if (m.option === 'home') return 'home'
  if (m.wait) return 'wait'
  if (!f.free) return m.stance === 'market' || m.stance === 'gone' ? 'holds' : m.option === 'bridge' ? 'bridge' : m.stance
  return m.stance
}

const WAIT_LINE: Record<WaitWhy, string[]> = {
  arrived: ['He just got here. He wants to see what this is first.', 'He has only been here a few weeks and will not talk about years yet.'],
  promise: ['You promised him something. He wants to see it done before he signs anything.', 'He is waiting on what you promised him.'],
  coach: ['He wants to see how the new coach uses him.', 'There is a new coach. He wants a few months under him first.'],
  place: ['He wants to know what his job is here before he commits to it.', 'He will talk when he knows where he fits in the lineup.'],
  path: ['He wants to see how good this team is first.', 'He wants to see where the season goes before he ties himself to it.'],
  bet: ['He thinks a good season makes him more expensive, and he is willing to find out.', 'He would rather play the year and let the number go up.'],
  private: ['He does not talk contract during the season. It is the same every year.', 'He keeps contract talk out of the season.'],
}
export const waitLine = (f: MindFacts, isD: boolean, why: WaitWhy): string => say(f, isD, WAIT_LINE[why], `wait.${why}`)
export function waitUntil(m: NonNullable<Mind['wait']>): string {
  return m.until === 'weeks' ? 'in a few weeks' : m.until === 'january' ? 'after January 1' : m.until === 'due' && m.date ? `after ${m.date}` : 'when the season is over'
}

/* ───────────────────────── what would move him ───────────────────────── */

const LEVER: Record<Lever['key'], string[]> = {
  role: ['A bigger job than {rung}, promised and then given.', 'A regular job, promised and then given. He is {out} now.'],
  minutes: ['More ice time. He has to see it, because he will not take your word for it.'],
  help: ['A real addition to this team, promised with a date on it.'],
  win: ['Winning. A good run would change how he sees this club.'],
  clause: ['A no-trade clause, so he knows he is staying.'],
  friend: ['Signing {x} again. The two are close.'],
  word: ['Keeping your word, for long enough that he believes it.'],
  pay: ['Paying clearly more than he is asking.'],
}
export const leverLine = (f: MindFacts, isD: boolean, l: Lever): string =>
  `${say(f, isD, LEVER[l.key], `lever.${l.key}`, { x: l.x ?? '' })}${l.alone ? '' : ' It helps, but it is not enough alone.'}`

/* ───────────────────────── across the table ───────────────────────── */

const HOLD: Record<Driver, string[]> = {
  ring: ['"The number is fine. He wants to know who else you are bringing in, because he wants to win."', '"This is not about the money. He does not see this team winning yet."'],
  money: ['"That is what we asked for, and I am telling you July pays more. Make it worth his while to skip it."', '"He can wait for July. If you want him now, it costs more than the asking price."'],
  security: ['"The money works. He is looking for something that makes him feel he is staying."', '"He wants to feel safe here, and this does not get him there."'],
  role: ['"Good number. What is his job? That is what he keeps asking me."', '"He is not turning down the money. He is turning down {rung}."', '"He is {out}. Tell me what his job is going to be and we can talk."'],
  roots: ['"Fair number. He just does not feel tied to the place."', '"He has nothing against the offer. He is not sure this is where he wants to live."'],
  home: ['"You met the ask. He still wants to play closer to home."', '"I have no problem with the number. Home is pulling at him."'],
  people: ['"The number is fine. The room has changed on him, and that is what he talks about."', '"He does not mind the money. He misses the people."'],
  prove: ['"He likes the number. He likes his own chances next year better."', '"You met it. He still thinks he is worth more a year from now."'],
  word: ['"The number is right. He is not sure about your word, and I cannot fix that for you."', '"He would sign this with someone he trusted."'],
  mood: ['"It is not the offer. He is not happy here, and signing for years feels wrong to him."', '"Good offer. Unhappy player."'],
}
export const holdLine = (f: MindFacts, isD: boolean, m: Mind, round: number): string => say(f, isD, HOLD[m.forGo], `hold.${m.forGo}|${round}`)

const REFUSE = ['He is going to July 1.', 'He will hear from everybody on July 1, and so can you.', 'He has decided to see the market.']
export const refuseLine = (f: MindFacts, isD: boolean, m: Mind): string => `${reasonLine(f, isD, m)} ${say(f, isD, REFUSE, 'refuse')}`

/** One goal in a few words, for a list or a phone line. */
export const GOAL_SHORT: Record<Goal, string> = { ring: 'a Cup', money: 'the money', security: 'the years', role: 'his ice time', roots: 'staying put', home: 'home', people: 'the room', prove: 'betting on himself' }

/* ───────────────────────── trades ───────────────────────── */

/** Why a man with a clause says yes or no to one club. {from} is the club he is at, {to} the one that wants him. */
const MOVE: Record<Driver, { yes: string[]; no: string[] }> = {
  ring: { yes: ['He thinks the {to} have a real run in them.', 'He wants a Cup, and he likes the {to} for it.'], no: ['He does not see the {to} winning.', 'He would be leaving a better team than he is joining.'] },
  role: { yes: ['He would play higher in the lineup with the {to}.'], no: ['He would play less with the {to} than he does now.'] },
  roots: { yes: ['Nothing ties him to the {from}.'], no: ['He is settled with the {from} and does not want to move.', 'His life is where the {from} are.'] },
  home: { yes: ['It brings him closer to where he grew up.'], no: ['He plays close to home now and does not want to give that up.'] },
  people: { yes: ['He has no close friends left in the {from} room.'], no: ['He does not want to leave the people he plays with.'] },
  word: { yes: ['He no longer trusts what he is told by the {from}.'], no: ['The {from} have kept their word with him.'] },
  mood: { yes: ['He has not been happy with the {from} for a while.'], no: ['He is happy with the {from}.'] },
  money: { yes: [''], no: [''] }, security: { yes: [''], no: [''] }, prove: { yes: [''], no: [''] },
}
export const moveLine = (id: string, d: Driver, yes: boolean, slots: { from: string; to: string }): string =>
  renderStable(pool(`move.${d}`, MOVE[d][yes ? 'yes' : 'no']), {}, `${id}|move.${d}`, slots)

/* ───────────────────────── he comes to you, or somebody else does ───────────────────────── */

/** He asks for a trade, in his own words, over the thing that made him. */
const ASK_OUT: Record<Driver, string[]> = {
  ring: ['"I want to win, and I don\'t think we will. I\'d like you to find me a trade."'],
  role: ['"I can play higher than {rung}. You don\'t see it that way, so I\'d like to go somewhere that does."', '"I\'m {out}, and I can play in this league. I\'d like to go somewhere that uses me."'],
  word: ['"You told me one thing and did another. I\'d like a trade."'],
  mood: ['"I\'m not happy here and I haven\'t been for a while. I think a trade is best for both of us."'],
  people: ['"This room isn\'t the same for me. I\'d like a trade."'],
  roots: ['"I never settled here. I\'d like a trade."'],
  home: ['"I\'d like to play closer to home. Can you look at a trade?"'],
  money: ['"I think it\'s time for something else. I\'d like a trade."'],
  security: ['"I need to know where I\'m going to be. I\'d like a trade."'],
  prove: ['"I need a new start somewhere. I\'d like a trade."'],
}
export const askOutLine = (f: MindFacts, isD: boolean, m: Mind): string => say(f, isD, ASK_OUT[m.forGo], `out.${m.forGo}`)

/** His mind has moved: who tells the GM. */
const NEWS_HEAD = { market: ['{name} is leaning to the market', '{name} may not re-sign'], gone: ['{name} does not plan to re-sign', '{name} has decided to leave'], back: ['{name} is open to staying', '{name} has come round on a new deal'] }
const TELLS: Record<Mind['voice'], string[]> = {
  himself: ['{last} told you himself.', '{last} came to see you about it.'],
  agent: ['His agent called to say it.', 'His agent wanted you to hear it from him first.'],
  quiet: ['He has said nothing. Your staff noticed, and his agent did not deny it.', 'He is not talking about it. His agent, asked twice, did not say no.'],
  press: ['He said it to a reporter after practice.', 'You read it before he told you. He had said it to the press.'],
}
export function changeMail(f: MindFacts, isD: boolean, m: Mind, to: 'market' | 'gone' | 'back'): { headline: string; body: string } {
  const head = say(f, isD, NEWS_HEAD[to], `head.${to}|${f.on}`)
  const lead = say(f, isD, TELLS[m.voice], `tells.${m.voice}|${f.on}`)
  const lever = to === 'back' ? '' : m.levers[0] ? ` What could change it: ${lowerFirst(leverLine(f, isD, m.levers[0]))}` : ' Nothing you can offer him right now would change it.'
  const trade = to === 'gone' && f.left > 0 ? ' He can still be traded.' : ''
  return { headline: head, body: `${lead} ${reasonLine(f, isD, m)}${lever}${trade}` }
}
export const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)
