/**
 * TAKES — the structured model under every staff argument in a meeting
 * (docs/MEETINGS-VOICES.md, docs/MEETINGS-DESIGN.md "takes, not tables").
 *
 * A take is one staff member's position on one question: who says it, which
 * way he leans, the ONE reason (a typed fact read from the sim), the bias
 * behind it (the lean the GM can learn to hear), and whom he is answering.
 * `speakExchange` turns a run of takes into spoken lines in each man's voice:
 * the opener he uses to cut in or back someone up, the reason said once, the
 * history he throws back when the save really has it, and the tell of his
 * bias. Staff talk to each other by first name, not to the GM.
 *
 * PURE and deterministic: the words come from seeded picks over variant pools
 * (meetingTakeLines.ts) with the shared no-repeat ledger (`avoid`/`used`, as
 * in staffMeetingLines.pickFresh). Every claim is a slot filled from the
 * take's fact; a take with no fact behind it cannot be spoken. Additive: no
 * existing meeting reads this yet.
 */
import type { ContentCtx, ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { stableSeed } from '@engine/story/prose'
import type { EyeLens } from './scoutEye'
import { pickFresh } from './staffMeetingLines'
import {
  EYE_POOL, GOALS_POOL, COMBINE_POOL, INTERVIEW_POOL, LISTS_POOL, THIN_POOL, HOME_POOL, NEED_POOL,
  FARM_POOL, VET_POOL, YOUTH_POOL, ONICE_POOL, WAIVERS_POOL, FORM_POOL, CALLBACK_POOL, PAYOFF_POOL, UNSOLD_POOL,
  WHERE_POOL, TREND_POOL, ROLE_POOL, TEAM_POOL, COMP_POOL, CONTACT_POOL, isClipped,
  REBUT_POOL, AGREE_POOL, LEAD_POOL, TRAIL_POOL, BIAS_TAIL_POOL,
} from './meetingTakeLines'

/* ────────────────────────── who is talking ────────────────────────── */

export type VoiceRole = 'headScout' | 'areaScout' | 'headCoach' | 'devCoach' | 'analytics' | 'agm'
/** The demeanour every StaffMember already stores (staff.ts). */
export type Demeanor = 'fiery' | 'calm' | 'analytical' | 'motivator' | 'pragmatic'
/** How a man talks, from his demeanour: blunt cuts in, dry undercuts, warm softens, plain gets to it. */
export type Register = 'blunt' | 'dry' | 'warm' | 'plain'

export function registerOf(d: Demeanor | string | undefined): Register {
  switch (d) {
    case 'fiery': return 'blunt'
    case 'calm':
    case 'analytical': return 'dry'
    case 'motivator': return 'warm'
    default: return 'plain'
  }
}

export interface TakeSpeaker {
  id: string
  /** Full name ("Paul Elkin"); he is called by his first name in the room. */
  name: string
  role: VoiceRole
  demeanor?: Demeanor | string
}

export const firstNameOf = (name: string): string => name.trim().split(/\s+/)[0] ?? name
const PARTICLE = /^(le|la|de|del|della|di|da|du|van|von|der|den|st\.?)$/i
/** "Eloan Le Gallic" is Le Gallic and "James van Riemsdyk" is van Riemsdyk, never the last word alone. */
export const lastNameOf = (name: string): string => {
  const w = name.trim().split(/\s+/)
  let i = w.length - 1
  while (i > 1 && PARTICLE.test(w[i - 1]!)) i--
  return w.slice(i).join(' ') || name
}

/* ────────────────────────── the one reason ────────────────────────── */

export type Stance = 'for' | 'against'

/** One fact from the sim, and only the fields the line may say. */
export type TakeFact =
  /** A scout's eye on a trait: love+ (the kid has what he pays for), love- (he lacks it),
   *  doubt+ (the kid's strength is what he does not buy), doubt- (the knock he forgives). From scoutEyeRead. */
  | { kind: 'eye'; kid: string; lens: EyeLens; read: 'love+' | 'love-' | 'doubt+' | 'doubt-'; goalie: boolean; /** Where he saw it: a scouting trip the save records ("the World Juniors in January"). */ where?: string }
  /** He watched the kid too and his eye found nothing strong (a flat read): only in answer to a man who is for him. */
  | { kind: 'unsold'; kid: string }
  | { kind: 'goals'; kid: string; goals: number; games: number }
  | { kind: 'combine'; kid: string; test: 'sprint' | 'strength' | 'agility'; rank: number; faller?: boolean }
  | { kind: 'interview'; kid: string; read: 'impressive' | 'concerning' }
  /** The public lists against ours. `pick` (overall) only when he is really there at it. */
  | { kind: 'lists'; kid: string; publicRank: number; pick?: number }
  /** Only one of our scouts has seen him (`onlyScout` = that scout's full name). */
  | { kind: 'thin'; kid: string; onlyScout: string }
  /** The league he works (a small minority of pitches; scoutPitch). `region` is only for the GM's note. */
  | { kind: 'home'; kid: string; region: string; league: string }
  /** This season against last: points and games each (world sim totals vs careerHistory). */
  | { kind: 'trend'; kid: string; lastPts: number; lastGp: number; pts: number; gp: number }
  /** How his own coach uses him this season: minutes a night (all, power play, penalty kill). */
  | { kind: 'role'; kid: string; what: 'minutes' | 'pp' | 'pk'; mins: number; team: string; age: number }
  /** His team: he leads it in scoring (`mate` absent) or a teammate does; `bad` = bottom third of his league. */
  | { kind: 'team'; kid: string; team: string; league: string; bad: boolean; mate?: string }
  /** A kid HE watched in an earlier class, same position group, and how it went since. */
  | { kind: 'comp'; kid: string; other: string; went: 'good' | 'bad'; line: string }
  /** Flavour from his contacts, only on top of our own interview read. */
  | { kind: 'contact'; kid: string; read: 'impressive' | 'concerning' }
  | { kind: 'need'; group: 'F' | 'D' | 'G'; count: number }
  /** AHL production this season. */
  | { kind: 'farm'; kid: string; points: number; games: number }
  /** What the veteran does that a coach trusts, this season: PK minutes a game, blocks, hits. */
  | { kind: 'vetRole'; vet: string; what: 'pk' | 'blocks' | 'hits'; value: number }
  | { kind: 'youth'; kid: string; age: number }
  /** On-ice goal differential this season (NHL plus/minus). */
  | { kind: 'onIce'; name: string; plusMinus: number; games: number }
  | { kind: 'waivers'; name: string; exempt: boolean }
  /** Points over a recent stretch. */
  | { kind: 'form'; name: string; points: number; games: number }
  /** A call coming back: what happened since (follow-up memory). `callerId` made the call;
   *  `right` = he was proven right (callWasRight). */
  | { kind: 'payoff'; name: string; young: boolean; stat: string; callerId: string; right: boolean; /** the GM went with the caller */ backed: boolean }
  /** A reason from another meeting's own pool (deadlineRoomLines.ts): the caller has already checked it is true
   *  and filled the slots.  */
  | { kind: 'line'; pool: ContentVariant[]; ctx: ContentCtx; slots: Record<string, string> }

/**
 * A past call with its result, as the save records it (staff decision memory, follow-ups). Only calls the
 * GM backed: then the stat since is the call's own result, so "I called him. Seven points" is true either way.
 */
export interface TakeCallback {
  /** Speaker id of the man who made that call. */
  callerId: string
  /** The player it was about. */
  name: string
  /** Under 23: said "the Moreau kid". */
  young: boolean
  /** Was the caller proven right? (Backed and it worked, or overruled and it did not.) */
  right: boolean
  /** What happened since, in words ("one point in nine games"). */
  stat: string
}

/** The lean behind a take: the thing the GM learns to hear and discount. */
export type TakeBias =
  | { kind: 'eye'; lens: EyeLens }
  | { kind: 'home'; region: string }
  | { kind: 'vets' }
  | { kind: 'kids' }
  | { kind: 'picks' }
  | { kind: 'numbers' }
  | { kind: 'eyeTest' }

export interface Take {
  speaker: TakeSpeaker
  stance: Stance
  /** The one reason. */
  fact: TakeFact
  bias?: TakeBias
  /** Speaker id of the take this one answers (a rebuttal if the stances differ). */
  replyTo?: string
  /** History to throw back, only when the save holds it. */
  callback?: TakeCallback
}

export interface SpokenTake {
  speakerId: string
  speaker: string
  role: VoiceRole
  stance: Stance
  text: string
  /** Variant ids spoken (the ledger). */
  ids: string[]
  /** The bias in the GM's own words, for the learned note beside the line. */
  biasNote?: string
}

/* ────────────────────────── the GM's note on a bias ────────────────────────── */

const LENS_NOTE: Record<EyeLens, string> = {
  skating: 'falls for skaters', compete: 'pays for compete', sense: 'pays for hockey sense', size: 'falls for size', skill: 'falls for hands',
}
export function biasNote(b: TakeBias): string {
  switch (b.kind) {
    case 'eye': return LENS_NOTE[b.lens]
    case 'home': return `high on kids from ${b.region}`
    case 'vets': return 'trusts veterans over kids'
    case 'kids': return 'pushes the kids'
    case 'picks': return 'values picks over players'
    case 'numbers': return 'goes by the numbers'
    case 'eyeTest': return 'trusts the eye test over numbers'
  }
}

/* ────────────────────────── words for numbers ────────────────────────── */

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
/** Small counts as a man says them ("seven"); bigger ones as digits. */
export function spoken(n: number): string {
  const r = Math.round(n)
  return r >= 0 && r < SMALL.length ? SMALL[r]! : String(r)
}
const ord = (n: number): string => {
  const v = n % 100
  return `${n}${v >= 11 && v <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}
const cap = (s: string): string => (s.length > 0 ? s[0]!.toUpperCase() + s.slice(1) : s)
/** A stat phrase as a man says it: "1 goal and 2 points in 4 games" → "a goal and two points in four games". */
export function speakStat(s: string): string {
  return s
    .replace(/\b1 (goal|point|game|assist|win|save)\b/g, 'a $1')
    .replace(/(?<![.\d])\b(\d{1,2})\b(?![.\d%])/g, (m, d: string) => (Number(d) <= 12 ? spoken(Number(d)) : m))
}

const TOOL: Record<EyeLens, string> = { skating: 'skating', compete: 'compete', sense: 'hockey sense', size: 'size', skill: 'puck skill' }
const GTOOL: Record<EyeLens, string> = { skating: 'his movement', compete: 'his compete', sense: 'the way he reads it', size: 'his size', skill: 'his glove hand' }
const GROUP_PLURAL = { F: 'forwards', D: 'defencemen', G: 'goalies' } as const
const GROUP_ONE = { F: 'forward', D: 'defenceman', G: 'goalie' } as const
const TEST: Record<'sprint' | 'strength' | 'agility', string> = { sprint: 'sprint', strength: 'strength test', agility: 'agility test' }

/** The pool, the eligibility ctx and the slots for one fact. Null when the fact cannot carry a line. */
export interface Reason {
  pool: ContentVariant[]
  ctx: ContentCtx
  slots: Record<string, string>
  /** A sentence that sets it up ("I had him at the World Juniors."), said before the reason. */
  lead?: { pool: ContentVariant[]; slots: Record<string, string> }
}

export function reasonFor(f: TakeFact, stance: Stance, answering?: TakeSpeaker, speakerId?: string): Reason | null {
  switch (f.kind) {
    case 'line':
      return { pool: f.pool, ctx: f.ctx, slots: f.slots }
    case 'eye':
      return { pool: EYE_POOL, ctx: { read: f.read, g: f.goalie, lens: f.lens }, slots: { kid: f.kid, tool: TOOL[f.lens], gtool: GTOOL[f.lens] }, ...(f.where ? { lead: { pool: WHERE_POOL, slots: { where: f.where, Where: cap(f.where) } } } : {}) }
    case 'unsold':
      if (stance !== 'against' || !answering || answering.id === speakerId) return null
      return { pool: UNSOLD_POOL, ctx: { stance }, slots: { kid: f.kid, to: firstNameOf(answering.name) } }
    case 'goals': {
      // A goal count is a case only when it is a real one.
      if (stance === 'for' && f.goals < 10) return null
      return { pool: GOALS_POOL, ctx: { stance }, slots: { kid: f.kid, goals: String(f.goals), games: spoken(f.games) } }
    }
    case 'combine': {
      if (stance === 'for' && f.rank > 10) return null
      if (stance === 'against' && !f.faller) return null
      const top = f.rank === 1 ? 'the best' : `top ${f.rank}`
      return { pool: COMBINE_POOL, ctx: { stance }, slots: { kid: f.kid, test: TEST[f.test], top, Top: cap(top) } }
    }
    case 'interview':
      return { pool: INTERVIEW_POOL, ctx: { read: f.read }, slots: { kid: f.kid } }
    case 'lists': {
      if (stance === 'for' && f.pick === undefined) return null
      return { pool: LISTS_POOL, ctx: { stance }, slots: { kid: f.kid, pub: ord(f.publicRank), pick: f.pick !== undefined ? ord(f.pick) : '' } }
    }
    case 'thin': {
      const you = !!answering && answering.name === f.onlyScout
      return { pool: THIN_POOL, ctx: { you }, slots: { kid: f.kid, only: firstNameOf(f.onlyScout), to: answering ? firstNameOf(answering.name) : '' } }
    }
    case 'home':
      return { pool: HOME_POOL, ctx: {}, slots: { kid: f.kid, league: f.league } }
    case 'trend': {
      // A trend is a case only when it is a real one: a quarter more or less a game, on real samples.
      if (f.gp < 10 || f.lastGp < 20) return null
      const now = f.pts / f.gp, last = f.lastPts / f.lastGp
      const st: Stance | null = now >= last * 1.25 && now - last >= 0.15 ? 'for' : now <= last * 0.75 && last - now >= 0.15 ? 'against' : null
      if (st !== stance) return null
      const ln = (p: number, g: number) => `${spoken(p)} point${p === 1 ? '' : 's'} in ${spoken(g)} games`
      const lastS = ln(f.lastPts, f.lastGp), nowS = ln(f.pts, f.gp)
      return { pool: TREND_POOL, ctx: { stance }, slots: { kid: f.kid, last: lastS, Last: cap(lastS), now: nowS, Now: cap(nowS) } }
    }
    case 'role': {
      const bar = f.what === 'minutes' ? (stance === 'for' ? f.mins >= 18 : f.mins <= 12) : f.what === 'pp' ? f.mins >= 2.5 : stance === 'for' && f.mins >= 1.5
      if (!bar) return null
      const m = f.what === 'minutes' ? spoken(Math.round(f.mins)) : ''
      return { pool: ROLE_POOL, ctx: { what: f.what, stance }, slots: { kid: f.kid, mins: m, Mins: cap(m), team: f.team, age: spoken(f.age) } }
    }
    case 'team':
      if (f.mate ? stance !== 'against' : stance !== 'for') return null
      return { pool: TEAM_POOL, ctx: f.mate ? { what: 'second' } : { what: 'carry', bad: f.bad }, slots: { kid: f.kid, team: f.team, league: f.league, mate: f.mate ? lastNameOf(f.mate) : '' } }
    case 'comp':
      if ((f.went === 'good') !== (stance === 'for')) return null
      return { pool: COMP_POOL, ctx: { went: f.went }, slots: { kid: f.kid, other: lastNameOf(f.other), line: speakStat(f.line), Line: cap(speakStat(f.line)) } }
    case 'contact':
      if ((f.read === 'impressive') !== (stance === 'for')) return null
      return { pool: CONTACT_POOL, ctx: { read: f.read }, slots: { kid: f.kid } }
    case 'need':
      return { pool: NEED_POOL, ctx: { stance }, slots: { group: GROUP_PLURAL[f.group], one: GROUP_ONE[f.group], count: spoken(f.count), Count: cap(spoken(f.count)) } }
    case 'farm': {
      // "What else does he have to do?" needs a real sample and real production.
      if (f.games < 1) return null
      if (stance === 'for' && (f.games < 5 || f.points < f.games * 0.6)) return null
      return { pool: FARM_POOL, ctx: { stance }, slots: { kid: f.kid, points: spoken(f.points), games: spoken(f.games) } }
    }
    case 'vetRole': {
      if (f.value <= 0) return null
      // PK minutes to the half minute ("two", "2.5"); counts as words when small.
      const half = Math.round(f.value * 2) / 2
      if (f.what === 'pk' && half < 1) return null
      const said = f.what === 'pk' ? (Number.isInteger(half) ? spoken(half) : String(half)) : spoken(f.value)
      return { pool: VET_POOL, ctx: { what: f.what }, slots: { vet: f.vet, value: said, Value: cap(said) } }
    }
    case 'youth':
      return { pool: YOUTH_POOL, ctx: { stance }, slots: { kid: f.kid, age: String(f.age) } }
    case 'onIce': {
      if (f.plusMinus === 0) return null
      const st: Stance = f.plusMinus > 0 ? 'for' : 'against'
      return { pool: ONICE_POOL, ctx: { stance: st }, slots: { name: f.name, pm: spoken(Math.abs(f.plusMinus)), games: spoken(f.games) } }
    }
    case 'waivers':
      return { pool: WAIVERS_POOL, ctx: { exempt: f.exempt }, slots: { name: f.name } }
    case 'payoff': {
      const callee = f.young ? `the ${lastNameOf(f.name)} kid` : lastNameOf(f.name)
      const mine = speakerId === f.callerId
      // "You were right, Mats" needs Mats in the room, answered by name.
      if (!mine && (!answering || answering.id !== f.callerId)) return null
      return { pool: PAYOFF_POOL, ctx: mine ? { mine, right: f.right, backed: f.backed } : { mine, right: f.right }, slots: { callee, stat: speakStat(f.stat), Stat: cap(speakStat(f.stat)), to: answering ? firstNameOf(answering.name) : '' } }
    }
    case 'form':
      if (f.games < 1) return null
      // The cold read needs a cold number.
      if (stance === 'against' && f.points >= f.games * 0.5) return null
      return { pool: FORM_POOL, ctx: { stance }, slots: { name: f.name, points: spoken(f.points), Points: cap(spoken(f.points)), games: spoken(f.games) } }
  }
}

/** Upper-case the first letter of each sentence in a joined line. */
function tidySentences(s: string): string {
  return cap(s
    .replace(/\b(one|a) (points|goals|games|minutes|hits|blocks|shots|assists)\b/gi, (_m, n: string, w: string) => `${n} ${w.replace(/s$/, '')}`)
    .replace(/([.!?]) +([a-z])/g, (_m, p: string, c: string) => `${p} ${c.toUpperCase()}`))
}

const sentencesOf = (s: string): string[] => s.split(/(?<=[.!?])\s+/).filter(Boolean)

/**
 * Speak a run of takes. Each line: an opener (cutting in, backing up, or
 * starting), the callback if he has one, the one reason, and sometimes the
 * tell of his bias. A blunt man answering a longer line talks over its end
 * (at most once an exchange). `key` seeds every pick; `avoid` is the ledger
 * of recent meetings, `used` collects this one's.
 */
export function speakExchange(
  takes: Take[],
  opts: { key: string; avoid?: ReadonlySet<string>; used?: Set<string> },
): SpokenTake[] {
  const avoid = opts.avoid ?? new Set<string>()
  const used = opts.used ?? new Set<string>()
  const out: SpokenTake[] = []
  const byId = new Map<string, Take>()
  let interrupted = false
  // Most exchanges go straight to what a man means; now and then one of them clears his throat first.
  let clips = stableSeed(`${opts.key}:clip`) % 3 === 0 ? 1 : 0
  const waysIn = (pool: ContentVariant[]): ContentVariant[] => (clips > 0 ? pool : pool.filter((v) => !isClipped(v.text)))
  takes.forEach((t, i) => {
    const key = `${opts.key}:${i}:${t.speaker.id}`
    const reg = registerOf(t.speaker.demeanor)
    const answering = t.replyTo ? byId.get(t.replyTo) : undefined
    const ids: string[] = []
    const say = (pool: ContentVariant[], ctx: ContentCtx, k: string, slots: Record<string, string>): string => {
      const v = pickFresh(pool, ctx, `${key}:${k}`, avoid, used)
      if (!v) return ''
      ids.push(v.id)
      return renderTemplate(v.text, slots)
    }
    const reason = reasonFor(t.fact, t.stance, answering?.speaker, t.speaker.id)
    if (!reason) return
    const to = answering ? firstNameOf(answering.speaker.name) : ''
    // the one reason, picked first so the way in can fit it
    const leadIn = reason.lead ? say(reason.lead.pool, {}, 'where', reason.lead.slots) : ''
    const reasonBody = say(reason.pool, reason.ctx, 'why', { ...reason.slots, to })
    const body = leadIn ? `${leadIn} ${reasonBody}` : reasonBody
    if (!body) return
    const parts: string[] = []
    // 1. the way in (a line that already says his name needs no "Come on, Mats." in front)
    const named = !!to && body.includes(to)
    const opener = answering
      // A payoff reply needs no "Same." in front: the line itself is the answer.
      ? (named || t.fact.kind === 'payoff' ? '' : say(waysIn(answering.stance === t.stance ? AGREE_POOL : REBUT_POOL), { reg }, 'open', { to }))
      : t.fact.kind === 'payoff' ? '' : say(waysIn(LEAD_POOL), { reg }, 'open', {})
    if (isClipped(to ? opener.replace(to, '{to}') : opener)) clips--
    // "Okay, so." in front of a line that starts "So" says it twice.
    if (opener && !(/\bso\.$/i.test(opener) && /^So\b/.test(body))) parts.push(opener)
    // 2. the history, when the save has it and it is about him or the man he answers
    const cb = t.callback
    let usedCallback = false
    if (cb && (cb.callerId === t.speaker.id || (answering && cb.callerId === answering.speaker.id))) {
      const callee = cb.young ? `the ${lastNameOf(cb.name)} kid` : lastNameOf(cb.name)
      const line = say(CALLBACK_POOL, { whose: cb.callerId === t.speaker.id ? 'me' : 'you', right: cb.right }, 'cb', { callee, stat: cap(speakStat(cb.stat)) })
      if (line) { parts.push(line); usedCallback = true }
    }
    // 3. the reason
    parts.push(body)
    // 4. the tell: about half the time, never on top of a callback, never on a long line
    // A kids-first coach arguing a kid's age has said his piece; the tail would say it twice.
    if (t.bias && t.bias.kind !== 'home' && !usedCallback && !(t.bias.kind === 'kids' && t.fact.kind === 'youth') && sentencesOf(parts.join(' ')).length <= 2 && stableSeed(`${key}:tail`) % 2 === 0) {
      const tail = say(BIAS_TAIL_POOL, { bias: t.bias.kind === 'eye' ? `eye:${t.bias.lens}` : t.bias.kind }, 'tail', {})
      if (tail) parts.push(tail)
    }
    const text = tidySentences(parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim())
    // A blunt man who disagrees sometimes talks over the end of a longer line (a quarter of the time).
    const prev = out[out.length - 1]
    if (!interrupted && prev && answering && answering.speaker.id === prev.speakerId && answering.stance !== t.stance && reg === 'blunt' && stableSeed(`${key}:cut`) % 4 === 0) {
      const s = sentencesOf(prev.text)
      if (s.length >= 2) {
        const trail = pickFresh(TRAIL_POOL, {}, `${key}:trail`, avoid, used)
        if (trail) {
          prev.text = `${s.slice(0, -1).join(' ')} ${trail.text}`
          prev.ids.push(trail.id)
          interrupted = true
        }
      }
    }
    out.push({
      speakerId: t.speaker.id, speaker: t.speaker.name, role: t.speaker.role, stance: t.stance, text, ids,
      ...(t.bias ? { biasNote: biasNote(t.bias) } : {}),
    })
    byId.set(t.speaker.id, t)
  })
  return out
}

/* ────────────────────────── from the sim to a take ────────────────────────── */

/**
 * A scout's take on a kid from his eye read (scoutEyeRead): a read that names a
 * trait gives the reason and the bias; 'home' gives his patch; a flat read
 * gives nothing (he has no reason worth saying, so he says nothing).
 */
export function eyeTake(
  speaker: TakeSpeaker,
  kid: { name: string; goalie: boolean },
  read: { mode: 'love+' | 'love-' | 'doubt+' | 'doubt-' | 'home' | 'flat'; lens: EyeLens | null },
  region?: string,
  /** He is answering a man who is for the kid: a flat read is a dissent ("I didn't see it"). */
  answeringFor = false,
): Take | null {
  const last = lastNameOf(kid.name)
  if (read.mode === 'flat' && answeringFor) return { speaker, stance: 'against', fact: { kind: 'unsold', kid: last } }
  // The home pull is not a reason on its own any more: scoutPitch decides when (rarely) it is said.
  if (read.mode === 'home') return null
  void region
  if (read.mode === 'flat' || !read.lens) return null
  const stance: Stance = read.mode === 'love+' || read.mode === 'doubt-' ? 'for' : 'against'
  // The bias he shows is the trait he pays for: on a love read it is this one;
  // on a doubt read we still only know what he does not buy, so no tell.
  const bias: TakeBias | undefined = read.mode.startsWith('love') ? { kind: 'eye', lens: read.lens } : undefined
  return { speaker, stance, fact: { kind: 'eye', kid: last, lens: read.lens, read: read.mode, goalie: kid.goalie }, ...(bias ? { bias } : {}) }
}

/**
 * Was the man who made a call proven right? He pitched it; `backed` says the GM
 * took his pitch; `verdict` is how the action actually taken turned out
 * (follow-up memory). Mixed results prove nothing: null.
 */
export function callWasRight(backed: boolean, verdict: 'worked' | 'didnt' | 'mixed'): boolean | null {
  if (verdict === 'mixed') return null
  return backed ? verdict === 'worked' : verdict === 'didnt'
}

/* ────────────────────────── a scout's pitch: what he saw, not where he lives ────────────────────────── */

/** Everything a scout could argue about one kid, each piece only when the save holds it. */
export interface PitchEvidence {
  /** Full name. */
  name: string
  goalie: boolean
  /** His spoken eye read (scoutEyeVoice). */
  eye?: { mode: 'love+' | 'love-' | 'doubt+' | 'doubt-' | 'home' | 'flat'; lens: EyeLens | null }
  /** A scouting trip where he saw the kid ("the World Juniors in January"). */
  where?: string
  /** The kid's league ("OHL") and the scout's home region, for the rare home line. */
  league?: string
  region?: string
  goals?: { goals: number; games: number }
  trend?: { lastPts: number; lastGp: number; pts: number; gp: number }
  /** Minutes a night this season: all, power play, penalty kill. */
  minutes?: { all: number; pp: number; pk: number }
  team?: string
  age?: number
  /** His team: bottom third of the league; the teammate who outscores him, if one does. */
  teamCtx?: { bad: boolean; mate?: string }
  /** A kid this scout watched in an earlier class (same group) and how it went. */
  comp?: { other: string; went: 'good' | 'bad'; line: string }
  /** Our interview read (contacts are flavour on top of it). */
  interview?: 'impressive' | 'concerning'
}

/** Every true reason this scout has on that side, with how likely he is to reach for it. */
export function scoutPitches(speaker: TakeSpeaker, ev: PitchEvidence, stance: Stance): Array<{ take: Take; w: number }> {
  const kid = lastNameOf(ev.name)
  const cands: Array<{ take: Take; w: number }> = []
  const add = (fact: TakeFact, w: number, bias?: TakeBias) => {
    if (reasonFor(fact, stance, undefined, speaker.id)) cands.push({ take: { speaker, stance, fact, ...(bias ? { bias } : {}) }, w })
  }
  const e = ev.eye
  if (e && e.lens && e.mode !== 'home' && e.mode !== 'flat') {
    const eyeStance: Stance = e.mode === 'love+' || e.mode === 'doubt-' ? 'for' : 'against'
    if (eyeStance === stance) {
      const fact: TakeFact = { kind: 'eye', kid, lens: e.lens, read: e.mode, goalie: ev.goalie, ...(ev.where ? { where: ev.where } : {}) }
      add(fact, ev.where ? 4 : 3, e.mode.startsWith('love') ? { kind: 'eye', lens: e.lens } : undefined)
    }
  }
  if (ev.trend) add({ kind: 'trend', kid, ...ev.trend }, 3)
  if (ev.minutes && ev.team && !ev.goalie) {
    const age = ev.age ?? 18
    add({ kind: 'role', kid, what: 'minutes', mins: ev.minutes.all, team: ev.team, age }, 2)
    add({ kind: 'role', kid, what: 'pp', mins: ev.minutes.pp, team: ev.team, age }, 2)
    add({ kind: 'role', kid, what: 'pk', mins: ev.minutes.pk, team: ev.team, age }, 2)
  }
  if (ev.teamCtx && ev.team && !ev.goalie) add({ kind: 'team', kid, team: ev.team, league: ev.league ?? 'league', bad: ev.teamCtx.bad, ...(ev.teamCtx.mate ? { mate: ev.teamCtx.mate } : {}) }, 2)
  if (ev.comp) add({ kind: 'comp', kid, ...ev.comp }, 3)
  if (ev.interview && ev.interview !== undefined) add({ kind: 'contact', kid, read: ev.interview }, 1)
  if (ev.goals && !ev.goalie) add({ kind: 'goals', kid, goals: ev.goals.goals, games: ev.goals.games }, 1)
  return cands
}

/**
 * The scout's one reason, picked from what he actually saw and what the sheet says: the trait
 * he noticed (and where, when a trip is on record), the trend, how the kid's own coach uses him,
 * his team, a kid this scout had before, his contacts on top of our interview, the goals. The
 * home patch is a last resort: only when none of that carries a true line, only some of the
 * time, and never twice for one scout in a meeting (`homeUsed`, shared across the meeting).
 * Null when he has nothing true to say on that side.
 */
export function scoutPitch(
  speaker: TakeSpeaker,
  ev: PitchEvidence,
  opts: { stance: Stance; key: string; homeUsed?: Set<string> },
): Take | null {
  const { stance, key } = opts
  const kid = lastNameOf(ev.name)
  const cands = scoutPitches(speaker, ev, stance)
  if (cands.length > 0) {
    const total = cands.reduce((a, c) => a + c.w, 0)
    let r = stableSeed(`${key}:pitch`) % total
    for (const c of cands) { if (r < c.w) return c.take; r -= c.w }
    return cands[0]!.take
  }
  // Nothing he saw or read carries a line: now and then, the league he works. Never twice a meeting.
  if (stance === 'for' && ev.league && ev.region && !opts.homeUsed?.has(speaker.id) && stableSeed(`${key}:home`) % 8 === 0) {
    opts.homeUsed?.add(speaker.id)
    return { speaker, stance, fact: { kind: 'home', kid, region: ev.region, league: ev.league }, bias: { kind: 'home', region: ev.region } }
  }
  return null
}
