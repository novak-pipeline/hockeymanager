/**
 * Fights in 3D: the agent engine's `fight` event (src/engine/agent/fight.ts)
 * carries the whole sequence as beats, and the frames already put both men
 * at the spot (circling, then locked together, the others backed off to a
 * ring). This module turns the beats into clips on the two fighters, places
 * the two linesmen and the dropped gloves and sticks (the close-up is a W3 S7
 * director cut the renderer asks for: camera/cuts.ts requestCut).
 * It reads only the stream; nothing here decides an outcome.
 *
 * With the two-body solver on (fightPose.ts, the default) the stager plays only
 * what the solver does not pose: the gloves coming off, the guard on the way in,
 * the fall, and the arms at rest once they are parted. The solo clips below are
 * the fallback (`solver` off).
 *
 * Clips (scripts/blender/clips.py, upper body over the skating legs):
 *   fight_drop → fight_stance (circling) → fight_grab (locked on) with
 *   fight_punch_R / fight_punch_L timed so the fist lands on the punch beat and
 *   fight_hit_react on the man hit; fight_clinch between flurries and when both
 *   are spent; hit_fall (→ getup) on the man who goes down; the linesmen play
 *   official_separate.
 */
import type { FightBeat, GameStream } from '@domain'
import { playAbsT } from '@domain'
import { normXtoWorld, normYtoWorld } from './math'
import { CLIPS } from './animCatalog'

export type FightSide = 'home' | 'away'

export interface StagedFight {
  /** Playback time the gloves dropped. */
  absT: number
  home: string
  away: string
  /** The meeting spot (world ft). */
  x: number
  z: number
  beats: FightBeat[]
  separateAt: number
  boxAt: number
  durationS: number
  down: FightSide | null
  /** Where each man stood when he dropped his gloves (world ft): the gloves and stick land there. */
  dropAt: { home: { x: number; z: number }; away: { x: number; z: number } }
  /** Playback time of the faceoff that ends the stoppage (the gear is picked up by then). */
  clearAt: number
}

/** After the escort beat the walk to the box runs this long (the linesmen go with them). */
export const ESCORT_WALK_S = 5

export function extractFights(stream: GameStream): StagedFight[] {
  const out: StagedFight[] = []
  for (let i = 0; i < stream.length; i++) {
    const e = stream[i]!
    if (e.type !== 'fight') continue
    const absT = playAbsT(e)
    const home = e.home as string
    const away = e.away as string
    let dropAt: StagedFight['dropAt'] = { home: { x: normXtoWorld(e.pos.x), z: normYtoWorld(e.pos.y) }, away: { x: normXtoWorld(e.pos.x), z: normYtoWorld(e.pos.y) } }
    let clearAt = absT + e.durationS + 4
    let found = false
    for (let j = i + 1; j < stream.length; j++) {
      const f = stream[j]!
      if (f.type === 'frame' && !found && playAbsT(f) >= absT - 1e-6) {
        const h = f.home.find((s) => s.player === home)
        const a = f.away.find((s) => s.player === away)
        if (h && a) {
          found = true
          dropAt = { home: { x: normXtoWorld(h.pos.x), z: normYtoWorld(h.pos.y) }, away: { x: normXtoWorld(a.pos.x), z: normYtoWorld(a.pos.y) } }
        }
      }
      if (f.type === 'faceoff') {
        clearAt = playAbsT(f)
        break
      }
    }
    out.push({
      absT, home, away, x: normXtoWorld(e.pos.x), z: normYtoWorld(e.pos.y), beats: e.beats,
      separateAt: e.separateAt, boxAt: e.boxAt, durationS: e.durationS,
      down: e.down === null ? null : e.down === e.home ? 'home' : 'away', dropAt, clearAt,
    })
  }
  return out
}

/** The fight on at playback time `t` (from the drop to the end of the walk to the box). */
export function fightAt(fights: readonly StagedFight[], t: number): StagedFight | null {
  for (const f of fights) if (t >= f.absT - 0.05 && t <= f.absT + f.boxAt + ESCORT_WALK_S) return f
  return null
}

export type FightLoop = 'fight_stance' | 'fight_grab' | 'fight_clinch'
export const FIGHT_LOOPS: readonly FightLoop[] = ['fight_stance', 'fight_grab', 'fight_clinch']
/** The one-shots the two-body solver replaces: it throws the punches and takes them itself. */
export const SOLVED_SHOTS: ReadonlySet<string> = new Set(['fight_punch_R', 'fight_punch_L', 'fight_hit_react'])
/** Once the linesmen have them apart a fighter skates off with his arms at rest (his stick lies on the ice). */
export const FIGHT_REST = 'official_arms'
/** How long before the end of the walk to the box the rest loop is let go (his rig may be handed on after it). */
const REST_END_S = 3.2

/** Is a fighter being led off at `tau` (arms at rest)? */
export function restingAt(f: StagedFight, tau: number): boolean {
  return tau >= f.separateAt && tau < f.boxAt + ESCORT_WALK_S - REST_END_S
}

/**
 * A spot moved out of `clear` ft of every point (the body of a man lying on the
 * ice), straight away from each: nobody stands on a man who is down.
 */
export function clearOf(spot: { x: number; z: number }, pts: ReadonlyArray<{ x: number; z: number }>, clear: number, awayX = 1, awayZ = 0): { x: number; z: number } {
  let x = spot.x
  let z = spot.z
  for (let it = 0; it < 4; it++) {
    let moved = false
    for (const p of pts) {
      const ex = x - p.x
      const ez = z - p.z
      const d = Math.hypot(ex, ez)
      if (d >= clear) continue
      // (dead on top of a point: the way the caller says is away)
      const al = Math.hypot(awayX, awayZ) || 1
      const nx = d > 1e-3 ? ex / d : awayX / al
      const nz = d > 1e-3 ? ez / d : awayZ / al
      x += nx * (clear - d)
      z += nz * (clear - d)
      moved = true
    }
    if (!moved) break
  }
  return { x, z }
}

/** The loop a fighter holds `tau` s after the drop between one-shots (null: none, or he is down). */
export function loopAt(f: StagedFight, tau: number, side: FightSide): FightLoop | null {
  if (tau < 0 || tau >= f.separateAt) return null
  const down = f.beats.find((b) => b.kind === 'down')
  if (down && tau >= down.at && down.by === side) return null
  let loop: FightLoop | null = null
  for (const b of f.beats) {
    if (b.at > tau) break
    if (b.kind === 'square') loop = 'fight_stance'
    else if (b.kind === 'grab' || b.kind === 'punch') loop = 'fight_grab'
    else if (b.kind === 'clinch' || b.kind === 'tired') loop = 'fight_clinch'
    else if (b.kind === 'down') loop = 'fight_stance' // the man still up stands over him
  }
  return loop
}

export interface FightShot {
  /** Seconds after the drop the clip starts. */
  tau: number
  side: FightSide
  clip: string
  weight?: number
}

/**
 * The one-shot clips, timed: a punch starts its contact time before the beat
 * so the fist lands ON it; the man hit snaps back at the beat (a landed punch
 * only, harder on a heavy one); the man who goes down falls at his beat.
 */
export function fightShots(f: StagedFight, contactOf: (clip: string) => number = (c) => CLIPS[c]?.contact ?? 0): FightShot[] {
  const out: FightShot[] = [
    { tau: 0, side: 'home', clip: 'fight_drop' },
    { tau: 0, side: 'away', clip: 'fight_drop' },
  ]
  const other = (s: FightSide): FightSide => (s === 'home' ? 'away' : 'home')
  for (const b of f.beats) {
    if (b.kind === 'punch' && b.by) {
      const clip = b.hand === 'L' ? 'fight_punch_L' : 'fight_punch_R'
      out.push({ tau: Math.max(0, b.at - contactOf(clip)), side: b.by, clip })
      if (b.landed) out.push({ tau: b.at, side: other(b.by), clip: 'fight_hit_react', weight: b.heavy ? 1 : 0.65 })
    } else if (b.kind === 'down' && b.by) {
      out.push({ tau: b.at, side: b.by, clip: 'hit_fall' })
    }
  }
  return out.sort((a, b) => a.tau - b.tau)
}

/** A world point and facing (radians, atan2(dx, dz) like every pose) for each linesman. */
export interface OfficialSpot {
  x: number
  z: number
  face: number
  /** Arms out between the two men (official_separate). */
  separating: boolean
}

/** Keeps a spot this far off the boards (ft). */
const OFF_BOARDS = 2.5
const onIce = (x: number, z: number): { x: number; z: number } => {
  const lx = 100 - OFF_BOARDS, lz = 42.5 - OFF_BOARDS, r = 28 - OFF_BOARDS
  const px = Math.max(-lx, Math.min(lx, x)), pz = Math.max(-lz, Math.min(lz, z))
  const ex = Math.abs(px) - (lx - r), ez = Math.abs(pz) - (lz - r), d = Math.hypot(ex, ez)
  if (ex <= 0 || ez <= 0 || d <= r) return { x: px, z: pz }
  return { x: Math.sign(px) * (lx - r + (ex * r) / d), z: Math.sign(pz) * (lz - r + (ez * r) / d) }
}

/** A spot round the pair as the lens sees it: `side` ft to one side of them, `back` ft behind them. `to` = from them to the lens (unit). */
export function beyondThem(mx: number, mz: number, to: { x: number; z: number }, side: number, back: number): { x: number; z: number } {
  return onIce(mx - to.z * side - to.x * back, mz + to.x * side - to.z * back)
}

/** The way to a lens on the main camera's side of the ice (-z), square to the pair: where the close picture stands when nothing else says. */
const nearSide = (h: { x: number; z: number }, a: { x: number; z: number }): { x: number; z: number } => {
  const l = Math.hypot(h.x - a.x, h.z - a.z) || 1, x = -(h.z - a.z) / l, z = (h.x - a.x) / l
  return z > 0 || (z === 0 && x > 0) ? { x: -x, z: -z } : { x, z }
}

/**
 * Where the two linesmen stand during the fight: one off each man's shoulder and a little beyond them as the lens sees it (`to`, from the
 * pair to the lens), so neither is ever between the lens and the two (they stood on a side fixed at the drop, and when the pair came round
 * one had his back in a third of the picture). They step in at the `linesmen` beat, have a man each at `separate`, and take him to the box.
 * `h` / `a` are the fighters' drawn positions this frame.
 */
export function linesmenSpots(f: StagedFight, tau: number, h: { x: number; z: number }, a: { x: number; z: number }, to = nearSide(h, a)): [OfficialSpot, OfficialSpot] | null {
  if (tau < 0 || tau > f.boxAt + ESCORT_WALK_S) return null
  const mx = (h.x + a.x) / 2
  const mz = (h.z + a.z) / 2
  const grab = f.beats.find((b) => b.kind === 'grab')?.at ?? 2
  const inAt = f.beats.find((b) => b.kind === 'linesmen')?.at ?? f.separateAt - 0.8
  const face = (x: number, z: number, tx: number, tz: number): number => Math.atan2(tx - x, tz - z)
  // the home man's side of the picture (they keep to it: the lens goes round with the pair)
  const s = -to.z * (h.x - a.x) + to.x * (h.z - a.z) >= 0 ? 1 : -1
  const wait = (who: 1 | -1, side: number, back: number): OfficialSpot => {
    const p = beyondThem(mx, mz, to, s * who * side, back)
    return { ...p, face: face(p.x, p.z, mx, mz), separating: false }
  }
  // each linesman with his man, at the shoulder that is away from the lens and toward the other
  const l = Math.hypot(h.x - a.x, h.z - a.z) || 1
  const ax = (h.x - a.x) / l
  const az = (h.z - a.z) / l
  const on = (m: { x: number; z: number }, who: 1 | -1): OfficialSpot => {
    const p = onIce(m.x - ax * who * 1.1 - to.x * 1.3, m.z - az * who * 1.1 - to.z * 1.3)
    return { ...p, face: face(p.x, p.z, m.x, m.z), separating: tau >= inAt && tau < f.boxAt }
  }
  if (tau < grab) return [wait(1, 11, 8), wait(-1, 11, 8)]
  if (tau < inAt) return [wait(1, 6.2, 3.4), wait(-1, 6.2, 3.4)]
  if (tau >= f.separateAt) return [on(h, 1), on(a, -1)]
  const k = Math.min(1, (tau - inAt) / Math.max(0.1, f.separateAt - inAt))
  const step = (m: { x: number; z: number }, who: 1 | -1): OfficialSpot => {
    const p = wait(who, 6.2, 3.4), q = on(m, who), x = p.x + (q.x - p.x) * k, z = p.z + (q.z - p.z) * k
    return { x, z, face: face(x, z, mx, mz), separating: true }
  }
  return [step(h, 1), step(a, -1)]
}

/** Gear on the ice: two gloves and the stick for each man, from the drop until the faceoff. */
export interface FightProp {
  kind: 'glove' | 'stick'
  side: FightSide
  /** Which glove it is. */
  hand?: 'L' | 'R'
  x: number
  z: number
  /** Yaw (radians). */
  yaw: number
  from: number
  until: number
  /** How far to the side it is thrown (ft). */
  off?: { x: number; z: number }
  /** A glove's or the stick's way down from his hand: where it leaves it, how high, and how fast it goes up first (ft, ft/s). */
  drop?: { x: number; y: number; z: number; up: number }
}

/** How high a man's hands are when his gloves come off, when nobody saw it (ft). */
const GLOVE_FROM = 3, FALL = 32.2
/** His stick goes this long after the drop, the gloves a little later (s). */
export const STICK_OFF_S = 0.1
/** How long a glove carries on the way he was going (s). */
const CARRY = 0.4

/** This share of its way over the ice it flies; the rest it slides, slower and slower. */
const FLIES = 0.7

/** Where a glove is `s` seconds after it left his hand, and how far it still has to turn (1 as it leaves, 0 when it lies). */
export function gloveFall(p: FightProp, s: number): { x: number; y: number; z: number; turn: number } {
  const d = p.drop
  if (!d) return { x: p.x, y: 0, z: p.z, turn: 0 }
  const land = (d.up + Math.sqrt(d.up * d.up + 2 * FALL * d.y)) / FALL, t = Math.min(land, Math.max(0, s)), k = t / land
  // (it slides off as fast as it came down: no jerk where it lands)
  const slid = Math.min(1, Math.max(0, s - land) / ((2 * land * (1 - FLIES)) / FLIES)), w = FLIES * k + (1 - FLIES) * (1 - (1 - slid) ** 2)
  return { x: d.x + (p.x - d.x) * w, y: k === 1 ? 0 : d.y + d.up * t - (FALL / 2) * t * t, z: d.z + (p.z - d.z) * w, turn: 1 - k }
}

/**
 * A glove (or the stick) leaves the hand as it is drawn, and goes on the way he was going. The sim stops a man dead where he drops them; the
 * drawn man glides on for some feet, and gloves that fell at the sim's spot fell out of the air beside him.
 */
export function dropGlove(p: FightProp, hand: { x: number; y: number; z: number }, vx: number, vz: number): void {
  if (!p.drop) return
  const off = p.off ?? { x: 0, z: 0 }
  Object.assign(p.drop, { x: hand.x, y: hand.y, z: hand.z })
  p.x = hand.x + vx * CARRY + off.x
  p.z = hand.z + vz * CARRY + off.z
}

export function fightProps(f: StagedFight): FightProp[] {
  const out: FightProp[] = []
  for (const side of ['home', 'away'] as const) {
    const p = f.dropAt[side]
    const seed = (side === 'home' ? 1 : -1) * (1 + (Math.abs(Math.round(f.absT * 10)) % 7) / 10)
    // (fightPose.ts GLOVES_OFF_S: his fists are bare from the same moment)
    const from = f.absT + 0.4
    const glove = (hand: 'L' | 'R', dx: number, dz: number, yaw: number, up: number): void => {
      out.push({ kind: 'glove', side, hand, x: p.x + dx, z: p.z + dz, yaw, from, until: f.clearAt, off: { x: dx * 0.6, z: dz * 0.6 }, drop: { x: p.x + dx * 0.4, y: GLOVE_FROM, z: p.z + dz * 0.4, up } })
    }
    glove('L', 0.9 * seed, 0.6, 0.4 * seed, 0)
    glove('R', -0.7, -0.9 * seed, -0.9 * seed, 2)
    const x = p.x + 1.4 * seed, z = p.z - 1.2
    out.push({ kind: 'stick', side, x, z, yaw: 1.1 * seed, from: f.absT + STICK_OFF_S, until: f.clearAt, off: { x: 0.7 * seed, z: -0.6 }, drop: { x, y: GLOVE_FROM, z, up: 0 } })
  }
  return out
}

/** The minimal actor the stager drives (choreo.ts ChoreoActor fits). */
export interface FightActor {
  layer: {
    play(name: string, opts?: { at?: number; weight?: number }): boolean
    stop(name?: string): void
    readonly playing: string[]
  } | null
}

/**
 * Plays the fight clips as the game clock passes their times (like the
 * Choreographer) and keeps each fighter in the right loop between one-shots.
 */
export class FightStager {
  private fights: StagedFight[] = []
  private shots: Array<{ f: StagedFight; s: FightShot; at: number }> = []
  private busy = new Map<string, number>()
  /** The two-body solver poses the pair (fightPose.ts): no punch, reaction, grab or clinch clips, and no punch blows. */
  solver = false
  /** Fighters whose arms were put at rest for the walk off, by actor (his rig may be another player's by the end). */
  private resting = new Map<FightActor, string>()
  /** A punch landed / a man went down, at its moment (the renderer hands it to the hit physics). */
  onBlow: ((b: { kind: 'punch' | 'down'; on: string; by: string; heavy: boolean; takedown?: boolean }) => void) | null = null

  constructor(
    private readonly find: (id: string) => FightActor | null,
    private readonly durationOf: (clip: string) => number,
  ) {}

  setFights(fights: StagedFight[]): void {
    this.fights = fights
    this.shots = fights.flatMap((f) => fightShots(f).map((s) => ({ f, s, at: f.absT + s.tau })))
    this.shots.sort((a, b) => a.at - b.at)
    this.busy.clear()
  }

  reset(): void {
    this.busy.clear()
    this.resting.clear()
  }

  get list(): readonly StagedFight[] {
    return this.fights
  }

  /** Advance from `prev` to `now` (playback s). */
  tick(prev: number, now: number): void {
    for (const x of this.shots) {
      if (x.at <= prev) continue
      if (x.at > now) break
      if (this.solver && SOLVED_SHOTS.has(x.s.clip)) continue
      const id = x.s.side === 'home' ? x.f.home : x.f.away
      const a = this.find(id)
      if (!a?.layer) continue
      a.layer.play(x.s.clip, { at: Math.max(0, now - x.at), ...(x.s.weight !== undefined ? { weight: x.s.weight } : {}) })
      // a landed punch / the fall, as it happens: the physics takes the blow (fightPhysics.ts)
      if (this.onBlow && (x.s.clip === 'fight_hit_react' || x.s.clip === 'hit_fall')) {
        const by = x.s.side === 'home' ? x.f.away : x.f.home
        const down = x.s.clip === 'hit_fall'
        const takedown = down && x.f.beats.some((b) => b.kind === 'down' && b.how === 'takedown')
        this.onBlow({ kind: down ? 'down' : 'punch', on: id, by, heavy: (x.s.weight ?? 1) >= 1, ...(takedown ? { takedown } : {}) })
      }
      const meta = CLIPS[x.s.clip]
      this.busy.set(id, x.at + this.durationOf(x.s.clip) + (meta?.hold ?? 0) - (meta?.fadeOut ?? 0.2))
    }
    const f = fightAt(this.fights, now)
    const tau = f ? now - f.absT : 0
    // the walk off is over (or the rig is no longer that fighter's): the arms are his own again
    for (const [actor, id] of this.resting) {
      if (f && (id === f.home || id === f.away) && this.find(id) === actor && restingAt(f, tau)) continue
      actor.layer?.stop(FIGHT_REST)
      this.resting.delete(actor)
    }
    if (!f) return
    for (const side of ['home', 'away'] as const) {
      const id = side === 'home' ? f.home : f.away
      const a = this.find(id)
      if (!a?.layer) continue
      const loop = loopAt(f, tau, side)
      // (the solver poses the grab, the punches and the tie-up: under it the guard is all the clips hold)
      const want = loop !== null && this.solver ? 'fight_stance' : loop
      const playing = a.layer.playing
      if (want === null) {
        for (const l of FIGHT_LOOPS) if (playing.includes(l)) a.layer.stop(l)
        // led off: arms at rest (not over the fall or the get-up of the man who went down)
        if (restingAt(f, tau) && !this.resting.has(a) && !playing.some((n) => n.startsWith('hit_') || n.startsWith('getup')) && a.layer.play(FIGHT_REST)) this.resting.set(a, id)
        continue
      }
      if (now < (this.busy.get(id) ?? -1)) continue
      if (!playing.includes(want)) a.layer.play(want)
    }
  }
}
