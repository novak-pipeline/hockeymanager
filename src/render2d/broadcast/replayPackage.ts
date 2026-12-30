/**
 * THE REPLAY PACKAGE — what the broadcast shows again, from where, and when.
 * Pure and node-testable; MatchViewer plays the clips (seek, slow speed, the
 * 3D replay camera's angle) and hands back to the live moment.
 *
 *  1. GOAL: the main replay (goal −3.2 s → +0.8 s, slowing to true slow motion around the shot, held on the
 *     release; from the rail, then behind the net). A big goal (bigGoals) gets a second: up to two extra angles on the
 *     finish: BEHIND THE NET, and the SHOOTER'S SIDE when the shot came off a
 *     wing. Every clip ends after the puck crosses the line (W2: a replay
 *     always shows the goal).
 *  2. STOPPAGE replays: a big save or a big hit, once, single angle and short,
 *     at the whistle that follows it (never in live play: the viewer holds the
 *     live moment and returns to it). A penalty whose foul is on the tape (a hit, a trip) always gets it again, once the
 *     referee has made his sign.
 *  3. The INTERMISSION reel: a period's top moments (goals first, then big
 *     saves, hits, fights, big chances), from the comprehensive highlight
 *     importance plus a boost the caller may give a moment (the story layer,
 *     rivalry heat).
 *
 * WATCH RULE: nothing here is placed in live play. A goal replay starts once
 * the goal sequence is over; a stoppage replay starts STOPPAGE_REPLAY_DELAY_S
 * after the whistle; the reel runs while the game is at intermission.
 */
import { nominalGoal } from '@domain'
import type { GameEvent, GameStream } from '@domain'
import { playAbsT, streamPeriodBases } from '@domain'
import { BIG_HIT_FORCE, BIG_SAVE_DANGER } from '../highlights'

export type ReplayAngleId = 'auto' | 'endZoneHigh' | 'behindNet' | 'shooterSide' | 'tight' | 'save'
export type ReplayKind = 'goal' | 'bigSave' | 'bigHit' | 'fight' | 'chance'

export interface ReplayClip {
  /** The window replayed (absolute playback s). */
  from: number
  to: number
  /** Playback speed (a replay is presentation, never above 1×). */
  speed: number
  angle: ReplayAngleId
  /** The build-up of the main goal replay is seen from high over the end (then behind the net as ever). */
  fromEnd?: true
  /** The moment it is about (the goal, the save, the hit, the drop of the gloves). */
  at: number
  /** When the shot left the stick (slow motion starts there). */
  releaseAt?: number
  /** The net in play, world x sign (+1 = +x end). */
  net: 1 | -1
  /** The shooter's side of the ice, world z sign. */
  side: 1 | -1
  /** A man the camera keeps in frame instead of the puck (a hit: the man hit). */
  subject?: string
  /** A stick foul: the man who did it (the camera stands beside the two, and closer). */
  by?: string
  kind: ReplayKind
  /** Scorebug-style label for the clip ("BEHIND THE NET"). */
  angleLabel: string
  /** Who it is about, for the caption (scorer / goalie+shooter / hitter+hit / fighters). */
  who: string[]
  /** "GOAL", "PPG", "SAVE", "HIT" (or the foul: "CHARGING"), "FIGHT", "OFF THE POST", "BREAKAWAY". */
  tag: string
  period: number
  /** Period clock (s elapsed) of the moment. */
  t: number
}

export const GOAL_REPLAY = { lead: 3.2, tail: 0.8, speed: 0.6 } as const
/** Extra angles show the finish only. */
export const EXTRA_ANGLE = { lead: 2.1, tail: 0.8, speed: 0.55 } as const
/** Goal replays: the build-up runs at `up`, the shot (from `before` s ahead of the release to `after` s past the goal) at `shot`, eased over `ease` game s. */
export const SLOW_MO = { up: 0.85, shot: 0.34, before: 0.15, after: 0.12, ease: 0.3, untilS: 1.5 } as const

/** How fast a clip plays at `absT`. A goal: brisk to the build-up, true slow motion through the shot, easing in and out. */
export function replaySpeedAt(clip: ReplayClip, absT: number): number {
  const S = SLOW_MO
  const smooth = (k: number): number => { const q = Math.max(0, Math.min(1, k)); return q * q * (3 - 2 * q) }
  if (clip.kind === 'bigHit') {
    // a hit: up to it at nearly full speed, the contact and the fall slow
    const k = Math.min(smooth((absT - clip.at + 0.6) / 0.4), smooth((clip.at + 1.1 - absT) / 0.4))
    return S.up + (S.shot - S.up) * k
  }
  if (clip.kind !== 'goal') return clip.speed
  const base = clip.speed + (S.up - clip.speed) * smooth((clip.at - S.untilS - absT) / 0.5 + 0.5)
  const a = (clip.releaseAt ?? clip.at - 0.4) - S.before
  const b = clip.at + S.after
  const k = Math.min(smooth((absT - a + S.ease) / S.ease), smooth((b + S.ease - absT) / S.ease))
  return base + (Math.min(base, S.shot) - base) * k
}
/** A shot from this far off the middle (normalised y) is "off a wing". */
export const WING_Y = 0.15
/** Stoppage replays start this long after the whistle (the call is seen first). */
export const STOPPAGE_REPLAY_DELAY_S = 1.6
/**
 * How long the referee's signal for a penalty lasts, `gapS` before the next drop: the arm, the sign and the point to the box; in
 * a short stoppage the arm and the sign only, or nothing would be left of the man's way to the box. His close-up lasts as long
 * (director.ts) and a replay waits for it: its wipe came over his hands.
 */
export function penaltySignalS(gapS: number): number {
  return gapS >= 11 ? 3.4 : 2.45
}
/** The picture stays on a foul this long after the contact, before any cut to the referee (owner: "it'll cut to the ref before you even realise what happened"). */
export const FOUL_SHOWN_S = 1.5
/** ... and this long after the whistle when the contact was longer ago, or is not on the tape (a hook or a slash: the stream has the call only). */
const CALL_BEAT_S = 0.6
/** The fouls that are a hit in the stream. */
const HIT_FOULS = new Set(['boarding', 'charging', 'elbowing', 'interference'])

export interface PenaltyCall {
  /** The whistle. */
  at: number
  player: string
  /** The contact it was given for, when it is on the tape. */
  foul: { at: number; on: string; pos: { x: number; y: number }; force: number; /** Done with the stick or the hands: small, so its replay stands closer. */ stick?: true } | null
  /** No cut to the referee before this. */
  cutAt: number
  /** His sign: from (a little before the cut: his arm is up when we get to him), and how long. */
  signAt: number
  signS: number
  /** The next draw. */
  dropAt: number
}

const keptCalls = new WeakMap<GameStream, { n: number; calls: Map<GameEvent, PenaltyCall> }>()
/** Every penalty of the game: what it was for, and when the picture may leave that for the referee. */
export function penaltyCalls(stream: GameStream): ReadonlyMap<GameEvent, PenaltyCall> {
  const had = keptCalls.get(stream)
  if (had && had.n === stream.length) return had.calls
  const tl = timeline(stream)
  const calls = new Map<GameEvent, PenaltyCall>()
  tl.forEach(({ at, ev }, i) => {
    if (ev.type !== 'penalty') return
    let foul: PenaltyCall['foul'] = null
    if (ev.fell && ev.drawnBy) foul = { at: ev.fell.playT, on: ev.drawnBy, pos: ev.fell.pos, force: 1, stick: true }
    else if (HIT_FOULS.has(ev.infraction)) {
      for (let j = i - 1; j >= 0 && tl[j]!.ev.type !== 'faceoff'; j--) {
        const h = tl[j]!.ev
        if (h.type !== 'hit' || h.by !== ev.player || h.on !== ev.drawnBy) continue
        // (`fouled`: it is drawn as a foul, however light the check was)
        foul = { at: tl[j]!.at, on: h.on, pos: h.pos, force: ev.fouled ? 1 : h.force ?? 0 }
        break
      }
    }
    // a hook, a slash, a high stick: no hit and no fall in the stream, but the moment is there
    if (!foul && ev.fouled && ev.drawnBy) foul = { at: ev.fouled.playT, on: ev.drawnBy, pos: ev.fouled.pos, force: 1, stick: true }
    const dropAt = tl.find((x, j) => j > i && x.ev.type === 'faceoff')?.at ?? Infinity
    const hold = Math.max(CALL_BEAT_S, foul ? FOUL_SHOWN_S - (at - foul.at) : 0)
    // (in a short stoppage he starts sooner, so that the man's way to the box keeps its time, 3 s if it can be and never under
    // 2.4: director.ts; but not so soon that nothing is left of his sign when the picture gets to him)
    // (the replay's wipe takes 0.4 s of it)
    const gap = dropAt - at - (foul ? 0.4 : 0)
    const wait = Math.max(0, Math.min(hold - 0.5, dropAt - at - 9.46, Math.max(hold - 1.04, gap - 10.06)))
    calls.set(ev, { at, player: ev.player, foul, cutAt: at + hold, signAt: at + wait, signS: penaltySignalS(gap - wait), dropAt })
  })
  keptCalls.set(stream, { n: stream.length, calls })
  return calls
}

/** The whistle must come within this long of the moment. */
export const STOPPAGE_REPLAY_WINDOW_S = 20
/** A bump this light shows nothing a second time. */
const FOUL_REPLAY_FORCE = 0.2
/** At most this many stoppage replays a game (the best ones; the fouls come on top). */
export const STOPPAGE_REPLAYS_MAX = 6

const ANGLE_LABEL: Record<ReplayAngleId, string> = {
  auto: 'REPLAY',
  endZoneHigh: 'END ZONE',
  behindNet: 'BEHIND THE NET',
  save: 'THE SAVE',
  shooterSide: "SHOOTER'S SIDE",
  tight: 'CLOSE UP',
}

type Timed = { at: number; ev: GameEvent }

/** A game's timeline, kept: the wipe before a replay asks for its clip at every picture, and walking the whole game each time held the wipe up. */
const kept = new WeakMap<GameStream, { n: number; tl: readonly Timed[] }>()
function timeline(stream: GameStream): readonly Timed[] {
  const had = kept.get(stream)
  if (had && had.n === stream.length) return had.tl
  const bases = streamPeriodBases(stream)
  const out: Timed[] = []
  for (const ev of stream) if (ev.type !== 'frame' && !nominalGoal(ev) && ev.type !== 'shootoutStart' && ev.type !== 'shootoutEnd') out.push({ at: playAbsT(ev, bases), ev })
  out.sort((a, b) => a.at - b.at)
  kept.set(stream, { n: stream.length, tl: out })
  return out
}

const sgn = (v: number): 1 | -1 => (v < 0 ? -1 : 1)

/** The shot a goal or save came off: the last shot within 3 s before it. */
type ShotEv = Extract<GameEvent, { type: 'shot' }>
function shotBefore(tl: readonly Timed[], i: number, shooter?: string): ShotEv | null {
  return shotAtBefore(tl, i, shooter)?.ev ?? null
}
function shotAtBefore(tl: readonly Timed[], i: number, shooter?: string): { ev: ShotEv; at: number } | null {
  const at = tl[i]!.at
  for (let j = i - 1; j >= 0 && at - tl[j]!.at <= 3; j--) {
    const e = tl[j]!.ev
    if (e.type === 'shot' && (!shooter || e.shooter === shooter)) return { ev: e, at: tl[j]!.at }
  }
  return null
}

/**
 * The goal replay package for the goal at `goalAbsT` (the live clock's read of
 * it; the nearest goal event within 3 s is used). `extraAngles` false = the
 * main replay only.
 */
/** Where a clip may start: not before the draw that put the puck in play (it opened on an empty circle; `at` = what it is about). */
export function afterTheDrop(stream: GameStream, from: number, at: number): number {
  let drop = 0
  for (const e of stream) if (e.type === 'faceoff') { const t = playAbsT(e); if (t <= at && t > drop) drop = t }
  return Math.max(0, from, Math.min(drop - 0.3, at - 1))
}

/**
 * Which of these moments (absolute s, in order) are replayed from high over the end: about a third, never two running, always
 * the same ones for the same game.
 */
export function endAngles(at: readonly number[]): Set<number> {
  const out = new Set<number>()
  let was = false
  for (const t of at) {
    const h = Math.imul(Math.round(t * 100) ^ 0x9e3779b9, 0x85ebca6b) >>> 0
    was = !was && ((h >>> 13) % 100) < 45
    if (was) out.add(t)
  }
  return out
}

/** The same for this game's goals: does the one at `goalAbsT` get the high end view? */
export function goalFromEnd(stream: GameStream, goalAbsT: number): boolean {
  const goals = timeline(stream).flatMap((x) => (x.ev.type === 'goal' ? [x.at] : []))
  return [...endAngles(goals)].some((t) => Math.abs(t - goalAbsT) < 3)
}

/** `high`: the end view has its turn (goalFromEnd): the build-up is seen from there (not a second look: the show often has no time for one). */
export function goalReplayPackage(stream: GameStream, goalAbsT: number, opts: { extraAngles: boolean; high?: boolean }): ReplayClip[] {
  if (stream.some(e => nominalGoal(e) && Math.abs(playAbsT(e) - goalAbsT) < 0.01)) return []
  const tl = timeline(stream)
  let gi = -1
  let best = Infinity
  tl.forEach((x, i) => {
    if (x.ev.type !== 'goal') return
    const d = Math.abs(x.at - goalAbsT)
    if (d <= 3 && d < best) { best = d; gi = i }
  })
  const main = (at: number, net: 1 | -1, side: 1 | -1, who: string[], tag: string, period: number, t: number): ReplayClip => ({
    from: afterTheDrop(stream, at - GOAL_REPLAY.lead, at), to: at + GOAL_REPLAY.tail, speed: GOAL_REPLAY.speed, angle: 'auto',
    at, net, side, kind: 'goal', angleLabel: ANGLE_LABEL.auto, who, tag, period, t,
  })
  if (gi < 0) return [main(goalAbsT, 1, 1, [], 'GOAL', 1, 0)]
  const g = tl[gi]!
  const gev = g.ev as Extract<GameEvent, { type: 'goal' }>
  const rel = shotAtBefore(tl, gi, gev.scorer as string)
  const shot = rel?.ev ?? null
  const net = sgn(shot ? shot.target.x : gev.pos.x)
  const side = sgn(shot ? shot.from.y : gev.pos.y)
  const tag = gev.strength === 'pp' ? 'PPG' : gev.strength === 'sh' ? 'SHG' : gev.strength === 'en' ? 'EMPTY NET' : 'GOAL'
  const who = [gev.scorer as string, ...gev.assists.map((a) => a as string)]
  const out: ReplayClip[] = [main(g.at, net, side, who, tag, gev.period, gev.t)]
  // (the scorer's release, or his touch on a tip)
  const off = rel ? rel.at + (rel.ev.tippedFrom ? rel.ev.tipAfterS ?? 0 : 0) : null
  // (a long shot down the ice would crawl all the way: the slow part is a second and a half at most)
  const releaseAt = Math.max(g.at - 1.5, Math.min(g.at, off ?? g.at - 0.4))
  out[0]!.releaseAt = releaseAt
  // An empty-net goal has nothing behind the net worth a second look.
  if (gev.strength === 'en') return out
  if (opts.high) out[0]!.fromEnd = true
  if (!opts.extraAngles) return out
  const extra = (angle: ReplayAngleId): ReplayClip => ({
    from: Math.max(0, g.at - EXTRA_ANGLE.lead), to: g.at + EXTRA_ANGLE.tail, speed: EXTRA_ANGLE.speed, angle, releaseAt,
    at: g.at, net, side, kind: 'goal', angleLabel: ANGLE_LABEL[angle], who, tag, period: gev.period, t: gev.t,
  })
  out.push(extra('behindNet'))
  if (shot && Math.abs(shot.from.y) >= WING_Y) out.push(extra('shooterSide'))
  return out
}

/**
 * The goals a broadcast shows twice (absolute s): overtime, a third goal of the night, a tie broken or made in the
 * third period, and anything that makes it a one-goal game in the last five minutes.
 */
export function bigGoals(stream: GameStream, isHome: (playerId: string) => boolean): number[] {
  const out: number[] = []
  const n = new Map<string, number>()
  const score = { home: 0, away: 0 }
  for (const { at, ev } of timeline(stream)) {
    if (ev.type !== 'goal') continue
    const team = isHome(ev.scorer as string) ? 'home' : 'away'
    const before = Math.abs(score.home - score.away)
    score[team]++
    const after = Math.abs(score.home - score.away)
    const k = (n.get(ev.scorer as string) ?? 0) + 1
    n.set(ev.scorer as string, k)
    if (ev.period >= 4 || k === 3 || (ev.period === 3 && (after === 0 || (before === 0 && after === 1))) || (ev.period === 3 && ev.t >= 900 && after <= 1)) out.push(at)
  }
  return out
}

export interface StoppageReplay {
  /** Live clock at which it cuts in (inside the dead window after the whistle). */
  startAt: number
  /** The whistle it belongs to. */
  whistleAt: number
  clip: ReplayClip
  score: number
}

/**
 * Big saves and big hits worth a second look at the next whistle: at most one
 * per stoppage (the better one), never when a goal or a fight came first
 * (those have their own show), the best STOPPAGE_REPLAYS_MAX a game.
 */
export function stoppageReplays(stream: GameStream): StoppageReplay[] {
  const tl = timeline(stream)
  const cands: Array<{ at: number; clip: ReplayClip; score: number }> = []
  for (let i = 0; i < tl.length; i++) {
    const { at, ev } = tl[i]!
    if (ev.type === 'save') {
      const sa = shotAtBefore(tl, i)
      if (!sa || sa.ev.danger < BIG_SAVE_DANGER) continue
      const shot = sa.ev
      const shotAt = sa.at
      cands.push({
        at,
        score: 1 + shot.danger,
        clip: {
          from: afterTheDrop(stream, shotAt - 1.8, at), to: at + 1.1, speed: 0.55, angle: 'save', at, net: sgn(shot.target.x), side: sgn(shot.from.y),
          kind: 'bigSave', angleLabel: ANGLE_LABEL.save, who: [ev.goalie as string, shot.shooter as string], tag: 'SAVE', period: ev.period, t: ev.t,
        },
      })
    } else if (ev.type === 'hit') {
      const force = ev.force ?? 0
      if (!(force >= BIG_HIT_FORCE && (ev.knockdown || force >= 0.85))) continue
      cands.push({
        at,
        score: 0.8 + force + (ev.knockdown ? 0.3 : 0),
        clip: {
          from: Math.max(0, at - 1.6), to: at + 1.3, speed: 0.45, angle: 'tight', at, net: sgn(ev.pos.x), side: sgn(ev.pos.y), subject: ev.on as string,
          kind: 'bigHit', angleLabel: ANGLE_LABEL.tight, who: [ev.by as string, ev.on as string], tag: 'HIT', period: ev.period, t: ev.t,
        },
      })
    }
  }
  // Seat each at the next whistle, if one comes soon and nothing bigger got there first.
  const byWhistle = new Map<number, StoppageReplay>()
  const calls = [...penaltyCalls(stream).values()]
  for (const c of cands) {
    let wAt: number | null = null
    let spoiled = false
    for (const x of tl) {
      if (x.at < c.at) continue
      if (x.at - c.at > STOPPAGE_REPLAY_WINDOW_S) break
      if (x.ev.type === 'goal' || x.ev.type === 'periodEnd' || x.ev.type === 'gameEnd') { spoiled = true; break }
      if (x.ev.type === 'whistle') { if (x.ev.reason === 'goal') spoiled = true; else wAt = x.at; break }
    }
    if (spoiled || wAt === null) continue
    // a fight at this stoppage is the show
    const fo = tl.find((x) => x.at > wAt! && x.ev.type === 'faceoff')
    const call = calls.find((q) => Math.abs(q.at - wAt!) < 0.5)
    const delay = call ? call.signAt + call.signS - wAt : STOPPAGE_REPLAY_DELAY_S
    if (tl.some((x) => x.at >= wAt! && (!fo || x.at <= fo.at) && x.ev.type === 'fight')) continue
    // the replay has to be over before the puck drops: a short stoppage gets none (a 1.5 s one after a penalty call
    // had its replay start after the faceoff, over live play)
    if (fo && fo.at < wAt + delay + (c.clip.to - c.clip.from) / c.clip.speed) continue
    const prev = byWhistle.get(wAt)
    if (!prev || c.score > prev.score) byWhistle.set(wAt, { startAt: wAt + delay, whistleAt: wAt, clip: c.clip, score: c.score })
  }
  const picked = [...byWhistle.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, STOPPAGE_REPLAYS_MAX)
  // The foul a penalty was given for: always, and before anything else at that whistle.
  for (const [ev, c] of penaltyCalls(stream)) {
    if (ev.type !== 'penalty' || !c.foul || c.foul.force < FOUL_REPLAY_FORCE) continue
    // (scored on the delayed call: the goal is the show, and the foul would cut into the scorer's celebration)
    if (tl.some((x) => x.ev.type === 'goal' && Math.abs(x.at - c.at) < 0.5)) continue
    const startAt = c.signAt + c.signS
    // (the live moment is held while it runs: it needs no time of the stoppage, only to come in well before the draw)
    if (startAt + 3 > c.dropAt || tl.some((x) => x.ev.type === 'fight' && x.at >= c.at - 0.5 && x.at <= c.dropAt)) continue
    const at = c.foul.at
    const same = picked.findIndex((r) => Math.abs(r.whistleAt - c.at) < 0.5)
    if (same >= 0) picked.splice(same, 1)
    picked.push({
      startAt, whistleAt: c.at, score: 2,
      clip: {
        from: afterTheDrop(stream, at - 1.6, at), to: at + 1.6, speed: 0.45, angle: 'tight', at, net: sgn(c.foul.pos.x), side: sgn(c.foul.pos.y), subject: c.foul.on, ...(c.foul.stick ? { by: c.player } : {}),
        kind: 'bigHit', angleLabel: ANGLE_LABEL.tight, who: [c.player, c.foul.on], tag: ev.infraction.toUpperCase(), period: ev.period, t: ev.t,
      },
    })
  }
  picked.sort((a, b) => a.startAt - b.startAt)
  // (some of the saves from high over the end: how the chance came about, instead of the goalie close)
  const saves = picked.filter((r) => r.clip.kind === 'bigSave')
  const high = endAngles(saves.map((r) => r.clip.at))
  for (const r of saves) if (high.has(r.clip.at)) r.clip = { ...r.clip, angle: 'endZoneHigh', angleLabel: ANGLE_LABEL.endZoneHigh }
  return picked
}

/* ─────────────────────────── the intermission reel ─────────────────────────── */

export interface ReelMoment {
  clip: ReplayClip
  /** Ranking within its kind (importance, danger, force; plus the caller's boost). */
  score: number
}

/** A big chance (the viewer's game flow): breakaways, odd-man rushes, posts, grade-A looks. */
export interface ReelChance {
  absT: number
  period: number
  t: number
  playerId: string
  label: string
  danger: number
}

export const REEL_MAX_CLIPS = 6
/** A reel this long (wall s, clip time / speed) is enough; goals always make it. */
export const REEL_MAX_WALL_S = 48
const KIND_ORDER: Record<ReplayKind, number> = { goal: 0, bigSave: 1, bigHit: 2, fight: 3, chance: 4 }

/**
 * The period's top moments, in broadcast order: every goal first (in the
 * order they went in), then the best of the rest — big saves, big hits,
 * fights, big chances — while the reel stays short. `boost(playerIds)` lets
 * the story layer lift a moment about a man with a story tonight.
 */
export function periodReel(
  stream: GameStream,
  period: number,
  opts: { chances?: ReadonlyArray<ReelChance>; boost?: (playerIds: readonly string[], kind: ReplayKind) => number; maxClips?: number; maxWallS?: number } = {},
): ReplayClip[] {
  const tl = timeline(stream)
  const boost = opts.boost ?? (() => 0)
  const goals: ReplayClip[] = []
  const rest: ReelMoment[] = []
  const savesAt: number[] = []
  for (let i = 0; i < tl.length; i++) {
    const { at, ev } = tl[i]!
    if (ev.period !== period) continue
    switch (ev.type) {
      case 'goal': {
        const shot = shotBefore(tl, i, ev.scorer as string)
        const who = [ev.scorer as string, ...ev.assists.map((a) => a as string)]
        goals.push({
          from: Math.max(0, at - 6), to: at + 1.5, speed: 0.8, angle: 'auto', at, net: sgn(shot ? shot.target.x : ev.pos.x), side: sgn(shot ? shot.from.y : ev.pos.y),
          kind: 'goal', angleLabel: ANGLE_LABEL.auto, who, tag: ev.strength === 'pp' ? 'PPG' : ev.strength === 'sh' ? 'SHG' : ev.strength === 'en' ? 'EMPTY NET' : 'GOAL', period, t: ev.t,
        })
        break
      }
      case 'save': {
        const shot = shotBefore(tl, i)
        if (!shot || shot.danger < BIG_SAVE_DANGER) break
        savesAt.push(at)
        const who = [ev.goalie as string, shot.shooter as string]
        rest.push({
          score: 2 + shot.danger + boost(who, 'bigSave'),
          clip: { from: Math.max(0, at - 3.5), to: at + 1, speed: 0.8, angle: 'save', at, net: sgn(shot.target.x), side: sgn(shot.from.y), kind: 'bigSave', angleLabel: ANGLE_LABEL.save, who, tag: 'SAVE', period, t: ev.t },
        })
        break
      }
      case 'hit': {
        const force = ev.force ?? 0
        if (force < BIG_HIT_FORCE) break
        const who = [ev.by as string, ev.on as string]
        rest.push({
          score: 1 + force + (ev.knockdown ? 0.4 : 0) + boost(who, 'bigHit'),
          clip: { from: Math.max(0, at - 2.5), to: at + 1.5, speed: 0.7, angle: 'tight', at, net: sgn(ev.pos.x), side: sgn(ev.pos.y), subject: ev.on as string, kind: 'bigHit', angleLabel: ANGLE_LABEL.tight, who, tag: 'HIT', period, t: ev.t },
        })
        break
      }
      case 'fight': {
        const who = [ev.home as string, ev.away as string]
        rest.push({
          score: 2.2 + boost(who, 'fight'),
          clip: { from: at, to: at + Math.min(9, Math.max(4, ev.separateAt)), speed: 1, angle: 'tight', at, net: sgn(ev.pos.x), side: sgn(ev.pos.y), subject: ev.home as string, kind: 'fight', angleLabel: ANGLE_LABEL.tight, who, tag: 'FIGHT', period, t: ev.t },
        })
        break
      }
    }
  }
  for (const c of opts.chances ?? []) {
    if (c.period !== period) continue
    // a big save is already this chance from the other end
    if (savesAt.some((s) => Math.abs(s - c.absT) < 3)) continue
    const i = tl.findIndex((x) => x.at >= c.absT - 0.01)
    const shot = i >= 0 ? (tl[i]!.ev.type === 'shot' || tl[i]!.ev.type === 'missedShot' ? (tl[i]!.ev as Extract<GameEvent, { type: 'shot' | 'missedShot' }>) : null) : null
    const who = [c.playerId]
    rest.push({
      score: 1 + c.danger + boost(who, 'chance'),
      clip: { from: Math.max(0, c.absT - 4), to: c.absT + 1, speed: 0.8, angle: 'auto', at: c.absT, net: sgn(shot ? shot.target.x : 1), side: sgn(shot ? shot.from.y : 1), kind: 'chance', angleLabel: ANGLE_LABEL.auto, who, tag: c.label.toUpperCase(), period, t: c.t },
    })
  }
  const maxClips = opts.maxClips ?? REEL_MAX_CLIPS
  const maxWall = opts.maxWallS ?? REEL_MAX_WALL_S
  const wall = (c: ReplayClip): number => (c.to - c.from) / c.speed
  const picked: ReplayClip[] = [...goals]
  let used = goals.reduce((s, c) => s + wall(c), 0)
  // the best of the rest, never two clips over the same few seconds; a mix
  // first (two of a kind at most), then whatever is left fills the reel
  const ranked = [...rest].sort((a, b) => b.score - a.score)
  const perKind = new Map<ReplayKind, number>()
  for (const pass of [2, Infinity]) {
    for (const m of ranked) {
      if (picked.length >= maxClips) break
      if (picked.includes(m.clip) || (perKind.get(m.clip.kind) ?? 0) >= pass) continue
      if (used + wall(m.clip) > maxWall && picked.length > 0) continue
      if (picked.some((p) => m.clip.from < p.to + 1 && p.from < m.clip.to + 1)) continue
      picked.push(m.clip)
      perKind.set(m.clip.kind, (perKind.get(m.clip.kind) ?? 0) + 1)
      used += wall(m.clip)
    }
  }
  return picked.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.at - b.at)
}
