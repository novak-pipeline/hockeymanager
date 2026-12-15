/**
 * The watched game's sound plan — pure, DOM-free, computed once per game.
 *
 * Every GameEvent type maps to the sounds it makes (EVENT_SFX, the contract a test holds), and
 * the positional frames drive the skates: a hard stop when a man sheds his speed, crossovers on
 * tight turns at speed, stride carves near the puck. The plan is a time-sorted cue list on the
 * same absolute clock the match viewer and EventCursor use; MatchSfx plays what the viewer
 * crosses in continuous playback (a seek, fast-forward or replay passes cues without firing).
 *
 * The crowd: the plan also carries a `buzz` per cue (how much it lifts the building), and
 * crowdIntensity() folds that with rivalry heat, the score and the clock into one 0..1 level
 * that drives the beds. The home crowd is partisan: the goal horn and the roar are for HOME
 * goals; an away goal gets a groan; boos are for calls against the home side.
 *
 * Positions are the stream's normalised rink coords (x along the length -1..1, y across -1..1).
 */
import type { FrameEvent, GameEvent, GameEventType, GameStream } from '@domain'
import { playAbsT } from '@domain'
import { periodBases } from '../../render2d/timeline'

export const SFX_KEYS = [
  'skate_stride', 'skate_stop', 'skate_cross',
  'stick_handle', 'stick_pass', 'stick_receive',
  'shot_wrist', 'shot_slap',
  'save_pad', 'save_glove', 'save_blocker',
  'post',
  'boards_puck', 'glass_puck', 'boards_body', 'glass_body',
  'check', 'fight_punch', 'fight_scuffle',
  'whistle', 'puck_drop', 'horn_period', 'horn_goal',
  'organ',
  'crowd_roar', 'crowd_swell', 'crowd_groan', 'crowd_boo',
  'bed_calm', 'bed_murmur', 'bed_hot', 'bed_room', 'bed_chant',
] as const
export type SfxKey = (typeof SFX_KEYS)[number]

/** The beds loop under everything; the rest are one-shots the plan fires. */
export const BED_KEYS: readonly SfxKey[] = ['bed_calm', 'bed_murmur', 'bed_hot', 'bed_room', 'bed_chant']

/**
 * What each event type can sound like. Empty = deliberately silent (with the reason).
 * A test runs real games through planGameSfx and holds every type to this table.
 */
export const EVENT_SFX: Record<GameEventType, readonly SfxKey[]> = {
  faceoff: ['puck_drop', 'stick_handle'],
  carry: ['stick_handle'],
  pass: ['stick_pass', 'stick_receive', 'boards_puck'],
  shot: ['shot_wrist', 'shot_slap', 'crowd_swell'],
  missedShot: ['shot_wrist', 'shot_slap', 'post', 'boards_puck', 'glass_puck', 'crowd_groan'],
  save: ['save_pad', 'save_glove', 'save_blocker', 'crowd_groan'],
  goal: ['horn_goal', 'crowd_roar', 'crowd_groan'],
  hit: ['check', 'boards_body', 'glass_body', 'crowd_swell'],
  battle: ['boards_body', 'check', 'stick_handle'],
  deke: ['stick_handle'],
  pokeCheck: ['stick_receive'],
  takeaway: ['stick_receive'],
  giveaway: ['stick_handle'],
  blockedShot: ['check', 'stick_pass'],
  penalty: ['crowd_boo', 'crowd_swell'],
  whistle: ['whistle', 'organ'],
  periodEnd: ['horn_period'],
  gameEnd: ['horn_period'],
  fight: ['fight_scuffle', 'fight_punch', 'check', 'crowd_roar'],
  // the fall has its own hit; then the building goes quiet, and the sticks tap on the boards as he leaves
  injury: ['crowd_groan', 'stick_pass'],
  lineChange: ['boards_puck'],
  frame: ['skate_stride', 'skate_stop', 'skate_cross'],
  // a coach's decision at a stop point makes no sound on the ice
  tacticChange: [],
}

export type SfxBus = 'fx' | 'crowd'

export interface PlannedCue {
  /** Absolute playback seconds (playAbsT). */
  at: number
  key: SfxKey
  /** Linear gain before the mix (0..~1.2). */
  gain: number
  /** Normalised rink position (crowd one-offs sit at centre ice). */
  x: number
  y: number
  bus: SfxBus
  /** Seconds to duck the crowd bed under it (whistles, horns). */
  duck?: number
  /** How much it lifts the building's excitement (0..1, decays). */
  buzz?: number
  /** Which event made it (debug, the demo's notes). */
  src: GameEventType
}

export interface SfxPlan {
  cues: PlannedCue[]
  /** The puck's x along the rink (absT, x) — the 3D broadcast camera follows it, so does the listener. */
  puckT: Float32Array
  puckX: Float32Array
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

/** Deterministic 0..1 from a number (so a replayed game plans the same sounds). */
function hash01(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return s - Math.floor(s)
}

export interface PlanOptions {
  /** Player ids dressed for the home side (the partisan crowd). */
  homeIds: ReadonlySet<string>
}

export function planGameSfx(stream: GameStream, opts: PlanOptions): SfxPlan {
  const bases = periodBases(stream)
  const at = (ev: GameEvent): number => playAbsT(ev, bases)
  const cues: PlannedCue[] = []
  const home = (id: string | null | undefined): boolean => !!id && opts.homeIds.has(id)
  const push = (c: PlannedCue): void => { if (Number.isFinite(c.at)) cues.push(c) }
  const fx = (t: number, key: SfxKey, gain: number, x: number, y: number, src: GameEventType, extra: Partial<PlannedCue> = {}): void =>
    push({ at: t, key, gain, x, y, bus: 'fx', src, ...extra })
  const crowd = (t: number, key: SfxKey, gain: number, src: GameEventType, buzz = 0): void =>
    push({ at: t, key, gain, x: 0, y: 0.6, bus: 'crowd', src, buzz })

  let lastShot: { t: number; danger: number; x: number; y: number; home: boolean } | null = null
  let stopIx = 0
  let lastOrgan = -1e9
  const puckT: number[] = []
  const puckX: number[] = []
  const skates = new SkateTracker()

  for (const ev of stream) {
    const t = at(ev)
    switch (ev.type) {
      case 'frame': {
        puckT.push(t)
        puckX.push(ev.puck.x)
        skates.frame(ev, t, push)
        break
      }
      case 'faceoff': {
        const drop = ev.setPlayT !== undefined ? Math.max(ev.setPlayT, t - 0.05) : t
        fx(Math.min(drop, t), 'puck_drop', 0.75, ev.pos.x, ev.pos.y, 'faceoff')
        fx(Math.min(drop, t) + 0.09, 'stick_handle', 0.8, ev.pos.x, ev.pos.y, 'faceoff')
        fx(Math.min(drop, t) + 0.17, 'stick_handle', 0.6, ev.pos.x, ev.pos.y, 'faceoff')
        break
      }
      case 'carry':
        if (hash01(t) < 0.45) fx(t, 'stick_handle', 0.45 + 0.2 * hash01(t + 1), ev.from.x, ev.from.y, 'carry')
        break
      case 'deke':
        for (let k = 0; k < 3; k++) fx(t + k * 0.13, 'stick_handle', 0.55 + 0.1 * k, ev.pos.x, ev.pos.y, 'deke')
        break
      case 'pass': {
        const soft = ev.kind === 'drop' || ev.kind === 'saucer'
        fx(t, 'stick_pass', soft ? 0.55 : ev.kind === 'stretch' || ev.kind === 'rim' ? 1.0 : 0.8, ev.a.x, ev.a.y, 'pass')
        const dx = (ev.b.x - ev.a.x) * 100
        const dy = (ev.b.y - ev.a.y) * 42.5
        const ft = Math.hypot(dx, dy)
        const mph = ev.speedMph ?? 45
        const travel = clamp(ft / (mph * 1.4667), 0.08, 1.6)
        if (ev.kind === 'rim') fx(t + travel * 0.5, 'boards_puck', 0.75, (ev.a.x + ev.b.x) / 2, Math.sign(ev.b.y || 1) * 0.98, 'pass')
        if (ev.completed) fx(t + travel, 'stick_receive', ev.kind === 'oneTimerFeed' ? 0.4 : 0.6, ev.b.x, ev.b.y, 'pass')
        break
      }
      case 'shot': {
        const slap = ev.shotType === 'slap' || ev.shotType === 'oneTimer' || (ev.speedMph ?? 0) >= 88
        fx(t, slap ? 'shot_slap' : 'shot_wrist', 0.75 + 0.35 * clamp(ev.danger, 0, 1), ev.from.x, ev.from.y, 'shot', { buzz: 0.1 + 0.35 * ev.danger })
        const isHome = home(ev.shooter)
        lastShot = { t, danger: ev.danger, x: ev.target.x, y: ev.target.y, home: isHome }
        // the building rises on a big home chance (an away chance gets a nervous hush - no swell)
        if (isHome && ev.danger >= 0.45) crowd(t + 0.1, 'crowd_swell', 0.45 + 0.6 * ev.danger, 'shot', 0.3)
        break
      }
      case 'missedShot': {
        const slap = ev.shotType === 'slap' || ev.shotType === 'oneTimer'
        fx(t, slap ? 'shot_slap' : 'shot_wrist', 0.8, ev.from.x, ev.from.y, 'missedShot', { buzz: 0.1 })
        const gx = Math.sign(ev.target.x || ev.from.x || 1) * 0.94
        const flight = clamp(Math.abs(gx - ev.from.x) * 100 / 110, 0.08, 0.6)
        if (ev.result === 'post') {
          fx(t + flight, 'post', 1.1, gx, ev.target.y, 'missedShot', { buzz: 0.35 })
          if (home(ev.shooter)) crowd(t + flight + 0.25, 'crowd_groan', 0.85, 'missedShot', 0.15)
        } else if (ev.result === 'high') {
          fx(t + flight + 0.05, 'glass_puck', 0.8, Math.sign(gx) * 1, ev.target.y, 'missedShot')
        } else {
          fx(t + flight + 0.1, 'boards_puck', 0.85, Math.sign(gx) * 1, ev.target.y, 'missedShot')
        }
        break
      }
      case 'save': {
        // after the shot's flight; a catch (no rebound) is the glove, a kick-out the pads or blocker
        const after = lastShot && t - lastShot.t < 1.5 ? Math.max(t, lastShot.t + 0.12) : t
        const r = hash01(after)
        const key: SfxKey = !ev.rebound ? (r < 0.75 ? 'save_glove' : 'save_pad') : r < 0.6 ? 'save_pad' : 'save_blocker'
        fx(after, key, 0.9, ev.pos.x, ev.pos.y, 'save', { buzz: 0.12 })
        if (lastShot?.home && lastShot.danger >= 0.55 && t - lastShot.t < 1.5) crowd(after + 0.2, 'crowd_groan', 0.5 + 0.5 * lastShot.danger, 'save', 0.1)
        break
      }
      case 'goal': {
        if (home(ev.scorer)) {
          fx(t + 0.35, 'horn_goal', 1.0, 0, 0.9, 'goal', { duck: 4.5 })
          crowd(t + 0.3, 'crowd_roar', 1.0, 'goal', 1)
          crowd(t + 3.4, 'crowd_roar', 0.7, 'goal', 0.6)
        } else {
          crowd(t + 0.15, 'crowd_groan', 1.0, 'goal', 0.05)
        }
        break
      }
      case 'hit': {
        const f = clamp(ev.force ?? 0.5, 0, 1)
        const atBoards = ev.kind === 'boards' || ev.pinned || Math.abs(ev.pos.y) > 0.85 || Math.abs(ev.pos.x) > 0.92
        // the glass takes the big ones along the side boards (the stanchion rattle)
        const key: SfxKey = atBoards ? (f > 0.7 && hash01(t) < 0.6 ? 'glass_body' : 'boards_body') : 'check'
        fx(t, key, 0.55 + 0.6 * f, ev.pos.x, ev.pos.y, 'hit', { buzz: 0.1 + 0.4 * f })
        if (f >= 0.7) crowd(t + 0.15, 'crowd_swell', 0.4 + 0.6 * f, 'hit', 0.25)
        break
      }
      case 'battle':
        if (ev.kind === 'boards') fx(t, 'boards_body', 0.45, ev.pos.x, ev.pos.y, 'battle')
        else if (ev.kind === 'netFront') fx(t, 'check', 0.4, ev.pos.x, ev.pos.y, 'battle')
        fx(t + 0.2, 'stick_handle', 0.5, ev.pos.x, ev.pos.y, 'battle')
        break
      case 'pokeCheck':
        fx(t, 'stick_receive', ev.success ? 0.7 : 0.45, ev.pos.x, ev.pos.y, 'pokeCheck')
        break
      case 'takeaway':
        fx(t, 'stick_receive', 0.6, ev.pos.x, ev.pos.y, 'takeaway')
        break
      case 'giveaway':
        fx(t, 'stick_handle', 0.5, ev.pos.x, ev.pos.y, 'giveaway')
        break
      case 'blockedShot':
        fx(t, 'stick_pass', 0.7, ev.pos.x, ev.pos.y, 'blockedShot')
        fx(t + 0.03, 'check', 0.65, ev.pos.x, ev.pos.y, 'blockedShot', { buzz: 0.1 })
        break
      case 'penalty':
        // the home crowd boos a call against its own; a call on the visitors gets a cheer
        if (home(ev.player)) crowd(t + 0.3, 'crowd_boo', 0.9, 'penalty', 0.2)
        else crowd(t + 0.3, 'crowd_swell', 0.6, 'penalty', 0.15)
        break
      case 'whistle': {
        const p = ev.pos ?? { x: 0, y: 0 }
        fx(t, 'whistle', ev.reason === 'penalty' ? 1.0 : 0.85, p.x, p.y, 'whistle', { duck: 0.7 })
        // the organist plays into some of the stops (never under a goal or a penalty call)
        stopIx++
        if (ev.reason !== 'goal' && ev.reason !== 'penalty' && ev.detail !== 'injury' && t - lastOrgan > 45 && hash01(stopIx * 7.3) < 0.4) {
          crowd(t + 1.4, 'organ', 0.8, 'whistle', 0.12)
          lastOrgan = t
        }
        break
      }
      case 'periodEnd':
      case 'gameEnd':
        fx(t, 'horn_period', 1.0, 0, 0.9, ev.type, { duck: 3 })
        break
      case 'fight': {
        const fx0 = ev.pos.x
        const fy = ev.pos.y
        fx(t, 'fight_scuffle', 0.8, fx0, fy, 'fight')
        crowd(t + 0.4, 'crowd_roar', 0.9, 'fight', 0.8)
        for (const b of ev.beats) {
          if (b.kind === 'punch') fx(t + b.at, 'fight_punch', b.landed ? (b.heavy ? 1.0 : 0.75) : 0.35, fx0, fy, 'fight')
          else if (b.kind === 'grab' || b.kind === 'clinch') fx(t + b.at, 'fight_scuffle', 0.6, fx0, fy, 'fight')
          else if (b.kind === 'down') fx(t + b.at, 'check', 0.9, fx0, fy, 'fight', { buzz: 0.3 })
        }
        break
      }
      case 'injury': {
        crowd(t + 0.6, 'crowd_groan', 0.5, 'injury', 0)
        if (ev.goS !== undefined && ev.offS !== undefined) {
          // both benches, sticks on the boards: a few seconds as he gets going
          for (let i = 0; i < 12; i++) fx(t + ev.goS + 0.4 + i * 0.26 + hash01(i * 3.1) * 0.08, 'stick_pass', 0.3, i % 2 ? -0.15 : 0.15, 1, 'injury')
        }
        break
      }
      case 'lineChange':
        // the bench door: only on the fly (at a whistle the change is silent under the PA)
        if (ev.onTheFly) fx(t, 'boards_puck', 0.35, home(ev.onIce[0]) ? -0.15 : 0.15, -1, 'lineChange')
        break
      case 'tacticChange':
        break
    }
  }
  cues.sort((a, b) => a.at - b.at)
  return { cues, puckT: Float32Array.from(puckT), puckX: Float32Array.from(puckX) }
}

// ── Skates from the positional frames ───────────────────────────────────────────────────────

interface SkaterState { x: number; y: number; t: number; v: number; v2: number; v3: number; head: number; nextStride: number; cool: number }

/** Per-skater speed/heading from consecutive frames → stops, crossovers, strides. */
/** At most this many skate cues in any clock second (a rink full of strides is a wash, not a mix). */
const SKATE_PER_S = 7
/** ... and this many over any five (under 4 a second on average, with room for a burst). */
const SKATE_PER_5S = 18

export class SkateTracker {
  private s = new Map<string, SkaterState>()
  /** Skate cues per clock second, by each cue's own time. */
  private perSecond = new Map<number, number>()

  private room(at: number): boolean {
    const k = Math.floor(at)
    if ((this.perSecond.get(k) ?? 0) >= SKATE_PER_S) return false
    // ... and no more than SKATE_PER_5S over the five seconds to here: a long sustained rush (the puck carried
    // on the forehand, more men at speed near it) kept every second near its cap and the bed turned to hiss
    let n = 0
    for (let i = 0; i < 5; i++) n += this.perSecond.get(k - i) ?? 0
    return n < SKATE_PER_5S
  }
  private take(at: number): void {
    const k = Math.floor(at)
    this.perSecond.set(k, (this.perSecond.get(k) ?? 0) + 1)
    if (this.perSecond.size > 8) this.perSecond.delete(this.perSecond.keys().next().value!)
  }

  frame(fr: FrameEvent, t: number, push: (c: PlannedCue) => void): void {
    const px = fr.puck.x * 100
    const py = fr.puck.y * 42.5
    for (const sk of [...fr.home, ...fr.away]) {
      const x = sk.pos.x * 100
      const y = sk.pos.y * 42.5
      const prev = this.s.get(sk.player)
      if (!prev || t - prev.t > 0.6 || t <= prev.t) {
        this.s.set(sk.player, { x, y, t, v: 0, v2: 0, v3: 0, head: 0, nextStride: t + hash01(x + y) * 0.4, cool: t })
        continue
      }
      const dt = t - prev.t
      const v = Math.hypot(x - prev.x, y - prev.y) / dt
      const head = v > 3 ? Math.atan2(y - prev.y, x - prev.x) : prev.head
      let turn = Math.abs(head - prev.head)
      if (turn > Math.PI) turn = 2 * Math.PI - turn
      const nearPuck = Math.hypot(x - px, y - py) < 40
      const nx = sk.pos.x
      const ny = sk.pos.y
      // frames come every ~0.25 s, so a stop shows as the speed shed over the last three of them
      const was = Math.max(prev.v, prev.v2, prev.v3)
      // the motion happened somewhere in the last frame gap: place the cue inside it, so the
      // skates never tick on the frames' 0.25 s grid
      const inGap = (salt: number): number => t - dt * 0.8 * hash01(t * 7.1 + x * 0.37 + salt)
      const atStop = inGap(1)
      const atCross = inGap(2)
      if (this.room(atStop) && t >= prev.cool && was > 16 && v < 0.6 * was && v < 9) {
        this.take(atStop)
        push({ at: atStop, key: 'skate_stop', gain: 0.55 + 0.45 * clamp((was - 16) / 10, 0, 1), x: nx, y: ny, bus: 'fx', src: 'frame' })
        prev.cool = t + 1.2
      } else if (this.room(atCross) && nearPuck && t >= prev.cool && v > 13 && prev.v > 13 && turn / dt > 0.95) {
        this.take(atCross)
        push({ at: atCross, key: 'skate_cross', gain: 0.4 + 0.3 * clamp((v - 14) / 10, 0, 1), x: nx, y: ny, bus: 'fx', src: 'frame' })
        prev.cool = t + 0.7
      } else if (nearPuck && v > 12) {
        // strides at their own cadence (faster skater, quicker strides), placed between frames;
        // the floor is 0.42 so a cruising stride still clears the crowd bed (reel review 2026-11-04)
        const period = clamp(8.5 / v, 0.3, 0.65)
        if (prev.nextStride < prev.t) prev.nextStride = prev.t + period * hash01(t + x)
        while (prev.nextStride <= t) {
          if (this.room(prev.nextStride)) {
            this.take(prev.nextStride)
            push({ at: prev.nextStride, key: 'skate_stride', gain: 0.42 + 0.28 * clamp((v - 12) / 14, 0, 1), x: nx, y: ny, bus: 'fx', src: 'frame' })
          }
          prev.nextStride += period * (0.85 + 0.3 * hash01(prev.nextStride * 3 + x))
        }
      }
      prev.x = x; prev.y = y; prev.t = t; prev.v3 = prev.v2; prev.v2 = prev.v; prev.v = v; prev.head = head
    }
  }
}

// ── The mix's pure pieces ───────────────────────────────────────────────────────────────────

/** Variant picker: random, never the same variant twice in a row for a sound. */
export class VariantPicker {
  private last = new Map<string, number>()
  constructor(private rand: () => number = Math.random) {}
  pick(key: string, n: number): number {
    if (n <= 1) return 0
    const prev = this.last.get(key)
    let i = Math.floor(this.rand() * (prev === undefined ? n : n - 1))
    if (prev !== undefined && i >= prev) i++
    this.last.set(key, i)
    return i
  }
}

/** Pitch (playbackRate) and gain jitter per hit, so a repeated variant still never sounds stamped. */
export function jitter(key: SfxKey, rand: () => number = Math.random): { rate: number; gainDb: number } {
  const wide = key.startsWith('skate') || key.startsWith('stick') || key === 'puck_drop'
  const fixed = key === 'horn_goal' || key === 'horn_period' || key === 'organ' || key.startsWith('bed') || key.startsWith('crowd')
  const span = fixed ? 0.01 : wide ? 0.07 : 0.045
  return { rate: 1 + (rand() * 2 - 1) * span, gainDb: (rand() * 2 - 1) * (fixed ? 0.5 : 1.5) }
}

/**
 * Where a sound sits for the viewer: pan from its x relative to the listener (the broadcast
 * camera follows the puck; the 2D view sits at centre), level and brightness from distance,
 * and the far boards a little quieter than the near ones (the camera side is y = -1).
 */
export function spatial(x: number, y: number, listenerX: number): { pan: number; gain: number; lowpassHz: number } {
  const dx = x - listenerX
  const d = Math.hypot(dx, (y + 1) * 0.35)
  return {
    pan: clamp(dx * 0.75, -0.85, 0.85),
    gain: clamp(1 / (1 + 0.55 * Math.abs(dx)) * (1 - 0.18 * clamp((y + 1) / 2, 0, 1)), 0.25, 1),
    lowpassHz: clamp(18000 - 8000 * clamp(d / 1.6, 0, 1), 6000, 18000),
  }
}

/** The broadcast listener: the puck's x, eased the way the camera eases (≈0.8 s lag). */
export function listenerAt(plan: Pick<SfxPlan, 'puckT' | 'puckX'>, t: number): number {
  const T = plan.puckT
  if (T.length === 0) return 0
  // average of the puck over the last 0.8 s (cheap, monotone, no state)
  let lo = 0
  let hi = T.length - 1
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1
    if (T[m]! <= t) lo = m
    else hi = m - 1
  }
  let s = 0
  let n = 0
  for (let i = lo; i >= 0 && T[i]! >= t - 0.8; i--) { s += plan.puckX[i]!; n++ }
  return n ? clamp(s / n, -1, 1) : plan.puckX[lo]!
}

/** "MM:SS" left in the period -> seconds. */
export function clockSeconds(clock: string): number {
  const m = /^(\d+):(\d{2})/.exec(clock)
  return m ? Number(m[1]) * 60 + Number(m[2]) : 1200
}

export interface CrowdState {
  /** Rivalry heat tonight at this moment (gameHeatAt), 0..1. */
  heat: number
  period: number
  /** Seconds left in the period. */
  remaining: number
  /** Home minus away. */
  scoreDiff: number
  /** Recent excitement from the plan's cues (CrowdBuzz), 0..1. */
  buzz: number
}

/**
 * How loud and up for it the building is, 0 (a quiet Tuesday) .. 1 (bedlam): heat, a close
 * score late, overtime, and what just happened on the ice.
 */
export function crowdIntensity(s: CrowdState): number {
  const close = Math.abs(s.scoreDiff) <= 1 ? 1 : Math.abs(s.scoreDiff) === 2 ? 0.4 : 0
  const late = s.period >= 4 ? 1 : s.period === 3 ? clamp(1 - s.remaining / 420, 0, 1) : 0
  const blowout = Math.abs(s.scoreDiff) >= 4 ? 0.12 : 0
  const homeUp = s.scoreDiff > 0 ? 0.05 : 0
  return clamp(0.22 + 0.25 * clamp(s.heat, 0, 1) + 0.18 * late * close + 0.08 * close + homeUp - blowout + 0.45 * clamp(s.buzz, 0, 1), 0, 1)
}

/** Excitement that jumps on a cue's buzz and settles back (time constant `tau` s). */
export class CrowdBuzz {
  private v = 0
  private t = 0
  constructor(private tau = 5) {}
  at(t: number): number {
    if (t > this.t) { this.v *= Math.exp(-(t - this.t) / this.tau); this.t = t }
    return this.v
  }
  bump(t: number, amount: number): void {
    this.v = Math.min(1, this.at(t) + amount)
  }
  reset(t: number): void { this.v = 0; this.t = t }
}

/** Bed levels (linear gains) for an intensity: calm walla fades out as the hot bed comes up. */
export function bedMix(intensity: number): Record<'bed_room' | 'bed_calm' | 'bed_murmur' | 'bed_hot', number> {
  const i = clamp(intensity, 0, 1)
  return {
    bed_room: 0.5,
    bed_calm: 0.75 * (1 - i) + 0.15,
    bed_murmur: 0.45,
    bed_hot: 0.1 + 0.9 * i * i,
  }
}
