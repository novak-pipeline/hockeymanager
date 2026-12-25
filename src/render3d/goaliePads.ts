/**
 * A goalie's leg pad is a stiff slab strapped to his shin: down in the butterfly it lies on its edge as one straight wall, its top
 * running on past his knee toward the other pad. Ours were skinned to thigh and shin like trousers and bent round the knee like a
 * hose. Here, when the game loads, everything of his gear that hung on the thigh goes to the shin, and the part above the knee is
 * shortened to a real pad's thigh rise. The bones and his poses are not touched.
 */
import { BONE_NAMES } from './athlete'

/** How far a pad stands above the middle of his knee (ft; it was 1.02), and how much of its bend with the thigh is left (share);
 *  `strap` = how far the strap that went round his thigh moves down, to sit on the shin above the other three (ft);
 *  `wing` = the flaps behind the slab that wrapped his thigh fold flat against it: from, to (ft from the knee), and how far forward. */
export const PAD = { rise: 0.95, was: 1.02, give: 0.06, strap: -0.3, wing: [-0.12, 0.06, 0.26] }

/** Moves the points `start` to `start + count` in place; `knee` = the height of his knee as made (ft). */
export function stiffPads(position: Float32Array, weight: Float32Array, bone: Uint16Array, start: number, count: number, knee: number, uv?: ArrayLike<number>): void {
  for (const side of ['L', 'R']) {
    const thigh = BONE_NAMES.indexOf(`thigh_${side}` as (typeof BONE_NAMES)[number]), shin = BONE_NAMES.indexOf(`shin_${side}` as (typeof BONE_NAMES)[number])
    for (let i = start; i < start + count; i++) {
      let from = -1, to = -1
      for (let k = 0; k < 4; k++) if (weight[i * 4 + k]! > 0) { if (bone[i * 4 + k] === thigh) from = i * 4 + k; else if (bone[i * 4 + k] === shin) to = i * 4 + k }
      const y = position[i * 3 + 1]!
      // (the strap is a flat band of its own behind the slab, its paint at the far edge of the pads' patch of the sheet)
      if (uv && from >= 0 && y > knee && y < knee + 0.25 && uv[i * 2]! > 0.885) position[i * 3 + 1] = y + PAD.strap
      else if ((from >= 0 || to >= 0) && y > knee) position[i * 3 + 1] = knee + (y - knee) * (PAD.rise / PAD.was)
      // (left where they were, the flaps stand behind his knee as an empty hoop: nothing of his leg is in them any more)
      if ((from >= 0 || to >= 0) && position[i * 3 + 2]! < PAD.wing[2]!) {
        const t = Math.min(1, Math.max(0, (position[i * 3 + 1]! - knee - PAD.wing[0]!) / (PAD.wing[1]! - PAD.wing[0]!)))
        position[i * 3 + 2]! += (PAD.wing[2]! - position[i * 3 + 2]!) * t * t * (3 - 2 * t)
      }
      if (from < 0) continue
      const moved = weight[from]! * (1 - PAD.give)
      if (to >= 0) { weight[to]! += moved; weight[from]! -= moved; continue }
      // (a point that hung on the thigh alone: the shin takes over its slot, what is left of the thigh a free one)
      const left = weight[from]! - moved, free = [0, 1, 2, 3].map((k) => i * 4 + k).find((k) => weight[k] === 0)
      bone[from] = shin
      if (free !== undefined) { weight[from] = moved; bone[free] = thigh; weight[free] = left }
    }
  }
}
