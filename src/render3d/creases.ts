/**
 * Creases in the plain sleeve of a bent arm. Where no cloth was hung for how his arm is (sleeves.ts), the sleeve is as smooth
 * as a pipe. Reckoned here instead: deep folds that fan out over the crook of his elbow, and shallow lines the cloth is drawn
 * into round its tip. Nothing at a straight arm, more with every bit of bend, and none where hung folds are.
 */
import * as THREE from 'three'

/** How far his elbow is bent (radians) where the first crease comes in, and where they are as deep as they get. */
export const CREASED = [0.4, 1.45] as const
/** His elbow in the resting cloth: how far out, and the middle of the sleeve there (up, forward), and how wide it is (ft). */
const ELBOW = { x: 1.55, y: 4.95, z: -0.2, wide: 0.34 }

const U = new THREE.Vector3(), F = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Quaternion()
/**
 * One arm's creases into `out[at]`: which way round the resting sleeve the crook lies (radians from up towards forward), and how
 * strong they are. `a`, `b`, `c` = shoulder, elbow, wrist; `upper`, `fore` = how both halves are turned from rest; `plain` = how much of the plain sleeve he wears.
 */
export function readCrease(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, upper: THREE.Quaternion, fore: THREE.Quaternion, plain: number, out: { [i: number]: number }, at: number): void {
  U.subVectors(b, a).normalize(); F.subVectors(c, b).normalize()
  const along = Math.min(1, Math.max(-1, U.dot(F))), t = Math.min(1, Math.max(0, (Math.acos(along) - CREASED[0]) / (CREASED[1] - CREASED[0])))
  // the crook is on the side the other half of his arm folds to, as each half has it (they are twisted against each other)
  A.copy(F).addScaledVector(U, -along).normalize().applyQuaternion(Q.copy(upper).invert())
  B.copy(U).multiplyScalar(-1).addScaledVector(F, along).normalize().applyQuaternion(Q.copy(fore).invert())
  A.add(B)
  out[at] = Math.atan2(A.z, A.y)
  out[at + 1] = t * t * (3 - 2 * t) * Math.min(1, Math.max(0, plain))
}

/** `creaseAt(p, how)`: how far the cloth at `p` (at rest) stands off its place, ft; `how` = the crook's way (up, forward) and the strength. */
export const CREASE_GLSL = `
float creaseAt(vec3 p, vec3 how) {
  float s = abs(p.x) - ${ELBOW.x.toFixed(2)}, w = ${ELBOW.wide.toFixed(2)}, side = p.x > 0.0 ? 0.0 : 2.1;
  if (how.z <= 0.0 || abs(s) > 0.75) return 0.0;
  vec2 q = vec2(p.y - ${ELBOW.y.toFixed(2)}, p.z + ${(-ELBOW.z).toFixed(2)}); q /= max(length(q), 0.05);
  float c = dot(q, how.xy), t = q.y * how.x - q.x * how.y;
  // (no two folds of cloth alike)
  float wander = sin(6.0 * s + 2.3 * t + side) + 0.6 * sin(13.0 * s - 5.0 * t + 1.7 + side);
  // the crook: folds that meet at the sides of his elbow and open towards its inside, the cloth puffed up between them
  float short_ = 0.14 * smoothstep(-0.1, 0.25, s); // (short on the forearm: the cuff and its stripes stay whole)
  // (every fold has a round bottom: a sharp one breaks into dots)
  float in_ = w * max(c, 0.0), r = length(vec2(s, in_)), fan = atan(s, in_ + 0.05);
  float a = sin(fan * 2.6 + 0.4 * wander), v = sqrt(a * a + 0.02), here = smoothstep(0.0, 0.45, c) * smoothstep(0.04, 0.2, r) * (1.0 - smoothstep(0.36 - short_, 0.72 - short_, r));
  float a2 = sin(fan * 6.3 + 1.1 * wander + 0.8), v2 = sqrt(a2 * a2 + 0.05);
  float h = here * (0.055 * v - 0.105 * pow(max(1.0 - v, 0.0), 1.3) + 0.012 * v2 * smoothstep(0.15, 0.35, r));
  // drag lines: from the tip of his elbow, round and along both halves of the arm
  float round_ = w * atan(sqrt(t * t + 0.015), -c), along = sqrt(s * s + 0.004), far = length(vec2(along, round_)), way = atan(round_, along);
  float b = sin(way * 3.0 + 0.3 * wander + 0.5 * smoothstep(-0.1, 0.1, s)), d = sqrt(b * b + 0.04);
  // (none on the back of the arm itself, where the lines would close into rings)
  h += (1.0 - here) * smoothstep(0.12, 0.5, way) * smoothstep(0.1, 0.34, far) * (1.0 - smoothstep(0.4 - short_, 0.74 - short_, far)) * (0.03 * d - 0.075 * pow(max(1.0 - d, 0.0), 1.3));
  return h * how.z;
}`
