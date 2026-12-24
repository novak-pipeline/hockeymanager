/**
 * The bowl's crowd: every fan is one camera-facing card of a person from people.ts (drawn from the same meshes as the rows
 * at the glass), tinted per fan (sweater, trim, skin, hair / headwear, trousers) and lit by the same light. One draw call,
 * two triangles a fan. The vertex shader picks each fan's side (from where the camera stands) and pose:
 *
 *   idle      seated in his own way; now and then a fan claps a few beats
 *   goal      fanAfterGoal: every fan has his own moment to react, his own way of doing it and his
 *             own time to sit down again; the other side's slump, a few of them hands on head
 *   big hit   the fans near the boards where it landed come up out of their seats
 *   moments   (standing ovation, rivalry heat) lift the whole building
 *
 * Pure shader motion (no per-frame CPU work beyond a few uniforms).
 */
import { SKIN_TONES } from '../domain/skinTone'
import * as THREE from 'three'
import { kitFor } from './palette'
import { mulberry32 } from './rng'
import { boardsRoom } from './rinkShape'
import { CARD, CARD_POSES, CARD_VIEWS, FAN_LIGHT, OUT_FT, PEOPLE_POSES, poseIx, type NearPerson, type Person, type PersonColours } from './people'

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
  /** The puck (ft): the people near the ice turn their heads after it. */
  puck?: { x: number; z: number }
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

/**
 * What a fan is doing, for both ways of drawing him: `ago` seconds back from now. Returns the pose (people.ts) and how far he
 * is off his feet (`lift`, ft).
 */
export const FAN_GLSL = `
#define NEAR_SINK ${NEAR_SINK_FT.toFixed(2)}
uniform float uTime;
// the camera that draws, whichever it is: a card turned to another one shows its back, and is not drawn at all
// (the ice's mirror looks from under the ice; its fans face the way they do in the picture)
#define uCamPos vec3(cameraPosition.x, abs(cameraPosition.y), cameraPosition.z)
uniform vec3 uCheer;
uniform vec4 uHit;
uniform vec2 uGoal;
uniform vec4 uShow;
varying float vShow;
// the two beams that go round the stands after a home goal
float showAt(vec2 p) {
  float b = 0.5 + 0.5 * cos(2.0 * (atan(p.y, p.x) - uShow.w));
  return 0.22 + 0.78 * b * b * b;
}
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
}
// the way he sits, and changes now and then
float fanSeated(float h, float t) {
  float k = fract(sin((h + floor(t * 0.021 + h * 7.0) * 0.137) * 127.1) * 4375.85);
  return k < 0.5 ? ${poseIx('sit')}.0 : k < 0.68 ? ${poseIx('cross')}.0 : k < 0.92 ? ${poseIx('lean')}.0 : ${poseIx('phone')}.0;
}
float fanPose(vec3 a, float h, float side, bool sits, float ago, out float lift) {
  float t = uTime - ago, since = uGoal.x - ago;
  float h2 = fract(h * 7.131 + 0.17), h3 = fract(h * 13.71 + 0.53), h4 = fract(h * 29.37 + 0.29);
  bool home = side > -0.5; // neutrals are home-town folk
  float cheer = home ? uCheer.x : uCheer.y, gloom = home ? uCheer.y : uCheer.x;
  float hitL = uHit.z * (1.0 - smoothstep(uHit.w * 0.45, uHit.w, distance(a.xz, uHit.xy)));
  float standP = sits ? 0.0 : max(max(cheer, uCheer.z * 0.85), hitL);
  float beat = fract(t * (2.1 + 0.9 * h4) + h);
  float seated = fanSeated(h, t);
  lift = 0.0;
  if (since > 0.0 && since < ${FAN_GOAL.downS + FAN_GOAL.downSpreadS + 4}.0) {
    bool happy = home == (uGoal.y > 0.0);
    vec2 g = fanGoal(h, since, happy);
    if (sits) return happy ? seated : ${poseIx('glum')}.0;
    if (g.y > 0.0 && happy && g.y > 0.9 && h3 > 0.55) lift = max(0.0, sin(uGoal.x * (5.5 + 4.0 * h4) + h * 6.2831)) * (0.2 + 0.25 * h2) * exp(-uGoal.x / 6.0);
    if (g.x < 0.5) return g.y > 0.0 ? ${poseIx('stand')}.0 : seated;
    if (g.x < 1.5) return beat < 0.5 ? ${poseIx('clapA')}.0 : ${poseIx('clapB')}.0;
    // some of the ones on their feet clap over their heads' height instead of pumping a fist
    if (g.x < 2.5) return ${poseIx('cheer')}.0;
    if (g.x < 3.5) return h2 < 0.35 ? (beat < 0.5 ? ${poseIx('sclapA')}.0 : ${poseIx('sclapB')}.0) : ${poseIx('fist')}.0;
    return g.x < 4.5 ? ${poseIx('dismay')}.0 : ${poseIx('glum')}.0;
  }
  if (h2 < standP) {
    lift = max(0.0, sin(t * (7.0 + 3.0 * h) + h * 6.2831)) * 0.3 * standP * step(0.6, h3);
    if (hitL > 0.05 && cheer < 0.1) return h4 < 0.45 ? ${poseIx('stand')}.0 : h4 < 0.75 ? ${poseIx('cheer')}.0 : ${poseIx('fist')}.0;
    return h4 < 0.3 ? ${poseIx('cheer')}.0 : h4 < 0.5 ? ${poseIx('fist')}.0 : beat < 0.5 ? ${poseIx('sclapA')}.0 : ${poseIx('sclapB')}.0;
  }
  if (gloom > 0.05 && h3 < gloom * 0.35) return ${poseIx('dismay')}.0;
  // a few beats of clapping now and then
  if (!sits && fract(t * 0.045 + h * 17.0) < 0.05 + 0.3 * uCheer.z) return beat < 0.5 ? ${poseIx('clapA')}.0 : ${poseIx('clapB')}.0;
  return seated;
}`

// winter-coat darks dominate a real crowd; a few whites / brights for texture
const NEUTRAL_TOPS = [0x1c1f26, 0x16181d, 0x2b3a55, 0x4d5159, 0x6b6f76, 0x8b1e2d, 0x3d5a40, 0x1f2f4f, 0x5c4630, 0xd8d8d2, 0x9aa0a8, 0x2d2a33, 0x7a6a55]
const PANTS = [0x1a1c22, 0x23262e, 0x2c3442, 0x3b3d42, 0x1e2633, 0x4a4036, 0x2f4468, 0x3a5075]
const HAIR = [0x2a1d14, 0x121212, 0x5a3b22, 0x8a6a45, 0xbfae95, 0x3b2a1f, 0x6d6d6d, 0x1e1712]
const HEADWEAR = [0x1a1a1a, 0x2b3a55, 0x8b1e2d, 0xd8d8d2, 0x3d5a40]
const SUITS = [0x16181d, 0x1b2233, 0x2b2d33]

/** A home building: most of the crowd is home; a pocket of travelling fans. */
export const fanTeam = (roll: number): number => (roll < 0.66 ? 1 : roll < 0.73 ? -1 : 0)
/** Which of the cast he is: fans with a side mostly wear the sweater, neutrals never do; nobody in the seats wears the staff's suit. */
export function fanWho(people: ReadonlyArray<{ jersey: boolean; suit?: boolean }>, team: number, rng: () => number): number {
  const wants = team !== 0 && rng() < 0.62
  const pool = people.flatMap((p, i) => (p.suit || p.jersey !== wants ? [] : [i]))
  const any = pool.length ? pool : people.flatMap((p, i) => (p.suit || (team === 0 && p.jersey) ? [] : [i]))
  return any[Math.floor(rng() * any.length)] ?? 0
}

export interface CrowdColours { home: number; away: number; homeAccent?: number | undefined; awayAccent?: number | undefined }
/** A sweater's second colour if it is a colour at all (not black, white or grey): what the fans' tuques and other sweaters are. */
export function accentOf(kit: { jersey: number; trim: number; trim2: number; number: number }): number | undefined {
  const chroma = (h: number): number => { const v = [(h >> 16) & 255, (h >> 8) & 255, h & 255]; return Math.max(...v) - Math.min(...v) }
  return [kit.trim, kit.trim2, kit.number].find((c) => c !== kit.jersey && chroma(c) > 70)
}

/** Everyone's clothes for this game's clubs. */
export class Wardrobe {
  private readonly hk; private readonly ak; private readonly awayDark
  constructor(private readonly colors: CrowdColours) {
    this.hk = kitFor(colors.home, 'home')
    this.ak = kitFor(colors.away, 'away')
    // the away fans wear their club's colour sweater (the white road kit reads as a neutral top)
    this.awayDark = kitFor(colors.away, 'home')
  }
  private readonly grey = new THREE.Color()
  private of(hex: number, desat = 0): THREE.Color {
    const c = new THREE.Color().setHex(hex)
    return desat > 0 ? c.lerp(this.grey.setScalar(0.12), desat) : c
  }
  dress(team: number, v: { jersey: boolean; headwear: boolean; bald: boolean; suit?: boolean }, rng: () => number): PersonColours {
    const { hk, ak, awayDark } = this, { homeAccent, awayAccent } = this.colors, second = homeAccent ?? hk.jersey
    const pick = (list: readonly number[]): number => list[Math.floor(rng() * list.length)]!
    const r = rng()
    const sweater = team > 0 ? (r < 0.62 ? hk.jersey : r < 0.8 ? second : 0xf4f4f2) : team < 0 ? (r < 0.75 ? awayDark.jersey : ak.jersey) : 0
    const stripe = team > 0 ? (sweater === hk.jersey ? homeAccent ?? hk.trim : hk.jersey) : awayAccent ?? awayDark.trim
    let shirt: THREE.Color, trim: THREE.Color
    if (v.suit) { shirt = this.of(pick(SUITS)); trim = this.of(0xc9ccd2) }
    else if (v.jersey && team !== 0) { shirt = this.of(sweater, 0.1); trim = this.of(stripe, 0.1) }
    // a fan with a side but no sweater still leans to the club colour now and then
    else { shirt = this.of(team > 0 && r < 0.34 ? (r < 0.17 ? hk.jersey : second) : pick(NEUTRAL_TOPS), 0.2); trim = shirt }
    const skin = this.of(pick(SKIN_TONES)), hair = this.of(v.bald ? 0x6d6d6d : pick(HAIR))
    const hat = this.of(team > 0 && rng() < 0.6 ? (rng() < 0.5 ? hk.jersey : second) : pick(HEADWEAR), 0.12)
    return { shirt, trim, skin, hair, hat, pants: this.of(v.suit ? 0x16181d : pick(PANTS)) }
  }
}

export interface CrowdVariant { jersey: boolean; headwear: boolean; bald: boolean; suit?: boolean }
export const variantOf = (p: Person): CrowdVariant => ({ jersey: p.spec.top === 'jersey', headwear: !!p.spec.hat, bald: p.spec.hair === 'bald', suit: p.spec.top === 'suit' })

/** The cards (people.ts bakePeopleCards) and who is on them. */
export interface CrowdCards {
  variants: CrowdVariant[]
  mask: THREE.Texture
  form: THREE.Texture
  rows: number
}

/** The crowd's shared uniforms: the cards and the people near the ice read the same objects. */
export function crowdUniforms(brightness: number) {
  return {
    uTime: { value: 0 },
    uCheer: { value: new THREE.Vector3() },
    uHit: { value: new THREE.Vector4(0, 0, 0, 30) },
    /** Seconds since the last goal, and who scored it (1 home, -1 away). */
    uGoal: { value: new THREE.Vector2(1e4, 1) },
    uPuck: { value: new THREE.Vector3() },
    uBright: { value: brightness },
    /** The goal show (goalShow.ts): the club's colour by how strong it is, and where its beams point. */
    uShow: { value: new THREE.Vector4() },
    /** The light on the stands: from the lamps, off the ice, all round, and the share of it left at a fan's feet. */
    uHouse: { value: new THREE.Vector4(1, 0.3, 0.28, 0.3) },
  }
}

export class ImpostorCrowd {
  readonly mesh: THREE.Mesh
  readonly uniforms: ReturnType<typeof crowdUniforms>
  private readonly geo: THREE.InstancedBufferGeometry
  private readonly mat: THREE.MeshBasicMaterial
  /** House lights: scales the built brightness (1 = as built) and tints the stands; `rinkside` = light off the ice on the
   *  first rows; `overhead` 1 = the lamps over the ice do the work and laps fall dark, 0 = lit evenly. */
  setLight(bright: number, tint: number, rinkside = 0.3, overhead = 1): void {
    const u = this.uniforms
    u.uHouse.value.set(0.55 + 0.45 * overhead, rinkside, 0.6 - 0.4 * overhead, 1 - 0.78 * overhead)
    u.uBright.value = this.baseBright * bright
    this.mat.color.setHex(tint)
  }
  private readonly baseBright: number
  /** Per fan: team (1 home, -1 away, 0 neutral) and which of the cast he is. */
  private readonly fans: Array<{ team: number; variant: number }> = []

  constructor(seats: FanSeat[], private readonly cards: CrowdCards, colors: CrowdColours, brightness = 1) {
    this.uniforms = crowdUniforms(brightness)
    this.baseBright = brightness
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
    seats.forEach((s, i) => {
      anchor.set([s.x, s.y, s.z, s.ry], i * 4)
      const team = fanTeam(rng())
      const variant = fanWho(cards.variants, team, rng)
      info.set([rng(), team, variant, s.light * (0.85 + rng() * 0.25)], i * 4)
      this.fans.push({ team, variant })
    })
    geo.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(anchor, 4))
    geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4))
    for (const k of ['aShirt', 'aTrim', 'aSkin', 'aHair', 'aPants']) geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
    this.geo = geo
    // which card a pose is on (the ones the cards leave out are drawn as their nearest)
    const stand: Partial<Record<(typeof PEOPLE_POSES)[number], (typeof PEOPLE_POSES)[number]>> = { phone: 'lean', sclapA: 'cheer', sclapB: 'fist', film: 'stand' }
    const cardOf = PEOPLE_POSES.map((p) => { const c = CARD_POSES.indexOf(p); return c >= 0 ? c : CARD_POSES.indexOf(stand[p] ?? 'sit') })
    const u = { ...this.uniforms, uMask: { value: cards.mask }, uForm: { value: cards.form }, uCardOf: { value: cardOf } }
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide })
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
${FAN_GLSL}
${OUT_FT}
uniform float uCardOf[${PEOPLE_POSES.length}];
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
varying vec4 vHow;
varying vec3 vRight;
varying vec3 vUp;
varying vec3 vBack;
varying vec3 vFwd;
varying float vHigh;`)
        .replace('#include <project_vertex>', `
  float h = aInfo.x;
  float h4 = fract(h * 29.37 + 0.29);
  vec3 a = aAnchor.xyz;
  // between the wide camera and the ice nobody gets up, for a hit or a goal: he would hide it (seen from elsewhere he does)
  vec3 fwd = vec3(sin(aAnchor.w), 0.0, cos(aAnchor.w));
  bool sits = nearRowSits(a, fwd, uCamPos);
  float lift;
  float pose = fanPose(a, h, aInfo.y, sits, 0.0, lift);
  if (a.y >= 4.0) a.y -= nearDrop(a, uCamPos);
  if (sits) a.y -= NEAR_SINK;
  float bob = sin(uTime * (0.55 + h) + h * 40.0) * 0.03 + lift;
  // up from behind the row in front of him, down the same way
  if (uGoal.x < ${FAN_GOAL.downS + FAN_GOAL.downSpreadS + 4}.0) { float up = fanGoal(h, uGoal.x, (aInfo.y > -0.5) == (uGoal.y > 0.0)).y; if (up > 0.0) bob -= ${FAN_GOAL.dropFt} * (1.0 - up); }
  // the side of him the camera sees
  vec3 toCam = uCamPos - a;
  vec2 ch = normalize(toCam.xz + vec2(1e-4, 0.0));
  float cosA = dot(fwd.xz, ch);
  float view = cosA > 0.92 ? 0.0 : cosA > 0.4 ? 1.0 : cosA > -0.55 ? 2.0 : 3.0;
  vec3 c3 = normalize(toCam);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), c3) + vec3(1e-4, 0.0, 0.0));
  vec3 upB = cross(c3, right);
  float flip = (view > 0.5 && view < 2.5 && dot(fwd, right) < 0.0) ? -1.0 : 1.0;
  float scl = 0.93 + (sits ? 0.0 : 0.13) * h4;
  float qx = position.x;
  float qy = position.y;
  vec3 wp = a + vec3(0.0, bob, 0.0)
    + right * ((qx - 0.5) * ${CARD.w.toFixed(2)} * scl)
    + upB * ((qy * ${CARD.h.toFixed(2)} - ${CARD.anchorV.toFixed(2)}) * scl);
  wp += right * sin(uTime * 0.4 + h * 20.0) * 0.04;
  float cell = aInfo.z * ${(CARD_POSES.length * CARD_VIEWS.length).toFixed(1)} + uCardOf[int(pose + 0.5)] * ${CARD_VIEWS.length}.0 + view;
  float col = mod(cell, ${CARD.cols}.0), row = floor(cell / ${CARD.cols}.0 + 0.001);
  // (a hair inside the cell: no neighbour bleeds in as the picture shrinks)
  float cu = mix(0.012, 0.988, flip > 0.0 ? qx : 1.0 - qx);
  vCell = vec2((col + cu) / ${CARD.cols}.0, 1.0 - (row + 1.0 - qy) / ${cards.rows}.0);
  vShirt = aShirt; vTrim = aTrim; vSkin = aSkin; vHair = aHair; vPants = aPants;
  vRight = right * flip; vUp = upB; vBack = c3; vFwd = fwd;
  vHigh = (qy * ${CARD.h.toFixed(2)} - ${CARD.anchorV.toFixed(2)}) * scl;
  vShow = showAt(a.xz);
  vHow = vec4(aInfo.w, outOfRink(a.xz), fract(h * 53.91 + 0.41), (qx - 0.5) * 3.4);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (nearRowHidden(a, fwd, uCamPos)) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
${FAN_LIGHT}
uniform sampler2D uMask;
uniform sampler2D uForm;
uniform float uBright;
varying vec2 vCell;
varying vec3 vShirt;
varying vec3 vTrim;
varying vec3 vSkin;
varying vec3 vHair;
varying vec3 vPants;
varying vec4 vHow;
varying vec3 vRight;
varying vec3 vUp;
varying vec3 vBack;
varying vec3 vFwd;
varying float vHigh;`)
        .replace('#include <map_fragment>', `{
  vec4 m = texture2D(uMask, vCell);
  if (m.a < 0.02) discard;
  // (the cell is empty round him: what the smaller pictures mix in from there is taken out again)
  vec4 q = texture2D(uForm, vCell) / m.a;
  m.rgb /= m.a;
  float pants = clamp(1.0 - m.r - m.g - m.b, 0.0, 1.0);
  // (skin deep in the dark is not orange: the grade would make it so)
  vec3 skin = mix(vSkin, vec3(dot(vSkin, vec3(0.3, 0.55, 0.15))), 0.4);
  vec3 base = mix(vShirt, vTrim, clamp(q.a / max(m.r, 0.01), 0.0, 1.0)) * m.r + skin * m.g + vHair * m.b + vPants * pants;
  base = base * 0.94 + 0.014;
  vec2 nn = q.xy * 2.0 - 1.0;
  vec3 n = normalize(vRight * nn.x + vUp * nn.y + vBack * sqrt(max(0.05, 1.0 - dot(nn, nn))));
  // (a white sweater is one light spot among the rest, not a lamp)
  base /= 1.0 + 0.9 * dot(base, vec3(0.33));
  // (above the eighth row bright cloth gives up some of its colour and light: the eye belongs on the ice)
  float loud = smoothstep(26.0, 38.0, vHow.y) * smoothstep(0.12, 0.45, max(base.r, max(base.g, base.b)));
  base = mix(base, vec3(dot(base, vec3(0.3, 0.55, 0.15))), 0.4 * loud) * (1.0 - 0.35 * loud);
  diffuseColor.rgb = base * fanLight(n, q.z, vFwd, vHigh, vHow.y, vHow.z, clamp(length(nn), 0.0, 1.0)) * uBright * vHow.x;
  // a phone in the lap
  float phone = step(0.988, fract(vHow.z * 91.7)) * step(abs(vHigh - 2.5), 0.1) * step(abs(vHow.w), 0.07) * step(0.8, m.r + pants);
  diffuseColor.rgb += vec3(0.2, 0.25, 0.33) * phone * 0.5;
  diffuseColor.a = m.a;
}`)
    }
    mat.customProgramCacheKey = () => 'crowd-cards'
    this.mat = mat
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.name = 'crowd-impostors'
    this.mesh = mesh
    this.setColors(colors)
  }

  /** Dress the crowd for this game's clubs (home sweaters, a pocket of away sweaters). */
  setColors(colors: CrowdColours): void {
    const w = new Wardrobe(colors), rng = mulberry32(0x5eed)
    const attr = (k: string) => this.geo.getAttribute(k) as THREE.InstancedBufferAttribute
    const shirt = attr('aShirt'), trim = attr('aTrim'), skin = attr('aSkin'), hair = attr('aHair'), pants = attr('aPants')
    this.fans.forEach((f, i) => {
      const v = this.cards.variants[f.variant]!, c = w.dress(f.team, v, rng), top = v.headwear ? c.hat : v.bald ? c.skin : c.hair
      for (const [a, k] of [[shirt, c.shirt], [trim, c.trim], [skin, c.skin], [hair, top], [pants, c.pants]] as const) a.setXYZ(i, k.r, k.g, k.b)
    })
    for (const a of [shirt, trim, skin, hair, pants]) a.needsUpdate = true
  }

  /** Per frame: time, the puck, the crowd's reaction. (The camera is not told: the cards read the one that draws them.) */
  update(time: number, r: CrowdReact): void {
    const u = this.uniforms
    u.uTime.value = time
    u.uCheer.value.set(r.homeCheer, r.awayCheer, r.excite)
    u.uGoal.value.set(Math.min(1e4, r.goal?.s ?? 1e4), r.goal?.side === 'away' ? -1 : 1)
    u.uHit.value.set(r.hit.x, r.hit.z, r.hit.strength, r.hit.radius)
    if (r.puck) u.uPuck.value.set(r.puck.x, 0, r.puck.z)
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
  }
}

/** The rows at the glass, as people for PeopleNear. */
export function seatPeople(seats: FanSeat[], variants: CrowdVariant[]): NearPerson[] {
  const rng = mulberry32(0x91a55)
  return seats.map((s) => {
    const team = fanTeam(rng())
    return { x: s.x, y: s.y, z: s.z, ry: s.ry + (rng() - 0.5) * 0.12, who: fanWho(variants, team, rng), team, seed: rng(), light: s.light * (0.9 + rng() * 0.2), scale: 0.95 + rng() * 0.09 }
  })
}
