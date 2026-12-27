/**
 * The crowd: who sits where, how he is dressed, and what each fan does (FAN_GLSL, the same text for both ways of drawing
 * him). Whoever is near the lens is a body (crowdBodies.ts); everybody else is one camera-facing card of the same person
 * (people.ts bakePeopleCards), tinted per fan and lit by the same light: one draw call, two triangles a fan.
 *
 *   idle      his own way of sitting, a word with his neighbour, a drink; faces follow the puck
 *   a chance  its side's fans come forward, some get up; then hands on heads, or a clap for the goalie (crowdMood.ts)
 *   goal      fanAfterGoal: every fan has his own moment to react, his own way of doing it and his
 *             own time to sit down again; the other side's slump, a few of them hands on head
 *   big hit   the fans near the boards where it landed come up; the ones at the glass start back, then bang on it
 *   a call, a fight, the last minutes, a lost game: crowdMood.ts
 *   moments   (standing ovation, rivalry heat) lift the whole building
 *
 * Pure shader motion (no per-frame CPU work beyond a few uniforms).
 */
import { fanMix, pickMix } from './clubCrowd'
import { SKIN_TONES } from '../domain/skinTone'
import * as THREE from 'three'
import { mulberry32 } from './rng'
import { boardsRoom } from './rinkShape'
import { CARD, CARD_OF, CARD_VIEWS, cardSheet, FAN_LIGHT, FAN_SKIN, HAIR_LIFT, OUT_FT, PEOPLE_POSES, poseIx, type PeoplePose, type Person, type PersonColours, type Top } from './people'
import type { CrowdMood } from './crowdMood'

export const NEAR_BOWL_DROP_FT = 4
/** How far a fan between the wide camera and the ice sinks into his seat (ft). */
export const NEAR_SINK_FT = 0.7
/** The two rows right at the glass: how far out from the boards and how high their floor is (ft). */
export const GLASS_ROWS = [[2.6, 1.1], [5.0, 2.3]] as const
/** The same on the camera's side, as the wide camera has them. Low: see nearSeatClear. */
export const NEAR_SIDE_ROWS = [[7.1, -0.5], [9.2, 1.0]] as const
/**
 * The rows at the glass on the camera's side: gone for a camera that is behind them and lower than well above their
 * heads, so nobody ever stands between a low camera and the play.
 */
export const NEAR_ROWS = `bool nearRowHidden(vec3 seat, vec3 facing, vec3 cam) {
  return seat.y < 4.0 && seat.z < -16.0 && abs(cam.y) < 28.0 && dot(cam.xz - seat.xz, facing.xz) < 0.0;
}
// (the overhead camera leans in from this side, higher up and further in: the rows stay down for it too)
float wideFrom(vec3 cam) { return abs(cam.y) > 50.0 ? -20.0 : -60.0; }
bool wideCam(vec3 cam) { return cam.z < wideFrom(cam) && abs(cam.y) > 28.0; }
// the timekeepers between the penalty boxes: they covered the man with the puck at the red line, so for these cameras they are not there
bool atDesk(vec3 p, vec3 cam) { return wideCam(cam) && abs(p.x) < 3.5 && p.y < 1.0 && abs(p.z + 45.4) < 0.6; }
// they are down in a well for the wide camera; for every other one they sit up at the glass like the rows across the ice:
// x: how far they come in toward the boards, y: how far up
vec2 nearRowUp(vec3 seat, vec3 cam) {
  return seat.y > 2.0 || seat.z > -16.0 || wideCam(cam) ? vec2(0.0) : seat.y < 0.2 ? vec2(${(NEAR_SIDE_ROWS[0][0] - GLASS_ROWS[0][0]).toFixed(2)}, ${(GLASS_ROWS[0][1] - NEAR_SIDE_ROWS[0][1]).toFixed(2)}) : vec2(${(NEAR_SIDE_ROWS[1][0] - GLASS_ROWS[1][0]).toFixed(2)}, ${(GLASS_ROWS[1][1] - NEAR_SIDE_ROWS[1][1]).toFixed(2)});
}
// everybody in the lower bowl with his back to the wide camera: between it and the ice
bool nearRowSits(vec3 seat, vec3 facing, vec3 cam) {
  return seat.y < 30.0 && seat.z < -16.0 && cam.z < wideFrom(cam) && cam.y > 28.0 && dot(normalize(cam.xz - seat.xz), facing.xz) < -0.2;
}
// while the wide camera is on, the lower bowl under it sits this much lower (ft): its front rows' heads were over the boards
float nearDrop(vec3 p, vec3 cam) {
  return p.y < 30.0 && cam.z < wideFrom(cam) && cam.y > 28.0 ? ${NEAR_BOWL_DROP_FT.toFixed(1)} * smoothstep(16.0, 40.0, -p.z) : 0.0;
}`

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
  /** A big hit: where (world x/z), how hard 0..1 (decays), radius (ft), and which side's man threw it. */
  hit: { x: number; z: number; strength: number; radius: number; by?: 'home' | 'away' | undefined }
  /** The puck (ft): the people near the ice turn their heads after it. */
  puck?: { x: number; z: number }
  /** What the game itself makes them feel (crowdMood.ts). */
  mood?: CrowdMood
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
    // (nobody holds his arms up for ever)
    const pose = c < 0.26 && s < t0 + 2.2 + 3 * b ? POSE.cheer : c < 0.5 ? (beat < 0.6 ? POSE.fist : POSE.cheer) : beat < 0.35 + 0.4 * b ? POSE.cheer : POSE.fist
    return { pose, up }
  }
  if (happy) return { pose: fr(s * (1.7 + 1.5 * d) + a) < 0.5 && s < t1 + 3 ? POSE.clap : POSE.sit, up: 0 }
  return { pose: s < t0 + 7 + 6 * b && c < 0.75 ? POSE.lean : POSE.sit, up: 0 }
}

/** A fan who walks the stairs has this for a fixed pose. */
export const WALKER = 100
/** The stairs of the lower bowl: how far one walks (ft), how steep they are, how fast he goes (ft/s), and how long until the next one. */
export const STAIRS = { ft: 46.2, treadFt: 1.4, rise: 1.25 / 2.8, ftS: 2.1, everyS: 75 } as const

/**
 * What a fan is doing, for both ways of drawing him: `ago` seconds back from now. Returns the pose (people.ts), how far he
 * is off his feet (`lift`, ft), how far he has stepped toward the ice (fanStep, ft) and where he looks (fanTurn, rad to his left).
 * more: a pose he is told to hold (-1 = none, WALKER = up and down the stairs), his size, his neighbour (which side, and the
 * two's own dice), how soon he goes home.
 */
export const FAN_GLSL = `
#define NEAR_SINK ${NEAR_SINK_FT.toFixed(2)}
uniform float uTime;
// the camera that draws, whichever it is: a card turned to another one shows its back, and is not drawn at all
// (the ice's mirror looks from under the ice; its fans face the way they do in the picture)
#define uCamPos vec3(cameraPosition.x, abs(cameraPosition.y), cameraPosition.z)
uniform vec3 uCheer;
uniform vec4 uHit;
uniform vec2 uHitS; // seconds since that hit, and which side's man threw it (0 = nobody's)
uniform vec2 uGoal;
uniform vec4 uMood; // a chance for the home side, for the visitors; nerves; share gone home
uniform vec4 uGasp; // a chance missed: seconds since, whose (1 home, -1 away), how good; a fight
uniform vec3 uCall; // a penalty: seconds since, whose; the home side seeing it out
uniform vec3 uPuck;
uniform float uPhones; // the pregame: the share of them holding up a phone
varying float vShow;
float fanTalk; // 1 while it is his turn to speak
float fanTurn, fanStep, fanLook, fanDown; // head, a step forward; where he looks (rad to his left) and down at his hands
// one in two is the other way round: his cup in the left hand, his other leg over. Whoever has company has it on his arm's side
float fanSide(float h, vec4 more) { return more.x >= 0.0 ? 1.0 : more.z != 0.0 ? sign(more.z) : fract(h * 71.3 + 0.13) < 0.5 ? -1.0 : 1.0; }
// how far along the stairs he is (ft)
float fanStride(float h) { return fract(uTime / ${STAIRS.everyS}.0 + h * 7.7) * ${(STAIRS.everyS * STAIRS.ftS).toFixed(2)} * (0.85 + 0.3 * h); }
// the two beams that go round the stands after a home goal
float showAt(vec2 p) {
  float b = 0.5 + 0.5 * cos(2.0 * (atan(p.y, p.x) - uShow.w));
  return 0.22 + 0.78 * b * b * b;
}
${NEAR_ROWS}
float fanEase(float x) { return smoothstep(0.0, 1.0, x); }
float fanDice(float x) { return fract(sin(x * 127.1) * 4375.85); }
bool fanGone(vec4 more) { return more.w < uMood.w; }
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
    return vec2(c < 0.26 && s < t0 + 2.2 + 3.0 * b ? ${POSE.cheer}.0 : c < 0.5 ? (beat < 0.6 ? ${POSE.fist}.0 : ${POSE.cheer}.0) : (beat < 0.35 + 0.4 * b ? ${POSE.cheer}.0 : ${POSE.fist}.0), up);
  }
  if (happy) return vec2(fract(s * (1.7 + 1.5 * d) + a) < 0.5 && s < t1 + 3.0 ? ${POSE.clap}.0 : ${POSE.sit}.0, 0.0);
  return vec2(s < t0 + 7.0 + 6.0 * b && c < 0.75 ? ${POSE.lean}.0 : ${POSE.sit}.0, 0.0);
}
// the way he sits, and changes now and then; one in seven has a cup, and drinks from it
float fanSeated(float h, float t, float talk) {
  if (fract(h * 43.7 + 0.21) < 0.15) { float q = fract(t * 0.037 + h * 19.0); return q < 0.1 ? ${poseIx('drink')}.0 : ${poseIx('cup')}.0; }
  float k = fanDice(h + floor(t * 0.021 + h * 7.0) * 0.137);
  // (an arm round the one beside him: only who came with somebody, and only one of the two)
  if (talk > 0.0 && fract(h * 37.9 + 0.43) < 0.16) return k < 0.75 ? ${poseIx('arm')}.0 : ${poseIx('legs')}.0;
  return k < 0.17 ? ${poseIx('sit')}.0 : k < 0.30 ? ${poseIx('cross')}.0 : k < 0.47 ? ${poseIx('lean')}.0 : k < 0.52 ? ${poseIx('phone')}.0 : k < 0.58 ? ${poseIx('edge')}.0
    : k < 0.68 ? ${poseIx('chin')}.0 : k < 0.79 ? ${poseIx('legs')}.0 : k < 0.89 ? ${poseIx('legs2')}.0 : k < 0.97 || talk == 0.0 ? ${poseIx('slouch')}.0 : ${poseIx('half')}.0;
}
float fanClap(float beat) { return beat < 0.5 ? ${poseIx('clapA')}.0 : ${poseIx('clapB')}.0; }
float fanUpClap(float beat) { return beat < 0.5 ? ${poseIx('sclapA')}.0 : ${poseIx('sclapB')}.0; }
float fanPose(vec3 a, float h, float side, vec4 more, vec2 fwd, bool sits, float ago, out float lift) {
  float t = uTime - ago, since = uGoal.x - ago;
  lift = 0.0; fanStep = 0.0; fanTalk = 0.0;
  // his eyes are on the puck, a little late, each in his own way
  vec2 d = uPuck.xz - a.xz;
  float turn = atan(d.x * fwd.y - d.y * fwd.x, dot(d, fwd));
  // (now and then a glance somewhere else: the board, the bench, a noise behind him)
  float peek = floor(t * 0.4 + h * 23.0), glance = fanDice(h * 7.7 + peek * 0.31);
  if (glance < 0.09 && uMood.x + uMood.y < 0.5) turn = (glance / 0.09 - 0.5) * 2.4;
  fanLook = turn * step(abs(turn), 2.6); fanDown = 0.0;
  fanTurn = clamp(turn, -1.05, 1.05) * (0.8 + 0.2 * sin(h * 91.0)) * step(abs(turn), 2.6);
  if (more.x > 99.0) { fanTurn = 0.0; return (dot(fwd, a.xz) > 0.0 ? ${poseIx('upA')}.0 : ${poseIx('dnA')}.0) + min(3.0, floor(fract(fanStride(h) / ${(STAIRS.treadFt * 2).toFixed(1)}) * 4.0)); }
  if (more.x >= 0.0) { fanTurn *= 0.6; return more.x; }
  float h2 = fract(h * 7.131 + 0.17), h3 = fract(h * 13.71 + 0.53), h4 = fract(h * 29.37 + 0.29), h5 = fract(h * 51.73 + 0.07), h6 = fract(h * 83.19 + 0.61);
  bool home = side > -0.5; // neutrals are home-town folk
  float beat = fract(t * (2.1 + 0.9 * h4) + h);
  float seated = fanSeated(h, t, more.z);
  // the first rows are seen close: one in eight of them is busy with a drink or his phone, whatever the play does
  if (a.y < 9.0) { float z = fanDice(h * 5.3 + floor(t * 0.085 + h * 11.0) * 0.211); if (z < 0.055) seated = ${poseIx('phone')}.0; else if (z < 0.115) seated = fract(t * 0.13 + h * 9.0) < 0.22 ? ${poseIx('drink')}.0 : ${poseIx('cup')}.0; }
  if (h6 < uPhones && !sits) return ${poseIx('film')}.0;
  // a hit at the glass: the front rows start back, then they are all over it
  float hd = distance(a.xz, uHit.xy), hs = uHitS.x - ago - 0.03 - 0.012 * hd;
  bool ours = uHitS.y == 0.0 || home == (uHitS.y > 0.0);
  // what he does while he is up changes every couple of seconds
  float now = fanDice(h * 3.1 + floor(t * (0.32 + 0.3 * h3) + h * 9.0) * 0.173);
  if (a.y < 4.0 && hd < 13.0 && !sits && hs > 0.0 && hs < 1.7 + 1.9 * h2 && h5 < 0.86) {
    if (hs < 0.3 + 0.35 * h3) return h4 < 0.8 ? ${poseIx('flinch')}.0 : ${poseIx('stand')}.0;
    if (a.y < 2.0 && h4 < 0.68) { fanStep = 0.85; return fract(t * (2.3 + h4) + h) < 0.5 ? ${poseIx('bangA')}.0 : ${poseIx('bangB')}.0; }
    return h4 < 0.8 || !ours ? ${poseIx('shout')}.0 : h4 < 0.9 ? ${poseIx('cheer2')}.0 : ${poseIx('fist')}.0;
  }
  if (since > 0.0 && since < ${FAN_GOAL.downS + FAN_GOAL.downSpreadS + 4}.0) {
    bool happy = home == (uGoal.y > 0.0);
    vec2 g = fanGoal(h, since, happy);
    if (sits) return happy ? (g.x > 0.5 ? fanClap(beat) : seated) : ${poseIx('glum')}.0;
    if (g.y > 0.0 && happy && g.y > 0.9 && h3 > 0.55) lift = max(0.0, sin(uGoal.x * (5.5 + 4.0 * h4) + h * 6.2831)) * (0.2 + 0.25 * h2) * exp(-uGoal.x / 6.0);
    // (one or two a section had a sign under the seat)
    if (happy && g.y > 0.0 && h6 > 0.99 && since > 2.0) return ${poseIx('sign')}.0;
    if (g.x < 0.5) return g.y > 0.0 ? ${poseIx('stand')}.0 : seated;
    if (g.x < 1.5) return fanClap(beat);
    if (g.x < 2.5) return h5 < 0.3 ? ${poseIx('cheer2')}.0 : ${poseIx('cheer')}.0;
    // some of the ones on their feet clap over their heads' height instead of pumping a fist, some shout it at the ice
    if (g.x < 3.5) return h2 < 0.35 ? fanUpClap(beat) : h2 < 0.5 ? ${poseIx('shout')}.0 : ${poseIx('fist')}.0;
    return g.x < 4.5 ? (h5 < 0.4 ? ${poseIx('xstand')}.0 : ${poseIx('dismay')}.0) : h5 < 0.3 ? ${poseIx('hold')}.0 : ${poseIx('glum')}.0;
  }
  // gloves off: nearly everybody is up, shouting, filming
  if (!sits && h2 < uGasp.w * 0.92) return now < 0.24 ? ${poseIx('shout')}.0 : now < 0.36 ? ${poseIx('fist')}.0 : now < 0.48 ? ${poseIx('film')}.0 : now < 0.53 ? ${poseIx('cheer2')}.0 : now < 0.8 ? ${poseIx('stand')}.0 : fanUpClap(beat);
  float cheer = home ? uCheer.x : uCheer.y, gloom = home ? uCheer.y : uCheer.x;
  // a hit: it takes him a moment, longer the further off he is; their own man flattened is nothing to cheer
  float hitL = uHit.z * (1.0 - smoothstep(uHit.w * 0.45, uHit.w, hd)) * step(0.12 + 0.95 * h3 * h3 + 0.006 * hd, uHitS.x - ago);
  if (!sits && h2 < hitL * (ours ? 0.8 : 0.5)) {
    if (!ours) return now < 0.42 ? ${poseIx('shout')}.0 : now < 0.6 ? ${poseIx('dismay')}.0 : now < 0.85 ? ${poseIx('stand')}.0 : ${poseIx('xstand')}.0;
    return now < 0.34 ? ${poseIx('stand')}.0 : now < 0.48 ? ${poseIx('cheer2')}.0 : now < 0.68 ? ${poseIx('fist')}.0 : now < 0.84 ? ${poseIx('shout')}.0 : fanUpClap(beat);
  }
  float standP = sits ? 0.0 : max(cheer, uCheer.z * 0.85);
  if (h2 < standP) {
    if (cheer < 0.1) return now < 0.04 ? ${poseIx('cheer')}.0 : now < 0.12 ? ${poseIx('fist')}.0 : now < 0.2 ? ${poseIx('shout')}.0 : now < 0.55 ? fanUpClap(beat) : ${poseIx('stand')}.0;
    lift = max(0.0, sin(t * (7.0 + 3.0 * h) + h * 6.2831)) * 0.3 * standP * step(0.6, h3);
    return now < 0.25 ? ${poseIx('cheer')}.0 : now < 0.45 ? ${poseIx('fist')}.0 : h6 > 0.985 ? ${poseIx('sign')}.0 : fanUpClap(beat);
  }
  if (gloom > 0.05 && h3 < gloom * 0.35) return ${poseIx('dismay')}.0;
  // the one that got away: hands on heads on one side, a hand for the goalie on the other
  float gs = uGasp.x - ago - 0.08 - 0.75 * h3 * h3;
  if (gs > 0.0 && gs < 1.3 + 2.4 * h4 && h2 < uGasp.z * 0.9) {
    if (home == (uGasp.y > 0.0)) return sits ? (h5 < 0.6 ? ${poseIx('hold')}.0 : ${poseIx('edge')}.0) : gs > 1.2 && h5 > 0.55 ? fanClap(beat) : h5 < 0.42 ? ${poseIx('hold')}.0 : h5 < 0.6 ? ${poseIx('dismay')}.0 : h5 < 0.7 ? ${poseIx('shout')}.0 : ${poseIx('edge')}.0;
    return sits || h5 < 0.75 ? fanClap(beat) : h5 < 0.88 ? fanUpClap(beat) : ${poseIx('fist')}.0;
  }
  // a call: their own man, and they want a word with the referee; the other side's, and they like it
  float cs = uCall.x - ago - 0.25 - 1.5 * h3;
  if (cs > 0.0 && cs < 2.2 + 3.2 * h4) {
    if (home == (uCall.y > 0.0)) { if (h2 < 0.4) return sits || h5 < 0.3 ? ${poseIx('hold')}.0 : h5 < 0.72 ? ${poseIx('shout')}.0 : h5 < 0.86 ? ${poseIx('dismay')}.0 : ${poseIx('xstand')}.0; }
    else if (h2 < 0.5) return sits || h5 < 0.5 ? fanClap(beat) : h5 < 0.75 ? ${poseIx('cheer2')}.0 : ${poseIx('fist')}.0;
  }
  // seeing it out
  if (home && !sits && h2 < uCall.z * 0.9) return h6 > 0.985 ? ${poseIx('sign')}.0 : h4 < 0.12 ? ${poseIx('cheer2')}.0 : h4 < 0.2 ? ${poseIx('film')}.0 : fract(t * 0.13 + h5) < 0.8 ? fanUpClap(beat) : ${poseIx('stand')}.0;
  // something is coming: forward in the seat, and some are up already
  float want = home ? uMood.x : uMood.y, dread = home ? uMood.y : uMood.x;
  if (!sits && h5 < want * 0.36 && since > 0.0) return h4 < 0.75 ? ${poseIx('stand')}.0 : ${poseIx('shout')}.0;
  if (h5 < want * 0.8 || h3 < dread * 0.3 || h6 < uMood.z * 0.45) return h4 < 0.7 ? ${poseIx('edge')}.0 : ${poseIx('lean')}.0;
  if (!sits && h3 > 1.0 - uMood.z * 0.14) return h4 < 0.5 ? ${poseIx('xstand')}.0 : ${poseIx('stand')}.0;
  // a few beats of clapping now and then; and now and then a whole block takes it up
  if (!sits && fract(t * 0.045 + h * 17.0) < 0.04 + 0.3 * uCheer.z) return fanClap(beat);
  float block = fanDice(floor(atan(a.z, a.x) * 5.0) * 0.37 + step(30.0, a.y) * 0.11);
  float chant = fract(t * 0.013 + block);
  if (home && chant < 0.09 && h2 < 0.62 * smoothstep(0.0, 0.02, chant + 0.012 * h3) * (1.0 - smoothstep(0.06, 0.09, chant + 0.02 * h4))) return fanClap(fract(t * 1.9 + block + 0.16 * h4));
  // a word with the man next to him
  if (more.z != 0.0) {
    float who = abs(more.z), q = fract(t * (0.017 + 0.014 * who) + who * 13.7);
    float talk = smoothstep(0.0, 0.03, q) * (1.0 - smoothstep(a.y < 9.0 ? 0.3 : 0.2, a.y < 9.0 ? 0.33 : 0.23, q)) * (1.0 - max(uMood.x, uMood.y));
    // (they look at each other, and back at the ice between two sentences)
    talk *= step(0.22, fract(t * 0.31 + h * 5.0));
    fanTurn = mix(fanTurn, sign(more.z) * 1.0, talk); fanLook = mix(fanLook, sign(more.z) * 1.35, talk);
    // (one speaks, the other listens; then the other way round)
    fanTalk = talk * step(0.0, sign(more.z) * (fract(t * 0.23 + who * 5.0) - 0.5));
    if (talk > 0.5 && h5 < 0.6 && seated != ${poseIx('phone')}.0) { fanTurn *= 0.55; return ${poseIx('half')}.0; }
  }
  if (seated == ${poseIx('phone')}.0) { fanTurn *= 0.15; fanLook = 0.0; fanDown = 1.0; }
  return seated;
}
// up or down the stairs, then nobody there for a while: 0 = not on them now
float fanWalk(inout vec3 a, vec3 fwd, float h, vec4 more) {
  if (more.x < 99.0) return 1.0;
  float s = fanStride(h);
  float up = dot(fwd.xz, a.xz) > 0.0 ? 1.0 : -1.0;
  if (s > ${STAIRS.ft.toFixed(1)}) return 0.0;
  a += fwd * s + vec3(0.0, up * s * ${STAIRS.rise.toFixed(4)}, 0.0);
  return smoothstep(0.0, 1.5, s) * (1.0 - smoothstep(${(STAIRS.ft - 1.5).toFixed(1)}, ${STAIRS.ft.toFixed(1)}, s));
}`

// winter-coat darks dominate a real crowd; a few whites / brights for texture
const NEUTRAL_TOPS = [0x292d36, 0x2e323b, 0x2b3a55, 0x4d5159, 0x6b6f76, 0x7c2a34, 0x3d5a40, 0x1f2f4f, 0x5c4630, 0xc9c8c0, 0x9aa0a8, 0x35303c, 0x7a6a55]
const COATS = [0x292c33, 0x28344b, 0x3a3f33, 0x2d2f34, 0x5a4a38, 0x4a2430, 0x59606a, 0x8d8577, 0x27343a]
const CHECKS = [0x7a2a2a, 0x2c4260, 0x3b5a44, 0x6b5a3c, 0x54575e]
const PANTS = [0x1a1c22, 0x23262e, 0x2c3442, 0x3b3d42, 0x1e2633, 0x4a4036, 0x333d4f, 0x454f5e]
// (hair as it looks under lamps, not its darkest strand: the near stand is seen from behind, all hair, and was a row of black balls)
const HAIR = [0x54402f, 0x453830, 0x74502f, 0x977650, 0xc4b294, 0x5f4735, 0x4a3a2e, 0x80492b]
const HAIR_BROWN = [0x4c3a2b, 0x3f342d, 0x59432f, 0x46372c, 0x654630]
const HAIR_DARK = [0x38302b, 0x3d342d, 0x43382f]
const GREY_HAIR = [0x8b8a87, 0xb9b6ae, 0x6d6d6d]
const HEADWEAR = [0x303238, 0x2b3a55, 0x8b1e2d, 0x8f8d86, 0x3d5a40]
const SUITS = [0x23262d, 0x26304a, 0x33363d]

/** The visitors' block: the far left corner of the lower bowl, from the glass up, where the wide camera sees it. */
export const visitorsAt = (x: number, y: number, z: number): boolean => z > 24 && y > 7 && y < 27 && x < -52 && x + z * 0.5 > -72
/** A home building: most of the crowd is home; the travelling fans sit together, and a few pairs found their own seats. */
export const fanTeam = (roll: number, visitors = false): number => (visitors ? (roll < 0.8 ? -1 : roll < 0.87 ? 1 : 0) : roll < 0.76 ? 1 : roll < 0.775 ? -1 : 0)
/** Which of the cast he is: fans with a side mostly wear the sweater, neutrals never do; nobody in the seats wears the staff's suit. */
export function fanWho(people: ReadonlyArray<{ jersey: boolean; suit?: boolean; kid?: boolean }>, team: number, rng: () => number): number {
  const wants = team !== 0 && rng() < 0.72
  const pool = people.flatMap((p, i) => (p.suit || p.jersey !== wants ? [] : [i]))
  const any = pool.length ? pool : people.flatMap((p, i) => (p.suit || (team === 0 && p.jersey) ? [] : [i]))
  const draw = (): number => any[Math.floor(rng() * any.length)] ?? 0
  const one = draw()
  // (a child for every two times the dice say so)
  return people[one]?.kid && rng() < 0.5 ? draw() : one
}

export interface CrowdColours { home: number; away: number; homeAccent?: number | undefined; awayAccent?: number | undefined; /** The clubs' own colours (first, second, third), whatever their sweaters show. */ homeClub?: readonly number[] | undefined; awayClub?: readonly number[] | undefined }
/** A sweater's second colour if it is a colour at all (not black, white or grey): what the fans' tuques and other sweaters are. */
export function accentOf(kit: { jersey: number; trim: number; trim2: number; number: number }): number | undefined {
  const chroma = (h: number): number => { const v = [(h >> 16) & 255, (h >> 8) & 255, h & 255]; return Math.max(...v) - Math.min(...v) }
  return [kit.trim, kit.trim2, kit.number].find((c) => c !== kit.jersey && chroma(c) > 70)
}

/** Everyone's clothes for this game's clubs. */
export class Wardrobe {
  private readonly home; private readonly away
  constructor(c: CrowdColours) {
    // (clubCrowd.ts; the away fans wear their club's colours too: the white road kit reads as a neutral top)
    this.home = fanMix([c.home, ...(c.homeAccent === undefined ? [] : [c.homeAccent]), ...(c.homeClub ?? [])])
    this.away = fanMix([c.away, ...(c.awayAccent === undefined ? [] : [c.awayAccent]), ...(c.awayClub ?? [])])
  }
  private readonly grey = new THREE.Color()
  private of(hex: number, desat = 0): THREE.Color {
    const c = new THREE.Color().setHex(hex)
    return desat > 0 ? c.lerp(this.grey.setScalar(0.12), desat) : c
  }
  dress(team: number, v: CrowdVariant, rng: () => number): PersonColours {
    const mix = team > 0 ? this.home : this.away
    const pick = (list: readonly number[]): number => list[Math.floor(rng() * list.length)]!
    const r = rng()
    const sweater = pickMix(mix, r)
    // (the stripes: the club's next colour, or white on a club of one colour)
    const stripe = mix.find((p) => p[0] !== sweater)?.[0] ?? 0xf4f4f2
    let shirt: THREE.Color, trim: THREE.Color
    if (v.suit) { shirt = this.of(pick(SUITS)); trim = this.of(0xc9ccd2) }
    else if (v.jersey && team !== 0) { shirt = this.of(sweater, 0.1); trim = this.of(stripe, 0.1) }
    // a fan with a side but no sweater still leans to the club colour now and then
    else {
      const plain = v.top === 'coat' ? COATS : v.top === 'flannel' ? CHECKS : NEUTRAL_TOPS
      // (other people's clothes are dull: a red or blue coat here and there read as another club's fans)
      shirt = team !== 0 && r < (v.top === 'flannel' ? 0.35 : 0.6) ? this.of(pickMix(mix, rng()), 0.12) : this.of(pick(plain), 0.55)
      trim = v.top === 'flannel' ? this.of(rng() < 0.5 ? 0xb9bcc2 : 0x24262b) : shirt
    }
    // (hair goes with the skin: straw and red only on the fair, near black on the dark)
    const tone = Math.min(SKIN_TONES.length - 1, Math.floor(rng() ** 1.25 * SKIN_TONES.length))
    // (under white lamps a swatch comes out as chalk: a little warmer and deeper)
    const skin = this.of(SKIN_TONES[tone]!), hair = this.of(v.old || (v.mid && rng() < 0.3) ? pick(GREY_HAIR) : v.bald ? 0x6d6d6d : pick(tone < 3 ? HAIR : tone < 5 ? HAIR_BROWN : HAIR_DARK))
    skin.g *= 0.93; skin.b *= 0.88
    const hat = team !== 0 && rng() < 0.7 ? this.of(pickMix(mix, rng()), 0.12) : this.of(pick(HEADWEAR), 0.5)
    // no two sweaters are the same red: new ones, washed-out ones, one in the shade of a man leaning over him. (Without it a
    // club of one colour is one flat sheet of it from the wide camera.)
    if (team !== 0 && !v.suit) {
      const t = rng(), k = Math.min(0.56 + 0.86 * t, 0.9 / Math.max(shirt.r, shirt.g, shirt.b, 0.01)), washed = rng() < 0.22 ? 0.16 : 0
      shirt = shirt.clone().multiplyScalar(k).lerp(this.grey.setScalar(0.9 * k * Math.max(shirt.r, shirt.g, shirt.b)), washed)
      hat.multiplyScalar(Math.min(0.66 + 0.6 * rng(), 0.9 / Math.max(hat.r, hat.g, hat.b, 0.01)))
    }
    return { shirt, trim, skin, hair, hat, pants: this.of(v.suit ? 0x20232a : pick(PANTS)) }
  }
}

export interface CrowdVariant { jersey: boolean; headwear: boolean; bald: boolean; suit?: boolean; top?: Top; old?: boolean; mid?: boolean; kid?: boolean }
/** (`jersey`: something of the club's own, a sweater or a T-shirt.) */
export const variantOf = (p: Person): CrowdVariant => ({ jersey: p.spec.top === 'jersey' || p.spec.top === 'tee', headwear: !!p.spec.hat, bald: p.spec.hair === 'bald', suit: p.spec.top === 'suit', top: p.spec.top, old: !!p.spec.old, mid: !!p.spec.mid, kid: !!p.spec.kid })

/** The cards (people.ts bakePeopleCards) and who is on them. */
export interface CrowdCards {
  variants: CrowdVariant[]
  mask: THREE.Texture
  form: THREE.Texture
}

/** From one seat to the next (ft): shoulder to shoulder, as a full house sits. */
export const SEAT_FT = 1.86
/** Asked seat by seat along a row: is this one empty? They go in ones, twos and parties who never came, more of them high up. */
export function emptySeats(rng: () => number, up: number, upper: boolean): () => boolean {
  let run = 0
  return () => {
    if (run > 0) { run--; return true }
    if (rng() >= 0.018 + 0.016 * up + (upper ? 0.012 : 0)) return false
    run = Math.floor(rng() * rng() * 5)
    return true
  }
}

/** Somebody in the building, for both ways of drawing him. */
export interface CrowdPerson {
  x: number
  y: number
  z: number
  /** Facing (rad about +Y; local +Z is his front). */
  ry: number
  /** Index into the cast. */
  who: number
  /** 1 home, -1 away, 0 neither. */
  team: number
  /** A fan's own dice (0..1): what he does and when. */
  seed: number
  light: number
  /** A member of staff holds this pose; a fan has none; WALKER is on the stairs. */
  pose?: PeoplePose | typeof WALKER
  scale: number
  /** His neighbour: + on his left, - on his right; the size is the two's own dice. 0 = he came alone. */
  talk: number
  /** 0..1: how soon he goes home (crowdMood.ts `left`). */
  leave: number
}

/** Who is in the seats: every fan his own, but people come in twos and threes, and leave that way. */
export function castCrowd(seats: readonly FanSeat[], variants: readonly CrowdVariant[]): CrowdPerson[] {
  const rng = mulberry32(0xc0ffee)
  const out = seats.map((s): CrowdPerson => {
    const team = fanTeam(rng(), visitorsAt(s.x, s.y, s.z))
    return { x: s.x, y: s.y, z: s.z, ry: s.ry + (rng() - 0.5) * 0.16, who: fanWho(variants, team, rng), team, seed: rng(), light: s.light * (0.9 + rng() * 0.2), scale: 0.94 + rng() * 0.1, talk: 0, leave: 1 }
  })
  for (let i = 0; i < out.length;) {
    let n = 1 + Math.floor(rng() * 3.4)
    const a = out[i]!
    // (a party ends where the row does)
    for (let k = 1; k < n; k++) { const b = out[i + k], c = out[i + k - 1]!; if (!b || Math.hypot(b.x - c.x, b.z - c.z) > 2.9 || b.y !== c.y) { n = k; break } }
    // the ones by an aisle or high up beat the traffic
    const leave = Math.min(1, rng() * (1.15 - 0.25 * Math.min(1, a.y / 60)))
    for (let k = 0; k < n; k++) {
      const p = out[i + k]!
      p.leave = leave
      const q = out[i + (k % 2 ? k - 1 : k + 1)]
      if (!q || (k % 2 === 0 && k + 1 >= n)) continue
      // which side of him the other one is on
      const side = (q.x - p.x) * Math.cos(p.ry) - (q.z - p.z) * Math.sin(p.ry)
      p.talk = Math.sign(side) * (0.05 + 0.95 * leave)
    }
    i += n
  }
  // nobody has quite the twin of the man beside him
  for (let i = 1; i < out.length; i++) {
    const p = out[i]!
    for (let k = 0; k < 6 && (out[i - 1]!.who === p.who || out[i - 2]?.who === p.who); k++) p.who = fanWho(variants, p.team, rng)
  }
  return out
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
    uHitS: { value: new THREE.Vector2(1e4, 0) },
    /** crowdMood.ts, as FAN_GLSL reads it. */
    uMood: { value: new THREE.Vector4() },
    uGasp: { value: new THREE.Vector4(1e4, 1, 0, 0) },
    uCall: { value: new THREE.Vector3(1e4, 1, 0) },
    /** The pregame (ImpostorCrowd.setPregame): how far the house is down and the rim light on everybody; the phones held up. */
    // (a new Vector4 ends in 1, which here is a blue light on everybody)
    uPre: { value: new THREE.Vector4(0, 0, 0, 0) },
    uPhones: { value: 0 },
    uBright: { value: brightness },
    /** The goal show (goalShow.ts): the club's colour by how strong it is, and where its beams point. */
    uShow: { value: new THREE.Vector4(0, 0, 0, 0) },
    uTint: { value: new THREE.Color(1, 1, 1) },
    /** The light on the stands: from the lamps, off the ice, all round, and the share of it left at a fan's feet. */
    uHouse: { value: new THREE.Vector4(1, 0.3, 0.28, 0.3) },
  }
}

export class ImpostorCrowd {
  readonly mesh: THREE.Mesh
  readonly uniforms: ReturnType<typeof crowdUniforms>
  /** Everybody with a card, in the cards' order: the fans in the seats' order, then the ones who were added. */
  readonly people: CrowdPerson[]
  private readonly geo: THREE.InstancedBufferGeometry
  private readonly mat: THREE.MeshBasicMaterial
  /** House lights: scales the built brightness (1 = as built) and tints the stands; `rinkside` = light off the ice on the
   *  first rows; `overhead` 1 = the lamps over the ice do the work and laps fall dark, 0 = lit evenly. */
  setLight(bright: number, tint: number, rinkside = 0.3, overhead = 1): void {
    const u = this.uniforms
    u.uHouse.value.set(0.55 + 0.45 * overhead, rinkside, 0.6 - 0.4 * overhead, 1 - 0.78 * overhead)
    u.uBright.value = this.baseBright * bright
    u.uTint.value.setHex(tint)
  }
  /**
   * The dark house before a game: `dim` 0..1 takes the stands' own light away (1 = none left), `phones` 0..1 is the share of
   * them holding up a phone with its light on, `rim` (with `rimLevel`) a coloured edge along heads and shoulders from the
   * show behind them. Call it every frame while the show runs (it may fade), and with nothing to give the house back.
   */
  setPregame(p: { dim: number; phones?: number; rim?: number; rimLevel?: number } | null): void {
    const u = this.uniforms, c = this.rim.setHex(p?.rim ?? 0xffffff).multiplyScalar(p ? p.rimLevel ?? 0 : 0)
    u.uPre.value.set(p ? Math.max(0, Math.min(1, p.dim)) : 0, c.r, c.g, c.b)
    u.uPhones.value = p ? Math.max(0, Math.min(1, p.phones ?? 0)) : 0
  }
  private readonly rim = new THREE.Color()
  private readonly baseBright: number
  private hitWas = 0
  private hitAt = -1e4

  constructor(seats: readonly FanSeat[], private readonly cards: CrowdCards, private colours: CrowdColours, brightness = 1, more: readonly CrowdPerson[] = []) {
    this.uniforms = crowdUniforms(brightness)
    this.baseBright = brightness
    const quad = new THREE.PlaneGeometry(1, 1)
    quad.translate(0.5, 0.5, 0) // x, y in 0..1: the cell's u / v
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = quad.index
    geo.setAttribute('position', quad.getAttribute('position'))
    const people = (this.people = [...castCrowd(seats, cards.variants), ...more]), n = people.length
    geo.instanceCount = n
    const anchor = new Float32Array(n * 4), info = new Float32Array(n * 4), rest = new Float32Array(n * 4)
    people.forEach((p, i) => {
      anchor.set([p.x, p.y, p.z, p.ry], i * 4)
      info.set([p.seed, p.team, p.who, p.light], i * 4)
      rest.set(moreOf(p), i * 4)
    })
    geo.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(anchor, 4))
    geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4))
    geo.setAttribute('aMore', new THREE.InstancedBufferAttribute(rest, 4))
    // 1 = he is drawn as a body in this picture (crowdBodies.ts)
    const body = new THREE.InstancedBufferAttribute(new Uint8Array(n), 1)
    body.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aBody', body)
    for (const k of ['aShirt', 'aTrim', 'aSkin', 'aHair', 'aPants']) geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Uint8Array(n * 3), 3, true))
    this.geo = geo
    const sheet = cardSheet(cards.variants.length)
    const u = { ...this.uniforms, uMask: { value: cards.mask }, uForm: { value: cards.form }, uCardOf: { value: CARD_OF } }
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
uniform vec4 uShow;
${FAN_GLSL}
${OUT_FT}
uniform float uCardOf[${PEOPLE_POSES.length}];
attribute vec4 aAnchor;
attribute vec4 aInfo;
attribute vec4 aMore;
attribute float aBody;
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
varying float vHigh;
varying vec3 vTorch;`)
        .replace('#include <project_vertex>', `
  float h = aInfo.x;
  float h4 = fract(h * 29.37 + 0.29);
  vec3 a = aAnchor.xyz;
  // between the wide camera and the ice nobody gets up, for a hit or a goal: he would hide it (seen from elsewhere he does)
  vec3 fwd = vec3(sin(aAnchor.w), 0.0, cos(aAnchor.w));
  bool sits = aMore.x < 0.0 && nearRowSits(a, fwd, uCamPos);
  vec2 up2 = aMore.x < 0.0 ? nearRowUp(a, uCamPos) : vec2(0.0);
  a += fwd * up2.x + vec3(0.0, up2.y, 0.0);
  float lift;
  float pose = fanPose(a, h, aInfo.y, aMore, fwd.xz, sits, 0.0, lift);
  float here = fanWalk(a, fwd, h, aMore);
  if (a.y >= 4.0) a.y -= nearDrop(a, uCamPos);
  if (atDesk(a, uCamPos)) a.y -= 9.0;
  if (sits) a.y -= NEAR_SINK;
  float bob = sin(uTime * (0.55 + h) + h * 40.0) * 0.03 + lift;
  // up from behind the row in front of him, down the same way
  if (uGoal.x < ${FAN_GOAL.downS + FAN_GOAL.downSpreadS + 4}.0 && aMore.x < 0.0) { float up = fanGoal(h, uGoal.x, (aInfo.y > -0.5) == (uGoal.y > 0.0)).y; if (up > 0.0) bob -= ${FAN_GOAL.dropFt} * (1.0 - up); }
  // the side of him the camera sees
  vec3 toCam = uCamPos - a;
  vec2 ch = normalize(toCam.xz + vec2(1e-4, 0.0));
  float cosA = dot(fwd.xz, ch);
  float view = cosA > 0.92 ? 0.0 : cosA > 0.4 ? 1.0 : cosA > -0.55 ? 2.0 : 3.0;
  vec3 c3 = normalize(toCam);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), c3) + vec3(1e-4, 0.0, 0.0));
  vec3 upB = cross(c3, right);
  float flip = (view > 0.5 && view < 2.5 && dot(fwd, right) < 0.0) ? -1.0 : 1.0;
  if (view < 0.5 || view > 2.5) flip = fanSide(h, aMore);
  float scl = aMore.y;
  // which card: the tall cells stand under the seated ones; a turned head is the next one or the one after
  float code = uCardOf[int(pose + 0.5)];
  bool tall = code >= 99.5;
  float slot = tall ? code - 100.0 : floor(code);
  if (!tall && fract(code) > 0.25 && abs(fanTurn) > 0.36 + 0.14 * sin(h * 77.0)) slot += (fanTurn * flip > 0.0) ? 1.0 : 2.0;
  float cellH = tall ? ${CARD.tallFt.toFixed(2)} : ${CARD.seatedFt.toFixed(2)};
  float qx = position.x;
  float qy = position.y;
  vec3 wp = a + vec3(0.0, bob, 0.0)
    + right * ((qx - 0.5) * ${CARD.w.toFixed(2)} * scl)
    + upB * ((qy * cellH - ${CARD.anchorV.toFixed(2)}) * scl);
  wp += right * sin(uTime * 0.4 + h * 20.0) * 0.04;
  float cell = (aInfo.z * (tall ? ${CARD.tall}.0 : ${CARD.seated}.0) + slot) * ${CARD_VIEWS.length}.0 + view;
  float row = floor(cell / ${CARD.cols}.0 + 0.0001), col = cell - row * ${CARD.cols}.0;
  // (a hair inside the cell: no neighbour bleeds in as the picture shrinks)
  float cu = mix(0.012, 0.988, flip > 0.0 ? qx : 1.0 - qx);
  float foot = (tall ? ${(sheet.seatedRows * CARD.seatedFt).toFixed(2)} : 0.0) + (row + 1.0) * cellH;
  vCell = vec2((col + cu) / ${CARD.cols}.0, 1.0 - (foot - mix(0.01, 0.99, qy) * cellH) * ${(CARD.pxPerFt / sheet.H).toFixed(8)});
  vShirt = aShirt * aShirt; vTrim = aTrim * aTrim; vSkin = aSkin * aSkin; vHair = aHair * aHair; vPants = aPants * aPants;
  vRight = right * flip; vUp = upB; vBack = c3; vFwd = fwd;
  vHigh = (qy * cellH - ${CARD.anchorV.toFixed(2)}) * scl;
  vShow = showAt(a.xz);
  vHow = vec4(aInfo.w * (up2.x > 0.0 ? 0.53 : 1.0), outOfRink(a.xz), fract(h * 53.91 + 0.41), (qx - 0.5) * ${CARD.w.toFixed(2)});
  // his phone's light in the dark house: over his head, swinging slowly, each in his own time
  float h6 = fract(h * 83.19 + 0.61);
  vTorch = vec3(0.35 * sin(uTime * (1.1 + 0.5 * h4) + h * 30.0), tall ? 6.3 : 5.0, h6 < uPhones ? 1.0 : 0.0);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (aBody > 0.5 || here < 0.5 || (aMore.x < 0.0 && (fanGone(aMore) || nearRowHidden(a, fwd, uCamPos)))) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
${FAN_LIGHT}
${FAN_SKIN}
uniform sampler2D uMask;
uniform sampler2D uForm;
uniform float uBright;
uniform vec3 uTint;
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
varying float vHigh;
varying vec3 vTorch;`)
        .replace('#include <map_fragment>', `{
  vec4 m = texture2D(uMask, vCell);
  float torch = vTorch.z > 0.5 ? smoothstep(0.17, 0.05, length(vec2(vHow.w - vTorch.x, vHigh - vTorch.y))) : 0.0;
  // (far off the pictures shrink and a thin arm's cover with them: the cut comes down a little so nobody loses his hands)
  if (m.a < 0.42 && torch < 0.3) discard;
  m.a = max(m.a, 0.02);
  // (the cell is empty round him: what the smaller pictures mix in from there is taken out again)
  vec4 q = texture2D(uForm, vCell) / m.a;
  m.rgb /= m.a;
  float white = clamp((m.r + m.g + m.b - 1.0) * 0.5, 0.0, 1.0);
  float pants = clamp(1.0 - m.r - m.g - m.b, 0.0, 1.0);
  vec3 base = mix(vShirt, vTrim, clamp(q.a / max(m.r, 0.01), 0.0, 1.0)) * m.r + vSkin * m.g + vHair * m.b + vPants * pants;
  base = fanCloth(mix(base, vec3(0.72), white));
  vec2 nn = q.xy * 2.0 - 1.0;
  vec3 n = normalize(vRight * nn.x + vUp * nn.y + vBack * sqrt(max(0.05, 1.0 - dot(nn, nn))));
  diffuseColor.rgb = base * fanSkin(fanLight(n, q.z, vFwd, vHigh, vHow.y, vHow.z, clamp(length(nn), 0.0, 1.0)), (m.g + ${HAIR_LIFT} * m.b) * (1.0 - white), n, vFwd, q.z) * uTint * uBright * vHow.x;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.96, 1.05), torch);
  diffuseColor.a = 1.0;
}`)
    }
    mat.customProgramCacheKey = () => 'crowd-cards'
    this.mat = mat
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.name = 'crowd-impostors'
    this.mesh = mesh
    this.setColors(colours)
  }

  /** What each of them wears tonight; the bodies ask the same. */
  coloursOf(i: number): PersonColours {
    const p = this.people[i]!
    return this.wardrobe.dress(p.team, this.cards.variants[p.who]!, mulberry32(Math.floor(p.seed * 1e9)))
  }
  private wardrobe!: Wardrobe

  /** Dress the crowd for this game's clubs (home sweaters, a pocket of away sweaters). */
  setColors(colors: CrowdColours): void {
    this.colours = colors
    this.wardrobe = new Wardrobe(this.colours)
    const attr = (k: string) => this.geo.getAttribute(k) as THREE.InstancedBufferAttribute
    const shirt = attr('aShirt'), trim = attr('aTrim'), skin = attr('aSkin'), hair = attr('aHair'), pants = attr('aPants')
    // (a byte a colour, as its square root: dark cloth keeps its steps)
    const q = (v: number): number => Math.sqrt(Math.max(0, Math.min(1, v)))
    this.people.forEach((p, i) => {
      const v = this.cards.variants[p.who]!, c = this.coloursOf(i), top = v.headwear ? c.hat : v.bald ? c.skin : c.hair
      for (const [a, k] of [[shirt, c.shirt], [trim, c.trim], [skin, c.skin], [hair, top], [pants, c.pants]] as const) a.setXYZ(i, q(k.r), q(k.g), q(k.b))
    })
    for (const a of [shirt, trim, skin, hair, pants]) a.needsUpdate = true
  }

  /** Per frame: time, the puck, the crowd's reaction. (The camera is not told: the cards read the one that draws them.) */
  update(time: number, r: CrowdReact): void {
    const u = this.uniforms, m = r.mood
    u.uTime.value = time
    u.uCheer.value.set(r.homeCheer, r.awayCheer, r.excite)
    u.uGoal.value.set(Math.min(1e4, r.goal?.s ?? 1e4), r.goal?.side === 'away' ? -1 : 1)
    // (a hit only ever fades: when it is stronger than it was, it is a new one)
    if (r.hit.strength > this.hitWas + 0.02) this.hitAt = time
    this.hitWas = r.hit.strength
    u.uHit.value.set(r.hit.x, r.hit.z, r.hit.strength, r.hit.radius)
    u.uHitS.value.set(Math.max(0, Math.min(1e4, time - this.hitAt)), r.hit.by === 'home' ? 1 : r.hit.by === 'away' ? -1 : 0)
    if (r.puck) u.uPuck.value.set(r.puck.x, 0, r.puck.z)
    u.uMood.value.set(m?.tense.home ?? 0, m?.tense.away ?? 0, m?.nerves ?? 0, m?.left ?? 0)
    u.uGasp.value.set(m?.gasp?.s ?? 1e4, m?.gasp?.side === 'away' ? -1 : 1, m?.gasp?.strength ?? 0, m?.fight ?? 0)
    u.uCall.value.set(m?.penalty?.s ?? 1e4, m?.penalty?.side === 'away' ? -1 : 1, m?.ovation ?? 0)
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
  }
}

/** The per-fan numbers FAN_GLSL calls `more`. */
export const moreOf = (p: CrowdPerson): [number, number, number, number] => [p.pose === undefined ? -1 : p.pose === WALKER ? WALKER : poseIx(p.pose), p.scale, p.talk, p.leave]
