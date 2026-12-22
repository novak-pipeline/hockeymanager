/**
 * Draft-day advice: WHY an advisor wants his man, and the words he uses.
 *
 * The war room used to open every Assistant GM card with "We're thin in goal",
 * whoever he was recommending and whatever the depth chart said (owner,
 * 2026-12-06: "they keep saying 'we're thin in goal'", on a card pushing a
 * defenceman). Two rules fix that, and both live here so a test can hold them:
 *
 *  1. The reason on a card is the TRUE one ({@link adviceReason}). Need is
 *     cited only when the man recommended plays the position that is short and
 *     the system really is short there ({@link pipelineDeficit}, a count of men
 *     under 24 the GM can check in the Development Centre). Otherwise the card
 *     says what actually put him first: he tops our list, he has slid down the
 *     public lists, a scout is higher on him than the room, he suits the
 *     coach's system, or nobody left projects higher.
 *
 *  2. Nobody repeats himself. Every pool is walked in order: each of the GM's
 *     picks moves every advisor one line along, so a line cannot come back
 *     until its whole pool has been used, and two advisors on one screen never
 *     share a line ({@link writeDraftAdvice}).
 *
 * Pure: no Rng, no clock, no career state. Text is view text, so selection is
 * stable for a given (advisor, pick) and never touches the save's ledger.
 * Voices and bans follow the game-writing skill: no hidden ratings, no
 * percentages, every claim backed by a fact the caller passed in.
 */
import { isEligible, renderTemplate, type ContentCtx, type ContentVariant } from '@engine/story/contentEngine'
import { stableSeed } from '@engine/story/prose'
import { localizeVariant } from '@engine/story/l10n/localize'

export type DraftGroup = 'F' | 'D' | 'G'
/** What an advisor is in the room to argue. */
export type AdviceLens = 'value' | 'need' | 'fit' | 'ceiling'
/** What actually put his man first. */
export type AdviceReason = 'value' | 'need' | 'faller' | 'conviction' | 'fit' | 'ceiling'
export type AdviceVoice = 'scout' | 'agm' | 'coach'

export const groupOf = (position: string): DraftGroup => (position === 'G' ? 'G' : position === 'D' ? 'D' : 'F')

/* ─────────────────────────── the depth chart ─────────────────────────── */

/** A draft pick is three to five years away, so the depth it fills is the
 *  young depth: men this age or under, anywhere in the system. */
export const PIPELINE_MAX_AGE = 23

/** Men under 24 a system wants at each position before a draft need stops
 *  being one: two lines of forwards, a pair and a half of defencemen, two
 *  goalies. Below it the Assistant GM argues position. */
export const PIPELINE_TARGET: Record<DraftGroup, number> = { F: 8, D: 5, G: 2 }

/** How many men short the system is at each position (0 = no need). */
export function pipelineDeficit(depth: Record<DraftGroup, number>): Record<DraftGroup, number> {
  return {
    F: Math.max(0, PIPELINE_TARGET.F - depth.F),
    D: Math.max(0, PIPELINE_TARGET.D - depth.D),
    G: Math.max(0, PIPELINE_TARGET.G - depth.G),
  }
}

/** What a shortfall is worth on the Assistant GM's board, in board points. It
 *  decides close calls and never lifts a man over one a tier above him. */
export function needBonus(deficit: number): number {
  return Math.min(6, Math.max(0, deficit) * 2.5)
}

/** Has he slid? The public lists had him well ahead of the pick on the clock:
 *  six spots early, a quarter of the pick number later on. */
export function isFaller(consensusRank: number, pickNo: number): boolean {
  if (consensusRank <= 0 || pickNo <= 0) return false
  return pickNo - consensusRank >= Math.max(6, Math.round(pickNo * 0.25))
}

/* ─────────────────────────── the true reason ─────────────────────────── */

export interface AdviceFacts {
  lens: AdviceLens
  voice: AdviceVoice
  /** How many men short the system is at the recommended man's own position. */
  deficit: number
  /** He tops the room's shortlist on the staff's own value. */
  isBest: boolean
  /** No one left on the shortlist projects higher. */
  topCeiling: boolean
  /** The coach's system leans to his position. */
  systemFit: boolean
  /** {@link isFaller} at the pick on the clock. */
  faller: boolean
}

/**
 * Why this advisor's man came out first, stated truthfully. An advisor argues
 * his own lens only when the lens really applies to the man he ended up with:
 * the Assistant GM cites need only for a man at a position that is short, the
 * coach cites his system only for a man at the position it leans to. Past that
 * the reason is whatever is true of the pick.
 */
export function adviceReason(f: AdviceFacts): AdviceReason {
  if (f.lens === 'need' && f.deficit > 0) return 'need'
  if (f.lens === 'fit' && f.systemFit) return 'fit'
  if (f.lens === 'ceiling' && f.topCeiling) return 'ceiling'
  // Our own list is the head scout's argument; a slide down the public lists is
  // everyone else's when it has happened.
  if (f.isBest) return f.faller && f.voice !== 'scout' ? 'faller' : 'value'
  if (f.faller) return 'faller'
  // Not the room's top name and not a faller: he is first on this man's own
  // card because this man rates him higher than the room does.
  return f.voice === 'scout' ? 'conviction' : 'value'
}

/** The chip on the card for each reason. */
export const REASON_META: Record<AdviceReason, { kind: 'bpa' | 'need' | 'fit' | 'ceiling' | 'faller' | 'conviction'; angle: string }> = {
  value: { kind: 'bpa', angle: 'Best available' },
  need: { kind: 'need', angle: 'Team need' },
  fit: { kind: 'fit', angle: 'System fit' },
  ceiling: { kind: 'ceiling', angle: 'Highest ceiling' },
  faller: { kind: 'faller', angle: 'Faller' },
  conviction: { kind: 'conviction', angle: "Scout's conviction" },
}

/* ─────────────────────────── small words ─────────────────────────── */

const NUM_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

const POS_WORD: Record<DraftGroup, [string, string]> = {
  F: ['forward', 'forwards'],
  D: ['defenceman', 'defencemen'],
  G: ['goalie', 'goalies'],
}

export const posWord = (g: DraftGroup): string => POS_WORD[g][0]

/** "no goalies", "one goalie", "three defencemen". */
export function countPhrase(n: number, g: DraftGroup): string {
  const [one, many] = POS_WORD[g]
  return `${NUM_WORDS[n] ?? String(n)} ${n === 1 ? one : many}`
}

/** 1st, 2nd, 3rd, 11th, 212th. */
export function ordinal(n: number): string {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}

const ROLE_PROSE: Record<string, string> = {
  'Franchise G': 'a franchise goalie',
  Starter: 'a starting goalie',
  '1B / Tandem': 'a tandem goalie',
  Backup: 'a backup goalie',
  'Farm G': 'a minor-league goalie',
  '#1 D': 'a number-one defenceman',
  'Top-pair D': 'a top-pair defenceman',
  '2nd-pair D': 'a second-pair defenceman',
  '3rd-pair D': 'a third-pair defenceman',
  'Depth D': 'a depth defenceman',
  'Farm D': 'a minor-league defenceman',
  'Franchise F': 'a franchise forward',
  'First-line F': 'a first-line forward',
  'Top-six F': 'a top-six forward',
  'Middle-six F': 'a middle-six forward',
  'Bottom-six F': 'a bottom-six forward',
  'Depth F': 'a depth forward',
  'Farm F': 'a minor-league forward',
}

/** A board label ("Top-pair D") as a fan would say it ("a top-pair defenceman"). */
export function roleProse(label: string): string {
  const known = ROLE_PROSE[label]
  if (known) return known
  const t = label.replace(/ F$/, ' forward').replace(/ D$/, ' defenceman').replace(/ G$/, ' goalie').toLowerCase()
  return `${/^[aeiou]/.test(t) ? 'an' : 'a'} ${t}`
}

const SYSTEM_PROSE: Record<string, string> = {
  lowEventTrap: 'a low-event trap',
  aggressiveForecheck: 'a heavy forecheck',
  speedTransition: 'a speed and transition game',
  cyclePossession: 'a cycle and possession game',
  structuredTwoWay: 'a structured two-way game',
  runAndGun: 'run-and-gun hockey',
  defensiveShell: 'a defensive shell',
}

/** The coach's system as he would name it. Empty when he has none on file. */
export const systemProse = (systemId: string | undefined): string => (systemId ? SYSTEM_PROSE[systemId] ?? '' : '')

/* ─────────────────────────── the pools ─────────────────────────── */

const pool = (prefix: string, conditions: ContentCtx, lines: string[]): ContentVariant[] =>
  lines.map((text, i) => ({ id: `${prefix}.${i}`, text, conditions }))

/**
 * The opening sentence: the reason, in the speaker's voice. Every cell carries
 * the same two conditions (reason, voice) plus at most one more that ALL its
 * siblings share, so no single line can win a whole population.
 */
const LEADS: ContentVariant[] = [
  /* head scout and the regional scouts: our own list */
  ...pool('da.value.scout.clear', { reason: 'value', voice: 'scout', gap: 'clear' }, [
    `{name} is the best player left on our list, and there's a gap behind him.`,
    `Top of our board is {name}. The next name isn't close.`,
    `We have {last} first of everyone still there, and clear of the rest.`,
    `{name}. Nobody left on our list is in his tier.`,
    `He's our top name and I wouldn't overthink it. {name}.`,
    `Our list says {last}, with daylight after him.`,
    `{name} is the pick. There's a drop on our board once he's gone.`,
    `I'd stop the debate at {last}. He's well clear on our list.`,
  ]),
  ...pool('da.value.scout.close', { reason: 'value', voice: 'scout', gap: 'close' }, [
    `{name} is the top name left on our list.`,
    `By our board it's {last}, narrowly.`,
    `We have {name} a shade ahead of the next few.`,
    `{last} is first on our list. It's tight behind him.`,
    `Our board has {name} next. You could make a case for two or three others.`,
    `Next man on our list: {name}.`,
    `{name} edges it on our board.`,
    `It's close at the top of what's left. We lean {last}.`,
  ]),
  /* the assistant GM with no hole to fill: he goes by the list */
  ...pool('da.value.agm', { reason: 'value', voice: 'agm' }, [
    `I'm not reaching for a position with this one. {name} is the best player on the board.`,
    `Take the best player. That's {name}.`,
    `{name}. He's first on our list and I'd leave it at that.`,
    `This pick is about the board, and the board says {last}.`,
    `I'd go by the list here. {name} is at the top of it.`,
    `Best player available is {name}. I wouldn't get clever.`,
    `{name} is the top name left, and position doesn't change that for me.`,
    `No depth-chart argument from me this time. {last} is the best player there.`,
  ]),
  /* the coach when his own system doesn't decide it */
  ...pool('da.value.coach', { reason: 'value', voice: 'coach' }, [
    `System or not, {name} is the best player there.`,
    `I'd normally ask you for a {sysPos}. Not ahead of {last}.`,
    `Forget what I want for my bench. {name} is the best player on the board.`,
    `{name}. Give me the best player and I'll find him a job.`,
    `I won't argue for a position here. {last} is the top name.`,
    `Best player on the board is {name}, and that suits me fine.`,
    `I could ask for a {sysPos}. I'd rather have {last}.`,
  ]),
  /* the assistant GM: a real hole, and the best man at that position */
  ...pool('da.need.agm', { reason: 'need', voice: 'agm' }, [
    `We have {countPhrase} under 24 in the whole system. {name} is the best {pos} left.`,
    `Look at the pipeline: {countPhrase} under 24. {name} is the top {pos} on the board.`,
    `{CountPhrase} under 24, counting the farm and every pick we hold. I'd take the best {pos} there, and that's {last}.`,
    `This is a depth-chart pick. {CountPhrase} under 24 in the organisation, and {name} is the best {pos} available.`,
    `We're short of young {posPlural}: {countPhrase} under 24. {name} leads what's left at the position.`,
    `I'd fix the {posPlural} now. {CountPhrase} under 24 in the system, and {last} is the best one on the board.`,
    `Our system has {countPhrase} under 24. That isn't enough, and {name} is the best {pos} still there.`,
    `{name}, for need. {CountPhrase} under 24 is all we have at the position.`,
  ]),
  /* the coach, when the man plays the position his system leans to */
  ...pool('da.fit.coach.back', { reason: 'fit', voice: 'coach', lean: 'D' }, [
    `We defend first, so I'll always ask for a defenceman. {name} is the best one there.`,
    `My game is built from the blue line out. {last} is the top defenceman on the board.`,
    `I coach structure. Give me the best defenceman left, and that's {name}.`,
    `The back end is where my game is won. I want {last}.`,
    `You know how I coach. Best defenceman available, and it's {name}.`,
    `{name}. A coach who plays the way I do takes the defenceman.`,
    `I'd spend this one on the blue line. {last} is the best defenceman left.`,
  ]),
  ...pool('da.fit.coach.front', { reason: 'fit', voice: 'coach', lean: 'F' }, [
    `We play on the attack, so I'll always ask for a forward. {name} is the best one there.`,
    `My game runs through the forwards. {last} is the top one on the board.`,
    `I want to score. Give me the best forward left, and that's {name}.`,
    `Up front is where my game is won. I want {last}.`,
    `You know how I coach. Best forward available, and it's {name}.`,
    `{name}. A coach who plays the way I do takes the forward.`,
    `I'd spend this one up front. {last} is the best forward left.`,
  ]),
  /* a scout arguing upside, when the man really is the highest projection left */
  ...pool('da.ceiling.scout', { reason: 'ceiling', voice: 'scout' }, [
    `{name} has the highest ceiling left on our list.`,
    `For upside it's {last}. Nobody still there projects higher for us.`,
    `Swing on {name}. He's the highest projection we have left.`,
    `The ceiling pick is {last}. Our reports have nobody above him now.`,
    `I'd bet on the top end. {name} projects higher than anyone left.`,
    `{name}. Highest projection on our board at this point.`,
    `If you want the most upside left, our list says {last}.`,
    `I'm a ceiling voter, and the ceiling on this board is {name}.`,
  ]),
  /* a scout who has his man above where the room has him */
  ...pool('da.conviction.scout.saw', { reason: 'conviction', voice: 'scout', saw: 'yes' }, [
    `I've watched {name} and I have him higher than the room does.`,
    `My vote is {last}. I've seen him, and I'd take him ahead of the names above him on our list.`,
    `I'll plant my flag on {name}. I saw more in him than our board gives him.`,
    `{name} is my guy here. I know that's not where the room has him, and I've seen him play.`,
    `I'd go off the list for {last}. I watched him and I trust it.`,
    `Put me down for {name}. Our board has others first. Having seen him, I don't.`,
    `It's {last} for me. I've been in his rink and I'd rather be wrong on him than pass.`,
  ]),
  ...pool('da.conviction.scout.unseen', { reason: 'conviction', voice: 'scout', saw: 'no' }, [
    `My vote is {last}. I'd take him ahead of the names above him on our list.`,
    `I have {name} higher than the room does.`,
    `Put me down for {name}. Our board has others first. I don't.`,
    `{name} is my guy here, and I know that's not where the room has him.`,
    `I'd go off the list for {last}.`,
    `It's {last} for me. I'd rather be wrong on him than pass.`,
    `I'll plant my flag on {name}. I like him more than our board does.`,
  ]),
  /* he has slid down the public lists */
  ...pool('da.faller.scout', { reason: 'faller', voice: 'scout' }, [
    `The public lists had {name} at {rank}. It's pick {pick} and he's still there.`,
    `{last} was {rankOrd} on the public lists. I can't tell you why he's here at {pick}.`,
    `{name} has fallen {fell} spots from where the public lists had him.`,
    `Somebody has to stop {last}'s slide. He was {rankOrd} on the public lists.`,
    `At {pick} I'd take {name} and not ask questions. The lists had him {rankOrd}.`,
    `{name} wasn't supposed to be there at {pick}. He was ranked {rankOrd}.`,
    `He's dropped {fell} spots, and we never had a reason to drop him. {name}.`,
  ]),
  ...pool('da.faller.agm', { reason: 'faller', voice: 'agm' }, [
    `{name} was {rankOrd} on the public lists and we're picking {pickOrd}. That's value.`,
    `I'd take the faller. {last} was meant to go around {rank}.`,
    `The board has dropped {name} to us. He was {rankOrd} on the public lists.`,
    `We're picking {pickOrd} and {last} was ranked {rankOrd}. I don't need more than that.`,
    `{name} has slid {fell} spots. I'd end it here.`,
    `This is where you take the man who fell. {last}, {rankOrd} on the public lists.`,
    `Thirty-one other clubs passed on {name}, some of them twice. He was ranked {rankOrd}.`,
  ]),
  ...pool('da.faller.coach', { reason: 'faller', voice: 'coach' }, [
    `I didn't expect {name} to be there at {pick}. Take him.`,
    `{last} was ranked {rankOrd} and it's pick {pick}. I'd grab him.`,
    `{name} has dropped {fell} spots. I'll coach a man who fell that far.`,
    `He was meant to be gone by {rank}. I'd take {last} before somebody wakes up.`,
    `We're at {pick} and {name} was ranked {rankOrd}. That's an easy one for me.`,
    `I don't know why {last} slid. I know I'd take him here.`,
  ]),
]

/** What backs the opener up. One or two of these follow, by speaker. */
const PROJECTION: ContentVariant[] = [
  ...pool('da.proj.scout', { voice: 'scout' }, [
    `We project {roleA}.`,
    `Our reports say {roleA}.`,
    `I see {roleA}.`,
    `The projection is {roleA}.`,
    `On our reports he's {roleA}.`,
    `{RoleA}, by our read.`,
    `We have him down as {roleA}.`,
  ]),
  ...pool('da.proj.agm', { voice: 'agm' }, [
    `The scouts have him as {roleA}.`,
    `He's {roleA} on our reports.`,
    `Our people project {roleA}.`,
    `{RoleA} is what the reports say.`,
    `The staff see {roleA}.`,
    `On paper that's {roleA}.`,
    `The reports call him {roleA}.`,
  ]),
  ...pool('da.proj.coach', { voice: 'coach' }, [
    `I'd be coaching {roleA}.`,
    `The scouts tell me {roleA}.`,
    `For my bench that's {roleA} down the road.`,
    `I'm told {roleA}.`,
    `If the reports are right I get {roleA}.`,
    `{RoleA} is what I'd be getting.`,
    `The reports say {roleA}, and I can use one.`,
  ]),
]

const PRODUCTION: ContentVariant[] = [
  ...pool('da.prod.skater', { who: 'skater' }, [
    `He had {g} goals and {pts} points in {gp} games for {club}{when}.`,
    `{g}-{a}-{pts} in {gp} {lg} games{when}.`,
    `{pts} points in {gp} games in the {lg}{when}.`,
    `His line{when}: {g} goals, {a} assists in {gp} games with {club}.`,
    `{gp} games for {club}{when}, {pts} points.`,
    `He put up {g}-{a}-{pts} in {gp} games{when}.`,
    `{club} got {pts} points out of him in {gp} games{when}.`,
  ]),
  ...pool('da.prod.goalie', { who: 'goalie' }, [
    `He played {gp} games for {club}{when}.`,
    `{gp} games in the {lg}{when}.`,
    `{club} gave him {gp} games{when}.`,
    `He got into {gp} {lg} games{when}.`,
  ]),
]

const COMP: ContentVariant[] = pool('da.comp', {}, [
  `Shades of {comp}: {blurb}.`,
  `He reminds our people of {comp}: {blurb}.`,
  `The comparison we keep making is {comp}, {blurb}.`,
  `Think {comp}: {blurb}.`,
  `There's some {comp} in him, {blurb}.`,
  `Our comparable is {comp}: {blurb}.`,
])

/** Closing notes. At most one per card. */
const TAIL: ContentVariant[] = [
  ...pool('da.tail.alsoBest', { tail: 'alsoBest' }, [
    `He's first on our list as well, so nobody in the room is fighting it.`,
    `He also tops our board, which makes it easy.`,
    `And he's the best player on our list anyway.`,
    `The list agrees with me. He's first on it.`,
    `It helps that our board has him first.`,
  ]),
  ...pool('da.tail.needNotBest', { tail: 'needNotBest' }, [
    `He isn't first on our list. For this hole I'd take him anyway.`,
    `There are names above him on our board. None of them play his position.`,
    `I know the list has others ahead. We can't keep leaving the position alone.`,
    `Not the top of our board, and I'd still do it.`,
  ]),
  ...pool('da.tail.unseen', { tail: 'unseen' }, [
    `We haven't seen much of him, so treat that as an early read.`,
    `Our viewings on him are light. Weigh it that way.`,
    `We don't have many looks at him, and I'd say so before you decide.`,
    `We'd want more viewings than we've got, and I won't pretend otherwise.`,
  ]),
  ...pool('da.tail.publicHigher', { tail: 'publicHigher' }, [
    `The public lists have him {rankOrd}, higher than we do.`,
    `Outside this room he's ranked {rankOrd}. We're cooler on him than that.`,
    `He's {rankOrd} on the public lists. Our read is more measured.`,
  ]),
  ...pool('da.tail.weHigher', { tail: 'weHigher' }, [
    `The public lists have him {rankOrd}. We're higher than that.`,
    `He's only {rankOrd} on the public lists, so this is where our scouting earns its money.`,
    `Outside this room he's ranked {rankOrd}. We like him more.`,
  ]),
]

/* ─────────────────────────── selection ─────────────────────────── */

/**
 * The most specific eligible variants (the content engine's own rule), walked
 * in a fixed order: `key` sets where this speaker starts and `step` moves him
 * one line along, so the same speaker never repeats a line until the cell is
 * exhausted. `used` holds what is already on this screen; a line another card
 * has taken is skipped while a fresh one exists.
 */
function pickRotating(source: ContentVariant[], ctx: ContentCtx, key: string, step: number, used: Set<string>): ContentVariant | null {
  const eligible = source.filter((v) => isEligible(v, ctx))
  if (eligible.length === 0) return null
  const top = Math.max(...eligible.map((v) => Object.keys(v.conditions ?? {}).length))
  const best = eligible.filter((v) => Object.keys(v.conditions ?? {}).length === top)
  const start = (stableSeed(key) + step) % best.length
  // His own line first. When another card on this screen has it, he jumps two
  // or more along, never one: the next line is the one he opens the next pick
  // with, and taking it early would have him say it twice running.
  const offsets = [0, ...Array.from({ length: Math.max(0, best.length - 2) }, (_, i) => i + 2), 1]
  for (const off of offsets) {
    if (off >= best.length) continue
    const v = best[(start + off) % best.length]!
    if (!used.has(v.id)) { used.add(v.id); return localizeVariant(v) }
  }
  return localizeVariant(best[start]!)
}

const cap = (s: string): string => (s.length > 0 ? s.charAt(0).toUpperCase() + s.slice(1) : s)

export interface DraftAdviceInput {
  reason: AdviceReason
  voice: AdviceVoice
  /** Stable per advisor and draft (staff id + draft year): where he starts. */
  key: string
  /** How many picks the GM has made in this draft: moves every pool along. */
  step: number
  /** Variant ids already on this screen. Shared across the cards of one pick. */
  used: Set<string>
  name: string
  group: DraftGroup
  /** Men under 24 in the system at his position (need lines quote it). */
  pipeline: number
  /** Our list has a real gap behind him (value lines only claim it when true). */
  clearBest: boolean
  /** The speaking scout has him in his own viewing history. */
  scoutSawHim: boolean
  /** The position the coach's system leans to. */
  systemLean: DraftGroup
  /** Public rank, and the pick on the clock. */
  consensusRank: number
  pickNo: number
  /** Board label for his projection ("Top-pair D"). */
  role: string
  /** His season, when there is one on file. */
  production?: { gp: number; g: number; a: number; pts: number; isHistory: boolean; league?: string; club?: string }
  /** The staff's comparable, when they know him well enough to have one. */
  comp?: { name: string; blurb: string }
  /** He also tops the room's shortlist (said once, as a closing note). */
  isBest: boolean
  /** Our scouts have barely seen him. */
  unseen: boolean
  /** Where our board stands against the public lists. */
  verdict?: 'higher' | 'inline' | 'lower'
}

/**
 * One card's words: the true reason, what backs it up, and at most one closing
 * note. Each speaker brings different evidence, so three cards on the same man
 * do not read as one: the scouts project and compare, the Assistant GM quotes
 * the season and the projection, the coach says what he would be coaching.
 */
export function writeDraftAdvice(a: DraftAdviceInput): string {
  const last = a.name.split(' ').slice(-1)[0] ?? a.name
  const [pos, posPlural] = POS_WORD[a.group]
  const count = countPhrase(a.pipeline, a.group)
  const roleA = roleProse(a.role)
  const slots: Record<string, string> = {
    name: a.name,
    last,
    pos,
    posPlural,
    countPhrase: count,
    CountPhrase: cap(count),
    sysPos: posWord(a.systemLean),
    rank: String(a.consensusRank),
    rankOrd: ordinal(a.consensusRank),
    pick: String(a.pickNo),
    pickOrd: ordinal(a.pickNo),
    fell: String(Math.max(0, a.pickNo - a.consensusRank)),
    roleA,
    RoleA: cap(roleA),
  }
  const render = (source: ContentVariant[], ctx: ContentCtx, salt: string, extra: Record<string, string> = {}): string => {
    const v = pickRotating(source, ctx, `${a.key}|${salt}`, a.step, a.used)
    return v ? renderTemplate(v.text, { ...slots, ...extra }) : ''
  }

  const lead = render(LEADS, {
    reason: a.reason,
    voice: a.voice,
    gap: a.clearBest ? 'clear' : 'close',
    lean: a.systemLean,
    saw: a.scoutSawHim ? 'yes' : 'no',
  }, 'lead')

  const parts: string[] = [lead]
  const p = a.production
  const production = p && p.gp > 0
    ? render(PRODUCTION, { who: a.group === 'G' ? 'goalie' : 'skater' }, 'prod', {
        gp: String(p.gp), g: String(p.g), a: String(p.a), pts: String(p.pts),
        lg: p.league ?? 'league', club: p.club ?? 'his club', when: p.isHistory ? ' last season' : '',
      })
    : ''
  // Nobody has watched him, so nobody projects him.
  const projection = a.unseen ? '' : render(PROJECTION, { voice: a.voice }, 'proj')
  const comp = a.comp ? render(COMP, {}, 'comp', { comp: a.comp.name, blurb: a.comp.blurb.replace(/\s+—\s+/g, ', ') }) : ''
  if (a.voice === 'scout') {
    parts.push(projection)
    if (comp) parts.push(comp)
    else if (production) parts.push(production)
  } else if (a.voice === 'agm') {
    if (production) parts.push(production)
    parts.push(projection)
  } else {
    parts.push(projection)
    // The coach quotes the season on every other pick, so his card changes shape.
    if (production && a.step % 2 === 1) parts.push(production)
  }

  // One closing note at most, and never one that repeats the opener's point.
  const saysLists = a.reason === 'faller'
  let tail: string | null = null
  if (a.reason === 'need' && !a.isBest) tail = 'needNotBest'
  else if (a.voice === 'scout' && a.unseen) tail = 'unseen'
  else if ((a.reason === 'need' || a.reason === 'fit' || a.reason === 'ceiling') && a.isBest) tail = 'alsoBest'
  else if (a.voice === 'scout' && !saysLists && a.verdict === 'lower' && a.consensusRank > 0) tail = 'publicHigher'
  else if (a.voice === 'scout' && !saysLists && a.reason !== 'conviction' && a.verdict === 'higher' && a.consensusRank > 0) tail = 'weHigher'
  if (tail) parts.push(render(TAIL, { tail }, 'tail'))

  return parts.filter((s) => s.length > 0).join(' ')
}

/** Every authored line, for the pool tests (floors, bans, slot hygiene). */
export const DRAFT_ADVICE_POOLS: Record<string, ContentVariant[]> = { LEADS, PROJECTION, PRODUCTION, COMP, TAIL }
