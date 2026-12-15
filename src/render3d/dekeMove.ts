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
  fb: { from: 0.7, to: -1.5 },
  toe: { inZ: -1.1, inX: -0.6 },
  fake: { x: 0.8 },
  wide: { x: 2.1, z: 0.9 },
}

export function dekeOffset(kind: string, u: number): { dx: number; dz: number } {
  const env = s01(u / DEKE_MOVE.inU) * (1 - s01((u - (1 - DEKE_MOVE.outU)) / DEKE_MOVE.outU))
  const m = DEKE_MOVE
  switch (kind) {
    case 'toeDrag': {
      const k = Math.sin(Math.PI * s01(u / 0.75))
      return { dx: m.toe.inX * k * env, dz: m.toe.inZ * k * env }
    }
    case 'shoulderFake': {
      // shown to one side, then taken across to the other
      return { dx: m.fake.x * Math.sin(2 * Math.PI * s01(u / 0.85)) * env, dz: 0 }
    }
    case 'wide': {
      const k = Math.sin(Math.PI * s01(u / 0.85))
      return { dx: m.wide.x * k * env, dz: m.wide.z * k * env }
    }
    default: {
      // forehand to backhand
      const x = m.fb.from + (m.fb.to - m.fb.from) * s01((u - 0.1) / 0.5)
      return { dx: x * env, dz: 0 }
    }
  }
}
