/**
 * The people near the lens, as real bodies. For ANY camera and any seat: as the picture changes, the fans in it who are close
 * enough for a card to look flat are drawn from their meshes instead (people.ts tables), the closest in full, the rest with a
 * third of the triangles; their cards step aside (aBody, crowdImpostor.ts). What each one does, wears and is lit by is the
 * cards' own text and numbers, so nothing changes when he goes from one to the other except that he is round.
 *
 * On the processor: one pass over the seats every few pictures. On the graphics card: at most two draws for each of the cast.
 */
import * as THREE from 'three'
import { FAN_GLSL, moreOf, type CrowdPerson, WALKER, STAIRS } from './crowdImpostor'
import { FAN_LIGHT, FAN_SKIN, HAIR_LIFT, HEAD_TURN, kindOf, lightIndex, OUT_FT, PAINT, PEOPLE_POSES, personGeometry, poseIx, type PeopleTables, type PersonColours, TABLES } from './people'
import { drawLogo, type LogoImage } from './textures'

/**
 * Who is a body: nearer than `fullFt` in full, nearer than `lightFt` with fewer triangles, at most so many of each. Feet as
 * seen through a 40 degree lens: a long lens brings people closer. (At lightFt a man is about as fine as his card.)
 */
export const BODIES = { fullFt: 24, lightFt: 68, full: 36, light: 270, everyFrames: 5 } as const
const STRIDE = 30

/** Which of the crowd this camera sees, near enough to be bodies: nearest first, as [index, ft through a 40 degree lens]. */
export function nearestTo(people: ReadonlyArray<{ x: number; y: number; z: number }>, cam: THREE.PerspectiveCamera, was: Uint8Array | null, reach: number = BODIES.lightFt): Array<[number, number]> {
  const e = cam.matrixWorld.elements, out: Array<[number, number]> = []
  const cx = e[12]!, cy = e[13]!, cz = e[14]!, tv = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom, th = tv * cam.aspect, lens = tv / Math.tan(Math.PI / 9)
  const far = reach / lens
  for (let i = 0; i < people.length; i++) {
    const p = people[i]!, dx = p.x - cx, dy = p.y + 3 - cy, dz = p.z - cz, d2 = dx * dx + dy * dy + dz * dz
    if (d2 > far * far * 1.16) continue
    const z = -(dx * e[8]! + dy * e[9]! + dz * e[10]!)
    if (z < -2 || Math.abs(dx * e[0]! + dy * e[1]! + dz * e[2]!) > z * th + 4 || Math.abs(dx * e[4]! + dy * e[5]! + dz * e[6]!) > z * tv + 6) continue
    // (once a body he stays one a little longer: nobody flickers at the edge)
    const ft = Math.sqrt(d2) * lens * (was?.[i] ? 0.93 : 1)
    if (ft < reach) out.push([i, ft])
  }
  return out.sort((a, b) => a[1] - b[1])
}

/** What people write on a bedsheet. Nobody's brand, nobody's name. */
const SIGNS = [["LET'S", 'GO!'], ['MY FIRST', 'GAME'], ['MAKE SOME', 'NOISE'], ['PUCK,', 'PLEASE?']] as const

interface Layer { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; buf: THREE.InstancedInterleavedBuffer; n: number }

export class CrowdBodies {
  readonly group = new THREE.Group()
  private readonly layers: Array<readonly [Layer, Layer]> = []
  private readonly mats: THREE.Material[] = []
  private readonly crests = { value: null as THREE.Texture | null }
  private readonly crestsOn = { value: new THREE.Vector2() }
  /** Everybody's numbers, ready to copy: where, who, what he does, what he wears. */
  private readonly data: Float32Array
  private is: Uint8Array
  private frame = 0
  private readonly from = new THREE.Matrix4()
  private readonly spots: Array<{ x: number; y: number; z: number }>
  private readonly walkers: number[]
  private on = true
  /** How many are bodies now: in full, light (the harness reads it). */
  count = [0, 0]

  constructor(private readonly people: readonly CrowdPerson[], private readonly tables: PeopleTables, uniforms: Record<string, { value: unknown }>, private readonly cards: THREE.InstancedBufferAttribute) {
    const { art } = tables
    this.is = new Uint8Array(people.length)
    this.spots = people.map((p) => ({ x: p.x, y: p.y, z: p.z }))
    this.walkers = people.flatMap((p, i) => (p.pose === WALKER ? [i] : []))
    this.data = new Float32Array(people.length * STRIDE)
    people.forEach((p, i) => {
      this.data.set([p.x, p.y, p.z, p.ry, p.seed, p.team, p.who, p.light, ...moreOf(p)], i * STRIDE)
    })
    const share = Math.ceil((BODIES.light / art.people.length) * 3)
    art.people.forEach((p) => {
      const u = {
        ...uniforms,
        tPos: { value: tables.pos }, tNrm: { value: tables.nrm }, uScale: { value: art.scale }, uPerson: { value: [p.base, p.verts] }, uKind: { value: kindOf(p) },
        uHeads: { value: p.heads }, tCrests: this.crests, uCrests: this.crestsOn,
      }
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u)
        sh.vertexShader = sh.vertexShader.replace('#include <common>', VERTEX_HEAD).replace('#include <project_vertex>', VERTEX)
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FRAGMENT_HEAD).replace('#include <map_fragment>', FRAGMENT)
      }
      mat.customProgramCacheKey = () => 'crowd-bodies'
      this.mats.push(mat)
      const layer = (index: Uint16Array, room: number): Layer => {
        const geo = personGeometry(p, art.scale, index)
        const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(room * STRIDE), STRIDE)
        buf.setUsage(THREE.DynamicDrawUsage)
        ;([['aAnchor', 4], ['aInfo', 4], ['aMore', 4], ['aShirt', 3], ['aTrim', 3], ['aSkin', 3], ['aHair', 3], ['aHat', 3], ['aPants', 3]] as const)
          .reduce((o, [k, n]) => { geo.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, n, o)); return o + n }, 0)
        geo.instanceCount = 0
        const mesh = new THREE.Mesh(geo, mat)
        mesh.name = 'people-near'
        mesh.frustumCulled = false
        mesh.visible = false
        this.group.add(mesh)
        return { mesh, geo, buf, n: 0 }
      }
      this.layers.push([layer(p.index, BODIES.full), layer(lightIndex(p, art), share)])
    })
  }

  /** People as bodies at all (the ladder's lower steps leave everybody on cards). */
  set enabled(on: boolean) {
    this.on = on
    this.group.visible = on
    if (!on) { this.is.fill(0); this.tell() }
    this.frame = 0
    this.from.elements.fill(0)
  }

  /** Before a picture: who is near this camera. A cut is answered at once, a moving camera every few pictures. */
  look(cam: THREE.PerspectiveCamera, time: number): void {
    if (!this.on) return
    const a = this.from.elements, b = cam.matrixWorld.elements
    const cut = Math.hypot(a[12]! - b[12]!, a[13]! - b[13]!, a[14]! - b[14]!) > 5 || a[8]! * b[8]! + a[9]! * b[9]! + a[10]! * b[10]! < 0.99
    if (!cut && this.frame++ % BODIES.everyFrames) return
    this.from.copy(cam.matrixWorld)
    for (const i of this.walkers) {
      const p = this.people[i]!, s = (((time / STAIRS.everyS + p.seed * 7.7) % 1) * STAIRS.everyS) * STAIRS.ftS * (0.85 + 0.3 * p.seed), q = this.spots[i]!
      const fx = Math.sin(p.ry), fz = Math.cos(p.ry)
      q.x = s > STAIRS.ft ? 1e6 : p.x + fx * s; q.z = p.z + fz * s; q.y = p.y + (fx * p.x + fz * p.z > 0 ? s : -s) * STAIRS.rise
    }
    const near = nearestTo(this.spots, cam, this.is), is = new Uint8Array(this.people.length)
    for (const pair of this.layers) for (const l of pair) l.n = 0
    let full = 0, light = 0
    for (const [i, ft] of near) {
      const [a0, a1] = this.layers[this.people[i]!.who]!
      const whole = ft < BODIES.fullFt && full < BODIES.full
      if (!whole && light >= BODIES.light) break
      const l = whole ? a0 : a1, room = l.buf.array.length / STRIDE
      if (l.n >= room) continue
      ;(l.buf.array as Float32Array).set(this.data.subarray(i * STRIDE, (i + 1) * STRIDE), l.n * STRIDE)
      l.n++
      if (whole) full++; else light++
      is[i] = 1
    }
    this.count = [full, light]
    for (const pair of this.layers) for (const l of pair) {
      l.geo.instanceCount = l.n
      l.mesh.visible = l.n > 0
      if (!l.n) continue
      l.buf.clearUpdateRanges()
      l.buf.addUpdateRange(0, l.n * STRIDE)
      l.buf.needsUpdate = true
    }
    if (is.some((v, i) => v !== this.is[i])) { this.is = is; this.tell() }
  }
  private tell(): void {
    ;(this.cards.array as Uint8Array).set(this.is)
    this.cards.needsUpdate = true
  }

  /** The clubs' crests on the sweaters (null = the plain badge), and what is written on the signs. */
  setCrests(home: LogoImage | null, away: LogoImage | null): void {
    this.crests.value?.dispose()
    this.crests.value = null
    this.crestsOn.value.set(home ? 1 : 0, away ? 1 : 0)
    if (typeof document === 'undefined') return
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 256
    const x = c.getContext('2d')!
    if (home) drawLogo(x, home, 8, 8, 240, 240)
    if (away) drawLogo(x, away, 264, 8, 240, 240)
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    SIGNS.forEach((lines, i) => {
      const cx = 512 + 128 + (i % 2) * 256, cy = 64 + Math.floor(i / 2) * 128
      x.fillStyle = ['#1a1c22', '#1b2f63', '#7a1620', '#1a1c22'][i]!
      lines.forEach((t, k) => {
        x.font = `900 ${Math.min(58, 330 / Math.max(5, t.length))}px "Comic Sans MS", "Segoe Print", cursive`
        x.save(); x.translate(cx, cy + (k - 0.5) * 54); x.rotate((i % 2 ? 1 : -1) * 0.03); x.fillText(t, 0, 0); x.restore()
      })
    })
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.premultiplyAlpha = true
    t.anisotropy = 4
    this.crests.value = t
  }

  dress(colours: (index: number) => PersonColours): void {
    this.people.forEach((_, i) => {
      const c = colours(i)
      ;[c.shirt, c.trim, c.skin, c.hair, c.hat, c.pants].forEach((v, k) => this.data.set([v.r, v.g, v.b], i * STRIDE + 12 + k * 3))
    })
    this.frame = 0
    this.from.elements.fill(0)
  }

  dispose(): void {
    this.crests.value?.dispose()
    for (const pair of this.layers) for (const l of pair) l.geo.dispose()
    for (const m of this.mats) m.dispose()
    this.tables.dispose()
  }
}

const VARYINGS = `
varying vec3 vRest; varying vec3 vN; varying vec3 vFwd; varying vec4 vHow; varying float vHigh; varying vec3 vEye;
varying vec3 vShirt; varying vec3 vTrim; varying vec3 vSkin; varying vec3 vHair; varying vec3 vHat; varying vec3 vPants;
flat varying float vRegion; flat varying vec2 vWho; flat varying float vOpen; flat varying float vSide; flat varying vec3 vGaze;`
/** The poses in which a man has his mouth open: he is shouting. */
const LOUD = PEOPLE_POSES.map((p) => (/^(cheer|cheer2|fist|shout|sign)$/.test(p) ? 1 : /^(flinch|dismay|hold)$/.test(p) ? 0.45 : 0))

/** What is in his hands in each pose: 7 a cup, 8 a phone, 9 a sign (the prop's region), 0 nothing. */
export const HOLDS = PEOPLE_POSES.map((p) => (/^(drink|cup)$/.test(p) ? 7 : /^(phone|film)$/.test(p) ? 8 : p === 'sign' ? 9 : 0))

const VERTEX_HEAD = `#include <common>
uniform vec4 uShow;
${TABLES}
${OUT_FT}
${HEAD_TURN}
uniform vec3 uHeads[${PEOPLE_POSES.length}];
const float LOUD[${PEOPLE_POSES.length}] = float[](${LOUD.map((v) => v.toFixed(2)).join(', ')});
const float HOLDS[${PEOPLE_POSES.length}] = float[](${HOLDS.map((v) => v.toFixed(1)).join(', ')});
attribute float aRegion;
attribute vec4 aAnchor;
attribute vec4 aInfo;
attribute vec4 aMore;
attribute vec3 aShirt; attribute vec3 aTrim; attribute vec3 aSkin; attribute vec3 aHair; attribute vec3 aHat; attribute vec3 aPants;
${VARYINGS}
${FAN_GLSL}`

const VERTEX = `
  vec3 fwd = vec3(sin(aAnchor.w), 0.0, cos(aAnchor.w)), a = aAnchor.xyz;
  float h = aInfo.x;
  bool sits = aMore.x < 0.0 && nearRowSits(a, fwd, uCamPos);
  vec2 up2 = aMore.x < 0.0 ? nearRowUp(a, uCamPos) : vec2(0.0);
  a += fwd * up2.x + vec3(0.0, up2.y, 0.0);
  vec3 p = vec3(0.0), hd = vec3(0.0); vec4 n = vec4(0.0); float bob = 0.0, turn = 0.0, ahead = 0.0, look = 0.0, down = 0.0; vOpen = 0.0;
  // where he is now is the mean of what he was doing over the last third of a second: he moves from one to the next
  // (a cup goes with the hand; it is there only while the hand is where a cup is held, never in the air beside it)
  bool prop = aRegion > 6.5 && aRegion < 9.5, held = true;
  float speaks = 0.0;
  for (int i = 0; i < 4; i++) {
    float lift;
    int k = int(fanPose(a, h, aInfo.y, aMore, fwd.xz, sits, float(i) * 0.085, lift) + 0.5);
    vOpen += LOUD[k] * 0.25;
    turn += fanTurn * 0.25; look += fanLook * 0.25; down += fanDown * 0.25; ahead += fanStep * 0.25;
    speaks += fanTalk * 0.25;
    if (prop && abs(HOLDS[k] - aRegion) > 0.5) held = false;
    float w = 0.25;
    p += poseAt(k) * w; n += normalAt(k) * w; hd += uHeads[k] * w;
    bob += lift * w;
  }
  float side = fanSide(h, aMore);
  if (aMore.x > 99.0) {
    // on the stairs he goes smoothly from one of the four pictures of a stride to the next: the foot that is down stays on its tread
    float q = fract(fanStride(h) / ${(STAIRS.treadFt * 2).toFixed(1)}) * 4.0; int k0 = (dot(fwd, a) > 0.0 ? ${poseIx('upA')} : ${poseIx('dnA')}), i0 = min(3, int(q)), i1 = (i0 + 1) % 4;
    p = mix(poseAt(k0 + i0), poseAt(k0 + i1), q - float(i0)); n = mix(normalAt(k0 + i0), normalAt(k0 + i1), q - float(i0)); hd = mix(uHeads[k0 + i0], uHeads[k0 + i1], q - float(i0));
  }
  float here = fanWalk(a, fwd, h, aMore);
  if (a.y >= 4.0) a.y -= nearDrop(a, uCamPos);
  if (atDesk(a, uCamPos)) a.y -= 9.0;
  if (sits) a.y -= NEAR_SINK;
  // breathing, and small shifts of the weight
  float t = uTime * (0.5 + 0.5 * h) + h * 40.0;
  if (aMore.x < 99.0) p.xz += vec2(sin(t * 0.7), cos(t * 0.53)) * 0.055 * clamp((p.y - 1.5) / 3.0, 0.0, 1.0);
  p.y += sin(t * 2.1) * 0.012 * step(2.4, p.y);
  // the head, and a little of the shoulders, follow the puck (or turn to the man beside him)
  // (he swings a little in his seat with it; his eyes go the rest of the way, and jump about as eyes do; he blinks)
  float swing = aMore.x < 0.0 ? 0.16 * turn : 0.0, jump = fract(sin(floor(uTime * 1.4 + h * 9.0) * 12.9 + h * 78.0) * 437.5) - 0.5;
  vGaze = vec3(clamp((look - turn) * 2.2 + 0.7 * jump, -1.0, 1.0) * side, -down, step(fract(uTime * 0.21 + h * 31.0), 0.03));
  turnHead(p, n.xyz, hd, position, aRegion, (turn - swing) * side);
  p.x *= side; n.x *= side; vSide = side;
  p.z += ahead;
  p *= aMore.y; p.y += bob;
  vHigh = p.y;
  // (nobody holds one shout: it comes and goes)
  vOpen *= 0.55 + 0.45 * sin(uTime * (3.0 + 2.0 * fract(h * 37.0)) + h * 50.0);
  // a man who talks: his mouth goes with the words, and rests between them
  vOpen = max(vOpen, speaks * 0.42 * abs(sin(uTime * 8.3 + h * 50.0)) * smoothstep(-0.5, 0.3, sin(uTime * 2.1 + h * 23.0) + 0.4 * sin(uTime * 5.3)));
  float c = cos(aAnchor.w + swing), s = sin(aAnchor.w + swing);
  vec3 wp = a + vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
  vEye = cameraPosition - wp;
  vN = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s);
  vFwd = fwd; vRest = position; vRegion = aRegion;
  vHow = vec4(n.w, aInfo.w * (up2.x > 0.0 ? 0.53 : 1.0), outOfRink(aAnchor.xz + fwd.xz * up2.x), fract(h * 53.91 + 0.41));
  vWho = vec2(aInfo.y, fract(h * 17.3));
  vShow = showAt(aAnchor.xz);
  vShirt = aShirt; vTrim = aTrim; vSkin = aSkin; vHair = aHair; vHat = aHat; vPants = aPants;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (!held || here < 0.02 || (aMore.x < 0.0 && (fanGone(aMore) || nearRowHidden(a, fwd, uCamPos)))) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`

/**
 * What a face has only when the lens is near it (nothing of this is on a head under about 45 px, so nothing flickers far off): the forms
 * the mesh is too coarse for, as heights (ft), and skin that is not one colour. p: the resting head (people.ts), y 5.1 at the chin to 5.8.
 */
const FACE_NEAR = `
float dent(vec2 p, vec2 at, vec2 size) { vec2 q = (p - at) / size; return exp(-dot(q, q)); }
float soft3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  #define H3(o) fract(sin(dot(i + o, vec3(12.99, 78.23, 37.72))) * 43758.55)
  return mix(mix(mix(H3(vec3(0,0,0)), H3(vec3(1,0,0)), f.x), mix(H3(vec3(0,1,0)), H3(vec3(1,1,0)), f.x), f.y), mix(mix(H3(vec3(0,0,1)), H3(vec3(1,0,1)), f.x), mix(H3(vec3(0,1,1)), H3(vec3(1,1,1)), f.x), f.y), f.z); }
float faceForm(vec3 r, float man) {
  vec2 p = vec2(abs(r.x), r.y);
  float h = -0.010 * dent(p, vec2(0.05, 5.545), vec2(0.022, 0.03));                          // beside the root of the nose
  h += 0.007 * dent(p, vec2(0.098, 5.533), vec2(0.045, 0.017)) + 0.006 * man * dent(p, vec2(0.1, 5.592), vec2(0.06, 0.014)); // the lid's ball, the brow
  h -= 0.006 * dent(p, vec2(0.1, 5.492), vec2(0.05, 0.012));                                 // under the eye
  h += 0.006 * dent(p, vec2(0.03, 5.408), vec2(0.014, 0.012));                               // the wings of the nose
  h += 0.006 * dent(p, vec2(0.018, 5.334), vec2(0.036, 0.009)) + 0.008 * dent(p, vec2(0.0, 5.298), vec2(0.044, 0.011)) - 0.006 * dent(p, vec2(0.0, 5.3165), vec2(0.07, 0.0045)); // lips
  h -= 0.004 * dent(p, vec2(0.0, 5.362), vec2(0.008, 0.016)) + 0.006 * dent(p, vec2(0.0, 5.272), vec2(0.045, 0.01)); // the groove over them, the fold over the chin
  h -= 0.004 * exp(-pow((p.x - 0.072 - 0.4 * (5.4 - p.y)) / 0.011, 2.0)) * smoothstep(5.27, 5.31, p.y) * smoothstep(5.43, 5.39, p.y); // nose to mouth
  return h * step(0.05, r.z);
}`

const FRAGMENT_HEAD = `#include <common>
${FAN_LIGHT}
${FAN_SKIN}
${FACE_NEAR}
uniform vec4 uKind;
uniform float uBright;
uniform vec3 uTint;
uniform float uPhones;
uniform sampler2D tCrests;
uniform vec2 uCrests;
${VARYINGS}
${PAINT}`

const FRAGMENT = `{
  vec4 m; float trim, ink, hat, glow;
  gazeX = vGaze.x; gazeY = vGaze.y; blink = vGaze.z;
  paintPerson(vRest, vRegion, uKind, abs(vWho.x) > 0.5 ? 1.0 : 0.0, vWho.y, m, trim, ink, hat, glow);
  // his club's own crest, sewn on where the plain badge would be; a sign's lettering
  bool tee = uKind.x > 3.5 && uKind.x < 4.5, sign = vRegion > 8.5 && vRegion < 9.5;
  vec2 cr = (vec2(vRest.x * vSide, vRest.y) - vec2(0.0, 4.1)) / 0.7 + 0.5; // (a man the other way round still reads the right way)
  bool front = gl_FrontFacing == (vSide > 0.0);
  vec2 at = vec2((clamp(cr.x, 0.0, 1.0) + (vWho.x < 0.0 ? 1.0 : 0.0)) * 0.25, cr.y);
  float which = floor(vWho.y * 4.0);
  if (sign) at = vec2(0.5 + (mod(which, 2.0) + clamp((vRest.x - 5.0) * vSide / 2.2 + 0.5, 0.01, 0.99)) * 0.25, (floor(which * 0.5) + clamp((vRest.y + 0.67) / 1.35, 0.01, 0.99)) * 0.5);
  vec4 crest = texture2D(tCrests, at);
  bool chest = abs(vWho.x) > 0.5 && (vWho.x > 0.0 ? uCrests.x : uCrests.y) > 0.5 && (uKind.x < 0.5 || tee) && vRegion < 0.5 && vRest.z > 0.0 && max(abs(cr.x - 0.5), abs(cr.y - 0.5)) < 0.5;
  if (chest) trim = 0.0;
  // a cold rink: colour in the cheeks, the nose, the ears and the lips; every face a little different
  float warm = vRegion > 5.5 && vRegion < 6.5 ? max(max(1.0 - smoothstep(0.1, 1.5, length(vec2(abs(vRest.x) - 0.15, vRest.y - 5.42) / vec2(0.1, 0.08))), 1.0 - smoothstep(0.5, 1.4, length(vec2(vRest.x, vRest.y - 5.42) / vec2(0.05, 0.04)))) * step(0.0, vRest.z), max(smoothstep(0.24, 0.3, abs(vRest.x)), (1.0 - step(1.0, length(vec2(vRest.x, vRest.y - 5.318) / vec2(0.075, 0.026)))) * step(0.1, vRest.z))) : 0.0;
  vec3 skin = vSkin * mix(vec3(1.0), vec3(1.08, 0.80, 0.76), warm * (0.2 + 0.4 * vWho.y));
  // a woman's lips: a shade of their own, some with lipstick
  float girl = mod(uKind.w, 2.0) * (1.0 - step(3.5, uKind.w) * step(uKind.w, 5.5));
  if (girl > 0.5 && vRegion > 5.5 && vRegion < 6.5 && vRest.z > 0.1) skin = mix(skin, skin * (vWho.y > 0.7 ? vec3(1.1, 0.42, 0.44) : vec3(1.05, 0.66, 0.64)), 1.0 - smoothstep(0.8, 1.05, length(vec2(vRest.x, vRest.y - 5.316) / vec2(0.07, vRest.y > 5.316 ? 0.02 : 0.026))));
  vec3 base = personColour(m, trim, ink, hat, vShirt, vTrim, skin, vHair, vHat, vPants);
  if (vOpen > 0.12 && vRegion > 5.5 && vRegion < 6.5 && vRest.z > 0.1) {
    float tall = 0.012 + 0.05 * vOpen;
    vec2 q = vec2(vRest.x / (0.074 - 0.014 * vOpen), (vRest.y - 5.318 + 0.55 * tall) / tall);
    float in1 = 1.0 - smoothstep(0.8, 1.0, length(q));
    base = mix(base, mix(vec3(0.055, 0.012, 0.012), vec3(0.62, 0.58, 0.52), smoothstep(0.42, 0.5, q.y) * step(abs(q.x), 0.72)), in1);
  }
  if (chest || (sign && vRest.z > 0.0)) base = mix(base, crest.rgb / max(crest.a, 1e-3), crest.a);
  // weave and worn creases, so cloth is not plastic
  float grain = fract(sin(dot(floor(vRest * 70.0), vec3(12.9, 78.2, 37.7))) * 43758.5);
  base *= 1.0 + (grain - 0.5) * 0.16 * (m.x + m.w);
  base = fanCloth(base);
  vec3 n = normalize(vN) * (front ? 1.0 : -1.0);
  float sky = vHow.x * (front ? 1.0 : 0.25), cloth = clamp(m.x + m.w, 0.0, 1.0);
  // the small folds the mesh is too coarse for: they run across a sleeve and slant over the body
  vec3 f = vRest * 6.0 + vec3(vWho.y * 9.0);
  float wave = f.y * 1.7 + 1.6 * sin(f.x * 0.8 + 1.3 * sin(f.y * 0.5)) + f.z, crease = cos(wave) * (0.55 + 0.45 * sin(f.x * 0.7 - f.y * 0.4 + 2.0));
  n = normalize(n + cloth * crease * vec3(0.10, 0.17, 0.08));
  // a face near the lens: its forms, its skin, the wet of its eyes
  float bare = clamp(m.y, 0.0, 1.0) * (1.0 - clamp((m.x + m.z) * 2.0, 0.0, 1.0)), fine = length(fwidth(vRest)), close = smoothstep(0.018, 0.007, fine);
  bool face = vRegion > 5.5 && vRegion < 6.5;
  float gloss = 0.0;
  if (close > 0.0) {
    float mottle = soft3(vRest * 38.0 + vWho.y * 50.0) * 0.6 + soft3(vRest * 95.0) * 0.4 - 0.5;
    base *= 1.0 + close * bare * mottle * vec3(0.10, 0.17, 0.17);
    // (worked out under brows, beard and eyes too: a slope is the difference with the pixel beside it, and one that was left out made black specks there)
    if (face) {
      float form = faceForm(vRest, girl > 0.5 ? 0.0 : 1.0) + 0.0012 * soft3(vRest * 150.0) * smoothstep(0.006, 0.0025, fine);
      vec3 dx = -dFdx(vEye), dy = -dFdy(vEye), r1 = cross(dy, n), r2 = cross(n, dx);
      float det = dot(dx, r1);
      n = normalize(abs(det) * n - close * bare * (det < 0.0 ? -1.0 : 1.0) * (dFdx(form) * r1 + dFdy(form) * r2));
      gloss = close * (0.5 * dent(vec2(abs(vRest.x), vRest.y), vec2(0.0, 5.43), vec2(0.03, 0.05)) + 0.35 * dent(vRest.xy, vec2(0.0, 5.68), vec2(0.13, 0.05)) + 0.3 * dent(vec2(abs(vRest.x), vRest.y), vec2(0.13, 5.46), vec2(0.05, 0.03)) + 0.35 * dent(vRest.xy, vec2(0.0, 5.3), vec2(0.04, 0.008)));
    }
  }
  vec3 eye = normalize(vEye), lit = fanSkin(fanLight(n, sky, vFwd, vHigh, vHow.z, vHow.w, 1.0 - abs(dot(n, eye))), bare + ${HAIR_LIFT} * m.z * (1.0 - clamp(m.x + m.y, 0.0, 1.0)), n, vFwd, sky);
  // under lamps: cloth deeper where it turns from them; skin with blood in the shade's edge and a soft shine on brow, nose and cheek
  float up = dot(n, normalize(vFwd * 0.55 + vec3(0.0, 0.83, 0.0)));
  lit *= mix(1.0, 0.72 + 0.42 * smoothstep(-0.5, 0.8, up), cloth);
  lit *= mix(vec3(1.0), vec3(1.10, 0.97, 0.93), bare * smoothstep(-0.7, 0.0, up) * (1.0 - smoothstep(0.0, 0.7, up)));
  float shine = pow(max(dot(n, normalize(normalize(vFwd * 0.55 + vec3(0.0, 0.83, 0.0)) + eye)), 0.0), 14.0) * sky;
  float wet = 0.0;
  if (face && close > 0.0 && vGaze.z < 0.5 && vRest.z > 0.08) {
    // (the lamps in his eye: one small point, on the side they hang)
    float half1 = vRest.x < 0.0 ? -1.0 : 1.0;
    vec2 e = vec2(abs(vRest.x) - 0.098 - 0.019 * vGaze.x * half1, vRest.y - 5.5305 - 0.006 * vGaze.y);
    wet = close * (1.0 - smoothstep(0.0025, 0.0055, length(e - vec2(0.005 * half1 * vSide, 0.006))));
  }
  diffuseColor.rgb = (base * lit + wet * 0.55 * uHouse.x * (1.0 - uPre.x) + bare * shine * (0.10 + 0.22 * gloss) * uHouse.x * (1.0 - uPre.x)) * uTint * uBright * vHow.y;
  // the phone's screen, and its light when the house is down
  diffuseColor.rgb += glow * vec3(0.32, 0.38, 0.46) + (vRegion > 7.5 && vRegion < 8.5 ? (1.0 - glow) * step(0.01, uPhones) * vec3(1.6, 1.7, 1.8) * step(length(vRest.xy - vec2(4.07, 0.17)), 0.05) : vec3(0.0));
}`
