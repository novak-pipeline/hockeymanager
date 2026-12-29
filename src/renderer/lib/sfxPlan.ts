/**
 * The watched game's sound plan — pure, DOM-free, computed once per game.
 *
 * Every GameEvent type maps to the sounds it makes (EVENT_SFX, the contract a test holds), and
 * the positional frames drive the skates: a hard stop when a man sheds his speed, crossovers on
 * tight turns at speed, stride carves near the puck. The plan is a time-sorted cue list on the
 * same absolute clock the match viewer and EventCursor use; MatchSfx plays what the viewer
 * crosses in continuous playback (a seek, fast-forward or replay passes cues without firing).
 *
 * The crowd: a cue can carry `mood`s (what it does to the building: crowdModel.ts), and the plan
 * carries where the play is (`pressure`), so the bed under everything rises with a long shift in the
 * visitors' end and a real chance, and falls after it. The home crowd is partisan: the goal horn and
 * the roar are for HOME goals; an away goal gets a groan and the few who travelled; boos are for
 * calls against the home side.
 *
 * Positions are the stream's normalised rink coords (x along the length -1..1, y across -1..1).
 */
import type { FrameEvent, GameEvent, GameEventType, GameStream } from '@domain'
import { nominalGoal, playAbsT } from '@domain'
import { periodBases } from '../../render2d/timeline'
import type { MoodPush } from './crowdModel'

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
  'crowd_roar', 'crowd_cheer', 'crowd_swell', 'crowd_groan', 'crowd_boo', 'crowd_away', 'crowd_clap',
  'bed_calm', 'bed_murmur', 'bed_hot', 'bed_room', 'bed_chant', 'bed_roar', 'bed_boo',
  'phone_ring', 'phone_text', 'lights_out', 'drum_air', 'ball_pop', 'reveal', 'pack_tear', 'card_flip', 'hat_land',
] as const
export type SfxKey = (typeof SFX_KEYS)[number]

/** The beds loop under everything; the rest are one-shots the plan fires. */
export const BED_KEYS = ['bed_room', 'bed_calm', 'bed_murmur', 'bed_hot', 'bed_roar', 'bed_boo', 'bed_chant'] as const satisfies readonly SfxKey[]
/** Sounds no game event makes: the shows around a game (showSounds.ts), the phone, the lottery, the cards (momentSounds.ts). */
export const SCENE_KEYS: readonly SfxKey[] = ['phone_ring', 'phone_text', 'lights_out', 'drum_air', 'ball_pop', 'reveal', 'pack_tear', 'card_flip']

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
  save: ['save_pad', 'save_glove', 'save_blocker', 'crowd_groan', 'crowd_cheer'],
  goal: ['horn_goal', 'crowd_roar', 'crowd_groan', 'crowd_away', 'hat_land'],
  hit: ['check', 'boards_body', 'glass_body', 'crowd_cheer'],
  battle: ['boards_body', 'check', 'stick_handle'],
  deke: ['stick_handle'],
  pokeCheck: ['stick_receive'],
  takeaway: ['stick_receive'],
  giveaway: ['stick_handle'],
  blockedShot: ['check', 'stick_pass'],
  penalty: ['crowd_boo', 'crowd_cheer'],
  whistle: ['whistle', 'organ', 'crowd_clap'],
  periodEnd: ['horn_period', 'crowd_cheer', 'crowd_boo'],
  gameEnd: ['horn_period', 'crowd_roar', 'crowd_groan'],
  fight: ['fight_scuffle', 'fight_punch', 'check', 'crowd_roar'],
  // the fall has its own hit; then the building goes quiet, and the sticks tap on the boards as he leaves
  injury: ['crowd_groan', 'crowd_cheer', 'stick_pass'],
  lineChange: ['boards_puck'],
  frame: ['skate_stride', 'skate_stop', 'skate_cross'],
  // a coach's decision at a stop point makes no sound on the ice
  tacticChange: [],
  shootoutStart: [],
  shootoutEnd: ['crowd_swell', 'shot_wrist', 'post', 'save_pad', 'save_glove', 'save_blocker', 'crowd_cheer', 'crowd_groan', 'horn_goal'],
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
  /** What it does to the building (crowdModel.ts). */
  moods?: MoodPush[]
  /** How hard it really was, 0..1 (a hit's force, a shot's or a pass's speed): soft ones are duller. */
  hard?: number
  /** Which event made it (debug, the demo's notes). */
  src: GameEventType
}

export interface SfxPlan {
  cues: PlannedCue[]
  /** The puck's x along the rink (absT, x) — the 3D broadcast camera follows it, so does the listener. */
  puckT: Float32Array
  puckX: Float32Array
  /** On the same seconds: 1 the home side deep in the visitors' end with the puck .. -1 the other way round. */
  pressure?: Float32Array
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

const lastCue = (l: PlannedCue[]): PlannedCue => l[l.length - 1]!

export function planGameSfx(stream: GameStream, opts: PlanOptions): SfxPlan {
  const bases = periodBases(stream)
  const at = (ev: GameEvent): number => playAbsT(ev, bases)
  const cues: PlannedCue[] = []
  const home = (id: string | null | undefined): boolean => !!id && opts.homeIds.has(id)
  const push = (c: PlannedCue): void => { if (Number.isFinite(c.at)) cues.push(c) }
  const fx = (t: number, key: SfxKey, gain: number, x: number, y: number, src: GameEventType, extra: Partial<PlannedCue> = {}): void =>
    push({ at: t, key, gain, x, y, bus: 'fx', src, ...extra })
  const crowd = (t: number, key: SfxKey, gain: number, src: GameEventType, moods: MoodPush[] = []): void =>
    push({ at: t, key, gain, x: 0, y: 0.6, bus: 'crowd', src, ...(moods.length ? { moods } : {}) })
  const up = (amount: number, hold: number, tau: number): MoodPush => ({ mood: 'up', amount, hold, tau })
  const lift = (amount: number, hold = 0.4, tau = 1.8): MoodPush => ({ mood: 'lift', amount, hold, tau })
  /** Miles an hour to how hard a puck is struck. */
  const mph = (v: number | undefined, soft: number, full: number, plain: number): number => clamp(((v ?? plain) - soft) / (full - soft), 0, 1)

  let lastShot: { t: number; danger: number; x: number; y: number; home: boolean; hard: number } | null = null
  const score = { home: 0, away: 0 }
  let lastClap = -1e9
  const pressure: number[] = []
  let held: { home: boolean; t: number } | null = null
  let stopIx = 0
  let lastOrgan = -1e9
  const puckT: number[] = []
  const puckX: number[] = []
  const skates = new SkateTracker()

  for (const ev of stream) {
    const t = at(ev)
    switch (ev.type) {
      case 'frame': {
        if (ev.shootout) break
        puckT.push(t)
        puckX.push(ev.puck.x)
        if (ev.puckCarrier) held = { home: home(ev.puckCarrier), t }
        // up the ice for the home side is where the visitors' goalie stands
        const depth = ev.puck.x * (Math.sign(ev.awayGoalie.pos.x) || 1)
        pressure.push(!held || t - held.t > 2.5 ? 0 : held.home ? clamp((depth - 0.22) / 0.5, 0, 1) : -clamp((-depth - 0.22) / 0.5, 0, 1))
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
        const hard = mph(ev.speedMph, 15, 75, ev.kind === 'stretch' || ev.kind === 'rim' ? 60 : soft ? 28 : 45)
        fx(t, 'stick_pass', 0.5 + 0.5 * hard, ev.a.x, ev.a.y, 'pass', { hard })
        const dx = (ev.b.x - ev.a.x) * 100
        const dy = (ev.b.y - ev.a.y) * 42.5
        const ft = Math.hypot(dx, dy)
        const travel = clamp(ft / ((ev.speedMph ?? 45) * 1.4667), 0.08, 1.6)
        if (ev.kind === 'rim') fx(t + travel * 0.5, 'boards_puck', 0.5 + 0.35 * hard, (ev.a.x + ev.b.x) / 2, Math.sign(ev.b.y || 1) * 0.98, 'pass', { hard })
        if (ev.completed) fx(t + travel, 'stick_receive', (ev.kind === 'oneTimerFeed' ? 0.3 : 0.42) + 0.35 * hard, ev.b.x, ev.b.y, 'pass', { hard })
        break
      }
      case 'shot': {
        const slap = ev.shotType === 'slap' || ev.shotType === 'oneTimer' || (ev.speedMph ?? 0) >= 88
        const hard = mph(ev.speedMph, 40, 100, slap ? 88 : ev.shotType === 'tip' || ev.shotType === 'backhand' ? 55 : 72)
        const isHome = home(ev.shooter)
        // the building sees it coming: a real chance and the buzz jumps with the shot, a half chance hardly shows;
        // an away chance tightens it (a smaller jump, no cheer in it)
        const real = clamp((ev.danger - 0.12) / 0.5, 0, 1)
        fx(t, slap ? 'shot_slap' : 'shot_wrist', 0.6 + 0.45 * hard, ev.from.x, ev.from.y, 'shot', { hard, ...(real > 0.05 ? { moods: [lift((isHome ? 0.85 : 0.4) * real)] } : {}) })
        lastShot = { t, danger: ev.danger, x: ev.target.x, y: ev.target.y, home: isHome, hard }
        if (isHome && real >= 0.5) crowd(t + 0.05, 'crowd_swell', 0.35 + 0.65 * real, 'shot')
        break
      }
      case 'missedShot': {
        const slap = ev.shotType === 'slap' || ev.shotType === 'oneTimer'
        const hard = mph(ev.speedMph, 40, 100, slap ? 88 : 70)
        fx(t, slap ? 'shot_slap' : 'shot_wrist', 0.6 + 0.4 * hard, ev.from.x, ev.from.y, 'missedShot', { hard })
        const gx = Math.sign(ev.target.x || ev.from.x || 1) * 0.94
        const flight = clamp(Math.abs(gx - ev.from.x) * 100 / 110, 0.08, 0.6)
        if (ev.result === 'post') {
          fx(t + flight, 'post', 0.8 + 0.4 * hard, gx, ev.target.y, 'missedShot', { hard, moods: [lift(0.75, 0.3, 1.6)] })
          if (home(ev.shooter)) crowd(t + flight + 0.18, 'crowd_groan', 1, 'missedShot')
        } else if (ev.result === 'high') {
          fx(t + flight + 0.05, 'glass_puck', 0.55 + 0.4 * hard, Math.sign(gx) * 1, ev.target.y, 'missedShot', { hard })
        } else {
          fx(t + flight + 0.1, 'boards_puck', 0.5 + 0.45 * hard, Math.sign(gx) * 1, ev.target.y, 'missedShot', { hard })
        }
        if (ev.result !== 'post') {
          // past the net from in close: the building was already up. From the point nobody stirs
          const close = clamp((38 - Math.hypot((0.89 - Math.abs(ev.from.x)) * 100, ev.from.y * 42.5)) / 24, 0, 1)
          const ours = home(ev.shooter)
          if (close > 0.3) lastCue(cues).moods = [lift((ours ? 0.7 : 0.35) * close, 0.3, 1.6)]
          if (ours && close > 0.45) crowd(t + flight + 0.15, 'crowd_groan', 0.35 + 0.45 * close, 'missedShot')
        }
        break
      }
      case 'save': {
        // after the shot's flight; a catch (no rebound) is the glove, a kick-out the pads or blocker
        const after = lastShot && t - lastShot.t < 1.5 ? Math.max(t, lastShot.t + 0.12) : t
        const r = hash01(after)
        const shot = lastShot && t - lastShot.t < 1.5 ? lastShot : null
        // with what he really stopped it; older streams do not say, then a catch is the glove, a kick-out the pads or blocker
        const key: SfxKey = ev.saveWith ? (ev.saveWith === 'glove' ? 'save_glove' : ev.saveWith === 'blocker' || ev.saveWith === 'stick' ? 'save_blocker' : 'save_pad')
          : !ev.rebound ? (r < 0.75 ? 'save_glove' : 'save_pad') : r < 0.6 ? 'save_pad' : 'save_blocker'
        const hard = shot?.hard ?? 0.5
        fx(after, key, 0.6 + 0.45 * hard, ev.pos.x, ev.pos.y, 'save', { hard })
        if (shot && shot.danger >= 0.4) {
          const big = clamp((shot.danger - 0.3) / 0.5, 0, 1)
          if (shot.home) crowd(after + 0.16, 'crowd_groan', 0.45 + 0.45 * big, 'save')
          // their own goalie robbed somebody
          else crowd(after + 0.2, 'crowd_cheer', 0.4 + 0.5 * big, 'save', [up(0.2 + 0.3 * big, 0.6, 1.6)])
        }
        break
      }
      case 'shootoutEnd': {
        const source = ev.type
        const { x, y } = ev.target
        crowd(ev.releasePlayT - 4.6, 'crowd_swell', 0, source, [{ mood: 'hush', amount: .72, hold: 1.4, tau: .9 }])
        crowd(ev.releasePlayT - 1.4, 'crowd_swell', .38, source, [lift(.38, 1, .7)])
        if (ev.shotType) fx(ev.releasePlayT, 'shot_wrist', .9, ev.from.x, ev.from.y, source)
        if (ev.result === 'post') fx(t, 'post', 1, x, y, source)
        if (ev.result === 'saved' || ev.result === 'poked') {
          const key = ev.spot === 'topGlove' || ev.spot === 'lowGlove' ? 'save_glove' : ev.spot === 'topBlocker' ? 'save_blocker' : 'save_pad'
          fx(t, key, .9, x, y, source)
        }
        const cheers = ev.made === (ev.side === 'home')
        crowd(t + .1, cheers ? 'crowd_cheer' : 'crowd_groan', 1, source, cheers ? [up(.85, 1, 1.5)] : [])
        if (ev.made && ev.side === 'home') fx(t + .28, 'horn_goal', 1, 0, .9, source)
        break
      }
      case 'goal': {
        const ours = home(ev.scorer)
        const before = score.home - score.away
        if (ours) score.home++; else score.away++
        if (nominalGoal(ev)) break
        const late = ev.period >= 4 ? 1 : ev.period === 3 ? 0.45 : 0
        if (ours) {
          // the goal that ties it or wins it is the loudest; the sixth of a rout is a cheer
          const big = clamp(0.62 + 0.38 * late * (before <= 0 ? 1 : 0) + (before <= 0 ? 0.12 : before === 1 ? 0.08 : before >= 3 ? -0.2 : 0), 0.4, 1)
          fx(t + 0.55, 'horn_goal', 1, 0, 0.9, 'goal', { duck: 4.5 })
          crowd(t + 0.06, 'crowd_roar', 0.75 + 0.35 * big, 'goal', [up(0.7 + 0.3 * big, 3 + 2.5 * big + 5 * (ev.period >= 4 ? 1 : 0), 3.5 + 3 * big + 2.5 * (ev.period >= 4 ? 1 : 0))])
          if (ev.period >= 4) crowd(t + 5, 'crowd_roar', 0.9, 'goal')
          if (ev.tonight === 3) {
            // the hats come over the glass in waves (render2d/hats.ts)
            for (let i = 0; i < 34; i++) {
              const wave = i < 15 ? 2.9 : i < 27 ? 4.9 : 6.8
              fx(t + wave + 1.3 * hash01(t + i * 5.7), 'hat_land', 0.35 + 0.4 * hash01(t + i * 2.3), Math.sign(ev.pos.x || 1) * (0.2 + 0.7 * hash01(i * 9.1 + t)), 1.6 * hash01(i * 4.4 + t) - 0.8, 'goal')
            }
            crowd(t + 3, 'crowd_roar', 0.8, 'goal', [up(0.75, 5, 5)])
          }
        } else {
          crowd(t + 0.12, 'crowd_groan', 1, 'goal', [{ mood: 'hush', amount: late && before <= 0 ? 0.75 : 0.55, hold: 2.5, tau: 3.5 }])
          crowd(t + 0.45, 'crowd_away', 0.9, 'goal')
        }
        break
      }
      case 'hit': {
        const f = clamp(ev.force ?? 0.5, 0, 1)
        const atBoards = ev.kind === 'boards' || ev.pinned || Math.abs(ev.pos.y) > 0.85 || Math.abs(ev.pos.x) > 0.92
        // a rub-out is one dull bump; a big one is the body, the boards and the glass together
        const key: SfxKey = atBoards ? 'boards_body' : 'check'
        fx(t, key, 0.35 + 0.75 * f, ev.pos.x, ev.pos.y, 'hit', { hard: f, ...(f >= 0.6 ? { moods: [lift(0.5 * f)] } : {}) })
        if (atBoards && f > 0.55) fx(t + 0.012, 'glass_body', 0.9 * (f - 0.3), ev.pos.x, ev.pos.y, 'hit', { hard: f })
        if (f > 0.7) fx(t + 0.02, 'check', 0.7 * f, ev.pos.x, ev.pos.y, 'hit', { hard: f })
        if (f >= 0.72 && home(ev.by)) crowd(t + 0.18, 'crowd_cheer', 0.3 + 0.55 * f, 'hit', [up(0.35 * f, 0.5, 1.6)])
        break
      }
      case 'battle':
        if (ev.kind === 'boards') fx(t, 'boards_body', 0.4, ev.pos.x, ev.pos.y, 'battle', { hard: 0.25 })
        else if (ev.kind === 'netFront') fx(t, 'check', 0.4, ev.pos.x, ev.pos.y, 'battle', { hard: 0.3 })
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
        fx(t + 0.03, 'check', 0.55, ev.pos.x, ev.pos.y, 'blockedShot', { hard: 0.45 })
        break
      case 'penalty':
        // the home crowd boos a call against its own; a call on the visitors gets a cheer
        if (home(ev.player)) crowd(t + 0.5, 'crowd_boo', 0.9, 'penalty', [{ mood: 'boo', amount: 0.7, hold: 3, tau: 2 }])
        else crowd(t + 0.4, 'crowd_cheer', 0.6, 'penalty', [up(0.25, 0.8, 1.8)])
        break
      case 'whistle': {
        const p = ev.pos ?? { x: 0, y: 0 }
        fx(t, 'whistle', ev.reason === 'penalty' ? 1.0 : 0.85, p.x, p.y, 'whistle', { duck: 0.7 })
        // the organist plays into some of the stops (never under a goal or a penalty call)
        stopIx++
        if (ev.reason !== 'goal' && ev.reason !== 'penalty' && ev.detail !== 'injury' && t - lastOrgan > 45 && hash01(stopIx * 7.3) < 0.4) {
          crowd(t + 1.4, 'organ', 0.8, 'whistle')
          lastOrgan = t
          // in a close game the board asks for noise behind the organ, never twice in three minutes
          if (Math.abs(score.home - score.away) <= 2 && ev.period >= 2 && t - lastClap > 180) {
            crowd(t + 3.4, 'crowd_clap', 0.8, 'whistle', [{ mood: 'clap', amount: 0.6, hold: 5, tau: 1.2 }])
            lastClap = t
          }
        }
        break
      }
      case 'periodEnd':
      case 'gameEnd': {
        fx(t, 'horn_period', 1.0, 0, 0.9, ev.type, { duck: 3 })
        const by = score.home - score.away
        if (ev.type === 'gameEnd') {
          if (by > 0) crowd(t + 0.3, 'crowd_roar', 1, 'gameEnd', [up(0.9, 7, 8)])
          else crowd(t + 0.4, 'crowd_groan', 0.7, 'gameEnd', [{ mood: 'hush', amount: 0.35, hold: 4, tau: 6 }])
        } else if (by > 0) crowd(t + 0.6, 'crowd_cheer', 0.7, 'periodEnd', [up(0.3, 2, 3)])
        else if (by <= -3) crowd(t + 0.8, 'crowd_boo', 0.6, 'periodEnd', [{ mood: 'boo', amount: 0.4, hold: 2, tau: 2 }])
        break
      }
      case 'fight': {
        const fx0 = ev.pos.x
        const fy = ev.pos.y
        fx(t, 'fight_scuffle', 0.8, fx0, fy, 'fight')
        crowd(t + 0.4, 'crowd_roar', 0.75, 'fight', [up(0.65, Math.max(3, ev.separateAt), 2.5)])
        for (const b of ev.beats) {
          if (b.kind === 'punch') fx(t + b.at, 'fight_punch', b.landed ? (b.heavy ? 1.0 : 0.75) : 0.35, fx0, fy, 'fight')
          else if (b.kind === 'grab' || b.kind === 'clinch') fx(t + b.at, 'fight_scuffle', 0.6, fx0, fy, 'fight')
          else if (b.kind === 'down') fx(t + b.at, 'check', 0.9, fx0, fy, 'fight', { hard: 0.7, moods: [up(0.4, 1, 2)] })
        }
        break
      }
      case 'injury': {
        crowd(t + 0.6, 'crowd_groan', 0.45, 'injury', [{ mood: 'hush', amount: 0.7, hold: ev.goS ?? 5, tau: 2 }])
        // they clap him off
        if (ev.goS !== undefined) crowd(t + ev.goS + 0.6, 'crowd_cheer', 0.4, 'injury', [{ mood: 'clap', amount: 0.5, hold: 3, tau: 2 }])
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
  return { cues, puckT: Float32Array.from(puckT), puckX: Float32Array.from(puckX), pressure: Float32Array.from(pressure) }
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

/** Variant picker: random, never the same variant twice in a row, and with four or more to choose from not one of the last two. */
export class VariantPicker {
  private last = new Map<string, number[]>()
  constructor(private rand: () => number = Math.random) {}
  pick(key: string, n: number): number {
    if (n <= 1) return 0
    const recent = (this.last.get(key) ?? []).slice(n >= 4 ? -2 : -1).sort((a, b) => a - b)
    let i = Math.floor(this.rand() * (n - recent.length))
    for (const r of recent) if (i >= r) i++
    this.last.set(key, [...(this.last.get(key) ?? []).slice(-1), i])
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
export function spatial(x: number, y: number, listenerX: number): { pan: number; gain: number; lowpassHz: number; wet: number } {
  const dx = x - listenerX
  const d = Math.hypot(dx, (y + 1) * 0.35)
  return {
    pan: clamp(dx * 0.75, -0.85, 0.85),
    gain: clamp(1 / (1 + 0.55 * Math.abs(dx)) * (1 - 0.18 * clamp((y + 1) / 2, 0, 1)), 0.25, 1),
    lowpassHz: clamp(18000 - 8000 * clamp(d / 1.6, 0, 1), 6000, 18000),
    // the far end of the rink is heard more off the walls than straight
    wet: 0.7 + 0.9 * clamp(d / 1.6, 0, 1),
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

/** Where the play is at a time (SfxPlan.pressure), 0 where the plan has none. */
export function pressureAt(plan: Pick<SfxPlan, 'puckT' | 'pressure'>, t: number): number {
  const T = plan.puckT, P = plan.pressure
  if (!P || P.length === 0 || t < T[0]!) return 0
  let lo = 0
  let hi = T.length - 1
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1
    if (T[m]! <= t) lo = m
    else hi = m - 1
  }
  return t - T[lo]! > 3 ? 0 : P[lo]!
}

/**
 * How hard it was, as sound: a soft touch is dull and a touch higher, a hard one opens up and drops
 * (bodies only: a stick does not change its size).
 */
export function hardness(key: SfxKey, hard: number): { lowpassHz: number; rate: number } {
  const h = clamp(hard, 0, 1)
  const body = key === 'check' || key === 'boards_body' || key === 'glass_body' || key.startsWith('save')
  return { lowpassHz: 2600 + 15400 * h ** 1.3, rate: body ? 1.08 - 0.14 * h : 0.98 + 0.04 * h }
}
