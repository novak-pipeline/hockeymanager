/**
 * The choreographer: turns the event stream into authored clips on the right
 * players at the right moment. It reads only the frozen GameStream (the
 * renderer contract is unchanged) and works with ANY clip source through the
 * per-player ActionLayer.
 *
 * Timing: every clip has a contact frame (release, impact, save). Because the
 * whole stream is known up front, a clip is started `contact` seconds BEFORE
 * its event, so the stick meets the puck / the shoulder meets the man exactly
 * at the event time. That is how the hitter "leads into" a check.
 *
 * Hits: the hitter's clip is picked ahead of time (a boards pin if the hit is
 * within BOARDS_PIN_FT of the boards). The target's reaction is decided AT
 * contact from the relative speed of the two bodies: stagger / stumble /
 * fall + get-up, or pinned against the glass. During the reaction the target
 * faces the hitter (so he is knocked away from him) and his root follows the
 * sim on a slower spring, then catches up smoothly — no snapping.
 */

import type { GameStream } from '@domain'
import { isEvent } from '@domain'
import { absTime } from '@render2d/timeline'
import { playAbsT } from '@domain'
import { normXtoWorld, normYtoWorld, wrapAngle } from './math'
import { FACEOFF_POSE, leaveAt, type FaceoffRole } from './faceoffPose'
import { NET_X } from './arena'
import type { ActionLayer } from './animLayer'
import { blendClip } from './animLayer'
import type { BakedClip } from './gltfAthlete'
import {
  CLIPS,
  celebrationFor,
  distToBoards,
  goalieLocoWeights,
  hitPlan,
  hitPushDir,
  hash01,
  locomotionWeights,
  saveClipFor,
  beatenClipFor,
  shotClipFor,
  wantsHockeyStop,
} from './animCatalog'
import type { BoneName, PoseOverlay } from './athlete'
import { blockedReleases } from './blockedRelease'
import type * as THREE from 'three'

export type ActionKind = 'shot' | 'save' | 'goal' | 'hit' | 'pass' | 'faceoff' | 'deke' | 'poke' | 'beaten'

export interface ActionCue {
  kind: ActionKind
  absT: number
  nx: number
  ny: number
  actorId: string
  /** hit: the player hit · pass: the receiver */
  targetId?: string
  /** goal: the assisting players */
  assists?: string[]
  /** save: the shot that produced it */
  shotFrom?: { x: number; y: number }
  shotTarget?: { x: number; y: number }
  rebound?: boolean
  /** save (agent engine, 2026-12-07): where the puck met the goalie (his reach), normalized */
  saveAt?: { x: number; y: number }
  /** beaten (agent engine, 2026-12-07): the goalie on a goal - how he was beaten, and which way the puck went by him across the rink (+1 = +y) */
  beatHow?: string
  beatSide?: 1 | -1
  /** hit (agent engine): impact 0..1 and where it happened */
  force?: number
  /** hit (agent engine, 2026-12-23): nobody hit him, he was tripped: he goes down forward along `push`, his own way */
  trip?: boolean
  /** hit: a stick foul on him (FOUL_LOOK): nobody ran into him · poke: it was that foul (foulStick.ts) */
  foul?: string
  hitKind?: 'boards' | 'openIce' | 'finish' | 'battle'
  /** hit (agent engine, additive): the physics put him on the ice (true) / kept him up (false) */
  knockdown?: boolean
  /** hit (agent engine, additive): pinned against the boards for a beat (a board battle) */
  pinned?: boolean
  /** hit (agent engine, W3 S2): seconds the man hit is committed (stagger, fall + get-up, or pinned) */
  receiverS?: number
  /** hit (agent engine, 2026-12-14): which way the man hit was driven (unit, world) */
  push?: { x: number; z: number }
  /** faceoff (agent engine, additive): the centre who lost the draw */
  loserId?: string
  /** shot (agent engine): the release type */
  shotType?: string
  /** shot (agent engine): the puck was brought to where he shoots it from (drawnFrom): a backhand really on his backhand side */
  brought?: boolean
  /** shot (agent engine, W2): seconds the sim's shooter wound up — the swing is timed to it */
  windupS?: number
  /** deke (agent engine): which move */
  /** A deke that goes this much faster to land on its moment (dekeMove.ts dekeWait). */
  rush?: number
  dekeKind?: string
  /** Whether the move beat its target or the poke knocked the puck free. */
  success?: boolean
  /** poke (agent engine, 2026-12-13): from behind the carrier with nobody else goal-side - the back-checker's stick lift */
  fromBehind?: boolean
  /** save (agent engine, 2026-12-13): feet the goalie slid across to make it (3+ = a sliding pad save) */
  across?: number
  /** save (agent engine, 2026-12-22, WORK-QUEUE W): what he stopped it with (glove / blocker / chest / pad / stick) */
  saveWith?: string
  /** faceoff (agent engine, additive): when the players started setting up (absolute s) */
  setT?: number
  /** faceoff (agent engine, additive): the centres tied up sticks before the draw was won */
  tieUp?: boolean
}

/** A hit at its contact moment, as the choreographer resolved it (world feet). */
export interface HitLanded {
  cue: ActionCue
  hitter: ChoreoActor | null
  target: ChoreoActor
  /** The push over the ice (hitter → man hit), any length. */
  dirX: number
  dirZ: number
  /** The sim's contact point. */
  x: number
  z: number
  /** 0..1 impact (the sim's force, else the closing speed). */
  hardness: number
  /** The fall clip plays (the sim put him down). */
  knockdown: boolean
  /** Pinned on the boards. */
  pinned: boolean
  /** A board battle / shove (no drive-through). */
  battle: boolean
  /** Seconds the physics owns his body before it hands back to the clip. */
  holdS: number
  /** The clip he goes down (or staggers) with. */
  clip: string
  /** Knockdown: the physics says which way his head lies once he is down (the get-up is turned to it). */
  face: (headYaw: number) => void
}

/** The deke clip for each move the engine names (additive 'deke' event). */
export const DEKE_CLIP: Readonly<Record<string, string>> = {
  forehandBackhand: 'deke_fb',
  toeDrag: 'deke_toedrag',
  shoulderFake: 'deke_fake',
  wide: 'deke_wide',
}

/**
 * A tipped shot, split into its two men. The stream fires ONE shot event at the POINT man's release and credits
 * the man who tips it in front: drawn as it stood, the tipper swung his stick with the puck 25-65 ft away and
 * the point man, who really shot it, showed no shot at all (the owner, 2026-12-05). The point man is whoever
 * had the puck in the last frame before the event; the tip happens when the puck has covered the distance to
 * the tipper. Returns, per tipped event: who shot it and from where (normalised), where the tipper stood, and
 * the seconds from the release to the tip. Empty for an event with no carrier to name.
 */
export interface TipSplit { pointId: string; px: number; py: number; tx: number; ty: number; delay: number; shotType?: string; windupS?: number }
export function tipSplits(stream: GameStream): Map<unknown, TipSplit> {
  const out = new Map<unknown, TipSplit>()
  let frame: { puck: { x: number; y: number }; puckCarrier: string | null; men: Array<{ player: string; pos: { x: number; y: number } }> } | null = null
  for (const ev of stream) {
    if (isEvent(ev, 'frame')) {
      frame = { puck: ev.puck, puckCarrier: ev.puckCarrier as string | null, men: [...ev.home, ...ev.away] as unknown as Array<{ player: string; pos: { x: number; y: number } }> }
      continue
    }
    if (!(isEvent(ev, 'shot') || isEvent(ev, 'missedShot')) || ev.shotType !== 'tip') continue
    // the engine names the point man itself (events.ts TipSource): use that; the frame inference below is for older streams
    if (ev.tippedFrom && ev.tipAfterS !== undefined) {
      if ((ev.tippedFrom.by as string) !== (ev.shooter as string)) out.set(ev, { pointId: ev.tippedFrom.by as string, px: ev.tippedFrom.from.x, py: ev.tippedFrom.from.y, tx: ev.from.x, ty: ev.from.y, delay: ev.tipAfterS, ...(ev.tippedFrom.shotType ? { shotType: ev.tippedFrom.shotType } : {}), ...(ev.tippedFrom.windupS !== undefined ? { windupS: ev.tippedFrom.windupS } : {}) })
      continue
    }
    if (!frame) continue
    const point = frame.puckCarrier
    if (!point || point === (ev.shooter as string)) continue
    const tipper = frame.men.find((m) => m.player === (ev.shooter as string))
    if (!tipper) continue
    // rink feet: x normalised by 100, y by 42.5
    const dFt = Math.hypot((tipper.pos.x - frame.puck.x) * 100, (tipper.pos.y - frame.puck.y) * 42.5)
    if (dFt < TIP_MIN_FT) continue
    const ftS = Math.max(40, (ev.speedMph ?? 70) * 1.4667)
    out.set(ev, { pointId: point, px: frame.puck.x, py: frame.puck.y, tx: tipper.pos.x, ty: tipper.pos.y, delay: dFt / ftS })
  }
  return out
}
/** The scorer's celebration starts this long after the goal (s): after the broadcast's cut to him (rink3dRenderer GOAL_SEQ.celly 1.1 s) has landed. */
export const CELLY_AFTER_GOAL_S = 1.3
/** Harness switch (?cellydelay=0): the old celebration on the goal itself. */
export const CELLY = { delay: CELLY_AFTER_GOAL_S }
/** A blocked shot left the stick this long before the block (s): a stride's flight at a shot's pace. */
const BLOCKED_RELEASE_S = 0.1
/** Harness switch (?blocked=0): that for every one. */
export const BLOCKED = { on: true }
/** The goalie starts his reach at a goal this long after the shot leaves the stick (s). */
const BEATEN_REACT_S = 0.08
/** A "tip" from closer than this is the tipper's own shot (ft). */
const TIP_MIN_FT = 8

/** Every cue the choreographer can act on (a superset of math.extractCues). */
export function extractActionCues(stream: GameStream): ActionCue[] {
  const out: ActionCue[] = []
  let pendingSet: number | null = null
  let lastShot: { x: number; y: number; tx: number; ty: number; t: number } | null = null
  const tips = tipSplits(stream)
  const blocks = BLOCKED.on ? blockedReleases(stream) : null
  for (const ev of stream) {
    if (isEvent(ev, 'shot')) {
      lastShot = { x: ev.from.x, y: ev.from.y, tx: ev.target.x, ty: ev.target.y, t: playAbsT(ev) }
      const tip = tips.get(ev)
      if (tip) {
        // the point man shoots at the release (a slap shot from distance, a wrist shot from closer); the man in front tips it when it gets to him
        const far = Math.hypot((Math.abs(tip.px) - 0.89) * 100, tip.py * 42.5) > 42
        out.push({ kind: 'shot', absT: playAbsT(ev), nx: tip.px, ny: tip.py, actorId: tip.pointId, shotType: tip.shotType ?? (far ? 'slap' : 'wrist'), ...(tip.windupS !== undefined ? { windupS: tip.windupS } : {}) })
        out.push({ kind: 'shot', absT: playAbsT(ev) + tip.delay, nx: tip.tx, ny: tip.ty, actorId: ev.shooter, shotType: 'tip' })
      } else {
        out.push({ kind: 'shot', absT: playAbsT(ev), nx: (ev.drawnFrom ?? ev.from).x, ny: (ev.drawnFrom ?? ev.from).y, actorId: ev.shooter, ...(ev.shotType ? { shotType: ev.shotType } : {}), ...(ev.drawnFrom ? { brought: true } : {}), ...(ev.windupS !== undefined ? { windupS: ev.windupS } : {}) })
      }
    } else if (isEvent(ev, 'missedShot')) {
      // a miss is still a shot: the shooter swings (it used to just leave his stick)
      const tip = tips.get(ev)
      if (tip) {
        // the point man shoots at the release (a slap shot from distance, a wrist shot from closer); the man in front tips it when it gets to him
        const far = Math.hypot((Math.abs(tip.px) - 0.89) * 100, tip.py * 42.5) > 42
        out.push({ kind: 'shot', absT: playAbsT(ev), nx: tip.px, ny: tip.py, actorId: tip.pointId, shotType: tip.shotType ?? (far ? 'slap' : 'wrist'), ...(tip.windupS !== undefined ? { windupS: tip.windupS } : {}) })
        out.push({ kind: 'shot', absT: playAbsT(ev) + tip.delay, nx: tip.tx, ny: tip.ty, actorId: ev.shooter, shotType: 'tip' })
      } else {
        out.push({ kind: 'shot', absT: playAbsT(ev), nx: (ev.drawnFrom ?? ev.from).x, ny: (ev.drawnFrom ?? ev.from).y, actorId: ev.shooter, ...(ev.shotType ? { shotType: ev.shotType } : {}), ...(ev.drawnFrom ? { brought: true } : {}), ...(ev.windupS !== undefined ? { windupS: ev.windupS } : {}) })
      }
    } else if (isEvent(ev, 'blockedShot')) {
      // a blocked shot is still a shot: the shooter swings (owner, 2026-12-14: "sometimes I still can't see a shot
      // animation" - a quarter of every game's attempts are blocked and drew no swing). The event is stamped at the
      // block, a stride out from the release: the swing's contact goes in BLOCKED_RELEASE_S before it, from the
      // block spot (the release spot is not in the event; the block is between him and the net, near him)
      // (2026-12-24: from the puck's own frames where they show it; the fixed tenth of a second only where they do not)
      const r = blocks?.get(ev)
      out.push({ kind: 'shot', absT: r?.t ?? playAbsT(ev) - BLOCKED_RELEASE_S, nx: r?.x ?? ev.pos.x, ny: r?.y ?? ev.pos.y, actorId: ev.shooter })
    } else if (isEvent(ev, 'save')) {
      out.push({
        kind: 'save', absT: playAbsT(ev), nx: ev.pos.x, ny: ev.pos.y, actorId: ev.goalie, rebound: ev.rebound,
        ...(lastShot ? { shotFrom: { x: lastShot.x, y: lastShot.y }, shotTarget: { x: lastShot.tx, y: lastShot.ty } } : {}),
        ...(ev.at ? { saveAt: { x: ev.at.x, y: ev.at.y } } : {}),
        ...(ev.across !== undefined ? { across: ev.across } : {}),
        ...(ev.saveWith ? { saveWith: ev.saveWith } : {}),
      })
    } else if (isEvent(ev, 'goal')) {
      // the goalie's side of a goal: the reach that does not get there (the puck is by him at the goal's own time)
      if (ev.beat && ev.beat.how !== 'emptyNet') {
        out.push({ kind: 'beaten', absT: lastShot && playAbsT(ev) - lastShot.t < 1.5 ? Math.min(playAbsT(ev), lastShot.t + BEATEN_REACT_S) : playAbsT(ev), nx: lastShot ? Math.sign(lastShot.tx || ev.pos.x) * 0.89 : ev.pos.x, ny: ev.beat.y, actorId: '', beatHow: ev.beat.how, beatSide: ev.beat.side, ...(lastShot ? { shotFrom: { x: lastShot.x, y: lastShot.y } } : {}) })
      }
      out.push({ kind: 'goal', absT: playAbsT(ev), nx: ev.pos.x, ny: ev.pos.y, actorId: ev.scorer, assists: [...ev.assists] })
    } else if (isEvent(ev, 'hit')) {
      const kd = (ev as unknown as { knockdown?: unknown }).knockdown
      const pn = (ev as unknown as { pinned?: unknown }).pinned
      out.push({
        kind: 'hit', absT: playAbsT(ev), nx: ev.pos.x, ny: ev.pos.y, actorId: ev.by, targetId: ev.on,
        ...(ev.force !== undefined ? { force: ev.force } : {}), ...(ev.kind ? { hitKind: ev.kind } : {}), ...(typeof kd === 'boolean' ? { knockdown: kd } : ev.force !== undefined ? { knockdown: false } : {}),
        // the agent engine says outright whether he was pinned (absent on its hits = not pinned)
        ...(typeof pn === 'boolean' ? { pinned: pn } : ev.force !== undefined ? { pinned: false } : {}),
        ...(ev.receiverS !== undefined ? { receiverS: ev.receiverS } : {}),
        ...(ev.push ? { push: { x: ev.push.x, z: ev.push.y } } : {}),
      })
    } else if ((ev as { type: string }).type === 'knockdown') {
      // additive agent-engine event (tolerant read): { player | on, by?, pos?, force? } — marks
      // the hit that put him down (or stands alone when there is none)
      const d = ev as unknown as { period: number; t: number; player?: string; on?: string; by?: string; pos?: { x: number; y: number }; force?: number }
      const who = d.player ?? d.on
      if (who) {
        const at = playAbsT(d)
        let hit: ActionCue | undefined
        for (let j = out.length - 1; j >= 0 && out[j]!.absT > at - 1.2; j--) if (out[j]!.kind === 'hit' && out[j]!.targetId === who) { hit = out[j]; break }
        if (hit) hit.knockdown = true
        else out.push({ kind: 'hit', absT: at, nx: d.pos?.x ?? 0, ny: d.pos?.y ?? 0, actorId: d.by ?? '', targetId: who, force: d.force ?? 0.9, knockdown: true })
      }
    } else if (isEvent(ev, 'penalty') && ev.fell && ev.drawnBy) {
      // a tripped man: the stick reaches in, his feet go, he goes on without them (the call itself comes at the whistle)
      const { playT, pos, vel } = ev.fell
      const v = Math.hypot(vel.x, vel.y)
      out.push({ kind: 'poke', absT: playT, nx: pos.x, ny: pos.y, actorId: ev.player, targetId: ev.drawnBy, success: false, foul: ev.infraction })
      out.push({ kind: 'hit', absT: playT, nx: pos.x, ny: pos.y, actorId: '', targetId: ev.drawnBy, force: Math.min(1, v / 32), knockdown: true, pinned: false, trip: true, ...(v > 0.5 ? { push: { x: vel.x / v, z: vel.y / v } } : {}) })
    } else if (isEvent(ev, 'penalty') && ev.fouled && ev.drawnBy) {
      // the foul itself, at its own moment (the call comes at the whistle)
      const { playT, pos, vel } = ev.fouled, look = FOUL_LOOK[ev.infraction]
      const hit = out.find((c) => c.kind === 'hit' && c.targetId === ev.drawnBy && Math.abs(c.absT - playT) < 0.15)
      // (a check that was a foul is never a rub: he feels it)
      if (hit) { if (hit.force !== undefined) hit.force = Math.max(hit.force, FOUL_HIT) }
      else if (look) {
        const v = Math.hypot(vel.x, vel.y)
        out.push({ kind: 'poke', absT: playT, nx: pos.x, ny: pos.y, actorId: ev.player, targetId: ev.drawnBy, success: false, fromBehind: true, foul: ev.infraction })
        out.push({ kind: 'hit', absT: playT, nx: pos.x, ny: pos.y, actorId: '', targetId: ev.drawnBy, force: look.force, hitKind: 'openIce', knockdown: false, pinned: false, receiverS: look.s, foul: ev.infraction, ...(v > 1 ? { push: { x: (-vel.x / v) * look.back, z: (-vel.y / v) * look.back } } : {}) })
      }
    } else if (isEvent(ev, 'pass') && ev.completed) {
      out.push({ kind: 'pass', absT: playAbsT(ev), nx: ev.a.x, ny: ev.a.y, actorId: ev.from, targetId: ev.to })
    } else if ((ev as { type: string }).type === 'deke') {
      // additive agent-engine event: { by, on?, kind, success, pos } (tolerant read)
      const d = ev as unknown as { period: number; t: number; by: string; on?: string; success?: boolean; kind?: string; pos?: { x: number; y: number } }
      out.push({ kind: 'deke', absT: playAbsT(d), nx: d.pos?.x ?? 0, ny: d.pos?.y ?? 0, actorId: d.by, ...(d.on ? { targetId: d.on } : {}), success: !!d.success, dekeKind: d.kind ?? 'forehandBackhand' })
    } else if ((ev as { type: string }).type === 'pokeCheck') {
      // additive agent-engine event: { by, on, success, pos } (tolerant read)
      const d = ev as unknown as { period: number; t: number; by?: string; on?: string; success?: boolean; pos?: { x: number; y: number }; fromBehind?: boolean }
      if (d.by) out.push({ kind: 'poke', absT: playAbsT(d), nx: d.pos?.x ?? 0, ny: d.pos?.y ?? 0, actorId: d.by, ...(d.on ? { targetId: d.on } : {}), success: d.success !== false, ...(d.fromBehind ? { fromBehind: true } : {}) })
    } else if (isEvent(ev, 'takeaway')) {
      // the defender's stick knocked it off him: a poke (both engines emit takeaways)
      out.push({ kind: 'poke', absT: playAbsT(ev), nx: ev.pos.x, ny: ev.pos.y, actorId: ev.by, targetId: ev.from, success: true })
    } else if (isEvent(ev, 'faceoff')) {
      // additive agent-engine pacing (tolerant): `setAt` (period seconds the set began) and `tieUp`
      const f = ev as unknown as { setAt?: unknown; tieUp?: unknown; loser?: unknown }
      out.push({
        kind: 'faceoff', absT: playAbsT(ev), nx: ev.pos.x, ny: ev.pos.y, actorId: ev.winner,
        ...(typeof f.setAt === 'number' ? { setT: ev.setPlayT ?? absTime(ev.period, f.setAt) } : pendingSet !== null ? { setT: pendingSet } : {}),
        // the agent engine sets tieUp only on a tie-up: with its setAt present, absent = a clean draw
        ...(typeof f.tieUp === 'boolean' ? { tieUp: f.tieUp } : typeof f.setAt === 'number' ? { tieUp: false } : {}),
        ...(typeof f.loser === 'string' ? { loserId: f.loser } : {}),
      })
      pendingSet = null
    } else if ((ev as { type: string }).type === 'faceoffSet') {
      // additive agent-engine event: the set begins for the next faceoff (tolerant read)
      const d = ev as unknown as { period: number; t: number; pos?: { x: number; y: number } }
      pendingSet = playAbsT(d)
    }
  }
  out.sort((a, b) => a.absT - b.absT)
  // a successful pokeCheck and the takeaway it produced are ONE poke
  return out.filter((c, i) => {
    if (c.kind !== 'poke') return true
    for (let j = i - 1; j >= 0 && out[j]!.absT > c.absT - 0.6; j--) if (out[j]!.kind === 'poke' && out[j]!.actorId === c.actorId) return false
    return true
  })
}

/**
 * What a stick foul does to the man fouled, as it is drawn: how hard he is thrown (0..1) and for how long (s), whether he is hauled back
 * against his own way (1) or sent on along it (-1). (The other man stays where the play has him: a few feet off, as far as his stick reaches.)
 */
export const FOUL_LOOK: Record<string, { force: number; s: number; back: 1 | -1 }> = {
  hooking: { force: 0.9, s: 1.3, back: 1 },
  holding: { force: 0.85, s: 1.2, back: 1 },
  'holding the stick': { force: 0.65, s: 1, back: 1 },
  slashing: { force: 0.65, s: 1, back: -1 },
  'high-sticking': { force: 0.9, s: 1.2, back: 1 },
  'cross-checking': { force: 0.95, s: 1.3, back: -1 },
  interference: { force: 0.85, s: 1.2, back: -1 },
}
/** The least a check that was called a foul is drawn with. */
const FOUL_HIT = 0.65

/** Slowest a shot clip is stretched to cover a long wind-up (beyond this the swing reads as slow motion). */
const SHOT_SWING_MIN_RATE = 0.55
/** The puck rides a passer's blade this much before his clip begins (s). */
const PASS_DRAW_S = 0.12
/** A shot the sim wound up (windupS present) is drawn swinging for at least this long, so the set reads at 1×. */
const SHOT_SWING_MIN_S = 0.4

/** A receiver squares his blade this long before the pass leaves (he sees it coming) … */
const PASS_PRESENT_S = 0.25
/** … and holds it at most this long after the release (until the puck is his). */
const PASS_RECEIVE_S = 1.5

/** Seconds the faceoff set (crouch, wingers down) starts before the drop, when the engine doesn't say. */
export const FACEOFF_LEAD_S = 1.5

/** A save the sim slid the goalie this far across for (ft, SaveEvent.across) is drawn as a sliding pad save. */
export const SLIDE_SAVE_FT = 3

export interface PlannedCue {
  cue: ActionCue
  /** Clip decided at plan time (shots, passes, checks). */
  clip: string | null
  /** Seconds before absT the clip starts. */
  lead: number
  /** Clip playback rate (a shot's swing stretched over the sim's wind-up; 1 otherwise). */
  speed?: number
  /**
   * Seconds the shooter holds the set (puck on the blade, stick loaded) BEFORE
   * the clip starts, when the sim's wind-up is longer than the clip can be
   * stretched (W3 S2, VT12: the drawn wind-up is never shorter than the sim's).
   */
  hold?: number
  /** A tip off his shin or skate: no swing is played, his stick has no part in it (rink3dRenderer readSwings). */
  offLeg?: boolean
}

/**
 * Plan every cue: which clip and how early it must start (pure; tested).
 * `contactOf` overrides a clip's catalogue contact time (owner imports carry
 * their own, detected at import).
 */
export function planCues(cues: ActionCue[], contactOf: (clip: string) => number | undefined = () => undefined): PlannedCue[] {
  const contact = (clip: string) => contactOf(clip) ?? CLIPS[clip]?.contact ?? 0
  const lastPassTo = new Map<string, number>()
  const out: PlannedCue[] = []
  for (const cue of cues) {
    let clip: string | null = null
    let lead = 0
    if (cue.kind === 'pass') {
      clip = 'pass'
      if (cue.targetId) lastPassTo.set(cue.targetId, cue.absT)
      // (the draw back starts before the clip does, passMoves.ts: the puck is on his blade through it)
      out.push({ cue, clip, lead: contact(clip), hold: PASS_DRAW_S })
      continue
    } else if (cue.kind === 'shot') {
      const wx = normXtoWorld(cue.nx)
      const wz = normYtoWorld(cue.ny)
      const dist = Math.hypot(wx - Math.sign(wx || 1) * NET_X, wz)
      const pt = lastPassTo.get(cue.actorId)
      clip = shotClipFor(dist, pt === undefined ? null : cue.absT - pt, undefined, cue.shotType, `${cue.actorId}@${cue.absT.toFixed(2)}`)
    } else if (cue.kind === 'hit') {
      clip = cue.actorId ? hitPlan(12, distToBoards(normXtoWorld(cue.nx), normYtoWorld(cue.ny)), cue.force, cue.hitKind, 'back', cue.knockdown, cue.pinned).hitter : null
    } else if (cue.kind === 'deke') {
      clip = DEKE_CLIP[cue.dekeKind ?? ''] ?? 'deke_fb'
    } else if (cue.kind === 'poke') {
      clip = 'poke'
    } else if (cue.kind === 'faceoff') {
      clip = 'faceoff_crouch'
      // the engine's own set time when it has one (agent engine), within reason
      lead = cue.setT !== undefined ? Math.min(4, Math.max(0.6, cue.absT - cue.setT)) : FACEOFF_LEAD_S
    } else if (cue.kind === 'save') {
      lead = contact('g_glove_save')
    } else if (cue.kind === 'beaten') {
      // (the reach starts a reaction after the release: he is still going as it crosses the line)
      lead = 0.05
    }
    if (clip && cue.kind !== 'faceoff') lead = contact(clip) / (cue.rush ?? 1)
    // A shot's swing spans the sim's real wind-up (W2): the clip plays slower
    // so its contact frame lands on the release, never faster than authored.
    const swing = cue.windupS !== undefined ? Math.max(cue.windupS, SHOT_SWING_MIN_S) : 0
    if (clip && cue.kind === 'shot' && swing > lead && lead > 0) {
      const speed = Math.max(SHOT_SWING_MIN_RATE, lead / swing)
      const hold = swing - lead / speed
      out.push({ cue, clip, lead: lead / speed, speed, ...(hold > 1e-3 ? { hold } : {}) })
      continue
    }
    out.push({ cue, clip, lead })
  }
  return out
}

// ── actors ──────────────────────────────────────────────────────────────────

export interface ChoreoActor {
  playerId: string | null
  team: 'home' | 'away'
  rig: { goalie: boolean; visible: boolean; restOff?: Record<BoneName, [number, number, number]> }
  worldX: { pos: number }
  worldZ: { pos: number }
  /** Smoothed velocity (ft/s). */
  vx: number
  vz: number
  angle: number
  speedSm: number
  turnSm: number
  stridePhase: number
  layer: ActionLayer | null
  /** Face this way until `until` (sim seconds on the choreographer clock). */
  faceOverride: { angle: number; until: number } | null
  /** Root follow half-life (s): slower while knocked down so the body slides, then catches up. */
  followHL: number
  /** Last smoothed speed (ft/s) — for hockey-stop detection. */
  lastSpeedFt: number
  stopCooldown: number
  stopAccum: number
  stopFrom: number
  /** Goalie butterfly blend 0..1 (the code pose) — owner goalie locomotion yields to it. */
  butterfly?: number
  /** Animation clock (s), advancing with the game clock. */
  animTime?: number
  /** Smoothed locomotion state (choreo-owned; see smoothLoco). */
  loco?: LocoSmooth
}

/**
 * Per-actor locomotion smoothing. Every clip switch the velocity direction
 * drives (stride ↔ crossover L/R ↔ back, stance ↔ shuffle) is a CROSSFADE:
 * the target weights are low-passed (LOCO_TAU) and the velocity feeding them
 * is smoothed first (the sim's positions arrive in steps, so the raw velocity
 * direction flickers). Clip phases are integrated, never recomputed from a
 * time × speed product (that jumped whenever the speed changed).
 */
export interface LocoSmooth {
  t: number
  /** Smoothed speed (ft/s) and deceleration (ft/s², >= 0) — coasting reads as a glide. */
  sp?: number
  decel?: number
  w: Record<string, number>
  vx: number
  vz: number
  phase: number
  still: number
}
export const LOCO_TAU = 0.2
const VEL_TAU = 0.25

function locoState(a: ChoreoActor): { st: LocoSmooth; dt: number } {
  const now = a.animTime ?? 0
  let st = a.loco
  if (!st) {
    st = { t: now, w: {}, vx: a.vx, vz: a.vz, phase: 0, still: 0 }
    a.loco = st
  }
  const dt = Math.min(0.1, Math.max(0, now - st.t))
  st.t = now
  const kv = dt > 0 ? 1 - Math.exp(-dt / VEL_TAU) : 0
  st.vx += (a.vx - st.vx) * kv
  st.vz += (a.vz - st.vz) * kv
  if (dt > 0) {
    const sp = Math.hypot(st.vx, st.vz)
    const d = st.sp === undefined ? 0 : Math.max(0, (st.sp - sp) / dt)
    st.decel = (st.decel ?? 0) + (d - (st.decel ?? 0)) * (1 - Math.exp(-dt / 0.3))
    st.sp = sp
  }
  return { st, dt }
}

/** Low-pass the target weights into the actor's current weights (sum stays 1). */
export function smoothWeights(cur: Record<string, number>, target: Record<string, number>, dt: number, tau = LOCO_TAU): Record<string, number> {
  const first = Object.keys(cur).length === 0
  const k = first ? 1 : 1 - Math.exp(-dt / tau)
  let tot = 0
  for (const n of new Set([...Object.keys(cur), ...Object.keys(target)])) {
    const v = (cur[n] ?? 0) + ((target[n] ?? 0) - (cur[n] ?? 0)) * k
    cur[n] = v < 1e-4 ? 0 : v
    tot += cur[n]!
  }
  if (tot > 0) for (const n in cur) cur[n] = cur[n]! / tot
  return cur
}

export type LocoMode = 'code' | 'clip' | 'hybrid'

const NO_GRIP = { L: 0, R: 0 }

interface Pending {
  at: number
  run: () => void
}

export class Choreographer {
  private plans: PlannedCue[] = []
  /** Every action as planned: who, when it lands, and the clip it plays (swingPose.ts takes the full swings from here). */
  get planned(): readonly PlannedCue[] { return this.plans }
  private pending: Pending[] = []
  private faceoffCrouchers: ChoreoActor[] = []
  private faceoffWingers: ChoreoActor[] = []
  /** Choreographer clock (sim seconds). */
  clock = 0
  /** Lateral offset (ft, + = goalie's left) of the last save planned. */
  private lastLateral = 0
  /** The last sliding save drawn (probes): the goalie, the save's time, the feet slid and the clip. */
  lastSlide: { id: string; at: number; ft: number; clip: string } | null = null
  /** A man who stays on his feet is thrown along the push by the renderer (hitBody.ts): his reaction clip is played lighter. */
  directedHits = false
  onDeke?: (cue: ActionCue, goalie: boolean) => void
  goalClip: (id: string) => string | null = celebrationFor
  goalEnergy: (t: number) => number = () => 1
  /** A hit landed (at contact): the renderer blends the physics reaction over the clip (hitPhysics.ts). */
  onHit: ((h: HitLanded) => void) | null = null

  constructor(
    private readonly find: (id: string) => ChoreoActor | null,
    private readonly all: () => ChoreoActor[],
    private readonly goalieDefending: (side: 'left' | 'right') => ChoreoActor | null,
    readonly loco: LocoMode,
    private readonly locoClips: { skater: Map<string, BakedClip> | null; goalie?: Map<string, BakedClip> | null },
    private readonly baseFollowHL: number,
    /** Owner imports: the authored cycles drive the whole body (torso too), not just the legs. */
    private readonly ownerLoco = false
  ) {}

  setCues(cues: ActionCue[]): void {
    const sk = this.locoClips.skater
    const gk = this.locoClips.goalie
    this.plans = planCues(cues, (c) => (CLIPS[c]?.goalie ? gk : sk)?.get(c)?.contact)
    this.reset()
  }

  /** Seek / load: drop every running clip and override. */
  reset(): void {
    this.pending = []
    this.faceoffCrouchers = []
    this.faceoffWingers = []
    for (const a of this.all()) {
      a.layer?.clear()
      a.faceOverride = null
      a.followHL = this.baseFollowHL
      a.stopCooldown = 0
      delete a.loco // (his mix of glide, stride and crossover is the old place's)
    }
  }

  /**
   * Who is mid-swing at game time `t` — a shot or pass whose clip has started
   * (`lead` before the event) but whose stick hasn't met the puck yet. The
   * renderer keeps the puck on HIS blade until contact, so the wind-up visibly
   * carries the puck and the release lands on the swing (it used to leave first).
   */
  windupActor(t: number): string | null {
    return this.windupCue(t)?.actorId ?? null
  }

  /** The swing `windupActor` reports, with its contact time (absolute game s). */
  windupCue(t: number): { actorId: string; absT: number; kind: 'shot' | 'pass'; nx: number; ny: number; shotType?: string } | null {
    const ps = this.plans
    let lo = 0
    let hi = ps.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (ps[mid]!.cue.absT < t) lo = mid + 1
      else hi = mid
    }
    for (let i = lo; i < ps.length; i++) {
      const p = ps[i]!
      if (p.cue.absT - 0.9 > t) break
      if ((p.cue.kind === 'shot' || p.cue.kind === 'pass') && p.clip && p.cue.absT - p.lead - (p.hold ?? 0) <= t) return { actorId: p.cue.actorId, absT: p.cue.absT, kind: p.cue.kind, nx: p.cue.nx, ny: p.cue.ny, ...(p.cue.shotType ? { shotType: p.cue.shotType } : {}) }
    }
    return null
  }

  /**
   * A completed pass in flight to `id` at game time `t` (from just before the
   * release until ~1.5 s after it — the renderer ends it as soon as he has the
   * puck): where it was passed from (world ft). Null when none.
   */
  incomingPass(id: string, t: number): { x: number; z: number } | null {
    const ps = this.plans
    let lo = 0
    let hi = ps.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (ps[mid]!.cue.absT < t - PASS_RECEIVE_S) lo = mid + 1
      else hi = mid
    }
    for (let i = lo; i < ps.length; i++) {
      const c = ps[i]!.cue
      if (c.absT - PASS_PRESENT_S > t) break
      if (c.kind === 'pass' && c.targetId === id) return { x: normXtoWorld(c.nx), z: normYtoWorld(c.ny) }
    }
    return null
  }

  /** Advance from game clock `prev` to `now` (seconds of game time). */
  tick(prev: number, now: number): void {
    if (now < prev) return
    this.clock = now
    for (const p of this.plans) {
      const start = p.cue.absT - p.lead
      if (p.lead > 0 && start > prev && start <= now) this.anticipate(p, now - start)
      if (p.cue.absT > prev && p.cue.absT <= now) this.contact(p)
    }
    if (this.pending.length) {
      const due = this.pending.filter((x) => x.at <= now)
      this.pending = this.pending.filter((x) => x.at > now)
      for (const d of due) d.run()
    }
  }

  private anticipate(p: PlannedCue, late: number): void {
    const c = p.cue
    if (c.kind === 'faceoff') {
      // the centres crouch over the dot, squared up to each other; everyone
      // else within ~30 ft sets in a lighter crouch (wingers on the hashes, D back)
      const fx = normXtoWorld(c.nx)
      const fz = normYtoWorld(c.ny)
      this.faceoffCrouchers = this.faceoffTakers(c)
      const until = c.absT + 0.3
      for (const a of this.faceoffCrouchers) {
        // (the trunk and legs: the stick stays in the two-handed hold, posed over the dot by faceoffPose.ts)
        a.layer?.play('faceoff_crouch', { bodyOnly: true })
        // square down the rink over the dot (at the other man himself, a foot off his mark turned them both)
        a.faceOverride = { angle: Math.atan2(fx - a.worldX.pos >= 0 ? 1 : -1, 0), until }
      }
      this.faceoffWingers = []
      for (const a of this.all()) {
        if (a.rig.goalie || !a.rig.visible || !a.layer || this.faceoffCrouchers.includes(a)) continue
        if (Math.hypot(a.worldX.pos - fx, a.worldZ.pos - fz) > 32) continue
        a.layer.play('faceoff_wing', { bodyOnly: true })
        this.faceoffWingers.push(a)
      }
      return
    }
    if (c.kind === 'beaten') {
      const g = this.goalieDefending(c.nx < 0 ? 'left' : 'right')
      if (!g?.layer) return
      const clip = this.beatenClip(g, c)
      const ct = this.locoClips.goalie?.get(clip)?.contact ?? CLIPS[clip]?.contact ?? 0
      g.layer.play(clip, { at: Math.max(0, late) })
      void ct
      return
    }
    if (c.kind === 'save') {
      const g = this.find(c.actorId) ?? this.goalieDefending(c.nx < 0 ? 'left' : 'right')
      if (!g?.layer) return
      let clip = this.saveClip(g, c)
      // a sliding save (the sim slid him 3+ ft across to it): the pad goes out flat the way he slid, whatever the
      // height - he gets there on the push, low, and the pad is what stops it
      // (WORK-QUEUE W: unless the engine says it came in high - a sliding glove or blocker save stays one)
      const sliding = (c.across ?? 0) >= SLIDE_SAVE_FT
      const slide = sliding && c.saveWith !== 'glove' && c.saveWith !== 'blocker'
      if (slide) clip = 'g_pad_save'
      if (clip === 'g_pad_save' && g.layer.has('g_pad_save_L')) clip = this.lastLateral > 0 ? 'g_pad_save_L' : 'g_pad_save_R'
      if (sliding) this.lastSlide = { id: c.actorId, at: c.absT, ft: c.across ?? 0, clip }
      const ct = this.locoClips.goalie?.get(clip)?.contact ?? CLIPS[clip]?.contact ?? 0
      g.layer.play(clip, { at: Math.max(0, ct - p.lead + late) })
      return
    }
    const a = this.find(c.actorId)
    if (!a?.layer || !p.clip || p.offLeg) return
    if (c.kind === 'deke') this.onDeke?.(c, !!c.targetId && !!this.find(c.targetId)?.rig.goalie)
    const rate = p.speed ?? c.rush ?? 1
    // Keep the two-hand hold under the wide torso clip until the lower glove releases.
    a.layer.play(p.clip, { at: late * rate, speed: rate, bodyOnly: p.clip === 'deke_wide' })
    if (c.kind === 'poke' && c.fromBehind && c.targetId) {
      // the back-checker's stick lift: he reaches past the carrier's hip for the stick, turned onto him (he is
      // skating the same way: the turn is small and never breaks his stride)
      const t = this.find(c.targetId)
      if (t) a.faceOverride = { angle: Math.atan2(t.worldX.pos + t.vx * 0.15 - a.worldX.pos, t.worldZ.pos + t.vz * 0.15 - a.worldZ.pos), until: c.absT + 0.3 }
    }
    if (c.kind === 'hit' && c.targetId) {
      // the hitter squares up to his man so the clip's turned-in shoulder meets him (through the facing spring)
      const t = this.find(c.targetId)
      if (t) a.faceOverride = { angle: Math.atan2(t.worldX.pos - a.worldX.pos, t.worldZ.pos - a.worldZ.pos), until: c.absT + 0.25 }
    }
  }

  private contact(p: PlannedCue): void {
    const c = p.cue
    if (c.kind === 'faceoff') {
      // the draw is a battle: on a tie-up (the engine's, else ~40% of draws,
      // stable per faceoff) both centres lock sticks and lean a shoulder in, and
      // the winner pulls it back a beat later; otherwise he wins it clean
      const tie = c.tieUp ?? hash01(`${c.actorId}@${c.absT.toFixed(2)}#tie`) < 0.4
      // Both stay down over it while the sticks fight for the puck (faceoffPose.ts centreBlade draws the clash, the
      // pull and the lock); the legs come up as the pose lets go. (The draw and tie-up clips swung the stick with
      // the chest turned away from the dot, a body's width from where the puck was.)
      const cue = { t: c.absT, set: c.absT, x: 0, z: 0, winner: c.actorId, loser: c.loserId, tieUp: tie }
      const up = (a: ChoreoActor, clip: string, role: FaceoffRole) =>
        this.pending.push({ at: c.absT + leaveAt(cue, role, a.playerId ?? '') + FACEOFF_POSE.outS * 0.4, run: () => a.layer?.stop(clip) })
      for (const a of this.faceoffCrouchers) up(a, 'faceoff_crouch', 'centre')
      for (const a of this.faceoffWingers) up(a, 'faceoff_wing', 'wing')
      this.faceoffCrouchers = []
      this.faceoffWingers = []
      return
    }
    if (c.kind === 'hit') return this.resolveHit(c)
    if (c.kind === 'goal') return this.celebrate(c)
  }

  private resolveHit(c: ActionCue): void {
    const hitter = c.actorId ? this.find(c.actorId) : null
    const target = c.targetId ? this.find(c.targetId) : null
    if (!target?.layer) return
    const rel = hitter ? Math.hypot(hitter.vx - target.vx, hitter.vz - target.vz) : 12
    const wx = normXtoWorld(c.nx)
    const wz = normYtoWorld(c.ny)
    // the impulse runs from the hitter into the target (else along the hitter's
    // travel, else the target's own recoil): it picks the way he goes down
    let dx = hitter ? target.worldX.pos - hitter.worldX.pos : 0
    let dz = hitter ? target.worldZ.pos - hitter.worldZ.pos : 0
    if (Math.hypot(dx, dz) < 0.5) {
      dx = hitter ? hitter.vx : target.vx
      dz = hitter ? hitter.vz : target.vz
    }
    // (the engine's own contact line when it says: the drawn men turn round each other fast at contact, so their
    // places in this one frame were up to 90 degrees off it)
    if (this.directedHits && c.push) {
      dx = c.push.x
      dz = c.push.z
    }
    const push = Math.hypot(dx, dz) > 1e-3 ? hitPushDir(dx, dz, target.angle) : 'back'
    // the engine's own impact + kind + knockdown when it has them (agent engine), else read it from the closing speed
    const plan = c.trip
      ? { hitter: null, target: 'hit_fall_fwd', hardness: Math.max(0.35, c.force ?? 0.5), pinned: false }
      : hitPlan(rel, distToBoards(wx, wz), c.force, c.hitKind, push, c.knockdown, c.pinned)
    // reactions scale with the impact: a light hit only part-weights the stagger
    // (directedHits: the renderer throws his trunk along the push, hitBody.ts; the clip rocks him one way whatever
    // side he is hit from, so it only adds its arms and its feet)
    const clipK = !this.directedHits ? 1 : plan.target === 'hit_stagger' ? 0.4 : plan.target.startsWith('hit_stumble') ? 0.5 : 1
    target.layer.play(plan.target, { weight: (plan.target === 'hit_stagger' ? 0.45 + 0.55 * plan.hardness : 1) * clipK })
    const meta = CLIPS[plan.target]!
    const len = (meta.hold ?? 0) + 1.2 + (meta.next ? 1.4 : 0)
    if (plan.pinned) {
      // chest to the glass: face the nearest boards (eased by the facing spring).
      // Open-ice reactions keep the sim's facing: overriding it made bodies swing
      // round and back — measurable yaw twitch (motion-probe gate).
      const face = Math.abs(wz) / 42.5 > Math.abs(wx) / 100 ? (wz > 0 ? 0 : Math.PI) : wx > 0 ? Math.PI / 2 : -Math.PI / 2
      target.faceOverride = { angle: wrapAngle(face), until: this.clock + len }
    }
    // Classic engine: the stream doesn't move the bodies at a hit, so a knocked
    // down player's root trails the sim on a slower spring (he slides). The
    // agent engine's physics already moves them — follow the stream as is.
    if (c.force === undefined && plan.target !== 'hit_stagger') {
      target.followHL = plan.target.startsWith('hit_fall') ? 0.9 : 0.35
      this.pending.push({ at: this.clock + len, run: () => (target.followHL = this.baseFollowHL) })
    }
    if (this.onHit) {
      // how long the physics owns the body: a fall until the get-up takes over,
      // a pin for the whole pin, a stagger for its clip (or the sim's commitment)
      const span = target.layer.span(plan.target) ?? 0.8
      const down = plan.target.startsWith('hit_fall')
      const holdS = down ? Math.max(0.5, span - 0.15) : plan.pinned ? Math.max(0.6, span) : Math.max(0.35, Math.min(span, c.receiverS ?? span) * 0.8)
      this.onHit({ cue: c, hitter, target, dirX: dx, dirZ: dz, x: wx, z: wz, hardness: plan.hardness, knockdown: down, pinned: plan.pinned, battle: c.hitKind === 'battle', holdS, clip: plan.target,
        // the get-up plays the way the physics left him lying (on his back: head behind him; on his front: head ahead),
        // through the facing spring; the sim's facing takes him back once he is up
        face: (headYaw) => { target.faceOverride = { angle: wrapAngle(plan.target === 'hit_fall_fwd' ? headYaw : headYaw + Math.PI), until: this.clock + 2.6 } },
      })
    }
  }

  private celebrate(c: ActionCue): void {
    const scorer = this.find(c.actorId)
    // (owner, 2026-12-14: "the celly close-up happened before the camera zoomed in on the player"): the broadcast
    // holds on the play for GOAL_SEQ.celly (1.1 s) before it cuts to the scorer, so his celebration starts
    // CELLY_AFTER_GOAL_S after the goal, once the close-up is on him; his shot's follow-through plays out until then
    const run = () => {
      if (!scorer?.layer) return
      // the shot's follow-through ends here (its grip lock would hold the hands on the stick)
      for (const n of scorer.layer.playing) if (n.startsWith('shot_') || n === 'pass') scorer.layer.stop(n)
      // owner rigs play celebrations baked on their own skeleton (import_owner_assets.py)
      const clip = this.goalClip(c.actorId)
      if (clip) scorer.layer.play(clip)
    }
    if (scorer?.layer) { if (CELLY.delay > 0) this.pending.push({ at: this.clock + CELLY.delay, run }); else run() }
    // Shoulder contact is driven by actual arrival in the renderer.
    // (the beaten goalie: his reach plays out, then the renderer slumps him over his stance - head down, a shake,
    // then a look up at the clock - goalieDejected in rink3dRenderer; the old g_dejected clip stood him bolt upright)
  }

  /**
   * The goalie on a goal (2026-12-07): the try that matches how he was beaten.
   * Still travelling, down from the first save, or gone with a deke: the pad
   * kicked out toward the side it went in (he is stretching back). Screened or
   * tipped: he drops where he stands. Set and beaten clean: the glove or the
   * blocker on that side, a beat late.
   */
  private beatenClip(g: ChoreoActor, c: ActionCue): string {
    // the puck's side as the goalie sees it: his left is the catching glove
    const dz = normYtoWorld(c.ny) - g.worldZ.pos
    const dx = normXtoWorld(c.nx) - g.worldX.pos
    const lateral = dx * Math.cos(g.angle) - dz * Math.sin(g.angle)
    this.lastLateral = lateral
    return beatenClipFor(c.beatHow ?? 'cleanBeat', lateral, (n) => !!g.layer?.has(n))
  }

  private saveClip(g: ChoreoActor, c: ActionCue): string {
    // (the sim says where the puck met him since 2026-12-07: the reach is to that side;
    // the shot's target used to be the middle of the goal line, 11 ft behind him)
    const aim = c.saveAt ?? c.shotTarget
    const tx = aim ? normXtoWorld(aim.x) : normXtoWorld(c.nx)
    const tz = aim ? normYtoWorld(aim.y) : normYtoWorld(c.ny)
    const dx = tx - g.worldX.pos
    const dz = tz - g.worldZ.pos
    // the goalie's left (catching glove) in world space
    const lateral = dx * Math.cos(g.angle) - dz * Math.sin(g.angle)
    const from = c.shotFrom ? Math.hypot(normXtoWorld(c.shotFrom.x) - g.worldX.pos, normYtoWorld(c.shotFrom.y) - g.worldZ.pos) : 25
    this.lastLateral = lateral
    return saveClipFor(lateral, from, `${c.actorId}@${c.absT.toFixed(2)}`, !!c.rebound, c.saveWith)
  }

  private faceoffTakers(c: ActionCue): ChoreoActor[] {
    // the engine names both centres (winner + loser): take those when they are on the ice
    if (c.loserId) {
      const w = this.find(c.actorId)
      const l = this.find(c.loserId)
      if (w?.layer && l?.layer) return [w, l]
    }
    const fx = normXtoWorld(c.nx)
    const fz = normYtoWorld(c.ny)
    const pick = (team: 'home' | 'away') => {
      let best: ChoreoActor | null = null
      let bd = 16
      for (const a of this.all()) {
        if (a.team !== team || a.rig.goalie || !a.rig.visible || !a.layer) continue
        const d = Math.hypot(a.worldX.pos - fx, a.worldZ.pos - fz)
        if (d < bd) {
          bd = d
          best = a
        }
      }
      return best
    }
    return [pick('home'), pick('away')].filter((a): a is ChoreoActor => a !== null)
  }

  // ── per-frame locomotion + overlay ─────────────────────────────────────────

  /**
   * Hockey stops from the sim's own deceleration: the SMOOTHED speed must fall
   * hard for a sustained ~0.12 s from real skating speed (per-frame speed is
   * noisy — a raw threshold fired a stop every few frames).
   */
  locomotionEvents(actor: ChoreoActor, dt: number, playbackSpeed = 1): void {
    if (!actor.layer || actor.rig.goalie || dt <= 0) return
    actor.stopCooldown = Math.max(0, actor.stopCooldown - dt)
    // velocities are per wall-second; at 2×/4× playback bring them back to game speed
    const sp = Math.hypot(actor.vx, actor.vz) / Math.max(1, playbackSpeed)
    const decel = (actor.lastSpeedFt - sp) / dt
    const was = actor.lastSpeedFt
    actor.lastSpeedFt = sp
    void was
    // owner imports: a push-off clip when a skater gets going from a REAL
    // standstill (≥ 0.5 s below 2 ft/s on the smoothed speed — raw per-frame
    // speed spikes fired it every second or two)
    const ls = actor.loco
    if (ls) {
      const smooth = Math.hypot(ls.vx, ls.vz) / Math.max(1, playbackSpeed)
      if (smooth < 2) ls.still += dt
      else if (smooth > 6) {
        if (ls.still >= 0.5 && actor.stopCooldown === 0 && actor.layer.has('skate_start') && actor.layer.bodyBusy() === 0) {
          actor.layer.play('skate_start')
          actor.stopCooldown = 1.5
        }
        ls.still = 0
      }
    }
    if (decel > 30) {
      if (actor.stopAccum === 0) actor.stopFrom = sp + decel * dt
      actor.stopAccum += dt
    } else actor.stopAccum = 0
    // (not over a swing: a shooter who digs in as he lets go lost his whole follow-through
    // to the stop, and stood with the stick upright like a cane at the release)
    const swinging = actor.layer.playing.some((n) => !CLIPS[n]?.loop && !CLIPS[n]?.bodyOnly)
    if (!swinging && actor.stopCooldown === 0 && actor.stopAccum >= 0.12 && wantsHockeyStop(actor.stopFrom, decel) && actor.layer.bodyBusy() === 0) {
      // a touch slower than authored: the Blender stop swings the hips ~19°/frame
      actor.layer.play('hockey_stop', { speed: 0.8 })
      actor.stopCooldown = 3
      actor.stopAccum = 0
    }
  }

  /** The PoseOverlay for one actor (built once; closes over the actor). */
  overlayFor(actor: ChoreoActor): PoseOverlay {
    const clips = this.locoClips.skater
    const gclips = this.locoClips.goalie
    const loco = this.loco
    const owner = this.ownerLoco
    // Owner imports: the authored skating / stance cycles drive the whole body
    // (torso too), but NOT the skaters' stick and arms: their one-handed carry
    // held the stick out in front like a lance on every skater (owner, reel S1).
    // The stick and hands come from the grip the sim's situation calls for
    // (gripState.ts → athlete.ts); action clips still swing the stick on top.
    // Owner goalies keep their authored stance arms + stick.
    const skate = (B: Record<BoneName, THREE.Bone>, part: 'body' | 'stick' | 'arms', k = 1) => {
      if (clips && !actor.rig.goalie && loco !== 'code' && part === 'body') blendLocomotion(B, clips, actor, loco, owner, part, k)
      if (gclips && actor.rig.goalie && gclips.has('g_stance')) blendGoalieLocomotion(B, gclips, actor, part, k)
    }
    return {
      body: (B) => {
        skate(B, 'body')
        actor.layer?.blendBody(B)
      },
      stick: (B) => {
        if (owner) skate(B, 'stick')
        actor.layer?.blendStick(B)
      },
      arms: (B) => {
        if (owner) skate(B, 'arms')
        actor.layer?.blendArms(B)
      },
      ownsArms: () => !actor.rig.goalie && !!actor.layer?.ownsArms(),
      grip: () => actor.layer?.gripWeights() ?? NO_GRIP,
      // the stick as the playing clips hold it in the hands (rideGrip.ts; skaters with glove data use it)
      ride: () => (actor.rig.goalie || !actor.layer || !actor.rig.restOff ? null : actor.layer.ride(actor.rig.restOff)),
    }
  }
}

/**
 * Phase-locked locomotion from the authored cycles: the clip time is the
 * code's stride phase, so cadence stays locked to the sim's speed.
 *   'clip'   — every locomotion cycle (stride, glide, crossovers, backward)
 *   'hybrid' — the code keeps the forward stride/glide; the clips add
 *              crossovers and backward skating on top.
 */
export function blendLocomotion(
  B: Record<BoneName, THREE.Bone>,
  clips: Map<string, BakedClip>,
  a: ChoreoActor,
  mode: LocoMode,
  owner = false,
  part: 'body' | 'stick' | 'arms' = 'body',
  scale = 1
): void {
  if (scale <= 0.001) return
  const facing = a.angle
  const { st, dt } = locoState(a)
  const vAng = Math.atan2(st.vx, st.vz)
  const sp = Math.hypot(st.vx, st.vz)
  const back = sp > 1 ? Math.max(0, -Math.cos(wrapAngle(vAng - facing))) : 0
  // + = toward the player's left (his +X = (cos θ, −sin θ) in world X/Z)
  const lateral = owner && sp > 1 ? Math.sin(wrapAngle(vAng - facing)) : 0
  const w = locomotionWeights({ speed: a.speedSm, turnRate: a.turnSm, backward: back, decel: st.decel ?? 0, lateral }) as Record<string, number>
  if (owner && clips.has('skate_idle')) {
    // an owner rig idles in its own stance instead of the Blender glide
    w['skate_idle'] = w['skate_glide']!
    w['skate_glide'] = 0
  }
  smoothWeights(st.w, w, dt)
  const ws = st.w as typeof w
  const mask = owner ? 'full' : 'lower'
  const phase01 = a.stridePhase / (2 * Math.PI)
  // Sequential slerps as a normalised weighted average: each clip gets
  // w_i / (W + w_i) where W is the weight already in the blend. In 'hybrid'
  // the code's own stride/glide is the starting W; in 'clip' it is 0 (fully replaced).
  let W = mode === 'hybrid' ? (ws.skate_stride ?? 0) + (ws.skate_glide ?? 0) : 0
  for (const [name, weight] of Object.entries(ws) as Array<[string, number]>) {
    if (mode === 'hybrid' && (name === 'skate_stride' || name === 'skate_glide')) continue
    const clip = clips.get(name)
    if (!clip || weight <= 0.001) continue
    const f = weight / (W + weight)
    W += weight
    blendClip(B as unknown as Record<string, THREE.Bone>, clip, phase01 * clip.duration, true, f * scale, mask, part)
  }
}

/**
 * Owner goalies: stance loop / forward / backward / lateral shuffle by the
 * direction of travel relative to his facing; yields to the code butterfly.
 */
export function blendGoalieLocomotion(
  B: Record<BoneName, THREE.Bone>,
  clips: Map<string, BakedClip>,
  a: ChoreoActor,
  part: 'body' | 'stick' | 'arms' = 'body',
  scale = 1
): void {
  if (scale <= 0.001) return
  const { st, dt } = locoState(a)
  const sp = Math.hypot(st.vx, st.vz)
  const vAng = Math.atan2(st.vx, st.vz)
  const fwd = sp > 0.5 ? Math.cos(wrapAngle(vAng - a.angle)) : 0
  const lat = sp > 0.5 ? Math.sin(wrapAngle(vAng - a.angle)) : 0
  const w = smoothWeights(st.w, goalieLocoWeights(sp, fwd, lat), dt)
  // one integrated cycle phase (s) for the travel clips — cadence follows speed
  st.phase += dt * Math.min(1.5, Math.max(0.6, sp / 8))
  const k = (1 - (a.butterfly ?? 0)) * scale
  if (k <= 0.001) return
  let W = 0
  for (const [name, weight] of Object.entries(w) as Array<[string, number]>) {
    const clip = clips.get(name)
    if (!clip || weight <= 0.001) continue
    const f = weight / (W + weight)
    W += weight
    // animTime only runs while the game clock does (a paused game is a frozen frame)
    const t = name === 'g_stance' ? (a.animTime ?? 0) : st.phase
    blendClip(B as unknown as Record<string, THREE.Bone>, clip, t, true, f * k, 'full', part)
  }
}
