/**
 * Fights meet the hit physics (hitPhysics.ts; notes: docs/PHYSICS-HITS.md).
 * The fight stager (fightChoreo.ts) says when a punch lands and when a man
 * goes down; this turns each into an impact on the ragdoll: a landed punch
 * snaps the head and gives the torso (powered: the clip takes him back), the
 * man who goes down really falls (the same free fall as a knockdown hit).
 * Reads only what the stream already decided; nothing here picks an outcome.
 */
import type { AthleteRig } from './athlete'
import type { HitImpact, HitPhysics } from './hitPhysics'

/** A blow the stager just played (the fist lands / the man drops NOW). */
export interface FightBlow {
  kind: 'punch' | 'down'
  /** The man hit / the man who goes down. */
  on: string
  /** The other fighter. */
  by: string
  heavy: boolean
  /** The fall is a wrestled takedown (he is hauled over sideways), not a punch. */
  takedown?: boolean
  /** A man dropped by a punch: the way that punch was travelling over the ice (the fight solver knows; else straight back from the puncher). */
  dirX?: number
  dirZ?: number
}

/** What the physics needs of a fighter (the renderer's PlayerPose fits). */
export interface BlowActor {
  rig: AthleteRig
  worldX: { pos: number }
  worldZ: { pos: number }
  vx: number
  vz: number
  layer: { span(name: string): number | null } | null
  /** The renderer's facing override (through its facing spring), on the choreographer clock. */
  faceOverride?: { angle: number; until: number } | null
}

/** How long a punch owns the head and torso before the clip has him back (s). */
export const PUNCH_HOLD_S = 0.38
/** The launch of a fight's fall against a knockdown hit's: dropped by a punch / hauled down. He lands by the other man's skates. */
export const DOWN_KICK = { punch: 0.6, takedown: 0.42 } as const

/** The impact for one blow: from the puncher into the man hit. */
export function fightBlowImpact(blow: FightBlow, on: BlowActor, by: BlowActor | null, clock = 0): HitImpact {
  let dx = by ? on.worldX.pos - by.worldX.pos : 0
  let dz = by ? on.worldZ.pos - by.worldZ.pos : 0
  if (Math.hypot(dx, dz) < 0.2) {
    // locked chest to chest on one spot: back the way he is facing away from
    dx = -Math.sin(on.rig.root.rotation.y)
    dz = -Math.cos(on.rig.root.rotation.y)
  }
  const down = blow.kind === 'down'
  if (down && !blow.takedown && blow.dirX !== undefined && blow.dirZ !== undefined && Math.hypot(blow.dirX, blow.dirZ) > 1e-3) {
    dx = blow.dirX
    dz = blow.dirZ
  }
  if (down && blow.takedown) {
    // hauled over the other man's lead leg: mostly to that man's left, a little back
    const n = Math.hypot(dx, dz) || 1
    const bx = dx / n
    const bz = dz / n
    dx = 0.35 * bx + bz
    dz = 0.35 * bz - bx
  }
  return {
    force: down ? 0.85 : blow.heavy ? 1 : 0.55,
    dirX: dx, dirZ: dz, x: on.worldX.pos, z: on.worldZ.pos,
    knockdown: down, boards: false,
    // a fall: until the get-up clip takes over (the same rule as a knockdown hit, choreo.ts)
    holdS: down ? Math.max(0.5, (on.layer?.span('hit_fall') ?? 1.5) - 0.15) : PUNCH_HOLD_S,
    vx: on.vx, vz: on.vz,
    punch: !down,
    ...(down ? { kick: blow.takedown ? DOWN_KICK.takedown : DOWN_KICK.punch } : {}),
    other: by?.rig ?? null,
    // the get-up plays the way he lies (on his back: his head is behind him), as for a knockdown hit
    ...(down ? { onGather: (headYaw: number) => { on.faceOverride = { angle: Math.atan2(Math.sin(headYaw + Math.PI), Math.cos(headYaw + Math.PI)), until: clock + 3.2 } } } : {}),
  }
}

/** Hand one blow to the physics (no physics, or a man off the ice: the clip plays alone). */
export function applyFightBlow(phys: HitPhysics | null, find: (id: string) => BlowActor | null, blow: FightBlow, clock = 0): boolean {
  if (!phys) return false
  const on = find(blow.on)
  if (!on || !on.rig.visible) return false
  return phys.begin(on.rig, blow.on, fightBlowImpact(blow, on, find(blow.by), clock))
}
