/**
 * THE REGULAR STAFF MEETING: one or two real questions, the men who disagree
 * about them, and what became of each call (docs/MEETINGS-DESIGN.md, Read →
 * Bet → Payoff → Learn). The staff meeting's agenda, submit, delegate and save
 * paths are staffMeetingScene.ts; the argument itself is cast and spoken by the
 * deadline room (deadlineRoom.ts). This module holds what is particular to an
 * ordinary week: which facts make a reason, what each answer puts at stake, how
 * a call is judged ten games on, and what the GM has learned about each man.
 *
 * Career gathers the facts and pulls the levers. Pure and seeded.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { stableSeed } from '@engine/story/prose'
import { pointsShare } from '@engine/league/customRules'
import { castArgument, payoffLines, sayRoom, speakRoom, type Reason, type RoomLine, type RoomPerson } from './deadlineRoom'
import { FARM_POOL, WAIVERS_POOL } from './meetingTakeLines'
import { registerOf, spoken, type Stance, type TakeBias, type TakeCallback } from './meetingTakes'
import type { PoAsk, PoCall } from './playoffRoom'
import * as L from './staffRoomLines'

export type AskKind = 'spot' | 'pair' | 'pp' | 'mood' | 'net' | 'kidup' | 'rest' | 'minutes' | 'plan' | 'system'
  /** Only before a playoff game (playoffRoom.ts): a hurt man, the matchup, who dresses. */
  | 'hurt' | 'match' | 'dress'
/** Questions judged the same way ("who should have the job" is one family). */
export type AskFamily = 'slot' | 'net' | 'kidup' | 'rest' | 'minutes' | 'plan' | 'system' | 'hurt' | 'match'
export const askFamily = (k: AskKind): AskFamily => (k === 'spot' || k === 'pair' || k === 'pp' || k === 'mood' || k === 'dress' ? 'slot' : k)

/** At most this many questions in one meeting. */
export const ASK_MAX = 2
/** Club games a call stands before it is judged, and the games the man himself must have played. */
export const CALL_GAMES = 10
export const CALL_MIN_GP = 6
/** Days before a training plan can be judged. */
export const PLAN_DAYS = 28
/** Calls kept in the save. */
export const CALLS_KEPT = 48
/** A lean is only a lean once he has argued it this often, this one-sidedly. */
export const READ_MIN = 4
export const READ_SHARE = 0.75

/* ────────────────────────── the facts ────────────────────────── */

export interface AskMan {
  id: string
  name: string
  last: string
  age: number
  position: string
  faceId?: string
  gp: number
  goals: number
  pts: number
  shots: number
  pm: number
  /** Minutes a night this season; penalty-kill minutes a night. */
  min: number
  pk: number
  blocks: number
  hits: number
  /** The last ten he played: points, plus-minus, points game by game (oldest first). */
  l10: { gp: number; pts: number; pm: number; strip: number[] }
  /** Goalies: starts, the season's save percentage, the last five (oldest first). */
  net?: { starts: number; sv: number; l5: number; l5n: number; strip: number[] }
  farm?: { gp: number; pts: number }
  /** He goes down without waivers. */
  exempt: boolean
}

export interface AskFacts {
  kind: AskKind
  /** The man the change is for. */
  a: AskMan
  /** The man who has the job now. */
  b?: AskMan
  /** The job, with its article ("the second line"), and where the other man would go. */
  spot: string
  from?: string
  /** Wins in the last ten; games played. */
  team: { w: number; gp: number }
  race?: { inSpot: boolean; gap: number; gp: number }
  /** Games he has played in so many days. */
  run?: { games: number; days: number }
  /** Kid in the big club: dressed for n of the last m; healthy men in his group. */
  dressed?: { n: number; m: number }
  bodies?: { n: number; group: 'forwards' | 'defencemen' }
  /** Recall with a full roster: who goes down. */
  down?: { id: string; last: string; waivers: boolean }
  pp?: { goals: number; tries: number }
  /** Training: what is weak, what is strong, in words ("his skating"). */
  fix?: string
  build?: string
  /** The board is the GM's own to run: a change stands until he moves it. */
  gmBoard?: boolean
  /** Fewer than ten games left: the call holds for the rest of the season. */
  late?: boolean
}

/** The habit a reason belongs to. A man with that habit reaches for it sooner. */
export type Tilt = 'kids' | 'vets' | 'change' | 'patience' | 'grit' | 'careful' | 'chase' | 'roll'
interface StaffReason extends Reason { tilt?: Tilt }

/** How one man leans, -2..2: towards kids, towards leaving things alone. The GM never sees it; he learns it. */
export interface Swing {
  youth: number
  patience: number
  /** Playoffs: towards playing a hurt man, towards chasing a matchup. */
  grit?: number
  chase?: number
}

const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
/** "no points", "one point": a count as a man says it. */
const count = (n: number): string => (n === 0 ? 'no' : spoken(n))
const points = (n: number): string => `${count(n)} point${n === 1 ? '' : 's'}`
const rate = (n: number, gp: number): number => n / Math.max(1, gp)
const one = (n: number): string => n.toFixed(1)
const pull = (t: Tilt | undefined, s: Swing | undefined): number =>
  !t || !s ? 0 : t === 'kids' ? s.youth : t === 'vets' ? -s.youth : t === 'patience' ? s.patience : t === 'change' ? -s.patience : 0

/** A save percentage out loud: .912 is "nine twelve", .905 "nine-oh-five". */
export function svSay(sv: number): string {
  const n = Math.round(sv * 1000)
  const h = Math.floor(n / 100)
  const r = n % 100
  const W = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
  const T = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
  if (h < 1 || h > 9) return n >= 1000 ? 'a thousand' : String(n)
  if (r === 0) return `${W[h]} hundred`
  if (r < 10) return `${W[h]}-oh-${W[r]}`
  return `${W[h]} ${r < 20 ? W[r] : `${T[Math.floor(r / 10)]}${r % 10 ? `-${W[r % 10]}` : ''}`}`
}

/* ────────────────────────── the reasons ────────────────────────── */

/** Every true reason there is, on either side, and who would raise it. */
export function askReasons(f: AskFacts): StaffReason[] {
  const { a, b } = f
  const out: StaffReason[] = []
  const base = { last: a.last, man: b?.last ?? '', spot: f.spot, age: String(a.age), fix: f.fix ?? '', build: f.build ?? '', Build: cap(f.build ?? '') }
  const add = (key: string, side: Stance, by: Reason['by'], pool: ContentVariant[], slots: Record<string, string> = {}, ctx: Reason['ctx'] = {}, tilt?: Tilt): void => {
    out.push({ key, side, by, pool, ctx, slots: { ...base, ...slots }, ...(tilt ? { tilt } : {}) })
  }
  const n = (x: number): Record<string, string> => ({ n: count(x), N: cap(count(x)) })
  const fam = askFamily(f.kind)
  const isD = a.position === 'D'

  if (f.team.gp >= 10 && f.kind !== 'rest' && f.kind !== 'minutes' && f.kind !== 'plan') {
    const w = { w: spoken(f.team.w), W: cap(spoken(f.team.w)) }
    if (f.team.w >= 7) add('win', 'against', { hc: 2.4, ac: 2 }, L.SR_WIN_POOL, w, {}, 'patience')
    if (f.team.w >= 1 && f.team.w <= 3) add('lose', 'for', { agm: 2, hc: 2, ac: 1 }, L.SR_LOSE_POOL, w, {}, 'change')
  }

  if (b && (fam === 'slot' || fam === 'kidup')) {
    const coldBar = b.position === 'D' ? 0.15 : 0.3
    if (b.l10.gp >= 6 && rate(b.l10.pts, b.l10.gp) <= coldBar) {
      add('cold', 'for', { ac: 2.4, hc: 2.2, agm: 2 }, L.SR_COLD_POOL, { pts: points(b.l10.pts), Pts: cap(points(b.l10.pts)), g: spoken(b.l10.gp) }, {}, 'change')
    }
    if (b.l10.pm <= -5) add('mman', 'for', { hc: 2, ac: 2, an: 2 }, L.SR_MINUS_MAN_POOL, { ...n(-b.l10.pm), g: spoken(b.l10.gp) }, {}, 'change')
  }
  if (b && fam === 'slot') {
    if (a.l10.strip.slice(-3).some((x) => x > 0) && a.l10.gp >= 6 && rate(a.l10.pts, a.l10.gp) >= (isD ? 0.5 : 0.7)) {
      add('hot', 'for', { ac: 2.4, hc: 2.2, agm: 1 }, L.SR_HOT_POOL, { ...n(a.l10.pts), g: spoken(a.l10.gp) }, {}, 'change')
    }
    if (a.l10.pm <= -4) add('mlast', 'against', { hc: 2.4, ac: 2, an: 2 }, L.SR_MINUS_LAST_POOL, { ...n(-a.l10.pm), g: spoken(a.l10.gp) }, {}, 'patience')
    if (b.gp >= 15 && b.pts >= a.pts + 5) add('body', 'against', { hc: 2.4, agm: 2, ac: 2 }, L.SR_BODY_POOL, { ...n(b.pts), m: count(a.pts) }, {}, 'patience')
    if (a.goals >= 5 && a.shots >= 15 && a.goals / a.shots >= 0.19) add('luck', 'against', { an: 4, agm: 2 }, L.SR_LUCK_POOL, { ...n(a.goals), m: spoken(a.shots) }, {}, 'patience')
    const sa = rate(a.shots, a.gp)
    const sb = rate(b.shots, b.gp)
    if (a.gp >= 10 && b.gp >= 10) {
      const s = { x: one(sa), y: one(sb), Y: one(sb) }
      if (sa >= 1.8 && sa >= sb * 1.25) add('shots', 'for', { an: 3, ac: 1 }, L.SR_SHOTS_POOL, s, { who: 'last' }, 'change')
      if (sb >= 1.8 && sb >= sa * 1.25) add('shots', 'against', { an: 3, agm: 1 }, L.SR_SHOTS_POOL, s, { who: 'man' }, 'patience')
    }
  }
  if (b && (fam === 'slot' || fam === 'kidup') && a.age <= 22 && b.age >= a.age + 3) {
    add('young', 'for', { agm: 3, ac: 2, hc: 1 }, L.SR_YOUNG_POOL, {}, {}, 'kids')
    add('green', 'against', { hc: 2, ac: 1, agm: 1 }, L.SR_GREEN_POOL, {}, {}, 'vets')
  }
  if (f.kind === 'pp' && f.pp && f.pp.tries >= 25) {
    const s = { ...n(f.pp.goals), m: spoken(f.pp.tries) }
    if (f.pp.goals / f.pp.tries < 0.17) add('pp', 'for', { ac: 3, an: 1 }, L.SR_PP_POOL, s, { good: false }, 'change')
    if (f.pp.goals / f.pp.tries >= 0.24) add('pp', 'against', { ac: 3, hc: 1 }, L.SR_PP_POOL, s, { good: true }, 'patience')
  }
  if (f.kind === 'mood') {
    add('sour', 'for', { agm: 3, ac: 2 }, L.SR_SOUR_POOL)
    add('earn', 'against', { hc: 3, ac: 1 }, L.SR_EARN_POOL, {}, {}, 'vets')
  }

  if (fam === 'net' && a.net && b?.net) {
    const g = { g: spoken(b.net.l5n) }
    if (b.net.l5n >= 4 && b.net.l5 < 0.892) add('cold', 'for', { ac: 2.4, hc: 2.2, an: 2 }, L.SR_NET_COLD_POOL, { ...g, sv: svSay(b.net.l5), Sv: cap(svSay(b.net.l5)) }, {}, 'change')
    if (a.net.starts >= 4 && a.net.sv >= b.net.sv + 0.008) add('better', 'for', { an: 3, agm: 2, ac: 1 }, L.SR_NET_BETTER_POOL, { sv: svSay(a.net.sv), Sv: cap(svSay(a.net.sv)), x: svSay(b.net.sv) }, {}, 'change')
    if (b.net.starts >= 12) add('body', 'against', { hc: 2.4, ac: 2, agm: 1 }, L.SR_NET_BODY_POOL, n(b.net.starts), {}, 'patience')
    if (f.dressed && f.dressed.m >= 8 && f.dressed.n >= f.dressed.m - 1) add('load', 'for', { py: 3, ac: 1 }, L.SR_NET_LOAD_POOL, { ...n(f.dressed.n), m: spoken(f.dressed.m) })
    if (a.net.starts <= 9) add('thin', 'against', { agm: 2, hc: 1, an: 2 }, L.SR_NET_THIN_POOL, { ...n(a.net.starts), gms: `${count(a.net.starts)} game${a.net.starts === 1 ? '' : 's'}`, Sts: `${cap(count(a.net.starts))} start${a.net.starts === 1 ? '' : 's'}` }, {}, 'patience')
  }

  if (fam === 'kidup' && b) {
    if (a.farm && a.farm.gp >= 5 && rate(a.farm.pts, a.farm.gp) >= 0.6) {
      add('farm', 'for', { agm: 4, ac: 1 }, FARM_POOL, { kid: a.last, points: spoken(a.farm.pts), games: spoken(a.farm.gp) }, { stance: 'for' }, 'kids')
    }
    add('farmNo', 'against', { hc: 2 }, FARM_POOL, { kid: a.last, points: '', games: '' }, { stance: 'against' }, 'vets')
    if (f.down?.waivers) add('waivers', 'against', { agm: 3, hc: 1 }, WAIVERS_POOL, { name: f.down.last }, { exempt: false })
    else if (a.exempt) add('waivers', 'for', { agm: 1, ac: 1 }, WAIVERS_POOL, { name: a.last }, { exempt: true })
    const pk = Math.round(b.pk * 2) / 2
    const job = b.gp < 15 ? null
      : pk >= 1.5 ? { what: 'pk', v: Number.isInteger(pk) ? spoken(pk) : String(pk) }
        : rate(b.blocks, b.gp) >= 1.2 ? { what: 'blocks', v: spoken(b.blocks) }
          : rate(b.hits, b.gp) >= 1.8 ? { what: 'hits', v: spoken(b.hits) } : null
    if (job) add('job', 'against', { hc: 3, ac: 2 }, L.SR_JOB_POOL, { value: job.v, Value: cap(job.v) }, { what: job.what }, 'vets')
  }

  if (fam === 'rest') {
    if (f.run && f.run.games >= 4) add('worn', 'for', { py: 4, ac: 1 }, L.SR_WORN_POOL, { ...n(f.run.games), d: spoken(f.run.days) })
    if (a.age >= 31) add('age', 'for', { py: 2, agm: 2, ac: 1 }, L.SR_AGE_POOL)
    if (a.min >= (isD ? 22 : 19)) add('miles', 'for', { ac: 3, an: 2, hc: 1 }, L.SR_MILES_POOL, n(Math.round(a.min)))
    if (a.gp >= 15 && rate(a.pts, a.gp) >= (isD ? 0.4 : 0.55)) add('need', 'against', { hc: 3, ac: 1 }, L.SR_NEED_POOL, n(a.pts))
    const gap = Math.abs(f.race?.gap ?? 99)
    if (f.race && f.race.gp >= 30 && gap >= 1 && gap <= 5) add('race', 'against', { hc: 4, agm: 2 }, L.SR_RACE_POOL, { gap: points(gap), Gap: cap(points(gap)) }, { inSpot: f.race.inSpot })
    add('fine', 'against', { hc: 2, ac: 1 }, L.SR_FINE_POOL, {}, {}, 'vets')
  }

  if (fam === 'minutes') {
    if (a.gp >= 5 && a.min < 11.5) add('lowmin', 'for', { agm: 3, ac: 2 }, L.SR_LOWMIN_POOL, n(Math.round(a.min)))
    if (f.dressed && f.dressed.m >= 8 && f.dressed.n <= f.dressed.m * 0.6) add('sat', 'for', { agm: 4, ac: 2 }, L.SR_SAT_POOL, { ...n(f.dressed.n), ...(f.dressed.n === 0 ? { n: 'none', N: 'None' } : {}), m: spoken(f.dressed.m) })
    if (a.gp >= 12 && a.pm >= 0) add('holds', 'against', { hc: 3, ac: 1 }, L.SR_HOLDS_POOL, {}, {}, 'kids')
    add('uphere', 'against', { hc: 2, ac: 2 }, L.SR_UPHERE_POOL, {}, {}, 'kids')
    if (f.bodies) add('bodies', 'against', { hc: 2, agm: 1 }, L.SR_BODIES_POOL, { ...n(f.bodies.n), group: f.bodies.group })
  }

  if (fam === 'plan') {
    add('fix', 'for', { hc: 3, ac: 1 }, L.SR_FIX_POOL)
    add('fixage', 'for', { agm: 2, hc: 1 }, L.SR_FIXAGE_POOL)
    add('build', 'against', { ac: 3, an: 2, agm: 2 }, L.SR_BUILD_POOL)
  }
  if (fam === 'system') {
    add('sysfit', 'for', { ac: 3, an: 1 }, L.SR_SYSFIT_POOL, {}, {}, 'change')
    add('sysno', 'against', { hc: 3, agm: 1 }, L.SR_SYSNO_POOL, {}, {}, 'patience')
  }
  return out
}

/* ────────────────────────── what is on the table ────────────────────────── */

export interface AskOption { id: 'for' | 'against'; label: string; stake: string; result: string; side: Stance }

export function askTitle(f: AskFacts): string {
  const { a, b, spot } = f
  switch (f.kind) {
    case 'spot':
    case 'pair':
    case 'pp': return `Who plays on ${spot}, ${b!.last} or ${a.last}?`
    case 'mood': return `${a.last} wants more ice. Does he get ${b!.last}'s?`
    case 'net': return `Who gets the net, ${b!.last} or ${a.last}?`
    case 'kidup': return `Is it time for ${a.last}?`
    case 'rest': return `Does ${a.last} get a rest?`
    case 'minutes': return `${a.last} is hardly playing. Where should he be?`
    case 'plan': return `What does ${a.last} work on?`
    case 'system': return 'Do we change how we play?'
    default: return '' // the playoff room titles its own
  }
}

export function askOptions(f: AskFacts): AskOption[] {
  const { a, b, spot } = f
  const until = f.gmBoard ? 'until you move him' : f.late ? 'for the rest of the season' : 'for the next ten games'
  const o = (id: Stance, label: string, stake: string, result: string): AskOption => ({ id, side: id, label, stake, result })
  switch (askFamily(f.kind)) {
    case 'slot': return [
      o('for', `Give it to ${a.last}`, `${b!.last} moves to ${f.from ?? 'a smaller role'}`, `${a.last} has ${spot} ${until}`),
      o('against', `Stay with ${b!.last}`, `${a.last} waits${f.kind === 'mood' ? ', and stays unhappy' : ''}`, `${b!.last} has ${spot} ${until}`),
    ]
    case 'net': return [
      o('for', `Give ${a.last} the net`, `${b!.last} sits, and he won't like it`, `${a.last} starts ${until}`),
      o('against', `Stay with ${b!.last}`, `The next ten games on him`, `${b!.last} starts ${until}`),
    ]
    case 'kidup': return [
      o('for', `Call ${a.last} up`, f.down
        ? f.down.waivers ? `${f.down.last} goes down through waivers. You could lose him` : `${f.down.last} goes down`
        : `${b!.last} comes out of the lineup`, `${a.last} plays in ${b!.last}'s place ${until}`),
      o('against', 'Leave him on the farm', `${a.last} is not asked about again this season`, `${b!.last} keeps his place ${until}`),
    ]
    case 'rest': return [
      o('for', `Rest ${a.last}`, 'You play without him', 'He sits until his legs are back'),
      o('against', `Keep ${a.last} in`, 'A tired man is slower on the ice', 'He plays his usual minutes'),
    ]
    case 'minutes': return [
      o('for', 'Send him down to play', `You lose ${a.last} from the big club`, 'He goes to the farm team, where there is ice for him'),
      o('against', 'Keep him, and play him', `Somebody else sits for ${a.last}`, `He is in the lineup ${until}`),
    ]
    case 'plan': return [
      o('for', `Work on ${f.fix}`, `${cap(f.build!)} has to wait`, `His extra practice goes into ${f.fix}`),
      o('against', `Build on ${f.build}`, `${cap(f.fix!)} stays as it is`, `His extra practice goes into ${f.build}`),
    ]
    case 'system': return [
      o('for', 'Fit the system to the team', 'New habits in the middle of a season', 'The coach changes how you play, starting tonight'),
      o('against', 'Stay with the system', 'You live with how it fits', 'Nothing changes for the players'),
    ]
    default: return []
  }
}

/** One plain sentence on why it is being asked now. */
export function askWhy(f: AskFacts): string {
  const { a, b } = f
  const l10 = (m: AskMan): string => `${points(m.l10.pts)} in his last ${spoken(m.l10.gp)}`
  switch (askFamily(f.kind)) {
    case 'slot': return `${b!.last} has ${l10(b!)}. ${a.last} has ${l10(a)}.`
    case 'net': return `${b!.last} is at ${pct(b!.net!.l5)} over his last ${spoken(b!.net!.l5n)} starts.`
    case 'kidup': return a.farm && a.farm.gp > 0
      ? `${a.last} has ${points(a.farm.pts)} in ${spoken(a.farm.gp)} games on the farm. ${b!.last} would be the one to come out.`
      : `Your staff think he is close. ${b!.last} would be the one to come out.`
    case 'rest': return f.run ? `He has played ${spoken(f.run.games)} games in ${spoken(f.run.days)} days, and it shows.` : 'He is worn down.'
    case 'minutes': return f.dressed && f.dressed.n <= f.dressed.m * 0.6
      ? `He is ${a.age}, and he has dressed for ${f.dressed.n === 0 ? 'none' : spoken(f.dressed.n)} of the last ${spoken(f.dressed.m)}.`
      : `He is ${a.age}, playing ${spoken(Math.round(a.min))} minutes a night.`
    case 'plan': return `He is ${a.age}, and nobody has set him a programme this season.`
    case 'system': return 'The way you play asks for things this roster does not do well.'
    default: return ''
  }
}

/* ────────────────────────── one man's numbers ────────────────────────── */

export interface AskManView {
  playerId: string
  name: string
  position: string
  age: number
  faceId?: string
  /** What he has now, or would get ("Has it now"). */
  role: string
  rows: Array<{ label: string; value: string }>
  /** His last games, oldest first: points a night, or a goalie's save percentage. */
  strip?: { kind: 'points' | 'saves'; games: number[] }
}

const pct = (sv: number): string => sv.toFixed(3).replace(/^0/, '')
const signed = (n: number): string => (n > 0 ? `+${n}` : String(n))

export function askManView(m: AskMan, role: string): AskManView {
  const rows: AskManView['rows'] = []
  if (m.net) {
    rows.push({ label: 'Season', value: `${pct(m.net.sv)} in ${m.net.starts} start${m.net.starts === 1 ? '' : 's'}` })
    if (m.net.l5n > 0) rows.push({ label: `Last ${m.net.l5n}`, value: pct(m.net.l5) })
  } else {
    if (m.gp > 0) {
      rows.push({ label: 'Season', value: `${m.goals} G, ${m.pts - m.goals} A in ${m.gp}` })
      if (m.l10.gp > 0) rows.push({ label: `Last ${m.l10.gp}`, value: `${m.l10.pts} pt${m.l10.pts === 1 ? '' : 's'}, ${m.l10.pm === 0 ? 'even' : signed(m.l10.pm)}` })
      rows.push({ label: 'Ice time', value: `${Math.floor(m.min)}:${String(Math.floor((m.min % 1) * 60)).padStart(2, '0')}` })
      rows.push({ label: 'Shots', value: `${one(rate(m.shots, m.gp))} a game` })
    }
    if (m.farm && m.farm.gp > 0) rows.push({ label: 'On the farm', value: `${m.farm.pts} pt${m.farm.pts === 1 ? '' : 's'} in ${m.farm.gp}` })
  }
  const strip = m.net ? { kind: 'saves' as const, games: m.net.strip } : { kind: 'points' as const, games: m.l10.strip }
  return {
    playerId: m.id, name: m.name, position: m.position, age: m.age, role, rows,
    ...(m.faceId !== undefined ? { faceId: m.faceId } : {}),
    ...(strip.games.length > 0 ? { strip } : {}),
  }
}

/* ────────────────────────── the question ────────────────────────── */

/** A question as the meeting carries it (on a StaffProposal). Saved with the scene. */
export interface StaffAsk {
  kind: AskKind
  why: string
  aId: string
  bId?: string
  last: string
  man?: string
  spot: string
  fix?: string
  build?: string
  axis: SwingAxis
  men: AskManView[]
  takes: RoomLine[]
  /** What each man says if the GM presses him. He gets to press one. */
  more: Record<string, string>
  pressed?: string
  chosen?: Stance
  receipt?: string
  /** The answer pulled its lever (a refused recall did not). */
  took?: boolean
  reactions?: RoomLine[]
  /** Before a playoff game: the series it belongs to, and what each answer looks like. */
  po?: PoAsk
}

export type SwingAxis = 'youth' | 'change' | 'rest' | 'minutes' | 'plan' | 'hurt' | 'match'
export function askAxis(f: Pick<AskFacts, 'kind' | 'a' | 'b'>): SwingAxis {
  const fam = askFamily(f.kind)
  if (fam === 'rest' || fam === 'minutes' || fam === 'plan' || fam === 'hurt' || fam === 'match') return fam
  return f.b && fam !== 'net' && f.a.age <= 23 && f.b.age >= f.a.age + 4 ? 'youth' : 'change'
}

/** The argument over one question, or null when the room agrees. */
export function buildAsk(f: AskFacts, cast: RoomPerson[], swings: ReadonlyMap<string, Swing>, callbacks: ReadonlyMap<string, TakeCallback>, key: string, used: Set<string>): StaffAsk | null {
  const reasons = askReasons(f)
  const swingOf = (p: RoomPerson, r: Reason): number => pull((r as StaffReason).tilt, swings.get(p.id))
  const takes = castArgument(reasons, cast, { hcYouth: 11, agmCaution: 11 }, callbacks, {
    pull: swingOf, max: 4,
    bias: (p, r): TakeBias | undefined => {
      const t = (r as StaffReason).tilt
      return (t === 'kids' || t === 'vets') && swingOf(p, r) >= 1 ? { kind: t } : undefined
    },
  })
  if (!takes) return null
  const lines = speakRoom(takes, cast, key, used).map(({ biasNote: _learned, ...l }) => l)
  if (new Set(lines.map((l) => l.stance)).size < 2) return null
  // What he has left if the GM leans on him: a second true reason, how he leans, or nothing.
  const said = new Set(takes.map((t) => (t.fact.kind === 'line' ? t.fact.pool : null)))
  const more: Record<string, string> = {}
  for (const l of lines) {
    const p = cast.find((x) => x.id === l.speakerId)!
    const second = reasons
      .filter((r) => r.side === l.stance && (r.by[p.seat] ?? 0) > 0 && !said.has(r.pool))
      .sort((x, y) => (y.by[p.seat]! + swingOf(p, y)) - (x.by[p.seat]! + swingOf(p, x)))[0]
    const s = swings.get(p.id)
    const axis = askAxis(f)
    const lean: Tilt | null = !s ? null
      : axis === 'youth' && Math.abs(s.youth) >= 1 && (s.youth > 0) === (l.stance === 'for') ? (s.youth > 0 ? 'kids' : 'vets')
        : axis === 'change' && Math.abs(s.patience) >= 1 && (s.patience > 0) === (l.stance === 'against') ? (s.patience > 0 ? 'patience' : 'change') : null
    const k = `${key}:more:${p.id}`
    more[p.id] = lean && (!second || stableSeed(k) % 2 === 0) ? sayRoom(L.SR_PRESS_LEAN_POOL, { lean }, k, {}, used)
      : second ? sayRoom(second.pool, second.ctx, k, second.slots, used)
        : sayRoom(L.SR_PRESS_DONE_POOL, { reg: registerOf(p.demeanor) }, k, {}, used)
    if (second) said.add(second.pool)
  }
  const roles: [string, string] = askFamily(f.kind) === 'kidup' ? ['On the farm', 'Would come out']
    : f.b ? ['Wants in', 'Has it now'] : ['', '']
  return {
    kind: f.kind, why: cap(askWhy(f)), aId: f.a.id, last: f.a.last, spot: f.spot, axis: askAxis(f),
    ...(f.b ? { bId: f.b.id, man: f.b.last } : {}), ...(f.fix ? { fix: f.fix } : {}), ...(f.build ? { build: f.build } : {}),
    men: f.kind === 'system' ? [] : [...(f.b ? [askManView(f.b, roles[1])] : []), askManView(f.a, roles[0])],
    takes: lines, more,
  }
}

/** The staff's own answer, when the GM leaves it to them: the man whose department it is, else the first to speak. */
export function askDefault(ask: Pick<StaffAsk, 'kind' | 'takes'>): Stance {
  // Nobody loses a regular for a night because a question went unanswered.
  if (ask.kind === 'rest') return 'against'
  const dept: Record<AskFamily, string[]> = {
    slot: ['hc', 'ac'], net: ['hc', 'ac'], kidup: ['agm', 'hc'], rest: ['py', 'hc'], minutes: ['agm', 'hc'], plan: ['ac', 'hc'], system: ['hc', 'ac'],
    hurt: ['py', 'hc'], match: ['hc', 'ac'],
  }
  for (const seat of dept[askFamily(ask.kind)]) {
    const t = ask.takes.find((x) => x.speakerId === seat)
    if (t) return t.stance
  }
  return ask.takes[0]?.stance ?? 'against'
}

/* ────────────────────────── ten games on ────────────────────────── */

export interface CallBase { gp: number; pts: number; pm: number; toi: number; saves: number; sa: number; farmGp: number; farmPts: number; ovr: number }

/** One answer, kept until there are games to judge it on, and after that for the record. */
export interface StaffCall {
  id: string
  year: number
  day: number
  kind: AskKind
  axis: SwingAxis
  aId: string
  bId?: string
  name: string
  man?: string
  last: string
  age: number
  spot: string
  fix?: string
  build?: string
  /** What was done: the change ('for') or not. */
  sided: Stance
  /** The staff decided it themselves. */
  delegated?: boolean
  /** Club games when it was made, and the club's points. */
  club: { gp: number; pts: number }
  /** Both men's numbers when it was made. */
  a: CallBase
  b?: CallBase
  takes: Array<{ speakerId: string; name: string; title: string; stance: Stance; line: string; faceId?: string; demeanor?: string }>
  status: 'open' | 'settled'
  favoured?: Stance | 'mixed'
  stat?: string
  text?: string
  lines?: RoomLine[]
  settledYear?: number
  settledDay?: number
  /** The room has brought it back to the GM. */
  said?: boolean
  /** Made before a playoff game: judged when the series ends (playoffRoom.ts). */
  po?: PoCall
}

/** What has happened to the man the call was about since (deltas), and the club. */
export interface CallSince extends Omit<CallBase, 'ovr'> { grew: number; hurt: boolean; clubGp: number; clubPts: number }

/** The man a call is judged on: the one who got the job. */
export const callSubject = (c: Pick<StaffCall, 'kind' | 'sided' | 'bId'>): 'a' | 'b' =>
  c.sided === 'against' && c.bId !== undefined && ['slot', 'net', 'kidup'].includes(askFamily(c.kind)) ? 'b' : 'a'

/** Has enough happened to judge it? */
export function callRipe(c: StaffCall, s: CallSince, days: number): boolean {
  const fam = askFamily(c.kind)
  if (fam === 'plan') return days >= PLAN_DAYS
  if (s.clubGp < CALL_GAMES) return false
  if (fam === 'system') return true
  if (fam === 'net') return s.sa >= 60
  if (fam === 'minutes' && c.sided === 'for') return s.farmGp >= CALL_MIN_GP
  return s.gp >= CALL_MIN_GP || s.hurt
}

/** Which side the games favoured; 'mixed' when they do not say. Always the results since, never the argument. */
export function callVerdict(c: Pick<StaffCall, 'kind' | 'sided' | 'bId' | 'a' | 'b' | 'club'>, s: CallSince): Stance | 'mixed' {
  const other: Stance = c.sided === 'for' ? 'against' : 'for'
  const say = (score: number): Stance | 'mixed' => (score > 0 ? c.sided : score < 0 ? other : 'mixed')
  const was = callSubject(c) === 'b' ? c.b! : c.a
  const form = (): number => {
    const now = rate(s.pts, s.gp)
    const then = rate(was.pts, was.gp)
    const p = s.pts > 0 && now >= then * 0.95 && now >= 0.15 ? 1 : now < then * 0.65 || s.pts === 0 ? -1 : 0
    return p + (s.pm >= 2 ? 1 : s.pm <= -2 ? -1 : 0)
  }
  switch (askFamily(c.kind)) {
    case 'slot': return s.gp < CALL_MIN_GP ? 'mixed' : say(form())
    case 'kidup': {
      if (s.gp < CALL_MIN_GP) return 'mixed'
      // A recall is not judged against his farm scoring: does he hold up?
      if (c.sided === 'for') return say((rate(s.pts, s.gp) >= 0.3 ? 1 : s.pts <= 1 ? -1 : 0) + (s.pm >= 1 ? 1 : s.pm <= -3 ? -1 : 0))
      return say(form())
    }
    case 'net': { const sv = s.saves / Math.max(1, s.sa); return say(sv >= 0.904 ? 1 : sv < 0.892 ? -1 : 0) }
    case 'rest':
      if (s.hurt) return c.sided === 'against' ? 'for' : 'mixed'
      return s.gp < CALL_MIN_GP ? 'mixed' : say(form())
    case 'minutes':
      if (c.sided === 'for') return say(rate(s.farmPts, s.farmGp) >= 0.45 ? 1 : rate(s.farmPts, s.farmGp) < 0.2 ? -1 : 0)
      return s.gp < CALL_MIN_GP ? 'mixed' : say((rate(s.toi, s.gp) >= 12 * 60 ? 1 : rate(s.toi, s.gp) < 9.5 * 60 ? -1 : 0) + (s.pm >= 1 ? 1 : s.pm <= -3 ? -1 : 0))
    case 'plan': return s.hurt ? 'mixed' : say(s.grew >= 0.4 ? 1 : s.grew <= 0 ? -1 : 0)
    case 'system': {
      const now = pointsShare(s.clubPts, s.clubGp)
      const then = pointsShare(c.club.pts, c.club.gp)
      return say(now >= then + 0.05 ? 1 : now <= then - 0.08 ? -1 : 0)
    }
    default: return 'mixed'
  }
}

/** What happened since, as a stat line. */
export function callStat(c: Pick<StaffCall, 'kind' | 'sided'>, s: CallSince): string {
  const line = (p: number, g: number): string => `${p === 0 ? 'no' : p} point${p === 1 ? '' : 's'} in ${g} game${g === 1 ? '' : 's'}`
  switch (askFamily(c.kind)) {
    case 'net': return `${/^\.[8]/.test(pct(s.saves / Math.max(1, s.sa))) ? 'an' : 'a'} ${pct(s.saves / Math.max(1, s.sa))} save percentage in ${s.gp} game${s.gp === 1 ? '' : 's'}`
    case 'minutes': if (c.sided === 'for') return line(s.farmPts, s.farmGp); break
    case 'plan': return s.grew >= 0.4 ? 'you can see the difference' : s.grew > 0 ? 'a little better, no more than that' : 'nothing to show for it yet'
    case 'system': return `${s.clubPts} points from ${s.clubGp} games`
  }
  return `${line(s.pts, s.gp)}${s.pm !== 0 ? `, ${s.pm > 0 ? 'plus' : 'minus'} ${Math.abs(s.pm)}` : ''}`
}

/** Judge it and write it up. */
export function settleCall(c: StaffCall, s: CallSince, used: Set<string>): Pick<StaffCall, 'favoured' | 'stat' | 'text' | 'lines'> {
  const favoured = callVerdict(c, s)
  const stat = callStat(c, s)
  const text = sayRoom(L.SR_LATER_POOL, { k: askFamily(c.kind), did: c.sided }, `later|${c.id}`, { last: c.last, man: c.man ?? '', spot: c.spot, fix: c.fix ?? '', build: c.build ?? '', stat }, used).replace(/([.?!] )([a-z])/g, (_, dot: string, ch: string) => dot + ch.toUpperCase())
  const last = callSubject(c) === 'b' ? c.man! : c.last
  const full = s.hurt ? `${text} ${last} is hurt now.` : text
  // A verdict in words ("you can see the difference") is no stat for a man to quote.
  const quotable = askFamily(c.kind) !== 'plan' && askFamily(c.kind) !== 'system'
  const lines = quotable ? payoffLines({ id: c.id, name: last, young: callSubject(c) === 'a' && c.age < 23, stat, takes: c.takes, sided: c.sided, favoured }, used) : []
  return { favoured, stat, text: full, lines }
}

/** The call in a few words, for a card or a list. */
export function callTitle(c: Pick<StaffCall, 'kind' | 'sided' | 'bId' | 'last' | 'man' | 'spot' | 'fix' | 'build'>): string {
  const yes = c.sided === 'for'
  if (c.kind === 'dress') return `${yes ? c.last : c.man} in the lineup`
  switch (askFamily(c.kind)) {
    case 'slot': return `${yes ? c.last : c.man} on ${c.spot}`
    case 'net': return `${yes ? c.last : c.man} in net`
    case 'kidup': return yes ? `${c.last} up for ${c.man}` : `${c.last} left on the farm`
    case 'rest': return yes ? `${c.last} rested` : `${c.last} kept playing`
    case 'minutes': return yes ? `${c.last} sent down to play` : `${c.last} kept up`
    case 'plan': return `${c.last} working on ${yes ? c.fix : c.build}`
    case 'system': return yes ? 'The change in system' : 'The system left alone'
    case 'hurt': return yes ? `${c.last} played hurt` : `${c.last} kept out`
    case 'match': return yes ? `Lines matched against ${c.last}` : `Four lines against ${c.last}`
  }
}

/** A spot the GM settled at a meeting: the coach's own changes leave it alone until it lapses. */
export interface StaffHold {
  slot: 'line' | 'pp' | 'net'
  playerId: string
  overId: string
  tier: number
  year: number
  untilGp: number
  /** Settled before a playoff game: it stands until that series is over. */
  seriesId?: string
  /** A hurt man's smaller job: no higher than this until `untilGp`, then his own job (`thenTier`) again. */
  thenTier?: number
  /** The spot was one man or the other: the coach may not give it to both. */
  apart?: boolean
}

/* ────────────────────────── what the GM has learned ────────────────────────── */

export function callRecord(calls: readonly StaffCall[], name: string): { right: number; wrong: number } {
  let right = 0
  let wrong = 0
  for (const c of calls) {
    if (c.status !== 'settled' || !c.favoured || c.favoured === 'mixed') continue
    const t = c.takes.find((x) => x.name === name)
    if (!t) continue
    if (t.stance === c.favoured) right++
    else wrong++
  }
  return { right, wrong }
}

const HABIT: Record<SwingAxis, Record<Stance, string>> = {
  youth: { for: 'Goes with the younger man', against: 'Goes with the man he knows' },
  change: { for: 'Wants to change something', against: 'Wants to leave things alone' },
  rest: { for: 'Wants tired men rested', against: 'Keeps tired men in the lineup' },
  minutes: { for: 'Sends kids down to play', against: 'Keeps kids with the big club' },
  plan: { for: 'Fixes what a man is bad at', against: 'Builds on what a man is good at' },
  hurt: { for: 'Wants hurt men to play', against: 'Wants hurt men kept out' },
  match: { for: 'Wants to chase their best player', against: 'Wants to play our own lines' },
}

export interface StaffRead { axis: SwingAxis; pole: Stance; text: string; times: number; of: number }

/** How a man leans, from what he has actually argued. Nothing until there is a pattern. */
export function staffReads(calls: readonly StaffCall[], name: string): StaffRead[] {
  const out: StaffRead[] = []
  for (const axis of Object.keys(HABIT) as SwingAxis[]) {
    const mine = calls.filter((c) => c.axis === axis).flatMap((c) => {
      const t = c.takes.find((x) => x.name === name)
      return t ? [{ c, stance: t.stance }] : []
    })
    if (mine.length < READ_MIN) continue
    const n = mine.filter((x) => x.stance === 'for').length
    const pole: Stance = n * 2 >= mine.length ? 'for' : 'against'
    const times = pole === 'for' ? n : mine.length - n
    if (times / mine.length < READ_SHARE) continue
    const judged = mine.filter((x) => x.stance === pole && x.c.status === 'settled' && x.c.favoured && x.c.favoured !== 'mixed')
    const right = judged.filter((x) => x.c.favoured === pole).length
    const tail = judged.length === 0 ? '' : judged.length === 1 ? ` ${right ? 'Right' : 'Wrong'} the one time there was an answer.` : ` Right on ${right} of the ${judged.length} that had an answer.`
    out.push({ axis, pole, times, of: mine.length, text: `${HABIT[axis][pole]}: ${times} times out of ${mine.length}.${tail}` })
  }
  return out
}

/** His latest judged call the GM went along with, to throw across the table. */
export function callCallbacks(calls: readonly StaffCall[], cast: readonly RoomPerson[], notPlayers: readonly string[]): Map<string, TakeCallback> {
  const out = new Map<string, TakeCallback>()
  for (const c of calls) {
    const fam = askFamily(c.kind)
    if (c.po || c.status !== 'settled' || !c.favoured || c.favoured === 'mixed' || !c.stat || fam === 'plan' || fam === 'system') continue
    if (notPlayers.includes(c.aId) || (c.bId && notPlayers.includes(c.bId))) continue
    for (const p of cast) {
      const t = c.takes.find((x) => x.name === p.name)
      if (t && t.stance === c.sided) out.set(p.id, { callerId: p.id, name: callSubject(c) === 'b' ? c.man! : c.last, young: callSubject(c) === 'a' && c.age < 23, right: t.stance === c.favoured, stat: c.stat })
    }
  }
  return out
}

/** The head coach opens the meeting. */
export function askOpening(n: number, key: string, used: Set<string>): string {
  return sayRoom(L.SR_OPEN_POOL, { n: n > 1 ? 'two' : 'one' }, key, {}, used)
}
