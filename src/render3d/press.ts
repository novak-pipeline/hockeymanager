/**
 * Cloth that gives way (the whole bought skater, follow.ts): where the stick's shaft crosses his pants or sweater the cloth is
 * pressed in under it, and the front of the hem lies over a raised thigh. The hold, the arms and the bones are not touched.
 * follow.ts writes what is needed into spare bone slots each frame (PRESS_SLOTS vec4s, in the mesh's own space); the vertex
 * shader (PRESS_GLSL) and `press` (tests, mesh-through.mjs) are the same rule.
 */

/** 0 shaft's butt (w: 1 when he has a stick), 1 its heel, 2 the way up his trunk, 3-6 left hip, knee, right hip, knee, 7-12 which way is out, by region, 13 and 14 from the left and right wrist to the shaft (w: how much it counts). */
export const PRESS_SLOTS = 16
/** The regions: 0 hips, 1 chest, 2 and 3 thighs, 4 and 5 shins; -1 = never pressed (arms, head, hands, feet). */
export function pressRegion(bone: string): number {
  if (/^(Root|Hips|Spine)$/.test(bone)) return 0
  if (/^(Chest|UpperChest|LeftShoulder|RightShoulder)$/.test(bone)) return 1
  const leg = /^(Left|Right)(Upper|Lower)Leg/.exec(bone)
  return leg ? (leg[2] === 'Upper' ? 2 : 4) + (leg[1] === 'Left' ? 0 : 1) : -1
}
/** Half the shaft with a little air; how steep the groove's walls are (per ft); the deepest it goes (ft); how much of a push is held back, so pants stay outside the sock under them. */
export const PRESS = { r: 0.085, wall: 1.3, most: 0.5, keep: 0.1 }
/** The thigh in his pants (ft), and the most the hem is lifted onto it. */
export const LAP = { r: 0.6, most: 0.5 }
/** A goalie's thigh against a skater's: his pants are drawn in under the pads (wholeGoalie.ts), and at a skater's size his hem stood out in a lip under the crest. */
export const SLIM = 0.6

/** The cuffs: the shaft lies on the open end of a sleeve and pushes its rim back to the wrist, from `from` to `full` along the sleeve (ft from his middle, as made). */
export const CUFF = { r: 0.085, wall: 1.6, most: 0.3, from: 1.4, full: 1.75 }

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Moves one point `p` (in place): `slots` as follow.ts wrote them, `w` its weight per region, `sweater` whether it is his sweater. */
export function press(p: number[], w: ArrayLike<number>, slots: ArrayLike<number>, sweater: boolean, slim = 1): void {
  const r = LAP.r * slim
  const at = (i: number, k: number): number => slots[i * 4 + k]!
  if (sweater) for (const s of [3, 5]) {
    const ax = [0, 1, 2].map((k) => at(s + 1, k) - at(s, k)), long = Math.hypot(...ax), dir = ax.map((x) => x / long)
    const along = dir.reduce((t, d, k) => t + d * at(2, k), 0), up = dir.map((d, k) => at(2, k) - d * along), lift = Math.hypot(...up)
    const q = p.map((x, k) => x - at(s, k)), t = q.reduce((a, x, k) => a + x * dir[k]!, 0) / long
    if (lift < 1e-3) continue
    const h = q.reduce((a, x, k) => a + (x * up[k]!) / lift, 0), l = Math.hypot(...q.map((x, k) => x - dir[k]! * t * long - (up[k]! / lift) * h))
    const on = smooth(0.1, 0.4, t) * (1 - smooth(1, 1.3, t)) * smooth(0.45, 0.8, lift) * (1 - smooth(0.6 * r, 1.15 * r, l)) * ((w[0] ?? 0) + (w[1] ?? 0))
    const by = Math.min(LAP.most, Math.max(0, r * (1 - 0.6 * (l / r) ** 2) - h)) * on
    for (let k = 0; k < 3; k++) p[k]! += (up[k]! / lift) * by
  }
  if (at(0, 3) < 0.5) return
  const n = [0, 1, 2].map((k) => { let s = 0; for (let r = 0; r < 6; r++) s += (w[r] ?? 0) * at(7 + r, k) * at(7 + r, 3); return s }), on = Math.hypot(...n)
  if (on < 1e-3) return
  const d = [0, 1, 2].map((k) => at(1, k) - at(0, k)), q = p.map((x, k) => x - at(0, k))
  const t = Math.min(1, Math.max(0, q.reduce((a, x, k) => a + x * d[k]!, 0) / d.reduce((a, x) => a + x * x, 0)))
  const off = q.map((x, k) => x - d[k]! * t), s = off.reduce((a, x, k) => a + (x * n[k]!) / on, 0)
  const side = Math.hypot(...off.map((x, k) => x - (n[k]! / on) * s)), by = Math.min(PRESS.most, Math.max(0, s + PRESS.r - PRESS.wall * side * side)) * (1 - PRESS.keep) * Math.min(1, on)
  for (let k = 0; k < 3; k++) p[k]! -= (n[k]! / on) * by
}

/** Moves one point of a sleeve (in place): `x` = how far out along the arm it was made. */
export function pressCuff(p: number[], x: number, slots: ArrayLike<number>): void {
  const at = (i: number, k: number): number => slots[i * 4 + k]!, s = x > 0 ? 13 : 14, on = at(0, 3) < 0.5 ? 0 : at(s, 3) * smooth(CUFF.from, CUFF.full, Math.abs(x))
  if (on <= 0) return
  const d = [0, 1, 2].map((k) => at(1, k) - at(0, k)), q = p.map((v, k) => v - at(0, k)), t = Math.min(1, Math.max(0, q.reduce((a, v, k) => a + v * d[k]!, 0) / d.reduce((a, v) => a + v * v, 0)))
  const off = q.map((v, k) => v - d[k]! * t), out = off.reduce((a, v, k) => a + v * at(s, k), 0), side = Math.hypot(...off.map((v, k) => v - at(s, k) * out))
  const by = Math.min(CUFF.most, Math.max(0, out + CUFF.r - CUFF.wall * side * side)) * on
  for (let k = 0; k < 3; k++) p[k]! -= at(s, k) * by
}

/** The same in the vertex shader: `first` = slot of his first bone among the skeleton's, `names` = his bones. After <skinning_vertex>. */
export function pressGlsl(first: number, names: readonly string[], slim = '1.0'): { pars: string; main: string } {
  const f = (x: number): string => x.toFixed(4)
  return {
    pars: `
const int PRESS_REGION[${names.length}] = int[${names.length}](${names.map(pressRegion).join(', ')});
void pressCloth(inout vec3 p, inout vec3 nrm, bool sweater, float slim) {
  float lap = ${f(LAP.r)} * slim;
  float w[6] = float[6](0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  for (int k = 0; k < 4; k++) { int b = int(skinIndex[k]) - ${first}; if (b >= 0 && b < ${names.length} && PRESS_REGION[b] >= 0) w[PRESS_REGION[b]] += skinWeight[k]; }
  mat4 A = getBoneMatrix(${f(first + names.length)}), B = getBoneMatrix(${f(first + names.length + 1)}), C = getBoneMatrix(${f(first + names.length + 2)}), D = getBoneMatrix(${f(first + names.length + 3)});
  if (sweater) for (int i = 0; i < 2; i++) {
    vec3 hip = i == 0 ? A[3].xyz : B[1].xyz, ax = (i == 0 ? B[0].xyz : B[2].xyz) - hip;
    float len = length(ax); vec3 dir = ax / len, up = A[2].xyz - dir * dot(dir, A[2].xyz); float lift = length(up);
    if (lift < 1e-3) continue;
    up /= lift; vec3 q = p - hip; float t = dot(q, dir) / len, h = dot(q, up), l = length(q - dir * t * len - up * h);
    float on = smoothstep(0.1, 0.4, t) * (1.0 - smoothstep(1.0, 1.3, t)) * smoothstep(0.45, 0.8, lift) * (1.0 - smoothstep(0.6 * lap, 1.15 * lap, l)) * (w[0] + w[1]);
    p += up * clamp(lap * (1.0 - 0.6 * l * l / (lap * lap)) - h, 0.0, ${f(LAP.most)}) * on;
  }
  if (A[0].w < 0.5) return;
  vec3 d = A[1].xyz - A[0].xyz, q = p - A[0].xyz, off = q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0);
  if (sweater && abs(position.x) > ${f(CUFF.from)}) {
    vec4 out_ = position.x > 0.0 ? D[1] : D[2];
    float far = dot(off, out_.xyz); vec3 side = off - out_.xyz * far;
    float by = clamp(far + ${f(CUFF.r)} - ${f(CUFF.wall)} * dot(side, side), 0.0, ${f(CUFF.most)}) * out_.w * smoothstep(${f(CUFF.from)}, ${f(CUFF.full)}, abs(position.x));
    p -= out_.xyz * by;
    nrm = normalize(mix(nrm, normalize(out_.xyz - side * ${f(2 * CUFF.wall)}), smoothstep(0.0, 0.05, by) * 0.6));
    return;
  }
  vec3 n = w[0] * B[3].xyz * B[3].w + w[1] * C[0].xyz * C[0].w + w[2] * C[1].xyz * C[1].w + w[3] * C[2].xyz * C[2].w + w[4] * C[3].xyz * C[3].w + w[5] * D[0].xyz * D[0].w;
  float on = length(n);
  if (on < 1e-3) return;
  n /= on;
  float s = dot(off, n); vec3 side = off - n * s;
  float by = clamp(s + ${f(PRESS.r)} - ${f(PRESS.wall)} * dot(side, side), 0.0, ${f(PRESS.most)}) * ${f(1 - PRESS.keep)} * min(1.0, on);
  p -= n * by;
  nrm = normalize(mix(nrm, normalize(n - side * ${f(2 * PRESS.wall)}), smoothstep(0.0, 0.05, by) * 0.8));
}`,
    main: `pressCloth(transformed, pressedN, uv2.x < 0.6665, ${slim});`,
  }
}
