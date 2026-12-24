/**
 * The animation catalogue: runtime metadata for every Blender-authored clip
 * (scripts/blender/clips.py) and the PURE selection rules that decide which
 * clip an event cue plays. No THREE here, so all of it is unit-tested.
 *
 * Layering (see animLayer.ts):
 *   mask  'upper' — spine/chest/neck/head, shoulders, arms, stick: plays over
 *                   the code-driven skating legs (shots, passes, stickhandling)
 *         'lower' — hips + legs only (locomotion variants)
 *         'full'  — everything but the root (hits, falls, celebrations, goalie saves)
 *   hands 'stick' — the clip drives the STICK; both hands are re-solved onto it
 *                   with the renderer's IK every frame (hands never leave the
 *                   stick however the layers blend)
 *         'clip'  — the clip's own arm rotations (hands off the stick: fist
 *                   pumps, arms up, falls)
 */

/** 'arms' = the shoulders, arms, hands and the stick only (a base hold: the torso stays the skating clip's own). */
export type ClipMask = 'upper' | 'lower' | 'full' | 'arms'
export type ClipHands = 'stick' | 'clip'

export interface ClipMeta {
  mask: ClipMask
  hands: ClipHands
  /** Loops (locomotion, idles) — sampled by phase or wrapped time. */
  loop?: boolean
  /** Measured travel in feet per second at the recorded frame rate. */
  groundSpeed?: number
  /** Seconds into the clip where the impact / release happens. */
  contact?: number
  /** Blend-in / blend-out seconds. */
  fadeIn: number
  fadeOut: number
  /** Hold the last frame until something else takes over (e.g. lying on the ice). */
  hold?: number
  /** Chain into this clip when finished (hit_fall → getup). */
  next?: string
  /**
   * Which hands hold the stick while this clip plays (hands 'stick' clips):
   * the renderer locks them onto the shaft (athlete.ts lockGrips). Default both.
   */
  grip?: 'both' | 'R'
  /**
   * Locomotion moments (a hockey stop, a push-off): the clip moves the body
   * only; the stick and hands stay in the grip the sim's situation calls for
   * (gripState.ts). The owner's one-handed versions held the stick out in
   * front like a lance on every start and stop.
   */
  bodyOnly?: boolean
  /**
   * A base hold (the two-handed skating hold, the carrier's hold): it sits UNDER
   * every other clip and stays on, so an action fades in from it and back out to
   * it (animLayer.ts play). Only another base replaces it.
   */
  base?: boolean
  goalie?: boolean
  /**
   * Slot only an OWNER import fills (scripts/blender/import_owner_assets.py);
   * the Blender build doesn't author it. `fallback` plays instead when missing.
   */
  ownerOnly?: boolean
  fallback?: string
  /**
   * Video-mocap clip (scripts/blender/mocap.py, docs/MOCAP-PIPELINE.md): the
   * slot it can stand in for. Off by default; withMocapClips() swaps it in.
   */
  mocapFor?: string
}

const f = (frame: number) => frame / 30

export const CLIPS: Record<string, ClipMeta> = {
  mc_carryA: { mask: 'full', hands: 'clip', loop: true, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_carryB: { mask: 'full', hands: 'clip', loop: true, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_carryC: { mask: 'full', hands: 'clip', loop: true, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_edges: { mask: 'full', hands: 'clip', loop: true, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_wide: { mask: 'full', hands: 'clip', loop: true, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_approach: { mask: 'full', hands: 'clip', loop: true, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_strideIn: { mask: 'full', hands: 'clip', loop: true, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_glide: { mask: 'full', hands: 'clip', loop: true, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_back_loop: { mask: 'full', hands: 'clip', loop: true, groundSpeed: 3.2, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_xover_loop: { mask: 'full', hands: 'clip', loop: true, groundSpeed: 16.5, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_xover_mirror: { mask: 'full', hands: 'clip', loop: true, groundSpeed: 16.5, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_xstop_loop: { mask: 'full', hands: 'clip', loop: true, groundSpeed: 21, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_xstop_mirror: { mask: 'full', hands: 'clip', loop: true, groundSpeed: 21, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_xover: { mask: 'full', hands: 'clip', fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_xstop: { mask: 'full', hands: 'clip', fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_back: { mask: 'full', hands: 'clip', fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_turnA: { mask: 'full', hands: 'clip', contact: f(42), fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_turnB: { mask: 'full', hands: 'clip', fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_shot: { mask: 'full', hands: 'clip', contact: f(39), fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  mc_stride: { mask: 'full', hands: 'clip', fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  // Red line relative to hips, frames 25–50: ~1100 px at 355 px/m in 25/30 s.
  mc_stride_loop: { mask: 'full', hands: 'clip', loop: true, groundSpeed: 12.2, fadeIn: 0, fadeOut: 0.1, ownerOnly: true },
  // ── locomotion (phase-locked to the sim's speed; lower body) ──
  skate_stride: { mask: 'lower', hands: 'stick', loop: true, fadeIn: 0.2, fadeOut: 0.2 },
  skate_glide: { mask: 'lower', hands: 'stick', loop: true, fadeIn: 0.25, fadeOut: 0.25 },
  skate_crossover_L: { mask: 'lower', hands: 'stick', loop: true, fadeIn: 0.2, fadeOut: 0.25 },
  skate_crossover_R: { mask: 'lower', hands: 'stick', loop: true, fadeIn: 0.2, fadeOut: 0.25 },
  skate_back: { mask: 'lower', hands: 'stick', loop: true, fadeIn: 0.25, fadeOut: 0.25 },
  // (owner imports fill these with one-handed skating clips: the body only — the grip holds the stick)
  hockey_stop: { mask: 'full', hands: 'stick', grip: 'R', bodyOnly: true, fadeIn: 0.28, fadeOut: 0.25 },
  stickhandle: { mask: 'upper', hands: 'stick', loop: true, fadeIn: 0.2, fadeOut: 0.2 },
  // ── puck skills ──
  // shots: two variants per release type (shotClipFor); film study item 12
  shot_wrist: { mask: 'upper', hands: 'stick', contact: f(11), fadeIn: 0.12, fadeOut: 0.2 },
  shot_wrist_b: { mask: 'upper', hands: 'stick', contact: f(9), fadeIn: 0.12, fadeOut: 0.2 },
  shot_snap: { mask: 'upper', hands: 'stick', contact: f(5), fadeIn: 0.08, fadeOut: 0.18 },
  shot_snap_b: { mask: 'upper', hands: 'stick', contact: f(5), fadeIn: 0.08, fadeOut: 0.18 },
  shot_slap: { mask: 'full', hands: 'stick', contact: f(19), fadeIn: 0.22, fadeOut: 0.22 },
  shot_slap_b: { mask: 'full', hands: 'stick', contact: f(20), fadeIn: 0.22, fadeOut: 0.22 },
  shot_onetimer: { mask: 'upper', hands: 'stick', contact: f(7), fadeIn: 0.12, fadeOut: 0.2 },
  shot_onetimer_knee: { mask: 'full', hands: 'stick', contact: f(8), fadeIn: 0.2, fadeOut: 0.3 },
  shot_backhand: { mask: 'upper', hands: 'stick', contact: f(8), fadeIn: 0.1, fadeOut: 0.2 },
  shot_tip: { mask: 'upper', hands: 'stick', contact: f(4), fadeIn: 0.08, fadeOut: 0.18 },
  pass: { mask: 'upper', hands: 'stick', contact: f(7), fadeIn: 0.15, fadeOut: 0.18 },
  // one-handed lunge with the stick at full reach (film P2)
  poke: { mask: 'full', hands: 'stick', grip: 'R', contact: f(6), fadeIn: 0.08, fadeOut: 0.25 },
  // dekes — `contact` = the moment the blade crosses the man (the move "beats" him there)
  deke_fb: { mask: 'upper', hands: 'stick', contact: f(9), fadeIn: 0.1, fadeOut: 0.2 },
  deke_toedrag: { mask: 'upper', hands: 'stick', contact: f(10), fadeIn: 0.1, fadeOut: 0.2 },
  deke_fake: { mask: 'upper', hands: 'stick', contact: f(10), fadeIn: 0.1, fadeOut: 0.2 },
  deke_wide: { mask: 'upper', hands: 'stick', contact: f(5), fadeIn: 0.12, fadeOut: 0.2 },
  faceoff_crouch: { mask: 'full', hands: 'stick', loop: true, fadeIn: 0.5, fadeOut: 0.3 },
  faceoff_draw: { mask: 'full', hands: 'stick', contact: f(4), fadeIn: 0.1, fadeOut: 0.2 },
  faceoff_tieup: { mask: 'full', hands: 'stick', contact: f(4), fadeIn: 0.1, fadeOut: 0.2 },
  faceoff_wing: { mask: 'full', hands: 'stick', loop: true, fadeIn: 0.55, fadeOut: 0.35 },
  // the linesman (a stick-less skater rig): arms at rest over the skating legs, and the drop
  official_arms: { mask: 'upper', hands: 'clip', loop: true, fadeIn: 0.3, fadeOut: 0.3 },
  official_drop: { mask: 'full', hands: 'clip', contact: f(8), fadeIn: 0.15, fadeOut: 0.3 },
  official_separate: { mask: 'upper', hands: 'clip', loop: true, fadeIn: 0.25, fadeOut: 0.35 },
  // ── fights (fightChoreo.ts): upper body over the skating legs, fists, no stick ──
  fight_drop: { mask: 'upper', hands: 'clip', fadeIn: 0.1, fadeOut: 0.25 },
  fight_stance: { mask: 'upper', hands: 'clip', loop: true, fadeIn: 0.25, fadeOut: 0.25 },
  fight_grab: { mask: 'upper', hands: 'clip', loop: true, fadeIn: 0.2, fadeOut: 0.25 },
  fight_punch_R: { mask: 'upper', hands: 'clip', contact: f(8), fadeIn: 0.08, fadeOut: 0.2 },
  fight_punch_L: { mask: 'upper', hands: 'clip', contact: f(7), fadeIn: 0.08, fadeOut: 0.2 },
  fight_hit_react: { mask: 'upper', hands: 'clip', contact: 0, fadeIn: 0.04, fadeOut: 0.25 },
  fight_clinch: { mask: 'upper', hands: 'clip', loop: true, fadeIn: 0.3, fadeOut: 0.3 },
  // ── hitting ──
  // (body only: the man keeps his stick in both hands; with the clip's own arms it stood up beside him with nobody holding it)
  check: { mask: 'full', hands: 'stick', contact: f(8), fadeIn: 0.1, fadeOut: 0.2 },
  check_boards: { mask: 'full', hands: 'stick', bodyOnly: true, contact: f(8), fadeIn: 0.1, fadeOut: 0.3 },
  hit_stagger: { mask: 'upper', hands: 'stick', contact: 0, fadeIn: 0.04, fadeOut: 0.2 },
  hit_stumble: { mask: 'full', hands: 'stick', bodyOnly: true, contact: 0, fadeIn: 0.05, fadeOut: 0.3 },
  hit_fall: { mask: 'full', hands: 'clip', contact: 0, fadeIn: 0.05, fadeOut: 0.1, hold: 0.8, next: 'getup' },
  getup: { mask: 'full', hands: 'clip', fadeIn: 0.1, fadeOut: 0.4 },
  // directional reactions: pushed from behind (forward) / to his left / to his right
  hit_stumble_fwd: { mask: 'full', hands: 'stick', bodyOnly: true, contact: 0, fadeIn: 0.05, fadeOut: 0.3 },
  hit_fall_fwd: { mask: 'full', hands: 'clip', contact: 0, fadeIn: 0.05, fadeOut: 0.1, hold: 0.6, next: 'getup_knees' },
  getup_knees: { mask: 'full', hands: 'clip', fadeIn: 0.1, fadeOut: 0.4 },
  hit_fall_side_L: { mask: 'full', hands: 'clip', contact: 0, fadeIn: 0.05, fadeOut: 0.1, hold: 0.5, next: 'getup' },
  hit_fall_side_R: { mask: 'full', hands: 'clip', contact: 0, fadeIn: 0.05, fadeOut: 0.1, hold: 0.5, next: 'getup' },
  pinned_boards: { mask: 'full', hands: 'stick', bodyOnly: true, contact: 0, fadeIn: 0.05, fadeOut: 0.3 },
  // ── celebrations & broadcast moments ──
  celly_fistpump: { mask: 'upper', hands: 'clip', fadeIn: 0.15, fadeOut: 0.3 },
  celly_armsup: { mask: 'full', hands: 'clip', fadeIn: 0.15, fadeOut: 0.35 },
  // the scorer's (scripts/blender/celly.py, keyed from footage): down on one knee and sliding; an upright one-leg glide.
  // (no fades: rink3dRenderer.ts cellySeam carries him in and out with the stick in his glove; a fade pulls the two apart)
  celly_knee: { mask: 'full', hands: 'clip', fadeIn: 1 / 120, fadeOut: 1 / 120 },
  celly_pump: { mask: 'full', hands: 'clip', fadeIn: 1 / 120, fadeOut: 1 / 120 },
  // (Max's picks, 2026-12-22: three one-knee slides, and simple ones on his feet)
  celly_swipe: { mask: 'full', hands: 'clip', fadeIn: 1 / 120, fadeOut: 1 / 120 },
  celly_drag: { mask: 'full', hands: 'clip', fadeIn: 1 / 120, fadeOut: 1 / 120 },
  celly_snipe: { mask: 'full', hands: 'clip', fadeIn: 1 / 120, fadeOut: 1 / 120 },
  celly_up: { mask: 'full', hands: 'clip', fadeIn: 1 / 120, fadeOut: 1 / 120 },
  celly_point: { mask: 'full', hands: 'clip', fadeIn: 1 / 120, fadeOut: 1 / 120 },
  celly_raise: { mask: 'full', hands: 'clip', fadeIn: 1 / 120, fadeOut: 1 / 120 },
  celly_ear: { mask: 'full', hands: 'clip', fadeIn: 1 / 120, fadeOut: 1 / 120 },
  celly_outta: { mask: 'full', hands: 'clip', fadeIn: 1 / 120, fadeOut: 1 / 120 },
  celly_hug: { mask: 'full', hands: 'clip', fadeIn: 0.25, fadeOut: 0.35 },
  rookie_lap: { mask: 'full', hands: 'clip', loop: true, fadeIn: 0.3, fadeOut: 0.3 },
  salute: { mask: 'upper', hands: 'clip', fadeIn: 0.3, fadeOut: 0.4 },
  bench_standup: { mask: 'full', hands: 'clip', fadeIn: 0.05, fadeOut: 0.3 },
  // ── goalie ──
  g_stance: { mask: 'full', hands: 'clip', loop: true, fadeIn: 0.3, fadeOut: 0.3, goalie: true },
  g_butterfly: { mask: 'full', hands: 'clip', contact: f(4), fadeIn: 0.05, fadeOut: 0.25, goalie: true },
  g_glove_save: { mask: 'full', hands: 'clip', contact: f(4), fadeIn: 0.05, fadeOut: 0.25, goalie: true },
  g_blocker_save: { mask: 'full', hands: 'clip', contact: f(4), fadeIn: 0.05, fadeOut: 0.25, goalie: true },
  g_pad_save: { mask: 'full', hands: 'clip', contact: f(4), fadeIn: 0.05, fadeOut: 0.3, goalie: true },
  g_scramble: { mask: 'full', hands: 'clip', contact: f(8), fadeIn: 0.08, fadeOut: 0.3, goalie: true },
  g_dejected: { mask: 'full', hands: 'clip', fadeIn: 0.4, fadeOut: 0.5, hold: 1.5, goalie: true },

  // owner-import slots (the Blender fallback covers them otherwise)
  skate_idle: { mask: 'lower', hands: 'stick', loop: true, fadeIn: 0.3, fadeOut: 0.3, ownerOnly: true, fallback: 'skate_glide' },
  skate_start: { mask: 'full', hands: 'stick', grip: 'R', bodyOnly: true, fadeIn: 0.2, fadeOut: 0.3, ownerOnly: true },
  // The neutral two-hand hold, as the pack's artist posed it (its Shooting clip, frame 27; the owner picked
  // frames 25-29 as the reference, 2026-12-05): hands 2.4 ft apart and out in front of the hips. Played under
  // everything while he skates with both hands on the stick; the live arm solve could not make this pose
  // (it bunched the hands in his lap, the stick through his thighs).
  // (arms only since 2026-12-06: as an upper-body clip it froze the torso and head in the pack's shooting
  // stance over the skating legs; the stick rides in its hands and keeps its own tilt - rideGrip.ts)
  hold_two: { mask: 'upper', hands: 'stick', loop: true, base: true, fadeIn: 0.3, fadeOut: 0.25, ownerOnly: true },
  // the carrier's hold (clips.py hold_carry): the top hand back at his hip so the blade reaches the puck
  hold_carry: { mask: 'upper', hands: 'stick', loop: true, base: true, fadeIn: 0.25, fadeOut: 0.2 },
  g_pad_save_L: { mask: 'full', hands: 'clip', contact: f(4), fadeIn: 0.05, fadeOut: 0.3, goalie: true, ownerOnly: true, fallback: 'g_pad_save' },
  g_pad_save_R: { mask: 'full', hands: 'clip', contact: f(4), fadeIn: 0.05, fadeOut: 0.3, goalie: true, ownerOnly: true, fallback: 'g_pad_save' },
  g_skate_fwd: { mask: 'lower', hands: 'clip', loop: true, fadeIn: 0.3, fadeOut: 0.3, goalie: true, ownerOnly: true },
  g_skate_back: { mask: 'lower', hands: 'clip', loop: true, fadeIn: 0.3, fadeOut: 0.3, goalie: true, ownerOnly: true },
  g_shuffle_L: { mask: 'lower', hands: 'clip', loop: true, fadeIn: 0.25, fadeOut: 0.25, goalie: true, ownerOnly: true },
  g_shuffle_R: { mask: 'lower', hands: 'clip', loop: true, fadeIn: 0.25, fadeOut: 0.25, goalie: true, ownerOnly: true },

  // ── video mocap pilot (Pexels footage → MediaPipe → scripts/blender/mocap.py) ──
  // Same layering as the slot each stands in for; contact = the measured release.
  mocap_skate_stride: { mask: 'lower', hands: 'stick', loop: true, fadeIn: 0.2, fadeOut: 0.2, mocapFor: 'skate_stride' },
  mocap_stickhandle: { mask: 'upper', hands: 'stick', loop: true, fadeIn: 0.2, fadeOut: 0.2, mocapFor: 'stickhandle' },
  mocap_shot_wrist: { mask: 'upper', hands: 'stick', contact: f(13), fadeIn: 0.12, fadeOut: 0.2, mocapFor: 'shot_wrist' },
}

/**
 * The clip map with every video-mocap clip standing in for its slot (the
 * renderer's `mocap` option). The slot keeps its name, so every rule keyed on
 * it (stickhandle's puck hold, grounded clips, shot selection) still applies;
 * the mocap clip's own contact frame travels with it. Slots whose mocap clip
 * the map lacks are left alone.
 */
export function withMocapClips<T extends { contact?: number }>(clips: ReadonlyMap<string, T>): Map<string, T> {
  const out = new Map(clips)
  for (const [name, m] of Object.entries(CLIPS)) {
    const clip = m.mocapFor ? clips.get(name) : undefined
    if (!clip || !m.mocapFor) continue
    out.set(m.mocapFor, m.contact !== undefined ? { ...clip, contact: m.contact } : clip)
  }
  return out
}

/** Clips the Blender build authors (owner-only slots excluded). */
export const SKATER_CLIPS = Object.keys(CLIPS).filter((k) => !CLIPS[k]!.goalie && !CLIPS[k]!.ownerOnly)
export const GOALIE_CLIPS = Object.keys(CLIPS).filter((k) => CLIPS[k]!.goalie && !CLIPS[k]!.ownerOnly)

// ── masks ───────────────────────────────────────────────────────────────────

const UPPER = new Set([
  'spine', 'chest', 'neck', 'head',
  'shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L',
  'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R',
  'stick', 'stick_blade',
])
const LOWER = new Set(['hips', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R'])
const ARMS = new Set(['shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L', 'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R'])

/** How much of a clip with this mask reaches `bone` (0..1). */
export function maskWeight(mask: ClipMask, bone: string): number {
  if (bone === 'root') return 0
  if (mask === 'full') return 1
  if (mask === 'upper') return UPPER.has(bone) ? 1 : 0
  if (mask === 'arms') return ARMS.has(bone) || bone === 'stick' || bone === 'stick_blade' ? 1 : 0
  return LOWER.has(bone) ? 1 : 0
}

export const isArmBone = (bone: string) => ARMS.has(bone)

/** Blend weight of a one-shot clip at time t (fade in, hold, fade out). */
export function envelope(t: number, duration: number, fadeIn: number, fadeOut: number, hold = 0): number {
  if (t < 0) return 0
  const end = duration + hold
  if (t >= end) return 0
  const a = fadeIn > 0 ? Math.min(1, t / fadeIn) : 1
  const b = fadeOut > 0 ? Math.min(1, (end - t) / fadeOut) : 1
  const w = Math.min(a, b)
  return w * w * (3 - 2 * w)
}

// ── selection rules (event cue → clip) ──────────────────────────────────────

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** Stable 0..1 hash of an id (variety without randomness — replays look identical). */
export function hash01(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 10007) / 10007
}

export type ShotClip =
  | 'shot_wrist' | 'shot_wrist_b' | 'shot_snap' | 'shot_snap_b' | 'shot_slap' | 'shot_slap_b'
  | 'shot_onetimer' | 'shot_onetimer_knee' | 'shot_backhand' | 'shot_tip'

/** The clip variants for each release type the agent engine names (shot.shotType). */
export const SHOT_VARIANTS: Readonly<Record<string, readonly ShotClip[]>> = {
  wrist: ['shot_wrist', 'shot_wrist_b'],
  snap: ['shot_snap', 'shot_snap_b'],
  slap: ['shot_slap', 'shot_slap_b'],
  oneTimer: ['shot_onetimer', 'shot_onetimer_knee'],
  backhand: ['shot_backhand'],
  tip: ['shot_tip'],
}

/**
 * The shot clip. The agent engine names the release type (`shotType`); the
 * classic engine doesn't, so it is inferred: a pass that arrives within
 * `oneTimerWindow` seconds before the shot is a one-timer, from the point
 * (>= 45 ft out) a slapshot, a quick release in close a snap, else a wrist shot.
 * `key` (player + shot) picks a variant deterministically — replays look the same.
 */
export function shotClipFor(distToNetFt: number, sincePassS: number | null, oneTimerWindow = 0.8, shotType?: string, key = ''): ShotClip {
  let type = shotType && SHOT_VARIANTS[shotType] ? shotType : undefined
  if (!type) {
    if (shotType === 'deflection') type = 'tip'
    else if (sincePassS !== null && sincePassS >= 0 && sincePassS <= oneTimerWindow) type = 'oneTimer'
    else if (distToNetFt >= 45) type = 'slap'
    else if (key && distToNetFt < 25 && hash01(key + '#snap') < 0.4) type = 'snap'
    else type = 'wrist'
  }
  const v = SHOT_VARIANTS[type]!
  // the second variant is the rarer one (a one-knee one-timer, a point slapper's big wind-up)
  return v.length > 1 && key && hash01(key + '#v') < 0.35 ? v[1]! : v[0]!
}

/**
 * Save type from where the shot arrives relative to the goalie: `lateral` is
 * the puck's offset to the goalie's LEFT (catching-glove side) in feet. The
 * agent engine names the save (WORK-QUEUE W, 2026-12-22: `saveWith` - glove,
 * blocker, chest, pad, stick - from the height the shot came in at); older
 * streams carry no height, so then it comes from the shooter's distance (point
 * shots come in higher) and a stable hash for variety.
 */
export function saveClipFor(lateralFt: number, shotDistFt: number, id: string, rebound: boolean, saveWith?: string): string {
  const h = hash01(id)
  if (rebound && Math.abs(lateralFt) > 2.5 && h < 0.5) return 'g_scramble'
  switch (saveWith) {
    case 'glove': return 'g_glove_save'
    case 'blocker': return 'g_blocker_save'
    case 'chest':
    case 'stick': return 'g_butterfly'
    case 'pad': return Math.abs(lateralFt) < 0.8 ? 'g_butterfly' : 'g_pad_save'
  }
  const high = h + smooth(20, 55, shotDistFt) * 0.4 > 0.72
  if (Math.abs(lateralFt) < 0.8) return high ? 'g_glove_save' : 'g_butterfly'
  if (high) return lateralFt > 0 ? 'g_glove_save' : 'g_blocker_save'
  return 'g_pad_save'
}

/** Distance (ft) from a world point to the boards of the 200×85 rink with 28 ft corners (negative = outside). */
export function distToBoards(wx: number, wz: number): number {
  const r = 28
  const qx = Math.abs(wx) - (100 - r)
  const qz = Math.abs(wz) - (42.5 - r)
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qz, 0))
  const inside = Math.min(Math.max(qx, qz), 0)
  return -(outside + inside - r)
}

export const BOARDS_PIN_FT = 6

export interface HitPlan {
  hitter: string
  target: string
  /** 0..1 — how hard the contact is. */
  hardness: number
  pinned: boolean
}

/** Which way the hit pushes the target, in HIS frame (the impulse's direction). */
export type HitPush = 'back' | 'forward' | 'left' | 'right'

/**
 * The push direction in the target's frame from the impulse's world direction
 * (dx, dz) and his facing (rad; his front = (sin a, cos a), his left = (cos a, −sin a)).
 */
export function hitPushDir(dx: number, dz: number, facing: number): HitPush {
  const fwd = dx * Math.sin(facing) + dz * Math.cos(facing)
  const left = dx * Math.cos(facing) - dz * Math.sin(facing)
  if (Math.abs(fwd) >= Math.abs(left)) return fwd >= 0 ? 'forward' : 'back'
  return left >= 0 ? 'left' : 'right'
}

/**
 * A hit from the relative speed at contact (ft/s) and where it happens.
 * Near the boards the hitter PINS (check_boards / pinned_boards); in open ice
 * the target staggers (light), stumbles (medium) or goes down and gets up
 * (hard) — in the direction the impulse pushes him (film C3: hit from the
 * front he falls backward, feet out; from behind he pitches forward onto his
 * knees; from the side he goes down on his hip). The agent engine's
 * `knockdown` decides the fall outright when present (true: he goes down, even
 * against the boards — folding into them; false: he stays up), and its
 * `pinned` whether a boards hit pins him (false: he bounces off it).
 */
export function hitPlan(relSpeedFtS: number, boardsDistFt: number, force?: number, kind?: 'boards' | 'openIce' | 'finish' | 'battle', push: HitPush = 'back', knockdown?: boolean, pinned?: boolean): HitPlan {
  const hardness = force !== undefined ? Math.min(1, Math.max(0, force)) : Math.min(1, Math.max(0, (relSpeedFtS - 4) / 22))
  const fall = { back: 'hit_fall', forward: 'hit_fall_fwd', left: 'hit_fall_side_L', right: 'hit_fall_side_R' }[push]
  const stumble = push === 'forward' ? 'hit_stumble_fwd' : 'hit_stumble'
  // a battle is two bodies leaning on each other: a shove, never a knockdown
  if (kind === 'battle' && knockdown !== true) return { hitter: 'check', target: 'hit_stagger', hardness: Math.min(hardness, 0.4), pinned: false }
  const onBoards = kind ? kind === 'boards' : boardsDistFt <= BOARDS_PIN_FT
  // the agent engine says whether the boards hit pinned him; one that didn't
  // (he bounced off, or it was a glancing rub) reacts like an open-ice hit
  if (onBoards && pinned === false && knockdown !== true) {
    const t = hardness < 0.35 ? 'hit_stagger' : stumble
    return { hitter: 'check_boards', target: t, hardness, pinned: false }
  }
  if (onBoards) {
    // knocked down on the wall: chest to the glass, he folds and slides down it (film C1)
    if (knockdown === true) return { hitter: 'check_boards', target: 'hit_fall_fwd', hardness, pinned: true }
    return { hitter: 'check_boards', target: 'pinned_boards', hardness, pinned: true }
  }
  let target = hardness < 0.35 ? 'hit_stagger' : hardness < 0.7 ? stumble : fall
  if (knockdown === true) target = fall
  else if (knockdown === false && target === fall) target = stumble
  return { hitter: 'check', target, hardness, pinned: false }
}

/** The scorer's celebration (stable per player: a guy has "his" celebration). */
export type ScorerClip = 'celly_knee' | 'celly_pump'
export function celebrationFor(playerId: string): ScorerClip {
  return hash01(playerId + '#celly') < 0.6 ? 'celly_knee' : 'celly_pump'
}

export interface LocoState {
  /** -1..1 sideways share of the velocity relative to facing (+ = toward the player's left). */
  lateral?: number
  /** 0..1 normalised speed. */
  speed: number
  /** Heading change rate (rad/s, + = turning left). */
  turnRate: number
  /** 0..1 how much the skater is backing up (facing away from his velocity). */
  backward: number
  /** Deceleration (ft/s², >= 0) — above ~2 the skater coasts into a glide. */
  decel: number
}

/**
 * Lower-body locomotion weights for the Blender clips (sum = 1). Continuous in
 * every input so nothing pops at a threshold.
 */
export function locomotionWeights(s: LocoState): Record<'skate_stride' | 'skate_glide' | 'skate_crossover_L' | 'skate_crossover_R' | 'skate_back', number> {
  const moving = smooth(0.08, 0.35, s.speed)
  const back = s.backward * smooth(0.05, 0.2, s.speed)
  const lat = s.lateral ?? 0
  const turnMag = Math.max(smooth(0.9, 1.8, Math.abs(s.turnRate)), smooth(0.35, 0.75, Math.abs(lat)))
  const turnLeft = Math.abs(lat) > smooth(0.9, 1.8, Math.abs(s.turnRate)) ? lat > 0 : s.turnRate > 0
  const turn = turnMag * smooth(0.2, 0.45, s.speed) * (1 - back)
  const fwd = 1 - back - turn
  // coasting (slowing down, not pushing): the skates glide instead of striding (film S6)
  const coast = smooth(2, 6, s.decel)
  const stride = fwd * moving * (1 - coast)
  const glide = fwd * (1 - moving * (1 - coast))
  return {
    skate_stride: stride,
    skate_glide: glide,
    skate_crossover_L: turnLeft ? turn : 0,
    skate_crossover_R: turnLeft ? 0 : turn,
    skate_back: back,
  }
}

/** A hard stop: decelerating fast from speed. */
export function wantsHockeyStop(speedFtS: number, decelFtS2: number): boolean {
  return speedFtS > 16 && decelFtS2 > 30
}

/**
 * The goalie's clip on a GOAL (2026-12-07): the attempt that matches how the
 * sim says he was beaten (GoalBeat.how). `lateralFt`: where the puck went in,
 * to his LEFT (catching glove) in feet. `has` says which clips the rig carries.
 */
export function beatenClipFor(how: string, lateralFt: number, has: (clip: string) => boolean = () => false): string {
  const pad = has('g_pad_save_L') ? (lateralFt > 0 ? 'g_pad_save_L' : 'g_pad_save_R') : 'g_pad_save'
  if (how === 'downAndOut') return 'g_scramble'
  if (how === 'moving' || how === 'deked') return pad
  if (how === 'screened' || how === 'tipped') return 'g_butterfly'
  return lateralFt > 0 ? 'g_glove_save' : 'g_blocker_save'
}

/**
 * Goalie locomotion weights for owner imports (sum = 1): the stance loop at
 * rest, forward / backward skating or a lateral shuffle by the direction of
 * the velocity relative to his facing. `fwd`/`lat` are -1..1 shares.
 */
export function goalieLocoWeights(speedFtS: number, fwd: number, lat: number): Record<'g_stance' | 'g_skate_fwd' | 'g_skate_back' | 'g_shuffle_L' | 'g_shuffle_R', number> {
  const moving = smooth(1.5, 5, speedFtS)
  const f = Math.max(0, fwd)
  const b = Math.max(0, -fwd)
  const l = Math.max(0, lat)
  const r = Math.max(0, -lat)
  const tot = f + b + l + r || 1
  return {
    g_stance: 1 - moving,
    g_skate_fwd: (moving * f) / tot,
    g_skate_back: (moving * b) / tot,
    g_shuffle_L: (moving * l) / tot,
    g_shuffle_R: (moving * r) / tot,
  }
}
