/**
 * THE PLAYOFF STAFF MEETING: the calls a series turns on, and the men who
 * disagree about them (docs/MEETINGS-DESIGN.md, Read, Bet, Payoff, Learn).
 *
 * It is the regular meeting's machinery (staffRoom.ts: a StaffAsk on the table,
 * a StaffCall on file) with its own questions, its own answers and its own
 * voice. A series is judged when it ends, not after ten games: who was right
 * comes with the series write-up, at the next meeting, and next spring.
 *
 * Career gathers the facts and pulls the levers. Pure and seeded.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { stableSeed } from '@engine/story/prose'
import { castArgument, sayRoom, type Reason, type RoomLine, type RoomPerson } from './deadlineRoom'
import { firstNameOf, spoken, type Stance, type Take } from './meetingTakes'
import { askAxis, askManView, type AskKind, type AskMan, type StaffAsk, type StaffCall, type Swing, type Tilt } from './staffRoom'
import * as L from './playoffRoomLines'

/** The questions a series raises. */
export type PoKind = Extract<AskKind, 'net' | 'hurt' | 'match' | 'spot' | 'pair' | 'pp' | 'dress'>
/** At most this many in one meeting, and this many voices on each. */
export const PO_ASK_MAX = 2
export const PO_VOICES = 3
/** Shots a goalie must face, and games a skater must play, before the series says anything about him. */
export const PO_MIN_SHOTS = 40
export const PO_MIN_GP = 2

/** Before the series, when it has turned, or when the next loss ends the season. */
export type PoMoment = 'pre' | 'turn' | 'last'

/** One man's line in this series. */
export interface PoLine { gp: number; pts: number; sv: number; sa: number }

export interface PoFacts {
  kind: PoKind
  /** The man the change is for; the hurt man; their scorer. */
  a: AskMan
  /** The man who has the job now. */
  b?: AskMan
  spot: string
  from?: string
  /** The opponent as a sentence says it ("Dallas", "the Islanders"). */
  opp: string
  at: PoMoment
  game: number
  home: boolean
  lostTwo: boolean
  /** Wins in the last ten before the playoffs. */
  w10: number
  serA?: PoLine
  serB?: PoLine
  /** He has not played since ("March 28"), when it has been a while. */
  idle?: string
  hurt?: {
    games: number
    /** "a sprained ankle" */
    injury: string
    /** Who plays in his place, and what he has done there in this series. */
    fill?: { last: string; pts: number; gp: number }
    /** The game he could be back for, when the series can still be on. */
    back?: number
    without?: { w: number; g: number }
    /** The smaller job he could do ("the fourth line"). Absent for a goalie. */
    small?: string
  }
  match?: {
    /** The names of the line that would play against him, or "our checkers" when the names would only confuse. */
    chk: string
    on: boolean
    two?: { last: string; pts: number }
    ours?: { last: string; pts: number }
  }
  pp?: { goals: number; tries: number }
  /** The man who has the job is worn down. */
  tired?: boolean
  gmBoard?: boolean
}

interface PoReason extends Reason { tilt?: Tilt }

const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
const count = (n: number): string => (n === 0 ? 'no' : spoken(n))
const many = (n: number, word: string): string => `${count(n)} ${word}${n === 1 ? '' : 's'}`
const rate = (n: number, gp: number): number => n / Math.max(1, gp)
const pct = (sv: number): string => sv.toFixed(3).replace(/^0/, '')
const saves = (l: { sv: number; sa: number }): string => `${l.sv} of ${l.sa} shots`

/** How strongly a habit pulls him to a reason of its kind. */
export function tiltPull(t: Tilt | undefined, s: Swing | undefined): number {
  if (!t || !s) return 0
  switch (t) {
    case 'kids': return s.youth
    case 'vets': return -s.youth
    case 'patience': return s.patience
    case 'change': return -s.patience
    case 'grit': return s.grit ?? 0
    case 'careful': return -(s.grit ?? 0)
    case 'chase': return s.chase ?? 0
    case 'roll': return -(s.chase ?? 0)
  }
}

/* ────────────────────────── the reasons ────────────────────────── */

export function poReasons(f: PoFacts): PoReason[] {
  const { a, b } = f
  const out: PoReason[] = []
  const base = { last: a.last, man: b?.last ?? '', spot: f.spot, from: f.from ?? '', age: String(a.age), opp: f.opp }
  const add = (key: string, side: Stance, by: Reason['by'], pool: ContentVariant[], slots: Record<string, string> = {}, tilt?: Tilt, ctx: Reason['ctx'] = {}): void => {
    out.push({ key, side, by, pool, ctx, slots: { ...base, ...slots }, ...(tilt ? { tilt } : {}) })
  }
  const isD = a.position === 'D'

  if (f.kind !== 'hurt' && f.kind !== 'match') {
    if (f.lostTwo) add('lost', 'for', { agm: 2.2, hc: 1.8, ac: 1 }, L.PR_LOST_POOL, {}, 'change')
    if (f.at === 'pre' && f.w10 >= 7) add('won', 'against', { hc: 2.4, agm: 1.6 }, L.PR_WON_POOL, { w: f.w10 >= 10 ? 'all' : spoken(f.w10) }, 'patience')
  }

  if (f.kind === 'net' && a.net && b?.net) {
    if (f.serB && f.serB.sa >= 25 && f.serB.sv / f.serB.sa < 0.892) add('leak', 'for', { hc: 2.8, ac: 2.6, an: 2 }, L.PR_NET_LEAK_POOL, { saves: saves(f.serB), g: many(f.serB.gp, 'game') }, 'change')
    else if (b.net.l5n >= 4 && b.net.l5 < 0.892) add('cold', 'for', { ac: 2.6, hc: 2.2, an: 2 }, L.PR_NET_COLD_POOL, { sv: pct(b.net.l5), g: many(b.net.l5n, 'game') }, 'change')
    if (a.net.starts >= 6 && a.net.sv >= b.net.sv + 0.004) add('better', 'for', { an: 3, agm: 2, ac: 1 }, L.PR_NET_BETTER_POOL, { x: pct(a.net.sv), y: pct(b.net.sv), n: many(a.net.starts, 'game') }, 'change')
    if (b.net.starts >= 30) add('body', 'against', { hc: 2.4, ac: 2, agm: 1 }, L.PR_NET_BODY_POOL, { n: many(b.net.starts, 'game') }, 'patience')
    if (a.net.starts <= 25) add('thin', 'against', { agm: 2.2, an: 2, hc: 1 }, L.PR_NET_THIN_POOL, { n: many(a.net.starts, 'game') }, 'patience')
    if (f.idle) add('idle', 'against', { ac: 2, py: 1 }, L.PR_NET_IDLE_POOL, { since: f.idle }, 'patience')
  }

  if (f.kind === 'hurt' && f.hurt) {
    const h = f.hurt
    const games = many(h.games, 'game')
    if (a.gp >= 15 && rate(a.pts, a.gp) >= (isD ? 0.4 : 0.5)) add('pts', 'for', { hc: 3, agm: 2 }, L.PR_HURT_POINTS_POOL, { pts: many(a.pts, 'point') }, 'grit')
    if (a.position !== 'G' && a.min >= (isD ? 20 : 17)) add('min', 'for', { ac: 3, hc: 2 }, L.PR_HURT_MINUTES_POOL, { min: `${Math.round(a.min)} minutes` }, 'grit')
    if (f.at === 'last') add('last', 'for', { hc: 3.4, ac: 2, agm: 1 }, L.PR_HURT_LAST_POOL, {}, 'grit')
    if (h.games <= 2) add('close', 'for', { ac: 2, agm: 2 }, L.PR_HURT_CLOSE_POOL, { games }, 'grit')
    if (h.fill && h.fill.gp >= 2 && h.fill.pts <= 1 && !isD) add('fill', 'for', { ac: 2.6, hc: 1 }, L.PR_HURT_FILL_POOL, { fill: h.fill.last, fpts: many(h.fill.pts, 'point'), fg: many(h.fill.gp, 'game') }, 'grit')
    add('risk', 'against', { py: 5 }, L.PR_HURT_RISK_POOL, { injury: h.injury }, 'careful')
    add('book', 'against', { py: 3, agm: 1 }, L.PR_HURT_BOOK_POOL, { games }, 'careful')
    if (h.back !== undefined && f.at !== 'last') add('later', 'against', { agm: 3, ac: 1.6, hc: 1 }, L.PR_HURT_LATER_POOL, { k: String(h.back) }, 'careful')
    if (h.without && h.without.g >= 2 && h.without.w * 2 >= h.without.g) add('without', 'against', { ac: 2, agm: 2.2, hc: 1 }, L.PR_HURT_WITHOUT_POOL, { w: spoken(h.without.w), g: many(h.without.g, 'game') }, 'careful')
    if (a.age >= 31) add('age', 'against', { agm: 2, py: 2 }, L.PR_HURT_AGE_POOL, {}, 'careful')
  }

  if (f.kind === 'match' && f.match) {
    const m = f.match
    const s = { chk: m.chk }
    const run = f.serA && f.serA.gp >= 2 && f.serA.pts >= 3 && rate(f.serA.pts, f.serA.gp) >= 1 ? { pts: many(f.serA.pts, 'point'), g: many(f.serA.gp, 'game') } : null
    if (run && !m.on) add('run', 'for', { hc: 3, ac: 3 }, L.PR_MATCH_RUN_POOL, { ...s, ...run }, 'chase')
    if (run && m.on) add('tried', 'against', { an: 3, ac: 2, hc: 2 }, L.PR_MATCH_TRIED_POOL, { ...s, ...run }, 'roll')
    if (a.pts >= 50) add('star', 'for', { ac: 2.6, hc: 2.2, an: 1 }, L.PR_MATCH_STAR_POOL, { ...s, pts: many(a.pts, 'point') }, 'chase')
    if (f.home) add('home', 'for', { ac: 2.4, hc: 2 }, L.PR_MATCH_HOME_POOL, s, 'chase')
    else add('road', 'against', { hc: 2.4, agm: 1.8 }, L.PR_MATCH_ROAD_POOL, s, 'roll')
    if (m.two && m.two.pts >= 45) add('second', 'against', { an: 3, agm: 2, ac: 1 }, L.PR_MATCH_SECOND_POOL, { two: m.two.last, pts2: many(m.two.pts, 'point') }, 'roll')
    if (m.ours && m.ours.pts >= 45) add('ours', 'against', { agm: 2.6, hc: 2.2 }, L.PR_MATCH_OURS_POOL, { ...s, star: m.ours.last, spts: many(m.ours.pts, 'point') }, 'roll')
  }

  if (b && (f.kind === 'spot' || f.kind === 'pair' || f.kind === 'pp')) {
    const g = (m: AskMan): string => many(m.l10.gp, 'game')
    // hot means now: a run that stopped a week ago is not one to ride
    if (a.l10.gp >= 5 && a.l10.strip.slice(-3).some((x) => x > 0) && rate(a.l10.pts, a.l10.gp) >= (isD ? 0.4 : 0.6)) add('hot', 'for', { ac: 2.6, hc: 2.2, agm: 1 }, L.PR_JOB_HOT_POOL, { pts: many(a.l10.pts, 'point'), g: g(a) }, 'change')
    if (b.l10.gp >= 5 && rate(b.l10.pts, b.l10.gp) <= (b.position === 'D' ? 0.15 : 0.3)) add('cold', 'for', { hc: 2.4, ac: 2.2, agm: 2 }, L.PR_JOB_COLD_POOL, { pts: many(b.l10.pts, 'point'), g: g(b) }, 'change')
    if (b.gp >= 30 && b.pts >= a.pts + 5) add('body', 'against', { hc: 2.4, agm: 2.2, ac: 2 }, L.PR_JOB_BODY_POOL, { pts: many(b.pts, 'point'), pts2: many(a.pts, 'point') }, 'patience')
    if (b.l10.pm <= -4) add('mman', 'for', { an: 2.4, hc: 2, ac: 2 }, L.PR_JOB_MINUS_MAN_POOL, { n: spoken(-b.l10.pm), g: g(b) }, 'change')
    if (a.l10.pm <= -3) add('mlast', 'against', { hc: 2.4, an: 2.2, ac: 2 }, L.PR_JOB_MINUS_LAST_POOL, { n: spoken(-a.l10.pm), g: g(a) }, 'patience')
    if (a.gp >= 20 && b.gp >= 20) {
      const sa = rate(a.shots, a.gp), sb = rate(b.shots, b.gp)
      const s = { x: sa.toFixed(1), y: sb.toFixed(1) }
      if (sa >= 1.8 && sa >= sb * 1.2) add('shots', 'for', { an: 3, ac: 1 }, L.PR_JOB_SHOTS_POOL, s, 'change', { who: 'last' })
      if (sb >= 1.8 && sb >= sa * 1.2) add('shots', 'against', { an: 3, agm: 1 }, L.PR_JOB_SHOTS_POOL, s, 'patience', { who: 'man' })
    }
    if (f.kind === 'pp' && f.pp && f.pp.tries >= 80) {
      const s = { n: String(f.pp.goals), m: String(f.pp.tries) }
      if (f.pp.goals / f.pp.tries < 0.18) add('pp', 'for', { ac: 3, an: 1 }, L.PR_PP_POOL, s, 'change', { good: false })
      if (f.pp.goals / f.pp.tries >= 0.23) add('pp', 'against', { ac: 3, hc: 1 }, L.PR_PP_POOL, s, 'patience', { good: true })
    }
  }

  if (b && f.kind === 'dress') {
    const g = (m: AskMan): string => many(m.gp, 'game')
    if (a.gp >= 15 && a.hits >= 40 && rate(a.hits, a.gp) >= Math.max(1.8, rate(b.hits, b.gp) * 1.5)) add('hits', 'for', { hc: 3, agm: 1 }, L.PR_DRESS_HITS_POOL, { hits: many(a.hits, 'hit'), g: g(a) }, 'grit')
    if (a.gp >= 15 && b.gp >= 15 && rate(a.pts, a.gp) >= rate(b.pts, b.gp) + 0.08) add('pts', 'for', { an: 3, agm: 2.4, ac: 2 }, L.PR_DRESS_POINTS_POOL, { pts: many(a.pts, 'point'), g: g(a), pts2: many(b.pts, 'point'), g2: g(b) }, 'change')
    if (f.tired) add('tired', 'for', { py: 3, ac: 2 }, L.PR_DRESS_TIRED_POOL, {}, 'change')
    if (f.idle) add('idle', 'against', { ac: 2.4, hc: 2 }, L.PR_DRESS_IDLE_POOL, { since: f.idle }, 'patience')
    if (b.gp >= 50) add('steady', 'against', { hc: 2.4, agm: 1.6 }, L.PR_DRESS_STEADY_POOL, { g: g(b) }, 'patience')
    const pk = Math.round(b.pk)
    const job = b.gp < 20 ? null
      : pk >= 2 ? { what: 'pk', value: `${spoken(pk)} minutes` }
        : rate(b.blocks, b.gp) >= 1.2 ? { what: 'blocks', value: many(b.blocks, 'shot') }
          : rate(b.hits, b.gp) >= 1.8 && rate(b.hits, b.gp) > rate(a.hits, a.gp) ? { what: 'hits', value: many(b.hits, 'hit') } : null
    if (job) add('job', 'against', { ac: 3, hc: 2 }, L.PR_DRESS_JOB_POOL, { value: job.value }, 'patience', { what: job.what })
  }

  if (b && f.kind !== 'net' && a.age <= 22 && b.age >= a.age + 4) {
    add('young', 'for', { agm: 2.6, ac: 1.6 }, L.PR_JOB_YOUNG_POOL, {}, 'kids')
    add('green', 'against', { hc: 2.2, agm: 1 }, L.PR_JOB_GREEN_POOL, {}, 'vets')
  }
  return out
}

/* ────────────────────────── what is on the table ────────────────────────── */

export interface PoOption { id: string; side: Stance; label: string; stake: string; result: string; did: string }

export function poTitle(f: PoFacts): string {
  const { a, b } = f
  switch (f.kind) {
    case 'net': return `Who starts Game ${f.game}, ${b!.last} or ${a.last}?`
    case 'hurt': return `${a.last} is hurt. Does he play in Game ${f.game}?`
    case 'match': return `Do we match lines against ${a.last}?`
    case 'dress': return `Who dresses for Game ${f.game}, ${b!.last} or ${a.last}?`
    default: return `Who plays on ${f.spot}, ${b!.last} or ${a.last}?`
  }
}

/** One plain sentence or two on why it is being asked now. */
export function poWhy(f: PoFacts): string {
  const { a, b } = f
  switch (f.kind) {
    case 'net': {
      const his = f.serB && f.serB.sa >= 25 ? `${b!.last} has stopped ${saves(f.serB)} in this series.` : `${b!.last} has a ${pct(b!.net!.l5)} save percentage over his last ${many(b!.net!.l5n, 'game')}.`
      return a.net!.starts > 0 ? `${his} ${a.last} finished the season at ${pct(a.net!.sv)}.` : his
    }
    case 'hurt': return `${a.last} has ${f.hurt!.injury}. The physio wants him to miss ${many(f.hurt!.games, 'more game')}.`
    case 'match': {
      const his = f.serA && f.serA.gp >= 2 && f.serA.pts >= 3 ? `${a.last} has ${many(f.serA.pts, 'point')} in ${many(f.serA.gp, 'game')} in this series.` : `${a.last} had ${many(a.pts, 'point')} this season, and he is the man to stop.`
      return `${his} You can choose who plays against him in your home games.`
    }
    case 'dress': return `${b!.last} has been playing on ${f.spot}. ${a.last} is healthy and ready to come in.`
    default: {
      const l = (m: AskMan): string => `${many(m.l10.pts, 'point')} in his last ${many(m.l10.gp, 'game')}`
      return `${b!.last} has ${l(b!)}. ${a.last} has ${l(a)}.`
    }
  }
}

export function poOptions(f: PoFacts): PoOption[] {
  const { a, b, spot } = f
  const until = f.gmBoard ? 'until you move him' : 'for the rest of the series'
  const o = (id: string, side: Stance, label: string, stake: string, result: string, did: string): PoOption => ({ id, side, label, stake, result, did })
  switch (f.kind) {
    case 'net': return [
      o('for', 'for', `Start ${a.last}`, `${b!.last} sits, and he won't like it`, `${a.last} starts ${until}`, `start ${a.last}`),
      o('against', 'against', `Stay with ${b!.last}`, `${a.last} stays on the bench`, `${b!.last} starts ${until}`, `keep ${b!.last} in net`),
    ]
    case 'hurt': {
      const h = f.hurt!
      const g = many(h.games, 'game')
      return [
        o('full', 'for', a.position === 'G' ? 'Put him in net' : 'Play him in his usual spot', 'He tires sooner, and he can get hurt again', a.position === 'G' ? `${a.last} starts Game ${f.game}, hurt` : `${a.last} plays on ${spot} in Game ${f.game}, hurt`, `play ${a.last} hurt`),
        ...(h.small ? [o('small', 'for', `Play him on ${h.small}`, 'Fewer minutes: less risk, and less of him', f.gmBoard ? `${a.last} plays on ${h.small} until you move him` : `${a.last} plays on ${h.small} for ${g}, then goes back to ${spot}`, `play ${a.last} hurt on ${h.small}`)] : []),
        o('out', 'against', 'Keep him out', `You play without him for ${g}`, `${a.last} sits until the physio clears him`, `keep ${a.last} out`),
      ]
    }
    case 'match': return [
      o('for', 'for', `Match lines against ${a.last}`, `${cap(f.match!.chk.replace(/^our /, 'your '))} spend their night defending`, `At home, your checking line goes out when ${a.last} does`, `match lines against ${a.last}`),
      o('against', 'against', 'Play your own lines', `${a.last} plays against whoever is up next`, 'Your four lines go out in their usual order', `play your own lines against ${a.last}`),
    ]
    case 'dress': return [
      o('for', 'for', `Dress ${a.last}`, `${b!.last} sits out`, `${a.last} plays on ${spot} ${until}`, `dress ${a.last}`),
      o('against', 'against', `Stay with ${b!.last}`, `${a.last} watches from the press box`, `${b!.last} plays on ${spot} ${until}`, `keep ${b!.last} in the lineup`),
    ]
    default: return [
      o('for', 'for', `Give it to ${a.last}`, `${b!.last} moves to ${f.from}`, `${a.last} plays on ${spot} ${until}`, `put ${a.last} on ${spot}`),
      o('against', 'against', `Stay with ${b!.last}`, `${a.last} stays on ${f.from}`, `${b!.last} plays on ${spot} ${until}`, `keep ${b!.last} on ${spot}`),
    ]
  }
}

/** What each side of the room wanted, as "We should ...". */
export const poWants = (f: PoFacts): Record<Stance, string> => {
  const os = poOptions(f)
  const us = (s: string): string => s.replace('your own lines', 'our own lines')
  return { for: us(os.find((o) => o.side === 'for')!.did), against: us(os.find((o) => o.side === 'against')!.did) }
}

/* ────────────────────────── the picture ────────────────────────── */

/** What the lineup looks like if an answer is taken: a few rows of men. */
export interface PoPicture {
  rows: Array<{
    label: string
    /** The other club's row. */
    them?: boolean
    men: Array<{ playerId: string; name: string; mark?: 'in' | 'out' | 'hurt' | 'star' }>
  }>
}

/** What a playoff question carries on top of an ordinary one. Saved with the scene. */
export interface PoAsk {
  seriesId: string
  opp: string
  round: number
  game: number
  dids: Record<string, string>
  wants: Record<Stance, string>
  pictures: Record<string, PoPicture>
  /** Points a game this season of the man it is about, and the season in words ("87 points in 77 games"). */
  rate: number
  season: string
  goalie: boolean
  chosenId?: string
}

/** What a playoff call keeps on file. */
export interface PoCall { seriesId: string; opp: string; round: number; game: number; option: string; did: string; wants: Record<Stance, string>; rate: number; season: string; goalie: boolean }

/* ────────────────────────── the argument ────────────────────────── */

export interface PoMemory { id: string; when: string; did: string; got: string; right: boolean }

/** His latest judged spring call the GM went along with, about other men, that he has not brought up yet. */
export function poMemories(calls: readonly StaffCall[], cast: readonly RoomPerson[], notPlayers: readonly string[], now: { year: number; round: number; seriesId: string }, used: ReadonlySet<string> = new Set()): Map<string, PoMemory> {
  const out = new Map<string, PoMemory>()
  for (const c of calls) {
    if (!c.po || c.status !== 'settled' || !c.favoured || c.favoured === 'mixed' || !c.stat || used.has(`recalled|${c.id}`)) continue
    if (notPlayers.includes(c.aId) || (c.bId && notPlayers.includes(c.bId))) continue
    const when = c.year === now.year
      ? c.po.seriesId === now.seriesId ? 'earlier in this series' : now.round - c.po.round === 1 ? 'last round' : `in round ${spoken(c.po.round)}`
      : now.year - c.year === 1 ? 'last spring' : `in the spring of ${c.year}`
    for (const p of cast) {
      const t = c.takes.find((x) => x.name === p.name)
      if (t && t.stance === c.sided) out.set(p.id, { id: c.id, when, did: c.po.wants[t.stance], got: c.stat, right: t.stance === c.favoured })
    }
  }
  return out
}

/** Say the argument. The first man to answer the other side names who he is answering; one old call at most. */
function speak(takes: Take[], cast: RoomPerson[], key: string, memories: ReadonlyMap<string, PoMemory>, used: Set<string>): RoomLine[] {
  const by = new Map(cast.map((p) => [p.id, p]))
  let answered = false
  let remembered = false
  return takes.map((t, i) => {
    const p = by.get(t.speaker.id)!
    const fact = t.fact as Extract<Take['fact'], { kind: 'line' }>
    const parts: string[] = []
    const prev = i > 0 ? takes[i - 1]! : null
    const mem = memories.get(p.id)
    if (mem && !remembered) {
      remembered = true
      used.add(`recalled|${mem.id}`)
      parts.push(sayRoom(L.PR_MEMORY_POOL, { right: mem.right }, `${key}:mem`, { when: mem.when, When: cap(mem.when), did: mem.did, got: mem.got, Got: cap(mem.got) }, used))
    } else if (prev && prev.stance !== t.stance && !answered) {
      answered = true
      parts.push(sayRoom(t.stance === 'for' ? L.PR_REBUT_FOR_POOL : L.PR_REBUT_POOL, {}, `${key}:rebut`, { to: firstNameOf(prev.speaker.name) }, used))
    }
    parts.push(sayRoom(fact.pool, fact.ctx, `${key}:${p.id}`, fact.slots, used))
    return { speakerId: p.id, name: p.name, title: p.title, stance: t.stance, text: parts.filter(Boolean).join(' '), ...(p.faceId ? { faceId: p.faceId } : {}) }
  })
}

/** The argument over one question, or null when the room agrees. */
export function buildPoAsk(f: PoFacts, cast: RoomPerson[], swings: ReadonlyMap<string, Swing>, memories: ReadonlyMap<string, PoMemory>, key: string, used: Set<string>, po: Pick<PoAsk, 'seriesId' | 'opp' | 'round' | 'pictures'>): StaffAsk | null {
  const reasons = poReasons(f)
  const pullOf = (p: RoomPerson, r: Reason): number => tiltPull((r as PoReason).tilt, swings.get(p.id))
  const takes = castArgument(reasons, cast, { hcYouth: 11, agmCaution: 11 }, new Map(), { pull: pullOf, max: PO_VOICES })
  if (!takes || new Set(takes.map((t) => t.stance)).size < 2) return null
  const takesSaid = speak(takes, cast, key, memories, used)
  const said = new Set(takes.map((t) => (t.fact.kind === 'line' ? t.fact.pool : null)))
  const more: Record<string, string> = {}
  for (const l of takesSaid) {
    const p = cast.find((x) => x.id === l.speakerId)!
    const second = reasons
      .filter((r) => r.side === l.stance && (r.by[p.seat] ?? 0) > 0 && !said.has(r.pool))
      .sort((x, y) => (y.by[p.seat]! + pullOf(p, y)) - (x.by[p.seat]! + pullOf(p, x)))[0]
    const lean = leanOf(f, swings.get(p.id), l.stance)
    const k = `${key}:more:${p.id}`
    if (lean && (!second || stableSeed(k) % 2 === 0)) more[p.id] = sayRoom(L.PR_PRESS_LEAN_POOL, { lean }, k, {}, used)
    else if (second) {
      more[p.id] = `${sayRoom(L.PR_PRESS_MORE_POOL, {}, `${k}:in`, {}, used)} ${sayRoom(second.pool, second.ctx, k, second.slots, used)}`
      said.add(second.pool)
    } else more[p.id] = sayRoom(L.PR_PRESS_DONE_POOL, {}, k, {}, used)
  }
  const wants = poWants(f)
  const roles: [string, string] = f.kind === 'net' ? ['Wants the net', 'Starts now'] : f.kind === 'dress' ? ['Ready to come in', 'Playing now'] : ['Wants in', 'Has it now']
  const role = f.kind === 'hurt' ? `Hurt, ${many(f.hurt!.games, 'game')} to go` : f.kind === 'match' ? 'Their scorer' : roles[0]
  return {
    kind: f.kind, why: poWhy(f), aId: f.a.id, last: f.a.last, spot: f.spot, axis: askAxis(f),
    ...(f.b ? { bId: f.b.id, man: f.b.last } : {}),
    men: [...(f.b ? [askManView(f.b, roles[1])] : []), askManView(f.a, role)],
    takes: takesSaid, more,
    po: { ...po, game: f.game, dids: Object.fromEntries(poOptions(f).map((o) => [o.id, o.did])), wants, rate: rate(f.a.pts, f.a.gp), season: `${many(f.a.pts, 'point')} in ${many(f.a.gp, 'game')}`, goalie: f.a.position === 'G' },
  }
}

/** The habit behind what he argued, when he has one that points this way. */
function leanOf(f: PoFacts, s: Swing | undefined, side: Stance): Tilt | null {
  if (!s) return null
  const yes = side === 'for'
  const pick = (v: number, pos: Tilt, neg: Tilt, posIsFor: boolean): Tilt | null => Math.abs(v) >= 1 && (v > 0) === (yes === posIsFor) ? (v > 0 ? pos : neg) : null
  switch (askAxis(f)) {
    case 'hurt': return pick(s.grit ?? 0, 'grit', 'careful', true)
    case 'match': return pick(s.chase ?? 0, 'chase', 'roll', true)
    case 'youth': return pick(s.youth, 'kids', 'vets', true)
    default: return pick(s.patience, 'patience', 'change', false)
  }
}

/** The option the staff take when it is left to them. A hurt man is never rushed back for the GM. */
export function poDefault(f: Pick<PoFacts, 'kind'>, takes: readonly RoomLine[]): string {
  if (f.kind === 'hurt') return 'out'
  const t = takes.find((x) => x.speakerId === 'hc') ?? takes.find((x) => x.speakerId === 'ac') ?? takes[0]
  return t?.stance ?? 'against'
}

/** What the room says once the GM has decided: one who wanted it, one who did not. */
export function poReactions(takes: readonly RoomLine[], side: Stance, key: string, used: Set<string>): RoomLine[] {
  const pick = [takes.find((t) => t.stance === side), takes.find((t) => t.stance !== side)].filter((t): t is RoomLine => !!t)
  return pick.map((t) => ({ ...t, text: sayRoom(L.PR_REACT_POOL, { backed: t.stance === side }, `${key}:re:${t.speakerId}`, {}, used) }))
}

/** The head coach opens the meeting. */
export function poOpening(s: { at: PoMoment; n: number; opp: string; us: number; them: number; game: number }, key: string, used: Set<string>): string {
  const score = s.us === s.them ? `tied ${s.us}-${s.them}` : s.us > s.them ? `up ${s.us}-${s.them}` : `down ${s.us}-${s.them}`
  return sayRoom(L.PR_OPEN_POOL, { at: s.at, n: s.n > 1 ? 'two' : 'one' }, key, { opp: s.opp, score, g: String(s.game) }, used)
}

/* ────────────────────────── when the series is over ────────────────────────── */

/** What happened in the games after the call. */
export interface PoSince {
  /** The man it is judged on. For a matchup, our home games only: the last change is ours nowhere else. */
  gp: number
  pts: number
  pm: number
  sv: number
  sa: number
  /** He is hurt again. */
  hurt: boolean
  /** The games he missed. */
  missed: { w: number; g: number }
}

/** Which side the games favoured; 'mixed' when they do not say. */
export function poVerdict(c: Pick<StaffCall, 'kind' | 'sided'> & { po: PoCall }, s: PoSince): Stance | 'mixed' {
  const other: Stance = c.sided === 'for' ? 'against' : 'for'
  const say = (score: number): Stance | 'mixed' => (score > 0 ? c.sided : score < 0 ? other : 'mixed')
  const net = (): number => { if (s.sa < PO_MIN_SHOTS) return 0; const sv = s.sv / s.sa; return sv >= 0.905 ? 1 : sv < 0.892 ? -1 : 0 }
  const now = rate(s.pts, s.gp)
  if (c.kind === 'net') return say(net())
  if (c.kind === 'match') return s.gp < PO_MIN_GP ? 'mixed' : say(now <= c.po.rate * 0.65 ? 1 : now >= c.po.rate * 1.1 ? -1 : 0)
  if (c.kind === 'hurt') {
    if (c.sided === 'against') return s.missed.g === 0 ? 'mixed' : say(Math.sign(s.missed.w * 2 - s.missed.g))
    if (s.hurt) return 'against'
    if (c.po.goalie) return say(net())
    if (s.gp < PO_MIN_GP) return 'mixed'
    return say(s.pts > 0 && now >= c.po.rate * 0.5 && s.pm >= -1 ? 1 : s.pm <= -3 || (s.pts === 0 && s.pm <= 0) ? -1 : 0)
  }
  if (s.gp < PO_MIN_GP) return 'mixed'
  // Nobody asks a fourth-liner for points every night.
  const small = c.kind === 'dress'
  return say((now >= (small ? 0.2 : Math.min(0.6, Math.max(0.25, c.po.rate * 0.9))) ? 1 : s.pts === 0 && (!small || s.gp >= 4) ? -1 : 0) + (s.pm >= 2 ? 1 : s.pm <= -2 ? -1 : 0))
}

/** What came of it, as a sentence without its full stop. */
export function poGot(c: Pick<StaffCall, 'kind' | 'sided'> & { po: PoCall }, name: string, s: PoSince): string {
  if (c.kind === 'hurt' && c.sided === 'against') {
    const { w, g } = s.missed
    if (g === 0) return `${name} did not miss a game after that`
    if (g === 1) return `We ${w ? 'won' : 'lost'} the one game ${name} missed`
    return w === g ? `We won all ${spoken(g)} games ${name} missed` : w === 0 ? `We lost all ${spoken(g)} games ${name} missed` : `We won ${spoken(w)} of the ${spoken(g)} games ${name} missed`
  }
  const again = c.kind === 'hurt' && s.hurt ? ' and got hurt again' : ''
  if (s.gp === 0) return c.kind === 'match' ? 'We did not play another home game against him' : `${name} did not play a game after that`
  if (c.kind === 'match') return `${name} had ${many(s.pts, 'point')} in our ${s.gp === 1 ? 'one home game' : `${spoken(s.gp)} home games`}, after ${c.po.season} during the season`
  if (c.kind === 'net' || c.po.goalie) return `${name} stopped ${saves(s)}${again}`
  const pm = !again && Math.abs(s.pm) >= 2 ? ` and was ${s.pm > 0 ? 'plus' : 'minus'} ${spoken(Math.abs(s.pm))}` : ''
  return `${name} had ${many(s.pts, 'point')} in ${many(s.gp, 'game')}${pm}${again}`
}

/** A few men never own up to a miss: most of the fiery ones, hardly any of the rest. The same man always takes it the same way. */
export function soreLoser(name: string, demeanor?: string): boolean {
  return stableSeed(`sore|${name}`) % 100 < (demeanor === 'fiery' ? 60 : 8)
}

/** Judge it and write it up. `sore`: which of the speakers make excuses. */
export function settlePo(c: StaffCall & { po: PoCall }, name: string, s: PoSince, used: Set<string>, sore: ReadonlySet<string> = new Set()): Pick<StaffCall, 'favoured' | 'stat' | 'text' | 'lines'> {
  const favoured = poVerdict(c, s)
  const got = poGot(c, name, s)
  const text = sayRoom(L.PR_LATER_POOL, {}, `po:later|${c.id}`, { opp: c.po.opp, did: c.po.did, Got: cap(got) }, used)
  const lines: RoomLine[] = []
  if (favoured !== 'mixed') {
    for (const [stance, pool] of [[favoured, L.PR_RIGHT_POOL], [favoured === 'for' ? 'against' : 'for', L.PR_WRONG_POOL]] as const) {
      const t = c.takes.find((x) => x.stance === stance)
      if (t) lines.push({ speakerId: t.speakerId, name: t.name, title: t.title, stance, ...(t.faceId ? { faceId: t.faceId } : {}), text: sayRoom(pool === L.PR_WRONG_POOL && sore.has(t.speakerId) ? L.PR_SORE_POOL : pool, { backed: stance === c.sided }, `po:${stance}|${c.id}`, { want: c.po.wants[stance] }, used) })
    }
  }
  return { favoured, stat: got, text, lines }
}
