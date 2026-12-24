/**
 * The impostor crowd (arena art present): every fan is one camera-facing quad cut from the
 * Blender-rendered atlas (scripts/blender/arena/build_crowd.py) — 12 body variants x 6 poses x
 * 3 views — tinted per fan (shirt, jersey trim, skin, hair / headwear, trousers). One draw call,
 * two triangles a fan. The vertex shader picks each fan's view (front / side / back from where
 * the camera stands) and pose:
 *
 *   idle      seated, some leaning in; now and then a fan claps a few beats
 *   goal      fanAfterGoal: every fan has his own moment to react, his own way of doing it and his
 *             own time to sit down again; the other side's slump, a few of them hands on head
 *   big hit   the fans near the boards where it landed come up out of their seats
 *   moments   (standing ovation, rivalry heat) lift the whole building
 *
 * Pure shader motion (no per-frame CPU work beyond a few uniforms).
 */
import { SKIN_TONES } from '../domain/skinTone'
import * as THREE from 'three'
import type { ArenaArt } from './arenaArt'
import { kitFor } from './palette'
import { mulberry32 } from './rng'
import { boardsRoom } from './rinkShape'

export const NEAR_BOWL_DROP_FT = 4
/** How far a fan between the wide camera and the ice sinks into his seat (ft). */
export const NEAR_SINK_FT = 0.7
/**
 * The rows at the glass on the camera's side: gone for a camera that is behind them and lower than well above their
 * heads, so nobody ever stands between a low camera and the play.
 */
export const NEAR_ROWS = `bool nearRowHidden(vec3 seat, vec3 facing, vec3 cam) {
  return seat.y < 4.0 && seat.z < -16.0 && cam.y < seat.y + 24.0 && dot(cam.xz - seat.xz, facing.xz) < 0.0;
}
// everybody in the lower bowl with his back to the wide camera: between it and the ice
bool nearRowSits(vec3 seat, vec3 facing, vec3 cam) {
  return seat.y < 30.0 && seat.z < -16.0 && cam.z < -60.0 && cam.y > 28.0 && dot(normalize(cam.xz - seat.xz), facing.xz) < -0.2;
}
// while the wide camera is on, the lower bowl under it sits this much lower (ft): its front rows' heads were over the boards
float nearDrop(vec3 p, vec3 cam) {
  return p.y < 30.0 && cam.z < -60.0 && cam.y > 28.0 ? ${NEAR_BOWL_DROP_FT.toFixed(1)} * smoothstep(16.0, 40.0, -p.z) : 0.0;
}`

/** The rows on the camera's side: how far out from the boards and how high their floor is (ft). Low: see nearSeatClear. */
export const NEAR_SIDE_ROWS: ReadonlyArray<readonly [number, number]> = [[7.1, -1.6], [9.2, 0.1]]
/** A seated fan from his seat's floor to the top of the tallest head (ft, along the card he is drawn on), and half his width. */
const SEATED_FT = 4.7
const HALF_FT = 1

/**
 * A seat between the wide camera (at `cam`) and the ice is only used if the man in it, sitting, hides none of the boards
 * and nobody on the ice: the line of sight over his head is down at the floor before it gets to the boards.
 */
export function nearSeatClear(seat: { x: number; y: number; z: number }, cam: { x: number; y: number; z: number }): boolean {
  const c = new THREE.Vector3(cam.x, cam.y, cam.z)
  const back = new THREE.Vector3(cam.x - seat.x, cam.y - seat.y, cam.z - seat.z).normalize()
  const right = new THREE.Vector3(0, 1, 0).cross(back).normalize()
  const up = back.clone().cross(right)
  for (const side of [-HALF_FT, 0, HALF_FT]) {
    const head = new THREE.Vector3(seat.x, seat.y, seat.z).addScaledVector(up, SEATED_FT).addScaledVector(right, side)
    const ray = head.clone().sub(c)
    // (0.9 ft out: the outside of the boards)
    for (let k = 1; k < 2; k += 0.004) {
      const p = c.clone().addScaledVector(ray, k)
      if (p.y < 0.15) break
      if (boardsRoom(p.x, p.z) > -0.9) return false
    }
  }
  return true
}

export interface FanSeat {
  x: number
  y: number
  z: number
  /** Facing (rad about +Y; local +Z faces the ice). */
  ry: number
  /** Row light (the rig's spill, darker up the bowl). */
  light: number
}

/** The crowd's reaction state, fed each frame by the renderer. */
export interface CrowdReact {
  /** 0..1 roar of the home / away fans after their side scores. */
  homeCheer: number
  awayCheer: number
  /** 0..1 the whole building (moments, rivalry heat). */
  excite: number
  /** The last goal: how long ago (s) and which side scored. Drives every fan on his own clock (fanAfterGoal); without it, or once it is old, homeCheer / awayCheer do. */
  goal?: { s: number; side: 'home' | 'away' } | null
  /** A big hit: where (world x/z), how hard 0..1 (decays), radius (ft). */
  hit: { x: number; z: number; strength: number; radius: number }
}

const POSE = { sit: 0, clap: 1, cheer: 2, fist: 3, dismay: 4, lean: 5 } as const

/**
 * One fan after a goal, in seconds since it. `up`: delay before he reacts (quickS + slowS at most; most are quick),
 * `down`: when he has had enough, `riseS` / `sitS`: getting up and down (he comes up from behind the row in front).
 */
export const FAN_GOAL = { quickS: 0.15, slowS: 1.9, downS: 6.5, downSpreadS: 8.5, riseS: 0.45, sitS: 0.7, dropFt: 1.5 } as const
const fr = (x: number): number => x - Math.floor(x)

/** The same rule as the shader's (fanGoal below), for one fan of seed `h` (0..1): his pose and how far up he is (0 seated, 1 standing). */
export function fanAfterGoal(h: number, s: number, happy: boolean): { pose: number; up: number } {
  const F = FAN_GOAL
  const a = fr(h * 41.17 + 0.11), b = fr(h * 67.31 + 0.37), c = fr(h * 97.73 + 0.71), d = fr(h * 23.93 + 0.83)
  const t0 = F.quickS + F.slowS * a * a
  const t1 = happy ? F.downS + F.downSpreadS * b : t0 + 2.2 + 4 * b
  const stands = happy ? c < 0.8 : c < 0.2
  const sm = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
  const up = stands ? sm((s - t0) / F.riseS) * (1 - sm((s - t1) / F.sitS)) : 0
  if (s < t0) return { pose: d < 0.74 ? POSE.sit : POSE.lean, up: 0 }
  if (up > 0) {
    if (!happy) return { pose: POSE.dismay, up }
    // arms up and held / a fist pumping / changing between them, each to his own beat
    const beat = fr((s * (0.35 + 0.75 * d)) + a)
    const pose = c < 0.26 ? POSE.cheer : c < 0.5 ? (beat < 0.6 ? POSE.fist : POSE.cheer) : beat < 0.35 + 0.4 * b ? POSE.cheer : POSE.fist
    return { pose, up }
  }
  if (happy) return { pose: fr(s * (1.7 + 1.5 * d) + a) < 0.5 && s < t1 + 3 ? POSE.clap : POSE.sit, up: 0 }
  return { pose: s < t0 + 7 + 6 * b && c < 0.75 ? POSE.lean : POSE.sit, up: 0 }
}

// winter-coat darks dominate a real crowd; a few whites / brights for texture
const NEUTRAL_TOPS = [0x1c1f26, 0x16181d, 0x2b3a55, 0x4d5159, 0x6b6f76, 0x8b1e2d, 0x3d5a40, 0x1f2f4f, 0x5c4630, 0xd8d8d2, 0x9aa0a8, 0x2d2a33, 0x7a6a55]
const PANTS = [0x1a1c22, 0x23262e, 0x2c3442, 0x3b3d42, 0x1e2633, 0x4a4036]
const HAIR = [0x2a1d14, 0x121212, 0x5a3b22, 0x8a6a45, 0xbfae95, 0x3b2a1f, 0x6d6d6d, 0x1e1712]
const SKIN = SKIN_TONES
const HEADWEAR = [0x1a1a1a, 0x2b3a55, 0x8b1e2d, 0xd8d8d2, 0x3d5a40]

export class ImpostorCrowd {
  readonly mesh: THREE.Mesh
  private readonly geo: THREE.InstancedBufferGeometry
  private readonly mat: THREE.MeshBasicMaterial
  private readonly uniforms = {
    uTime: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
    uCheer: { value: new THREE.Vector3() },
    uHit: { value: new THREE.Vector4(0, 0, 0, 30) },
    /** Seconds since the last goal, and who scored it (1 home, -1 away). */
    uGoal: { value: new THREE.Vector2(1e4, 1) },
    uAtlas: { value: new THREE.Vector4() },
    uAnchorV: { value: 0.8 },
    uMask: { value: null as THREE.Texture | null },
    uShade: { value: null as THREE.Texture | null },
    uBright: { value: 1.6 },
    /** Light off the ice on the first rows (0 = none): fades out up the bowl. */
    uRinkside: { value: 0 },
    /** Light from the rig above (0 = lit evenly): heads and shoulders catch it, laps and legs fall away behind the row in
     *  front, some fans sit in a brighter spot than others, and a few have a phone lit in their lap. */
    uOverhead: { value: 0 },
  }
  /** House lights: scales the built brightness (1 = as built) and tints the stands. */
  setLight(bright: number, tint: number, rinkside = 0, overhead = 0): void {
    this.uniforms.uRinkside.value = rinkside
    this.uniforms.uOverhead.value = overhead
    this.uniforms.uBright.value = this.baseBright * bright
    this.mat.color.setHex(tint)
  }
  private readonly baseBright: number
  /** Per fan: team (1 home, -1 away, 0 neutral), the variant row, a seed for colours. */
  private readonly fans: Array<{ team: number; variant: number; seed: number }> = []
  private readonly variants: ArenaArt['manifest']['crowd']['variants']

  constructor(seats: FanSeat[], art: ArenaArt, colors: { home: number; away: number }, brightness = 1.45) {
    const L = art.manifest.crowd
    this.variants = L.variants
    const quad = new THREE.PlaneGeometry(1, 1)
    quad.translate(0.5, 0.5, 0) // x, y in 0..1: the cell's u / v
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = quad.index
    geo.setAttribute('position', quad.getAttribute('position'))
    geo.instanceCount = seats.length
    const n = seats.length
    const anchor = new Float32Array(n * 4)
    const info = new Float32Array(n * 4)
    const rng = mulberry32(0xc0ffee)
    const jerseyRows = L.variants.map((v, i) => (v.jersey ? i : -1)).filter((i) => i >= 0)
    const plainRows = L.variants.map((v, i) => (v.jersey ? -1 : i)).filter((i) => i >= 0)
    seats.forEach((s, i) => {
      anchor.set([s.x, s.y, s.z, s.ry], i * 4)
      // a home building: most of the crowd is home; a pocket of travelling fans
      const roll = rng()
      const team = roll < 0.62 ? 1 : roll < 0.7 ? -1 : 0
      // fans with a side mostly wear the sweater; neutrals never do
      const wantsJersey = team !== 0 && rng() < 0.45
      const pool = wantsJersey && jerseyRows.length ? jerseyRows : plainRows.length ? plainRows : jerseyRows
      const variant = pool[Math.floor(rng() * pool.length)]!
      const seed = rng()
      info.set([seed, team, variant, s.light * (0.85 + rng() * 0.25)], i * 4)
      this.fans.push({ team, variant, seed })
    })
    geo.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(anchor, 4))
    geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4))
    for (const k of ['aShirt', 'aTrim', 'aSkin', 'aHair', 'aPants']) geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
    this.geo = geo
    const u = this.uniforms
    u.uAtlas.value.set(L.cols, L.rows, L.cellW, L.cellH)
    u.uAnchorV.value = L.anchorV
    u.uMask.value = art.crowdMask
    u.uShade.value = art.crowdShade
    u.uBright.value = brightness
    this.baseBright = brightness
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide })
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u)
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uCheer;
uniform vec4 uHit;
uniform vec2 uGoal;
uniform vec4 uAtlas;
uniform float uAnchorV;
uniform float uRinkside;
attribute vec4 aAnchor;
attribute vec4 aInfo;
attribute vec3 aShirt;
attribute vec3 aTrim;
attribute vec3 aSkin;
attribute vec3 aHair;
attribute vec3 aPants;
varying vec2 vCell;
varying vec3 vShirt;
varying vec3 vTrim;
varying vec3 vSkin;
varying vec3 vHair;
varying vec3 vPants;
varying float vLight;
varying vec4 vBody;
${NEAR_ROWS}
float fanEase(float x) { return smoothstep(0.0, 1.0, x); }
// fanAfterGoal, for the graphics card: x the pose, y how far up he is
vec2 fanGoal(float h, float s, bool happy) {
  float a = fract(h * 41.17 + 0.11), b = fract(h * 67.31 + 0.37), c = fract(h * 97.73 + 0.71), d = fract(h * 23.93 + 0.83);
  float t0 = ${FAN_GOAL.quickS} + ${FAN_GOAL.slowS} * a * a;
  float t1 = happy ? ${FAN_GOAL.downS} + ${FAN_GOAL.downSpreadS} * b : t0 + 2.2 + 4.0 * b;
  bool stands = happy ? c < 0.8 : c < 0.2;
  float up = stands ? fanEase((s - t0) / ${FAN_GOAL.riseS}) * (1.0 - fanEase((s - t1) / ${FAN_GOAL.sitS})) : 0.0;
  if (s < t0) return vec2(d < 0.74 ? ${POSE.sit}.0 : ${POSE.lean}.0, 0.0);
  if (up > 0.0) {
    if (!happy) return vec2(${POSE.dismay}.0, up);
    float beat = fract(s * (0.35 + 0.75 * d) + a);
    return vec2(c < 0.26 ? ${POSE.cheer}.0 : c < 0.5 ? (beat < 0.6 ? ${POSE.fist}.0 : ${POSE.cheer}.0) : (beat < 0.35 + 0.4 * b ? ${POSE.cheer}.0 : ${POSE.fist}.0), up);
  }
  if (happy) return vec2(fract(s * (1.7 + 1.5 * d) + a) < 0.5 && s < t1 + 3.0 ? ${POSE.clap}.0 : ${POSE.sit}.0, 0.0);
  return vec2(s < t0 + 7.0 + 6.0 * b && c < 0.75 ? ${POSE.lean}.0 : ${POSE.sit}.0, 0.0);
}`
        )
        .replace(
          '#include <project_vertex>',
          `
  float h = aInfo.x;
  float h2 = fract(h * 7.131 + 0.17);
  float h3 = fract(h * 13.71 + 0.53);
  float h4 = fract(h * 29.37 + 0.29);
  bool home = aInfo.y > -0.5; // neutrals are home-town folk
  float cheer = home ? uCheer.x : uCheer.y;
  float gloom = home ? uCheer.y : uCheer.x;
  vec3 a = aAnchor.xyz;
  float hitD = distance(a.xz, uHit.xy);
  float hitL = uHit.z * (1.0 - smoothstep(uHit.w * 0.45, uHit.w, hitD));
  // between the wide camera and the ice nobody gets up, for a hit or a goal: he would hide it (seen from elsewhere he does)
  vec3 fwd = vec3(sin(aAnchor.w), 0.0, cos(aAnchor.w));
  bool sits = nearRowSits(a, fwd, uCamPos);
  if (a.y >= 4.0) a.y -= nearDrop(a, uCamPos);
  if (sits) a.y -= ${NEAR_SINK_FT};
  float standP = max(max(cheer, uCheer.z * 0.85), hitL);
  // idle: seated, a quarter leaning in; a few beats of clapping now and then
  float pose = h3 < 0.74 ? ${POSE.sit}.0 : ${POSE.lean}.0;
  float clapWin = step(fract(uTime * 0.045 + h * 17.0), 0.07 + 0.35 * uCheer.z);
  if (sits) { standP = 0.0; clapWin = 0.0; }
  if (clapWin > 0.5) pose = fract(uTime * 2.6 + h) < 0.5 ? ${POSE.clap}.0 : ${POSE.sit}.0;
  float bob = sin(uTime * (0.55 + h) + h * 40.0) * 0.03;
  bool happy = home == (uGoal.y > 0.0);
  if (uGoal.x < ${FAN_GOAL.downS + FAN_GOAL.downSpreadS + 4}.0) {
    vec2 g = fanGoal(h, uGoal.x, happy);
    if (!sits) {
      pose = g.x;
      // up from behind the row in front of him, and the ones who jump, jump (each at his own rate, tiring)
      if (g.y > 0.0) bob -= ${FAN_GOAL.dropFt} * (1.0 - g.y);
      if (happy && g.y > 0.9 && h3 > 0.55) bob += max(0.0, sin(uGoal.x * (5.5 + 4.0 * h4) + h * 6.2831)) * (0.2 + 0.25 * h2) * exp(-uGoal.x / 6.0);
    } else if (!happy) pose = ${POSE.lean}.0;
  } else if (h2 < standP) {
    pose = h4 < 0.5 ? ${POSE.cheer}.0 : ${POSE.fist}.0;
    if (h4 > 0.82) pose = fract(uTime * 1.7 + h) < 0.5 ? ${POSE.cheer}.0 : ${POSE.fist}.0;
    bob += max(0.0, sin(uTime * (7.0 + 3.0 * h) + h * 6.2831)) * 0.45 * standP * step(0.35, h3);
  } else if (gloom > 0.05 && h3 < gloom * 0.35) {
    pose = ${POSE.dismay}.0;
  } else if (gloom > 0.05) {
    pose = ${POSE.sit}.0;
  }
  // view from where the camera stands: front / side / back (side flipped to face the right way)
  vec3 toCam = uCamPos - a;
  vec2 ch = normalize(toCam.xz + vec2(1e-4, 0.0));
  float cosA = dot(fwd.xz, ch);
  float view = cosA > 0.42 ? 0.0 : cosA < -0.42 ? 2.0 : 1.0;
  vec3 c3 = normalize(toCam);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), c3) + vec3(1e-4, 0.0, 0.0));
  vec3 upB = cross(c3, right);
  float flip = (view > 0.5 && view < 1.5 && dot(fwd, right) < 0.0) ? -1.0 : 1.0;
  float scl = 0.92 + (sits ? 0.0 : 0.14) * h4;
  float qx = position.x;
  float qy = position.y;
  vec3 wp = a + vec3(0.0, bob, 0.0)
    + right * ((qx - 0.5) * uAtlas.z * scl)
    + upB * ((qy * uAtlas.w - uAnchorV) * scl);
  wp += right * sin(uTime * 0.4 + h * 20.0) * 0.04;
  float col = pose * 3.0 + view;
  float cu = flip > 0.0 ? qx : 1.0 - qx;
  vCell = vec2((col + cu) / uAtlas.x, 1.0 - (aInfo.z + 1.0 - qy) / uAtlas.y);
  vShirt = aShirt; vTrim = aTrim; vSkin = aSkin; vHair = aHair; vPants = aPants;
  vLight = aInfo.w * (1.0 + uRinkside * exp(-max(a.y, 0.0) * 0.11));
  // feet above the floor, across the body, where the top of the head is in this pose, the fan's own luck with the light
  vBody = vec4(qy * uAtlas.w - uAnchorV, (qx - 0.5) * uAtlas.z, pose > 1.5 && pose < 3.5 ? 6.0 : 4.3, fract(h * 53.91 + 0.41));
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (nearRowHidden(a, fwd, uCamPos)) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform sampler2D uMask;
uniform sampler2D uShade;
uniform float uBright;
uniform float uOverhead;
varying vec2 vCell;
varying vec3 vShirt;
varying vec3 vTrim;
varying vec3 vSkin;
varying vec3 vHair;
varying vec3 vPants;
varying float vLight;
varying vec4 vBody;`
        )
        .replace(
          '#include <map_fragment>',
          `{
  vec4 m = texture2D(uMask, vCell);
  vec4 sh = texture2D(uShade, vCell);
  float pants = clamp(1.0 - m.r - m.g - m.b, 0.0, 1.0);
  vec3 shirt = mix(vShirt, vTrim, clamp(sh.g * 1.4, 0.0, 1.0));
  vec3 base = shirt * m.r + vSkin * m.g + vHair * m.b + vPants * pants;
  float lit = pow(max(sh.r, 0.0), 2.2) * uBright * vLight;
  float fall = smoothstep(vBody.z - 3.2, vBody.z, vBody.x);
  float top = mix(0.16, 1.45, fall * fall) * (0.45 + 1.1 * vBody.w * vBody.w + 0.25 * step(0.9, vBody.w));
  // under the rig white cloth is a grey, not a lamp
  base = mix(base, base / (1.0 + 0.55 * max(base.r, max(base.g, base.b))), uOverhead);
  lit *= mix(1.0, top * (0.35 + 0.8 * sh.r), uOverhead);
  diffuseColor.rgb = base * lit;
  // a phone in the lap
  float phone = step(0.986, fract(vBody.w * 91.7)) * step(vBody.z, 5.0) * step(abs(vBody.x - 2.35), 0.2) * step(abs(vBody.y), 0.12);
  diffuseColor.rgb += vec3(0.2, 0.25, 0.33) * phone * uOverhead;
  diffuseColor.a = m.a;
}`
        )
    }
    mat.customProgramCacheKey = () => 'crowd-impostor-2'
    this.mat = mat
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.name = 'crowd-impostors'
    this.mesh = mesh
    this.setColors(colors)
  }

  /** Dress the crowd for this game's clubs (home sweaters, a pocket of away sweaters). */
  setColors(colors: { home: number; away: number }): void {
    const hk = kitFor(colors.home, 'home')
    const ak = kitFor(colors.away, 'away')
    // the away fans wear their club's colour sweater (the white road kit reads as a neutral top)
    const awayDark = kitFor(colors.away, 'home')
    const attr = (k: string) => this.geo.getAttribute(k) as THREE.InstancedBufferAttribute
    const shirt = attr('aShirt'), trim = attr('aTrim'), skin = attr('aSkin'), hair = attr('aHair'), pants = attr('aPants')
    const c = new THREE.Color()
    const grey = new THREE.Color()
    const rng = mulberry32(0x5eed)
    const set = (a: THREE.InstancedBufferAttribute, i: number, hex: number, desat = 0) => {
      c.setHex(hex)
      if (desat > 0) c.lerp(grey.setScalar(0.12), desat)
      a.setXYZ(i, c.r, c.g, c.b)
    }
    this.fans.forEach((f, i) => {
      const v = this.variants[f.variant]!
      const r = rng()
      const sweater = f.team > 0 ? (r < 0.8 ? hk.jersey : 0xf4f4f2) : f.team < 0 ? (r < 0.75 ? awayDark.jersey : ak.jersey) : 0
      const stripe = f.team > 0 ? (sweater === 0xf4f4f2 ? hk.jersey : hk.trim) : f.team < 0 ? awayDark.trim : 0
      if (v.jersey && f.team !== 0) {
        set(shirt, i, sweater, 0.26)
        set(trim, i, stripe, 0.26)
      } else {
        // a fan with a side but no sweater still leans to the club colour now and then
        const top = f.team > 0 && r < 0.12 ? hk.jersey : NEUTRAL_TOPS[Math.floor(rng() * NEUTRAL_TOPS.length)]!
        set(shirt, i, top, 0.3)
        set(trim, i, top, 0.3)
      }
      set(skin, i, SKIN[Math.floor(rng() * SKIN.length)]!)
      const hw = v.headwear ? (f.team > 0 && rng() < 0.55 ? hk.jersey : HEADWEAR[Math.floor(rng() * HEADWEAR.length)]!) : HAIR[Math.floor(rng() * HAIR.length)]!
      set(hair, i, v.bald ? SKIN[Math.floor(rng() * SKIN.length)]! : hw, v.headwear ? 0.2 : 0)
      set(pants, i, PANTS[Math.floor(rng() * PANTS.length)]!)
    })
    for (const a of [shirt, trim, skin, hair, pants]) a.needsUpdate = true
  }

  /** Per frame: time, the camera, the crowd's reaction. */
  update(time: number, camera: THREE.Camera, r: CrowdReact): void {
    const u = this.uniforms
    u.uTime.value = time
    camera.getWorldPosition(u.uCamPos.value)
    u.uCheer.value.set(r.homeCheer, r.awayCheer, r.excite)
    u.uGoal.value.set(Math.min(1e4, r.goal?.s ?? 1e4), r.goal?.side === 'away' ? -1 : 1)
    u.uHit.value.set(r.hit.x, r.hit.z, r.hit.strength, r.hit.radius)
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
  }
}
