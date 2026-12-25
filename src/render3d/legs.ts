/**
 * His body in its own shade (the whole bought skater, wholeSkater.ts). Arms and trunk stand in each other's light; as for the legs: One dyed colour from hem to knee reads as a
 * painted shape from the gantry; what a real pair shows there is the dark between the thighs and under the sweater, the crease at
 * the hip when he sits into his stride, and the panels it is sewn from. The shade is worked out per point from where his thighs
 * are (the slots press.ts already fills); creases, seams and scuffs per pixel, on the pants only. Light and relief, never paint.
 */
import { BONE_NAMES } from './athlete'

const f = (x: number): string => x.toFixed(4)
const v = (c: readonly number[]): string => `vec3(${c.map(f).join(', ')})`

/** Arms and trunk stand in each other's light too: how thick (ft), and how much of the room's and the lamps' light they take. Without it a white sweater is one white shape from the gantry. */
export const BODY_SHADE = { arm: 0.34, trunk: 0.55, room: 0.9, lamps: 0.58 }
/** What white cloth makes of the lamps and of the room's light, and how much less of the room its edge gets. Measured against NHL broadcasts (2026-12-24): there white cloth is 12 to 33 levels bluer than the ice (ours was 1 to 4) and its shaded side about 0.75 as bright (ours 0.85). */
export const PALE = { lamps: [0.86, 0.91, 1.06], room: [0.56, 0.64, 0.86], rim: 0.4 }
/** Where his arms hang in the mesh as it was made (his left; ft): shoulder, elbow, wrist. */
const ARM = [[0.786, 5.099, -0.234], [1.547, 5.015, -0.273], [2.297, 5.074, -0.26]] as const

/** How thick his thighs and his trunk stand in each other's light (ft). */
export const LEG_SHADE = { thigh: 0.44, trunk: 0.62, room: 0.9, lamps: 0.6 }

/** How much of the open sky a round limb of radius `r` from `a` to `b` takes from a point `p` facing `n` (0 to 1). */
export function limbShade(p: readonly number[], n: readonly number[], a: readonly number[], b: readonly number[], r: number): number {
  const d = b.map((v, k) => v - a[k]!), q = p.map((v, k) => v - a[k]!), t = Math.min(1, Math.max(0, q.reduce((s, v, k) => s + v * d[k]!, 0) / d.reduce((s, v) => s + v * v, 0)))
  const to = d.map((v, k) => v * t - q[k]!), far = Math.max(Math.hypot(...to), 1e-4), facing = Math.max(0, to.reduce((s, v, k) => s + v * n[k]!, 0) / far * 0.75 + 0.25)
  return facing * Math.min(1, (r / far) ** 2)
}

/** The vertex shader's part, after the cloth is pressed: `vLeg` x = shade, y = how far that thigh is raised (0 to 1), z = 1 on the pants (1.4 an official's trousers), 2 on the socks, 0 on the sweater. */
export function legVert(names: readonly string[]): { pars: string; main: string } {
  const slot = (i: number): string => `getBoneMatrix(${f(BONE_NAMES.length + names.length + i)})`
  const joint = (side: string, k: number): string => { const s = side === 'Left' ? 1 : -1, [x, y, z] = ARM[k]!; return `(bindMatrixInverse * getBoneMatrix(${f(BONE_NAMES.length + names.indexOf(side + (k ? 'LowerArm' : 'UpperArm')))}) * vec4(${f(x * s)}, ${f(y)}, ${f(z)}, 1.0)).xyz` }
  return {
    pars: `
varying vec3 vLeg;
uniform float uShade;
float limbShade(vec3 p, vec3 n, vec3 a, vec3 b, float r) {
  vec3 d = b - a, q = p - a, to = d * clamp(dot(q, d) / max(dot(d, d), 1e-6), 0.0, 1.0) - q; float far = max(length(to), 1e-4);
  return max(0.0, dot(to, n) / far * 0.75 + 0.25) * min(1.0, r * r / (far * far));
}`,
    main: `
  vLeg = vec3(0.0, 0.0, uv2.x < 0.6665 ? 0.0 : official_ > 0.5 ? 1.4 : uv2.y >= 0.5 ? 1.0 : 2.0);
  if (uShade < 0.5) {
  } else if (uv2.x >= 0.6665) {
    mat4 legA = ${slot(0)}, legB = ${slot(1)}; bool left_ = position.x > 0.0;
    vec3 hip_ = left_ ? legA[3].xyz : legB[1].xyz, knee_ = left_ ? legB[0].xyz : legB[2].xyz, hip2_ = left_ ? legB[1].xyz : legA[3].xyz, knee2_ = left_ ? legB[2].xyz : legB[0].xyz, up_ = normalize(legA[2].xyz + vec3(0.0, 1e-5, 0.0)), mid_ = 0.5 * (hip_ + hip2_);
    float other_ = limbShade(transformed, pressedN, hip2_, knee2_, ${f(LEG_SHADE.thigh)}), above_ = limbShade(transformed, pressedN, mid_ + up_ * 0.5, mid_ + up_ * 1.7, ${f(LEG_SHADE.trunk)});
    // (the sweater hangs over the top of them)
    float hem_ = 0.6 * smoothstep(2.5, 3.0, position.y);
    vLeg = vec3(1.0 - (1.0 - 0.85 * other_) * (1.0 - 0.8 * above_) * (1.0 - hem_), smoothstep(-0.95, 0.1, dot(normalize(knee_ - hip_), up_)), vLeg.z);
  } else {
    // his arms over his trunk, his trunk over his arms (not where the two are sewn together)
    float x_ = abs(position.x), sew_ = smoothstep(5.0, 4.45, position.y);
    if (x_ < 0.95) {
      float open_ = 1.0;
      for (int i = 0; i < 2; i++) {
        vec3 a_ = i == 0 ? ${joint('Left', 0)} : ${joint('Right', 0)}, b_ = i == 0 ? ${joint('Left', 1)} : ${joint('Right', 1)}, c_ = i == 0 ? ${joint('Left', 2)} : ${joint('Right', 2)};
        open_ *= (1.0 - 0.8 * limbShade(transformed, pressedN, a_, b_, ${f(BODY_SHADE.arm)})) * (1.0 - 0.8 * limbShade(transformed, pressedN, b_, c_, ${f(BODY_SHADE.arm)}));
      }
      vLeg.x = (1.0 - open_) * sew_;
    } else {
      mat4 legA = ${slot(0)}, legB = ${slot(1)}; vec3 up_ = normalize(legA[2].xyz + vec3(0.0, 1e-5, 0.0)), mid_ = 0.5 * (legA[3].xyz + legB[1].xyz);
      vLeg.x = 0.85 * limbShade(transformed, pressedN, mid_, mid_ + up_ * 1.5, ${f(BODY_SHADE.trunk)}) * smoothstep(0.95, 1.3, x_);
    }
  }`,
  }
}

/** All of it hangs on the uniform `uShade` (1 on, 0 off: qualityLadder.ts); off, legs and sweater take the light as they come. */
/** The pixel shader's part: `pars` (needs `grain`), `colour` once the kit's colour is there, `relief` once the normal is, `light` once the lamps are added up. */
export const LEG_FRAG = {
  pars: `
varying vec3 vLeg;
uniform float uShade;
float legDent = 0.0;
// how high the cloth of the pants stands here (ft): creases fanning out from the crotch, deeper the higher the thigh; the drape of each leg. His own relief has the panels; "seam" is the sewn lower edge
float legCloth(vec3 p, float bend, bool long_, out float seam) {
  float x = abs(p.x), side = p.x > 0.0 ? 1.0 : 7.0, front = smoothstep(-0.05, 0.2, p.z), back = 1.0 - front;
  float a = atan(p.z - 0.03, x - 0.5), out_ = length(vec2(x - 0.08, p.y - 2.45));
  float fan = atan(p.y - 2.45, x - 0.02);
  float hip = grain(vec2(fan * 4.5 + side, out_ * 1.6)), knee = grain(vec2(p.y * 7.0 + a * 0.8, a * 1.1 + side)), hang = grain(vec2(a * 3.2 + side, p.y * 1.1 + 3.0));
  float h = 0.075 * (0.35 + 0.65 * bend) * smoothstep(0.25, 0.8, hip) * front * smoothstep(2.1, 2.6, p.y) * smoothstep(0.12, 0.38, out_)
    + 0.060 * (0.4 + 0.6 * bend) * smoothstep(0.3, 0.85, knee) * back
    + 0.045 * smoothstep(0.2, 0.8, hang) * smoothstep(2.75, 2.2, p.y);
  float px = fwidth(p.y) + 1e-4;
  seam = (1.0 - smoothstep(0.004, 0.004 + max(0.012, px), abs(p.y - 2.03 - 0.02 * cos(a)))) * min(1.0, 0.012 / px);
  if (long_) { seam = 0.0; h = 0.05 * smoothstep(0.2, 0.8, hang) + 0.05 * smoothstep(0.35, 0.8, grain(vec2(p.y * 5.0 + a, a * 0.9 + side))) * smoothstep(1.3, 0.75, p.y); }
  return h;
}
// the sweater's drape from far away, where the hung folds are too fine to see: long soft shades falling from the shoulders and off the belly (0 to 1)
float bodyBroad(vec3 p) {
  float a = atan(p.x, abs(p.z) + 0.25) * (p.z > 0.0 ? 1.0 : 1.7) + (p.z > 0.0 ? 9.0 : 0.0), low = smoothstep(4.9, 3.6, p.y);
  float drape = grain(vec2(a * 2.4 + p.y * 0.5, p.y * 0.8)), across = grain(vec2(a * 0.8 + 4.0, p.y * 3.2 + p.x * 1.2));
  return clamp(smoothstep(0.5, 0.15, drape) * (0.4 + 0.6 * low) + 0.8 * smoothstep(0.45, 0.15, across) * low, 0.0, 1.0) * smoothstep(5.1, 4.7, p.y) * smoothstep(0.95, 0.75, abs(p.x));
}
// what is left of the folds from far away: the few big ones, as shade (0 to 1)
float legBroad(vec3 p, float bend) {
  float side = p.x > 0.0 ? 1.0 : 7.0, a = atan(p.z - 0.03, abs(p.x) - 0.5), fan = atan(p.y - 2.5, abs(p.x) - 0.02);
  float up = grain(vec2(fan * 2.6 + side, length(vec2(abs(p.x), p.y - 2.5)) * 1.2 + 5.0)), down = grain(vec2(a * 1.5 + side * 3.0, p.y * 2.3 + a * 0.6));
  return clamp(smoothstep(0.55, 0.22, up) * (0.4 + 0.6 * bend) * smoothstep(2.0, 2.4, p.y) + smoothstep(0.52, 0.2, down), 0.0, 1.0);
}`,
  colour: `
  if (uShade > 0.5 && vLeg.z > 0.5 && vLeg.z < 1.5) {
    // scuffed where he falls and leans: the dye a little paler on the thigh and along the lower edge
    float rub_ = smoothstep(0.45, 0.8, 0.6 * grain(vRest.xy * vec2(5.0, 3.0) + vRest.z) + 0.4 * mix(grain(vRest.zy * 13.0 + vRest.x), 0.5, smoothstep(0.01, 0.03, fwidth(vRest.y)))) * (0.35 + 0.65 * smoothstep(2.3, 1.9, vRest.y));
    diffuseColor.rgb = mix(diffuseColor.rgb * 0.96, diffuseColor.rgb * 1.08 + 0.012, rub_);
  }`,
  relief: `
  if (vLeg.z > 1.2 && vLeg.z < 1.6) normal = normalize(mix(normal, nonPerturbedNormal, 0.9)); // (trousers have none of the seams and ribs of the shorts and socks under them)
  if (uShade > 0.5 && vLeg.z > 0.5 && vLeg.z < 1.5) {
    float seam_, h_ = legCloth(vRest, vLeg.y, vLeg.z > 1.2, seam_); legDent = max(smoothstep(0.05, 0.0, h_), seam_);
    vec3 eye_ = -vViewPosition, sx_ = dFdx(eye_), sy_ = dFdy(eye_), r1_ = cross(sy_, normal), r2_ = cross(normal, sx_); float det_ = dot(sx_, r1_);
    vec3 g_ = sign(det_) * (dFdx(h_) * r1_ + dFdy(h_) * r2_); vec3 bent_ = normalize(abs(det_) * normal - 1.6 * (1.0 - 0.6 * smoothstep(0.012, 0.035, fwidth(vRest.y))) * g_);
    if (dot(bent_, normal) > 0.6) normal = bent_; else normal = normalize(normal + 0.5 * (bent_ - normal));
  }`,
  /** Before the lamps are added up: woven nylon has a dull shine that lies along the top of the thigh. */
  shine: `
  if (vLeg.z > 0.5 && vLeg.z < 1.5) { material.roughness = min(material.roughness, 0.62); material.specularColor *= 1.7; }`,
  light: `
  if (uShade > 0.5) {
    float pants_ = step(0.5, vLeg.z), broad_ = 0.0, far_ = fwidth(vRest.y);
    if (pants_ > 0.5) { if (vLeg.z < 1.5) broad_ = legBroad(vRest, vLeg.y) * mix(0.35, 1.0, smoothstep(0.008, 0.025, far_)); }
    // (close up the hung folds do it alone, and the arms have none of it)
    else if (far_ > 0.01 && abs(vRest.x) < 0.95) broad_ = 0.42 * bodyBroad(vRest) * smoothstep(0.01, 0.028, far_);
    float shut_ = clamp(vLeg.x, 0.0, 1.0), dent_ = max(0.62 * legDent, 0.75 * broad_);
    reflectedLight.indirectDiffuse *= (1.0 - mix(${f(BODY_SHADE.room)}, ${f(LEG_SHADE.room)}, pants_) * shut_) * (1.0 - dent_); reflectedLight.indirectSpecular *= (1.0 - 0.9 * shut_) * (1.0 - dent_);
    reflectedLight.directDiffuse *= (1.0 - mix(${f(BODY_SHADE.lamps)}, ${f(LEG_SHADE.lamps)}, pants_) * shut_) * (1.0 - 0.8 * dent_); reflectedLight.directSpecular *= (1.0 - 0.7 * shut_) * (1.0 - 0.7 * dent_);
    // white cloth on white ice: the whitener in it turns the lamps bluish, its shaded side sees dark stands and not the ice, and its edge most of all
    float low_c = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)), high_c = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
    float pale_ = smoothstep(0.16, 0.36, low_c) * smoothstep(0.75, 0.9, low_c / max(high_c, 1e-3)), rim_ = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0);
    reflectedLight.directDiffuse *= mix(vec3(1.0), ${v(PALE.lamps)}, pale_); reflectedLight.indirectDiffuse *= mix(vec3(1.0), ${v(PALE.room)} * (1.0 - ${f(PALE.rim)} * rim_), pale_);
  }`,
}
