/**
 * His pants and socks in their own shade (the whole bought skater, wholeSkater.ts). One dyed colour from hem to knee reads as a
 * painted shape from the gantry; what a real pair shows there is the dark between the thighs and under the sweater, the crease at
 * the hip when he sits into his stride, and the panels it is sewn from. The shade is worked out per point from where his thighs
 * are (the slots press.ts already fills); creases, seams and scuffs per pixel, on the pants only. Light and relief, never paint.
 */
import { BONE_NAMES } from './athlete'

/** How thick his thighs and his trunk stand in each other's light (ft). */
export const LEG_SHADE = { thigh: 0.44, trunk: 0.62, room: 0.8, lamps: 0.45 }

const f = (x: number): string => x.toFixed(4)

/** How much of the open sky a round limb of radius `r` from `a` to `b` takes from a point `p` facing `n` (0 to 1). */
export function limbShade(p: readonly number[], n: readonly number[], a: readonly number[], b: readonly number[], r: number): number {
  const d = b.map((v, k) => v - a[k]!), q = p.map((v, k) => v - a[k]!), t = Math.min(1, Math.max(0, q.reduce((s, v, k) => s + v * d[k]!, 0) / d.reduce((s, v) => s + v * v, 0)))
  const to = d.map((v, k) => v * t - q[k]!), far = Math.max(Math.hypot(...to), 1e-4), facing = Math.max(0, to.reduce((s, v, k) => s + v * n[k]!, 0) / far * 0.75 + 0.25)
  return facing * Math.min(1, (r / far) ** 2)
}

/** The vertex shader's part, after the cloth is pressed: `vLeg` x = shade, y = how far that thigh is raised (0 to 1), z = 1 on the pants, 2 on the socks, 0 on the sweater. */
export function legVert(bones: number): { pars: string; main: string } {
  const slot = (i: number): string => `getBoneMatrix(${f(BONE_NAMES.length + bones + i)})`
  return {
    pars: `
varying vec3 vLeg;
float limbShade(vec3 p, vec3 n, vec3 a, vec3 b, float r) {
  vec3 d = b - a, q = p - a, to = d * clamp(dot(q, d) / max(dot(d, d), 1e-6), 0.0, 1.0) - q; float far = max(length(to), 1e-4);
  return max(0.0, dot(to, n) / far * 0.75 + 0.25) * min(1.0, r * r / (far * far));
}`,
    main: `
  vLeg = vec3(0.0);
  if (uv2.x >= 0.6665) {
    mat4 legA = ${slot(0)}, legB = ${slot(1)}; bool left_ = position.x > 0.0;
    vec3 hip_ = left_ ? legA[3].xyz : legB[1].xyz, knee_ = left_ ? legB[0].xyz : legB[2].xyz, hip2_ = left_ ? legB[1].xyz : legA[3].xyz, knee2_ = left_ ? legB[2].xyz : legB[0].xyz, up_ = normalize(legA[2].xyz + vec3(0.0, 1e-5, 0.0)), mid_ = 0.5 * (hip_ + hip2_);
    float other_ = limbShade(transformed, pressedN, hip2_, knee2_, ${f(LEG_SHADE.thigh)}), above_ = limbShade(transformed, pressedN, mid_ + up_ * 0.5, mid_ + up_ * 1.7, ${f(LEG_SHADE.trunk)});
    // (the sweater hangs over the top of them)
    float hem_ = 0.55 * smoothstep(2.62, 3.0, position.y);
    vLeg = vec3(1.0 - (1.0 - 0.85 * other_) * (1.0 - 0.8 * above_) * (1.0 - hem_), smoothstep(-0.95, 0.1, dot(normalize(knee_ - hip_), up_)), uv2.y >= 0.5 ? 1.0 : 2.0);
  }`,
  }
}

/** The pixel shader's part: `pars` (needs `grain`), `colour` once the kit's colour is there, `relief` once the normal is, `light` once the lamps are added up. */
export const LEG_FRAG = {
  pars: `
varying vec3 vLeg;
float legDent = 0.0;
// how high the cloth of the pants stands here (ft): creases fanning out from the crotch, deeper the higher the thigh; the drape of each leg. His own relief has the panels; "seam" is the sewn lower edge
float legCloth(vec3 p, float bend, out float seam) {
  float x = abs(p.x), side = p.x > 0.0 ? 1.0 : 7.0, front = smoothstep(-0.05, 0.2, p.z), back = 1.0 - front;
  float a = atan(p.z - 0.03, x - 0.5), out_ = length(vec2(x - 0.08, p.y - 2.45));
  float fan = atan(p.y - 2.45, x - 0.02);
  float hip = grain(vec2(fan * 4.5 + side, out_ * 1.6)), knee = grain(vec2(p.y * 7.0 + a * 0.8, a * 1.1 + side)), hang = grain(vec2(a * 3.2 + side, p.y * 1.1 + 3.0));
  float h = 0.075 * (0.35 + 0.65 * bend) * smoothstep(0.25, 0.8, hip) * front * smoothstep(2.1, 2.6, p.y) * smoothstep(0.12, 0.38, out_)
    + 0.060 * (0.4 + 0.6 * bend) * smoothstep(0.3, 0.85, knee) * back
    + 0.045 * smoothstep(0.2, 0.8, hang) * smoothstep(2.75, 2.2, p.y);
  float px = fwidth(p.y) + 1e-4;
  seam = (1.0 - smoothstep(0.004, 0.004 + max(0.012, px), abs(p.y - 2.03 - 0.02 * cos(a)))) * min(1.0, 0.012 / px);
  return h;
}`,
  colour: `
  if (vLeg.z > 0.5 && vLeg.z < 1.5) {
    // scuffed where he falls and leans: the dye a little paler on the thigh and along the lower edge
    float rub_ = smoothstep(0.45, 0.8, 0.6 * grain(vRest.xy * vec2(5.0, 3.0) + vRest.z) + 0.4 * mix(grain(vRest.zy * 13.0 + vRest.x), 0.5, smoothstep(0.01, 0.03, fwidth(vRest.y)))) * (0.35 + 0.65 * smoothstep(2.3, 1.9, vRest.y));
    diffuseColor.rgb = mix(diffuseColor.rgb * 0.96, diffuseColor.rgb * 1.08 + 0.012, rub_);
  }`,
  relief: `
  if (vLeg.z > 0.5 && vLeg.z < 1.5) {
    float seam_, h_ = legCloth(vRest, vLeg.y, seam_); legDent = max(smoothstep(0.05, 0.0, h_), seam_);
    vec3 eye_ = -vViewPosition, sx_ = dFdx(eye_), sy_ = dFdy(eye_), r1_ = cross(sy_, normal), r2_ = cross(normal, sx_); float det_ = dot(sx_, r1_);
    vec3 g_ = sign(det_) * (dFdx(h_) * r1_ + dFdy(h_) * r2_); vec3 bent_ = normalize(abs(det_) * normal - 1.6 * (1.0 - 0.6 * smoothstep(0.012, 0.035, fwidth(vRest.y))) * g_);
    if (dot(bent_, normal) > 0.6) normal = bent_; else normal = normalize(normal + 0.5 * (bent_ - normal));
  }`,
  light: `
  if (vLeg.z > 0.5) {
    float shut_ = clamp(vLeg.x, 0.0, 1.0), dent_ = 0.62 * legDent;
    reflectedLight.indirectDiffuse *= (1.0 - ${f(LEG_SHADE.room)} * shut_) * (1.0 - dent_); reflectedLight.indirectSpecular *= (1.0 - 0.9 * shut_) * (1.0 - dent_);
    reflectedLight.directDiffuse *= (1.0 - ${f(LEG_SHADE.lamps)} * shut_) * (1.0 - 0.55 * dent_); reflectedLight.directSpecular *= 1.0 - 0.7 * shut_;
  }`,
}
