/**
 * The puck's move in a deke (owner, 2026-12-14: "all the dekes look bad or you can't even tell something is
 * happening"). The deke clips (deke_fb, deke_toedrag, deke_fake, deke_wide) swing the stick, but the carrier's
 * blade is held on the drawn puck (the carry, rink3dRenderer gripFor), and the puck sat at its carry spot: the
 * clip's stick was turned back onto it and nothing moved. Now, while a deke clip plays, the drawn puck itself
 * makes the move and the blade carries it there:
 *   forehandBackhand  pulled across from the forehand side to the backhand side
 *   toeDrag           pulled in toward the skates and back out
 *   shoulderFake      shown one way, then taken the other (the shoulders sell it; the puck moves less)
 *   wide              pushed out wide and ahead, round the man
 * Offsets are in the carrier's forehand frame (ft): +x his forehand side, +z ahead of him. `u` is the clip's
 * progress 0..1; the move eases in and settles back onto the carry spot by the end. Pure: unit-tested.
 */

const s01 = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }

export const DEKE_MOVE = {
  /** The move's share of the clip it eases in over / settles out over. */
  inU: 0.12,
  outU: 0.25,
  fb: { from: 1.45, to: -3.15 },
  toe: { inZ: -1.85, inX: -1.65 },
  fake: { x: 1.95 },
  wide: { x: 2.95, z: 0.45 },
}

export function dekeOffset(kind: string, u: number): { dx: number; dz: number } {
  const env = s01(u / DEKE_MOVE.inU) * (1 - s01((u - (1 - DEKE_MOVE.outU)) / DEKE_MOVE.outU))
  const m = DEKE_MOVE
  switch (kind) {
    case 'through': {
      const pull = Math.sin(Math.PI * s01(u / 0.88))
      return { dx: (0.7 + 0.75 * pull) * env, dz: -2.75 * pull * env }
    }
    case 'toeDrag': {
      const k = Math.sin(Math.PI * s01(u / 0.75))
      return { dx: (1.25 + (m.toe.inX - 1.25) * s01((u - 0.17) / 0.34)) * env, dz: m.toe.inZ * k * env }
    }
    case 'shoulderFake': {
      // shown to one side, then taken across to the other
      return { dx: m.fake.x * Math.sin(2 * Math.PI * s01(u / 0.85)) * env, dz: 0 }
    }
    case 'wide': {
      const k = Math.sin(Math.PI * s01(u / 0.85))
      return { dx: (m.wide.x * k - 0.9 * (1 - k)) * env, dz: m.wide.z * k * env }
    }
    default: {
      // forehand to backhand
      const x = m.fb.from + (m.fb.to - m.fb.from) * s01((u - 0.1) / 0.5)
      return { dx: x * env, dz: 0 }
    }
  }
}

/** The eyes lead the shoulders, then the weight transfers to the other edge. Positive is forehand. */
export function dekeBody(kind: string, u: number) {
  const w = s01(u / 0.21) * s01((1 - u) / 0.25)
  const fake = kind === 'shoulderFake'
  const wide = kind === 'wide'
  const sign = wide ? -1 : 1
  const transfer = (at: number) => sign * w * (1 - 2 * s01((at - 0.21) / 0.4))
  return {
    w, look: transfer(u + 0.13) * (fake ? 0.55 : 0.36),
    turn: transfer(u + 0.05) * (fake ? 0.34 : 0.19),
    shift: transfer(u) * (fake ? 0.32 : 0.23),
    drop: kind === 'through' ? 0.41 : kind === 'toeDrag' ? 0.32 : 0.21,
    open: kind === 'through' ? 0.57 : 0.17,
    release: wide ? s01((u - 0.18) / 0.24) * s01((0.85 - u) / 0.24) : 0,
  }
}

/** In the forehand frame, join the carried puck continuously at both ends.
 * The normal carry can trail the body on a turn, so blend toward a consistent start point. */
export function dekeTarget(kind: string, u: number, carry: { x: number; z: number }) {
  const weight = s01(u / 0.18) * s01((1 - u) / 0.24)
  const tuck = kind === 'through' ? s01((u - 0.08) / 0.35) * s01((0.88 - u) / 0.35) : 0
  const o = dekeOffset(kind, u)
  const base = kind === 'through' ? 2.95 : 2.65
  return {
    grip: { weight, tuck },
    puck: { x: carry.x + (0.94 - carry.x) * weight + o.dx, z: carry.z + (base - carry.z) * weight + o.dz },
  }
}

/** 0 on a blue line, 1 from 3 ft off it: there the puck keeps to the engine's, so the entry seen is the one that was played. */
export const lineFree = (puckX: number): number => s01(Math.abs(Math.abs(puckX) - 25) / 3)

/** How far the drawn puck goes with the blade. `line` 0..1: how free of the blue line it is (1 there too, while no mate is over the line to look offside). */
export function dekeFollow(elapsed: number, span: number, puckX: number, line = lineFree(puckX)): number {
  return s01(elapsed / 0.055) * s01((span + 0.015 - elapsed) / 0.08) * line
}

/**
 * A deke waits for the puck: `onBladeS` after the engine gives it to him he can move it (s). Seen no more than `most` late (the man he beats goes the
 * wrong way at the engine's time), and he has to keep it `keep` long. `rush`: the most a move goes faster to land on the engine's moment.
 * `late`, `nearFt`: one later than that (s) needs a man still that near him at the move itself, or he dekes nobody.
 * `far`, `high`: how far out and how high (ft) his blade still has the puck.
 */
export const DEKE_PUCK = { on: true, onBladeS: 0.2, most: 0.65, keep: 0.3, rush: 1.5, late: 0.15, nearFt: 7, far: 8, high: 1.1 }

/**
 * How much later than its own time a deke is seen (s) and how much faster it goes, or null for none. The engine often names it as he gets the puck,
 * and the clip starts `lead` before: in a third of them he made the move while the pass was still on its way. `has(t, near)`: the engine's puck is
 * his then (`near`: or loose beside him, as he handles it).
 */
export function dekeWait(t: number, lead: number, has: (t: number, near?: boolean) => boolean): { wait: number; rush: number } | null {
  const step = 0.02
  const held = (a: number, b: number): boolean => { for (let k = a; k <= b + 1e-6; k += step) if (!has(k, true)) return false; return true }
  for (let a = t - lead; a <= t + DEKE_PUCK.most; a += step) {
    const rush = Math.min(DEKE_PUCK.rush, Math.max(1, lead / Math.max(1e-3, t - a)))
    const wait = Math.max(0, a + lead / rush - t)
    if (wait > DEKE_PUCK.most) return null
    if (has(a - DEKE_PUCK.onBladeS) && held(a - DEKE_PUCK.onBladeS, a + DEKE_PUCK.keep)) return { wait: wait < 1e-6 ? 0 : wait, rush }
  }
  return null
}

/** One clock for the hands and the weight shift. The engine marks the final
 * second as the move. Keep the backhand through contact instead of resetting. */
export function tryHandle(kind: string | undefined, left: number) {
  const u = Math.max(0, 1 - left)
  const w = s01((2.8 - left) / .5) * s01((left + .06) / .15)
  const phase = (left - (kind ? 1 : 0)) * (kind ? 6.7 : 5.3)
  const beat = Math.cos(phase)
  // Spend a little longer under the body on the shorter backhand arc.
  // Keep the pull ahead of the knees. A longer reach needs a wider target
  // to keep the same sweep once both arms reach their limits.
  const carry = { x: .55 + 1.85 * beat, z: 5.15 - .35 * beat }
  const body = {
    w, turn: .065 * Math.cos(phase - .38), look: .42 * Math.cos(phase - .7),
    shift: .32 * beat, drop: .06, open: .24, release: 0,
  }
  if (!kind || !u) return { w, body, puck: carry }
  const progress = kind === 'forehandBackhand' ? Math.min(.72, u * .94) : u * .73
  const sell = dekeBody(kind, progress)
  const target = dekeTarget(kind, progress, carry)
  const mix = (a: number, b: number) => a + (b - a) * sell.w
  return {
    w, puck: { x: mix(carry.x, target.puck.x * 1.35 + .65 * Math.max(0, target.puck.x)), z: mix(carry.z, 5.25 - .18 * target.puck.x) },
    body: { ...body, shift: mix(body.shift, sell.shift * 1.6),
      turn: mix(body.turn, sell.turn * .3), look: mix(body.look, sell.look) },
  }
}

/** Time in seconds to the release. Ease off the opening pushes and let the
 * last skate recover before the pull. The shot in stride keeps its feet. */
export function approachPush(left: number, duration: number, inStride: boolean): number {
  if (left <= (inStride ? 0 : .65)) return 0
  return .48 + .42 * Math.min(1, Math.max(0, (left / duration - .42) / .22))
}

export function approachCarry(left: number, deke: boolean): number {
  const u = Math.min(1, Math.max(0, (left - (deke ? .17 : .23)) / .4))
  return u * u * (3 - 2 * u)
}

/** Count backwards from a forehand catch. Integrating the change in tempo
 * keeps the hands moving smoothly as the shooter sets up the goalie. */
export function approachHandle(end: { shooter: string; puckControl?: number; deke?: string }, left: number, duration: number) {
  let hash = 0
  for (const c of end.shooter) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
  const style = (Math.imul(hash, 2654435761) >>> 0) / 4294967296
  const skill = s01(((end.puckControl ?? 65) - 45) / 45)
  const t = Math.max(0, left - (end.deke ? 1 : .78))
  const hz = 1.18 + .28 * skill + .14 * style
  const phase = 2 * Math.PI * (hz * t - .2 * Math.min(1, t))
  const width = (.78 + .22 * skill) * (1 - .28 * s01((left / duration - .55) / .32) + .14 * s01(1 - t))
  const beat = Math.cos(phase)
  const sweep = width * (beat - .2 * (1 - beat ** 2))
  const face = Math.max(-1, Math.min(1, Math.sin(phase) * 2.4))
  return { sweep, face, settle: s01((left - .7) / .3), lift: .21 * (1 - face ** 10) * s01(t * 12), weight: s01(t / .26) }
}
