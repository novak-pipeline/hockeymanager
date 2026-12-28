/**
 * THE CLUB ADVISER: a legend of the GM's own club back in the building, with real work to do
 * (docs/handoff/RETIREES-TO-STAFF.md, "The adviser"; Max, 2026-12-27: yes, if he has a job and is not a name on a list).
 *
 * Three jobs, three a season, one at a time: time with a young player, a talk with a man who is deciding where to sign, a
 * quiet word with an unhappy veteran. Whether it works comes from who he is and who the other man is. He reports in his own
 * words, and a man who is poor at a job shows it by doing it: no page says so beforehand.
 *
 * Pure: facts in, an outcome and words out. The career keeps the state and applies the effect.
 */
import type { MoraleMemoryKind } from '@domain'
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderStable } from '@engine/story/prose'
import type { RetireeReads } from './retireeJobs'

export type AdviserJobKind = 'kid' | 'talk' | 'word'
/** Why this adviser and that man have something to talk about. */
export type AdviserTie = 'mates' | 'town' | 'city' | 'country' | 'position'
/** The kind of player a man is, when he stands out for it. */
export type AdviserStyle = 'hitters' | 'shooters' | 'passers' | 'skaters' | 'defenders'
/** Why he is a good man to send, as the GM reads it on the list. The list and the odds come from the same reasons. */
export type AdviserReason = AdviserTie | AdviserStyle | 'region' | 'listens' | 'calm'

export interface AdviserJob {
  kind: AdviserJobKind
  playerId: string
  /** The league year it was given in: the three jobs, and what a talk is worth, run from one opening night to the next. */
  year: number
  /** Kept from the GM until he reports. */
  works: boolean
  /** Kid and word: the season day he is done. */
  until?: number
  untilISO?: string
}
export interface AdviserDone extends Omit<AdviserJob, 'until' | 'untilISO'> {
  dateISO: string
  text: string
  /** The man left before he was finished: no verdict either way. */
  cut?: true
}
/** On the save, additive. Null or absent: the club has none. */
export interface AdviserState {
  playerId: string
  salary: number
  since: number
  /** The last season of his deal. */
  through: number
  now?: AdviserJob
  /** Latest first. */
  done: AdviserDone[]
  /** The year the GM last asked him to stay on. */
  askedYear?: number
}

export const ADVISER_JOBS_A_SEASON = 3
export const ADVISER_SEASONS = 2
export const KID_DAYS = 56
export const WORD_DAYS = 4
export const KID_MAX_AGE = 23
export const WORD_MIN_AGE = 27
/** What a good stint is worth, from the day it starts to the end of that summer. Under a mentor's bonus, and never on top of it (careers take the larger). */
export const ADVISER_DEV = 1.06
/** A free agent who took to him: the size of "he has played for us before", inside the same limit as everything else. */
export const ADVISER_EDGE = 0.01
/** One of our own who took to him: a little off the ask, and never on top of another discount. */
export const ADVISER_ASK = 0.98
/** How sore a man has to be before a word is worth having (morale points of pull). */
export const SORE_ENOUGH = -2

/** What the quiet word leaves of the grievance. A broken promise is the GM's to mend. */
export const wordEases = (kind: MoraleMemoryKind): number => (kind === 'brokenPromise' ? 0.8 : 0.5)

/** Small money: a name and a phone, not a department. */
export const adviserPay = (careerGames: number): number => Math.round((80_000 + Math.min(1000, careerGames) * 70) / 5000) * 5000

const HELP: Record<Exclude<AdviserReason, 'listens' | 'calm'>, number> = {
  mates: 0.15, region: 0.07, town: 0.13, city: 0.12, country: 0.1, position: 0.05, hitters: 0.07, shooters: 0.07, passers: 0.07, skaters: 0.07, defenders: 0.07,
}
/** What each job asks of him. */
const ASKS: Record<AdviserJobKind, Partial<RetireeReads>> = {
  kid: { pro: 0.4, room: 0.35, temper: 0.25 },
  talk: { room: 0.6, temper: 0.4 },
  word: { temper: 0.5, room: 0.5 },
}

export interface OtherMan { temperament: number; professionalism: number; common?: readonly AdviserReason[] }

/** A man who takes advice: worth telling the GM. */
export const hears = (kind: AdviserJobKind, m: OtherMan): 'listens' | 'calm' | null =>
  kind === 'kid' ? (m.professionalism >= 13 ? 'listens' : null) : m.temperament >= 14 ? 'calm' : null

/** What the choice of man is worth, apart from who the adviser is. The list is sorted by it. */
export function matchOf(kind: AdviserJobKind, m: OtherMan): number {
  const common = (m.common ?? []).reduce((n, r) => n + (r === 'listens' || r === 'calm' ? 0 : HELP[r]), 0)
  const him = ((kind === 'kid' ? m.professionalism : m.temperament) - 10.5) * 0.008
  return Math.min(0.16, common) + Math.max(-0.04, Math.min(0.04, him))
}

/** 0.33 to 0.62: about 55 to 60 in 100 for a man who suits him, 35 to 40 for one who does not. Choosing well is the game. */
export function adviserChance(kind: AdviserJobKind, r: RetireeReads, m: OtherMan): number {
  const suits = Object.entries(ASKS[kind]).reduce((n, [k, w]) => n + r[k as keyof RetireeReads] * w!, 0)
  return Math.max(0.33, Math.min(0.62, 0.26 + 0.2 * suits + matchOf(kind, m)))
}

/** Does he take another season? A man who was used says yes more often. */
export const staysOn = (jobs: number, age: number, roll: number): boolean =>
  roll < Math.max(0.1, Math.min(0.9, 0.3 + 0.2 * Math.min(3, jobs) - (age >= 64 ? 0.25 : 0)))

export type AdviserFault = 'temper' | 'room' | 'pro' | 'other'
/** Whose fault it was: his own, when he is weak at what the job asks, or the other man's. */
export function faultOf(kind: AdviserJobKind, r: RetireeReads): AdviserFault {
  const worst = (Object.keys(ASKS[kind]) as Array<'temper' | 'room' | 'pro'>).sort((a, b) => r[a] - r[b])[0]!
  return r[worst] < 0.4 ? worst : 'other'
}

/* ───────────────────────── what he says ───────────────────────── */

const v = (id: string, conditions: NonNullable<ContentVariant['conditions']>, text: string): ContentVariant => ({ id, conditions, text })

export type KidRead = 'pro' | 'loose' | 'hot' | 'hungry' | 'sore' | 'plain' | 'dim'
export function kidRead(r: RetireeReads, k: { professionalism: number; temperament: number; ambition: number; sore: boolean }): KidRead {
  if (r.sense < 0.3) return 'dim'
  if (k.sore) return 'sore'
  if (k.professionalism <= 7) return 'loose'
  if (k.temperament <= 6) return 'hot'
  if (k.professionalism >= 14) return 'pro'
  if (k.ambition >= 14) return 'hungry'
  return 'plain'
}

/** What he saw in the kid. Slots: {kid}. */
export const KID_SAW_POOL: ContentVariant[] = [
  v('adk.pro.a', { read: 'pro' }, `{kid} asks questions and then does what you told him. You don't have to say it twice.`),
  v('adk.pro.b', { read: 'pro' }, `You won't have to chase {kid}. He takes the work seriously.`),
  v('adk.pro.c', { read: 'pro' }, `{kid} treats it like a job already. Not every kid does.`),
  v('adk.loose.a', { read: 'loose' }, `{kid} does what he's asked and stops there. Somebody will have to stay on him.`),
  v('adk.loose.b', { read: 'loose' }, `{kid} thinks he can get by on what he has. He can't, and he'll have to be told.`),
  v('adk.loose.c', { read: 'loose' }, `I like {kid}. I don't like how he works yet.`),
  v('adk.hot.a', { read: 'hot' }, `One bad shift and {kid} takes it into the next three. We talked about that.`),
  v('adk.hot.b', { read: 'hot' }, `{kid} has a short fuse. He knows it, which is a start.`),
  v('adk.hot.c', { read: 'hot' }, `{kid} gets angry at himself first and then at everybody else.`),
  v('adk.hungry.a', { read: 'hungry' }, `{kid} wants more ice than he has. He'll tell you so himself before long.`),
  v('adk.hungry.b', { read: 'hungry' }, `{kid} isn't here to be patient. He wants a bigger job.`),
  v('adk.hungry.c', { read: 'hungry' }, `{kid} asked me how long it took me to become a regular. He didn't like that I had to wait.`),
  v('adk.sore.a', { read: 'sore' }, `{kid} has something on his mind, and it isn't hockey. Have a talk with him.`),
  v('adk.sore.b', { read: 'sore' }, `{kid} isn't happy with the club right now. He'd sooner hear about it from you than from me.`),
  v('adk.sore.c', { read: 'sore' }, `Something is bothering {kid}. I'd ask him about it if I were you.`),
  v('adk.plain.a', { read: 'plain' }, `{kid} is a good kid. Nothing about him worried me.`),
  v('adk.plain.b', { read: 'plain' }, `{kid} listens. He's quieter than I expected.`),
  v('adk.plain.c', { read: 'plain' }, `Nothing strange about {kid}. He shows up, he works, he goes home.`),
  v('adk.dim.a', { read: 'dim' }, `I couldn't tell you what makes {kid} tick. I watched him for weeks and I'm still guessing.`),
  v('adk.dim.b', { read: 'dim' }, `Don't ask me how good {kid} will be. I was never the one to ask about that.`),
  v('adk.dim.c', { read: 'dim' }, `I can't give you a read on {kid}. Ask your coaches.`),
]

/** How it went. ctx: kind, ok, own (one of ours, for a talk). */
export const ADVISER_END_POOL: ContentVariant[] = [
  v('ade.kid.y.a', { kind: 'kid', ok: true }, `We stayed out after practice most days, and I could see it getting through to him.`),
  v('ade.kid.y.b', { kind: 'kid', ok: true }, `He's further along than when I started with him. I enjoyed it.`),
  v('ade.kid.y.c', { kind: 'kid', ok: true }, `It helped him. By the end he was coming to find me.`),
  v('ade.kid.y.d', { kind: 'kid', ok: true }, `He took to it. I'd do it again.`),
  v('ade.talk.own.y.a', { kind: 'talk', ok: true, own: true }, `He wants to stay, and he won't fight you for the last dollar.`),
  v('ade.talk.own.y.b', { kind: 'talk', ok: true, own: true }, `He asked what it's like here once you've stopped playing. He'll come down a little to sign.`),
  v('ade.talk.own.y.c', { kind: 'talk', ok: true, own: true }, `I told him what this club did for me. Call his agent. You'll find the number a bit lower.`),
  v('ade.talk.fa.y.a', { kind: 'talk', ok: true, own: false }, `If two offers are close, he's leaning our way. It won't cover a bad one.`),
  v('ade.talk.fa.y.b', { kind: 'talk', ok: true, own: false }, `He likes the idea of playing here. You still have to pay him.`),
  v('ade.talk.fa.y.c', { kind: 'talk', ok: true, own: false }, `I got him thinking about us. Between two even offers I'd say he takes yours.`),
  v('ade.word.y.a', { kind: 'word', ok: true }, `He let some of it go. Not all of it.`),
  v('ade.word.y.b', { kind: 'word', ok: true }, `He was calmer when he left than when he sat down. The rest will take time.`),
  v('ade.word.y.c', { kind: 'word', ok: true }, `He mostly needed someone to say it to. He's better.`),

  v('ade.kid.n.a', { kind: 'kid', ok: false, fault: 'other' }, `I don't think any of it stuck. He nods and goes back to his own way.`),
  v('ade.kid.n.b', { kind: 'kid', ok: false, fault: 'other' }, `It didn't take. Some kids don't want to hear it from an old player.`),
  v('ade.kid.n.c', { kind: 'kid', ok: false, fault: 'other' }, `I can't say I helped him. He's the same player he was when I started.`),
  v('ade.talk.n.a', { kind: 'talk', ok: false, fault: 'other' }, `He was polite about it. It won't change his mind about anything.`),
  v('ade.talk.n.b', { kind: 'talk', ok: false, fault: 'other' }, `He heard me out and told me to talk to his agent.`),
  v('ade.talk.n.c', { kind: 'talk', ok: false, fault: 'other' }, `We talked about the old days and not much else. I didn't move him.`),
  v('ade.word.n.a', { kind: 'word', ok: false, fault: 'other' }, `He told me and he's still angry. Talking to me didn't fix it.`),
  v('ade.word.n.b', { kind: 'word', ok: false, fault: 'other' }, `He wants to hear about it from you. I can't do that part.`),
  v('ade.word.n.c', { kind: 'word', ok: false, fault: 'other' }, `He's holding on to it. I didn't get anywhere.`),
  // His own fault, and he says so. This is how the GM finds out.
  ...(['kid', 'talk', 'word'] as const).flatMap((kind) => [
    v(`ade.${kind}.tmp.a`, { kind, ok: false, fault: 'temper' }, `I lost my temper with him. I shouldn't have, and it's on me.`),
    v(`ade.${kind}.tmp.b`, { kind, ok: false, fault: 'temper' }, `We ended up shouting at each other. I never had the patience for this.`),
    v(`ade.${kind}.tmp.c`, { kind, ok: false, fault: 'temper' }, `He pushed back, I pushed harder, and that was the end of it. You know how I am.`),
    v(`ade.${kind}.rom.a`, { kind, ok: false, fault: 'room' }, `I didn't know what to say to him. I was never the talker in the room.`),
    v(`ade.${kind}.rom.b`, { kind, ok: false, fault: 'room' }, `It was mostly the two of us looking at our coffee. I'm no good at this.`),
    v(`ade.${kind}.rom.c`, { kind, ok: false, fault: 'room' }, `Other guys did the talking when I played. It showed.`),
  ]),
  v('ade.kid.pro.a', { kind: 'kid', ok: false, fault: 'pro' }, `I missed more mornings with him than I made. That's my fault, not his.`),
  v('ade.kid.pro.b', { kind: 'kid', ok: false, fault: 'pro' }, `I can't teach him habits I never had.`),
  v('ade.kid.pro.c', { kind: 'kid', ok: false, fault: 'pro' }, `I told him stories when I should have been working with him. Give him somebody stricter.`),
]

/** Why the two of them had something to talk about. Slots: {who}. */
export const TIE_POOL: ContentVariant[] = [
  v('adt.mat.a', { tie: 'mates' }, `{who} and I played together, so we skipped the small talk.`),
  v('adt.mat.b', { tie: 'mates' }, `I called {who}. We shared a dressing room, so he picked up.`),
  v('adt.mat.c', { tie: 'mates' }, `{who} still talks to me like a teammate.`),
  v('adt.tow.a', { tie: 'town' }, `{who} and I come from the same town. We know some of the same people.`),
  v('adt.tow.b', { tie: 'town' }, `{who} is from my home town, so I didn't have to introduce myself.`),
  v('adt.tow.c', { tie: 'town' }, `Same town, {who} and I. We talked about home first.`),
  v('adt.cit.a', { tie: 'city' }, `{who} grew up in this city while I was playing here. He told me he used to watch us.`),
  v('adt.cit.b', { tie: 'city' }, `{who} is from here. He was a kid when I played for this club, and he remembers it.`),
  v('adt.cit.c', { tie: 'city' }, `I didn't have to sell {who} on the city. It's his home town, and he saw me play in it.`),
  v('adt.cou.a', { tie: 'country' }, `{who} and I are from the same country. It was good to speak like we do at home.`),
  v('adt.cou.b', { tie: 'country' }, `Not many of us in this league come from where {who} and I do. He was glad I called.`),
  v('adt.cou.c', { tie: 'country' }, `{who} asked what it's like to live here when you're that far from home. I could answer that.`),
  v('adt.pos.a', { tie: 'position' }, `{who} plays my old position, so we had that to talk about.`),
  v('adt.pos.b', { tie: 'position' }, `I asked {who} how he plays my position. We got on fine.`),
  v('adt.pos.c', { tie: 'position' }, `{who} and I did the same job on the ice. That got us started.`),
]

/** What he brings back when it did not work. ctx: left. Slots: {what} {club} {pay} {years}. */
export const LEFT_POOL: ContentVariant[] = [
  v('adl.lack.a', { left: 'lack' }, `I can tell you what he's missing, though. It's {what}.`),
  v('adl.lack.b', { left: 'lack' }, `If he's going to play here, {what} is what has to get better.`),
  v('adl.lack.c', { left: 'lack' }, `Have the coaches look at {what}. That's where he's furthest behind your regulars.`),
  v('adl.lean.a', { left: 'lean' }, `Right now {club} are ahead. He said that much.`),
  v('adl.lean.b', { left: 'lean' }, `From what he told me, {club} have the offer he likes best.`),
  v('adl.lean.c', { left: 'lean' }, `Of the others, watch {club}. That's the one he keeps bringing up.`),
  v('adl.quiet.a', { left: 'quiet' }, `He did tell me nobody else has made him an offer.`),
  v('adl.quiet.b', { left: 'quiet' }, `One thing you can use: there's no other offer on his table.`),
  v('adl.quiet.c', { left: 'quiet' }, `He's waiting for the phone to ring, and so far it hasn't.`),
  v('adl.price.a', { left: 'price' }, `I did get a number out of him. It's around {pay} a year for {years}.`),
  v('adl.price.b', { left: 'price' }, `Before you call his agent, know that he's thinking of {pay} or so, for {years}.`),
  v('adl.price.c', { left: 'price' }, `He let slip what he wants: {years}, somewhere near {pay} a year.`),
  v('adl.sore.a', { left: 'sore' }, `He's not happy with the club, and I'd clear that up before you talk money.`),
  v('adl.sore.b', { left: 'sore' }, `He's sore about something here. Look at his page before you call his agent.`),
  v('adl.sore.c', { left: 'sore' }, `There's something between him and the club. Settle that first and the rest gets easier.`),
]
export type AdviserLeft = { left: 'lack'; what: string } | { left: 'lean'; club: string } | { left: 'quiet' } | { left: 'sore' } | { left: 'price'; pay: string; years: string }

export type SoreAbout = 'ice' | 'word' | 'deal' | 'ignored' | 'friend' | 'press' | 'letter' | 'else'
const ABOUT: Partial<Record<MoraleMemoryKind, SoreAbout>> = {
  scratched: 'ice', buried: 'ice', movedDown: 'ice', roleForced: 'ice', brokenPromise: 'word', contractSnub: 'deal',
  ignored: 'ignored', dismissed: 'ignored', tradeRequestIgnored: 'ignored', friendTraded: 'friend',
  outInMedia: 'press', calledOut: 'press', letterTaken: 'letter', passedOver: 'letter',
}
export const soreAbout = (kind: MoraleMemoryKind): SoreAbout => ABOUT[kind] ?? 'else'

/** What the veteran told him. Slots: {who}, {note} (the dated entry on his page: "Healthy-scratched twice since Nov 12"). */
export const TOLD_POOL: ContentVariant[] = [
  v('adw.ice.a', { about: 'ice' }, `It's about his ice time. {who} thinks he should be playing more than he is.`),
  v('adw.ice.b', { about: 'ice' }, `{who} doesn't like how he's being used. He says he can still do more.`),
  v('adw.ice.c', { about: 'ice' }, `{who} is counting his minutes, and he doesn't like the count.`),
  v('adw.wor.a', { about: 'word' }, `{who} says you promised him something and it didn't happen.`),
  v('adw.wor.b', { about: 'word' }, `You gave {who} your word on something, and he hasn't forgotten it. Only you can put that right.`),
  v('adw.wor.c', { about: 'word' }, `{who} keeps coming back to a promise you didn't keep.`),
  v('adw.dea.a', { about: 'deal' }, `It's the contract. {who} took it badly when the talks broke off.`),
  v('adw.dea.b', { about: 'deal' }, `{who} thought he'd have a deal by now. He takes it personally that he doesn't.`),
  v('adw.dea.c', { about: 'deal' }, `The talks ending the way they did is what's eating {who}.`),
  v('adw.ign.a', { about: 'ignored' }, `{who} came to you about something and doesn't feel he got an answer.`),
  v('adw.ign.b', { about: 'ignored' }, `{who} says he asked and nobody listened. That's all it is.`),
  v('adw.ign.c', { about: 'ignored' }, `{who} went to the front office and came away with nothing. He's still sore about it.`),
  v('adw.fri.a', { about: 'friend' }, `{who} misses a friend you moved out. He knows it's business. He doesn't have to like it.`),
  v('adw.fri.b', { about: 'friend' }, `It's the friend who's gone. {who} is lonelier in that room than he lets on.`),
  v('adw.fri.c', { about: 'friend' }, `{who} lost a good friend off this team, and he's still thinking about it.`),
  v('adw.pre.a', { about: 'press' }, `{who} doesn't like what he's read about himself.`),
  v('adw.pre.b', { about: 'press' }, `It's the papers. {who} found out what people were saying about him by reading it.`),
  v('adw.pre.c', { about: 'press' }, `{who} heard his name in the news and didn't hear from you.`),
  v('adw.let.a', { about: 'letter' }, `It's the letter. {who} cares more about it than he'll admit.`),
  v('adw.let.b', { about: 'letter' }, `{who} is hurt about the letter on the sweater. I'd have been too.`),
  v('adw.let.c', { about: 'letter' }, `{who} thinks the letter should be his.`),
  v('adw.els.a', { about: 'else' }, `{who} isn't happy, and it isn't one of the usual things. The note on his page has it right.`),
  v('adw.els.b', { about: 'else' }, `You know what {who} is sore about. It's the same thing that's written on his page.`),
  v('adw.els.c', { about: 'else' }, `{who} told me what's bothering him. It's what your own people have written down about him.`),
]

/** The man was gone, or no longer unhappy, before the adviser was finished. ctx: gone. */
export const CUT_POOL: ContentVariant[] = [
  v('adc.g.a', { gone: true }, `{who} left before I was finished with him. Nothing to report.`),
  v('adc.g.b', { gone: true }, `You moved {who} on, so that's the end of that one.`),
  v('adc.g.c', { gone: true }, `I was just getting to know {who} when he left.`),
  v('adc.f.a', { gone: false }, `By the time I sat down with {who} he was over it.`),
  v('adc.f.b', { gone: false }, `{who} says he's fine now, and I believe him.`),
  v('adc.f.c', { gone: false }, `Somebody got to {who} before I did. He's not sore any more.`),
]

/** Mail headlines. Slots: {name} the adviser, {who}. */
export const ADVISER_HEAD_POOL: ContentVariant[] = [
  v('adh.kid.a', { kind: 'kid' }, `{name} on his weeks with {who}`),
  v('adh.kid.b', { kind: 'kid' }, `{name} is done with {who} for now`),
  v('adh.kid.c', { kind: 'kid' }, `What {name} makes of {who}`),
  v('adh.tal.a', { kind: 'talk' }, `{name} talked to {who}`),
  v('adh.tal.b', { kind: 'talk' }, `{name} calls about {who}`),
  v('adh.tal.c', { kind: 'talk' }, `{who} heard from {name}`),
  v('adh.wor.a', { kind: 'word' }, `{name} had a word with {who}`),
  v('adh.wor.b', { kind: 'word' }, `{name} sat down with {who}`),
  v('adh.wor.c', { kind: 'word' }, `What {who} told {name}`),
]

/** The club's news about the adviser himself. ctx: ev. text = headline, text2 = body. Slots: {name} {team} {ours} {last} {years}. */
export const ADVISER_NEWS_POOL: ContentVariant[] = [
  { id: 'adn.in.a', conditions: { ev: 'joins' }, text: `{name} is back with the {team}`, text2: `The club legend joins as an adviser to the general manager. He played {ours} games here.` },
  { id: 'adn.in.b', conditions: { ev: 'joins' }, text: `{team} bring {name} home`, text2: `{last} will advise the general manager for the next {years}. He has {ours} games in this sweater behind him.` },
  { id: 'adn.in.c', conditions: { ev: 'joins' }, text: `An old number back in the building: {name}`, text2: `{ours} games for the {team}, and now an adviser's desk down the hall from the general manager.` },
  { id: 'adn.up.a', conditions: { ev: 'up' }, text: `{name}'s term is up on June 30`, text2: `"I'll go home when it runs out, unless you want me for another year. You know where my office is."` },
  { id: 'adn.up.b', conditions: { ev: 'up' }, text: `{name} asks about next season`, text2: `"My paper ends in June. If you still have work for me, ask me. If you don't, no hard feelings."` },
  { id: 'adn.up.c', conditions: { ev: 'up' }, text: `{name}'s deal is almost done`, text2: `"I'm not going to ask you for another year. I'd think about it if you asked me, though."` },
  { id: 'adn.end.a', conditions: { ev: 'ended' }, text: `{name}'s term as adviser is over`, text2: `He cleared his desk on July 1. "Call me if you want tickets to anything," he said.` },
  { id: 'adn.end.b', conditions: { ev: 'ended' }, text: `{name} goes home`, text2: `His deal as adviser ran out and he is not working anywhere else yet.` },
  { id: 'adn.end.c', conditions: { ev: 'ended' }, text: `The {team} no longer have an adviser`, text2: `{name}'s deal ended with the season.` },
  { id: 'adn.idle.a', conditions: { ev: 'idle' }, text: `{name} quits as adviser`, text2: `"You didn't call once all season. I don't need an office to sit in. I have a chair at home."` },
  { id: 'adn.idle.b', conditions: { ev: 'idle' }, text: `{name} hands back his key`, text2: `"I thought there'd be work. There wasn't. Give the desk to somebody who'll use it."` },
  { id: 'adn.idle.c', conditions: { ev: 'idle' }, text: `{name} leaves with a year on his deal`, text2: `"If you want a picture of me, there's one in the hallway. I came here to do something, and you never asked me to."` },
]

/** The GM rings a man who has just stopped advising him: not again before the next season. ctx: fired. */
export const NOT_AGAIN_POOL: ContentVariant[] = [
  v('adx.f.a', { fired: true }, `"You let me go. Ask me another year, when I've forgotten about it."`),
  v('adx.f.b', { fired: true }, `"You just showed me the door. No."`),
  v('adx.f.c', { fired: true }, `"I'm not coming back to the same desk in the same season."`),
  v('adx.q.a', { fired: false }, `"I've only just gone home. Let me stay there a while."`),
  v('adx.q.b', { fired: false }, `"Not this season. I've had my turn."`),
  v('adx.q.c', { fired: false }, `"I gave my key back for a reason. Try me next year."`),
]

/** He is asked to stay another season. ctx: yes. */
export const STAY_POOL: ContentVariant[] = [
  v('ads.y.a', { yes: true }, `"One more. I'd have been disappointed if you hadn't asked."`),
  v('ads.y.b', { yes: true }, `"Sure. I like having somewhere to go in the morning."`),
  v('ads.y.c', { yes: true }, `"All right, another year. Give me something hard to do."`),
  v('ads.n.a', { yes: false }, `"No, I think that's it for me. Thanks for having me back."`),
  v('ads.n.b', { yes: false }, `"I'll finish the season and go home. It was good to be around it again."`),
  v('ads.n.c', { yes: false }, `"I've done my bit. Find somebody who's still angry about losing."`),
]

const say = (pool: ContentVariant[], ctx: Record<string, string | boolean>, key: string, slots: Record<string, string> = {}): string => renderStable(pool, ctx, key, slots)

export interface ReportFacts {
  kind: AdviserJobKind
  key: string
  who: string
  works: boolean
  fault: AdviserFault
  kid?: KidRead
  tie?: AdviserTie
  own?: boolean
  /** Clubs with an offer out to a free agent, ours apart. */
  rivals?: number
  about?: SoreAbout
  /** Something true and useful for a job that failed. */
  leaves?: AdviserLeft
}
/** What he tells the GM: what he saw or was told, then how it went. */
export function adviserReport(f: ReportFacts): string {
  const first = f.kind === 'kid' ? say(KID_SAW_POOL, { read: f.kid ?? 'plain' }, `adk|${f.key}`, { kid: f.who })
    : f.kind === 'talk' ? say(TIE_POOL, { tie: f.tie ?? 'position' }, `adt|${f.key}`, { who: f.who })
      : say(TOLD_POOL, { about: f.about ?? 'else' }, `adw|${f.key}`, { who: f.who })
  const others = f.kind === 'talk' && !f.own && (f.rivals ?? 0) > 0 ? ` He has ${f.rivals === 1 ? 'one other offer' : `${f.rivals} other offers`}.` : ''
  const end = say(ADVISER_END_POOL, f.works ? { kind: f.kind, ok: true, ...(f.kind === 'talk' ? { own: !!f.own } : {}) } : { kind: f.kind, ok: false, fault: f.fault }, `ade|${f.key}`)
  const { left, ...slots } = f.leaves ?? { left: '' }
  const leaves = !f.works && left ? ` ${say(LEFT_POOL, { left }, `adl|${f.key}`, slots)}` : ''
  return `"${first}${others} ${end}${leaves}"`
}
