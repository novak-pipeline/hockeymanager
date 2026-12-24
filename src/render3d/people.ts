/**
 * The people in the building (assets/people.bin, modelled and draped by scripts/blender/arena/people.py): eight fans in
 * fourteen poses, as tables the graphics card reads. Two ways to draw them, so near and far are the same crowd:
 *
 *   PeopleNear      real meshes for the rows at the glass and the staff round the rink; a fan moves from pose to pose
 *   bakePeopleCards the cards of the bowl's crowd (crowdImpostor.ts), drawn from the same meshes when the arena is built
 *
 * Pure shader motion, like the cards: nothing per fan on the processor.
 */
import * as THREE from 'three'
import { drawLogo, type LogoImage } from './textures'

export const PEOPLE_POSES = ['sit', 'cross', 'lean', 'phone', 'clapA', 'clapB', 'glum', 'stand', 'sclapA', 'sclapB', 'cheer', 'fist', 'dismay', 'film'] as const
export type PeoplePose = (typeof PEOPLE_POSES)[number]
export const poseIx = (p: PeoplePose): number => PEOPLE_POSES.indexOf(p)

type Top = 'jersey' | 'hoodie' | 'coat' | 'suit'
interface PersonHeader {
  name: string
  verts: number
  tris: number
  index: number
  rest: number
  pos: number
  nrm: number
  spec: { h: number; top: Top; hair: string; hat?: string; beard?: boolean; glasses?: boolean; fem?: boolean }
}

export interface Person {
  name: string
  verts: number
  index: Uint16Array
  /** Rest position (ft × scale) and region, 4 a vertex. */
  rest: Int16Array
  spec: PersonHeader['spec']
  /** Where his first vertex of pose 0 sits in the tables. */
  base: number
  /** The middle of his head, per pose (ft): what it turns about to follow the puck. */
  heads: THREE.Vector3[]
}

export interface PeopleArt {
  people: Person[]
  scale: number
  /** Position × scale (RGBA16I) and normal + sky (RGBA8), one texel a vertex a pose. */
  pos: Int16Array
  nrm: Uint8Array
  w: number
  h: number
}

const TABLE_W = 1024

/** The file as people.py wrote it: 'PPL1', header length, JSON, tables. */
export function parsePeople(buf: ArrayBuffer): PeopleArt | null {
  const dv = new DataView(buf)
  if (buf.byteLength < 8 || dv.getUint32(0) !== 0x50504c31) return null
  const n = dv.getUint32(4, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))) as { version: number; scale: number; poses: string[]; people: PersonHeader[] }
  if (head.version !== 1 || head.poses.join() !== PEOPLE_POSES.join()) return null
  const at = 8 + n, P = PEOPLE_POSES.length
  const total = head.people.reduce((s, p) => s + p.verts * P, 0)
  const h = Math.ceil(total / TABLE_W)
  const pos = new Int16Array(TABLE_W * h * 4), nrm = new Uint8Array(TABLE_W * h * 4)
  let base = 0
  const people = head.people.map((p): Person => {
    const src = new Int16Array(buf, at + p.pos, p.verts * P * 3)
    for (let i = 0; i < p.verts * P; i++) for (let k = 0; k < 3; k++) pos[(base + i) * 4 + k] = src[i * 3 + k]!
    nrm.set(new Uint8Array(buf, at + p.nrm, p.verts * P * 4), base * 4)
    const rest = new Int16Array(buf, at + p.rest, p.verts * 4)
    const heads = PEOPLE_POSES.map((_, k) => {
      const c = new THREE.Vector3()
      let m = 0
      for (let i = 0; i < p.verts; i++) if (rest[i * 4 + 3] === REGION.face) {
        const o = (k * p.verts + i) * 3
        c.x += src[o]!; c.y += src[o + 1]!; c.z += src[o + 2]!
        m++
      }
      return c.divideScalar(Math.max(1, m) * head.scale)
    })
    const out = { name: p.name, verts: p.verts, index: new Uint16Array(buf, at + p.index, p.tris * 3), rest, spec: p.spec, base, heads }
    base += p.verts * P
    return out
  })
  return { people, scale: head.scale, pos, nrm, w: TABLE_W, h }
}

let cached: Promise<PeopleArt | null> | null = null
export function loadPeople(): Promise<PeopleArt | null> {
  cached ??= (async () => {
    const { default: url } = await import('./assets/people.bin?url&inline')
    return parsePeople(await (await fetch(url)).arrayBuffer())
  })().catch((e) => {
    console.warn('[render3d] the crowd is unavailable, simple figures instead', e)
    return null
  })
  return cached
}

const REGION = { shirt: 0, skin: 1, hair: 2, pants: 3, shoe: 4, hat: 5, face: 6 } as const
const TOP_IX: Record<Top, number> = { jersey: 0, hoodie: 1, coat: 2, suit: 3 }

/** The tables as textures (one set an arena). */
export class PeopleTables {
  readonly pos: THREE.DataTexture
  readonly nrm: THREE.DataTexture
  constructor(readonly art: PeopleArt) {
    this.pos = new THREE.DataTexture(art.pos, art.w, art.h, THREE.RGBAIntegerFormat, THREE.ShortType)
    this.pos.internalFormat = 'RGBA16I'
    this.nrm = new THREE.DataTexture(art.nrm, art.w, art.h, THREE.RGBAFormat, THREE.UnsignedByteType)
    for (const t of [this.pos, this.nrm]) {
      t.minFilter = t.magFilter = THREE.NearestFilter
      t.generateMipmaps = false
      t.needsUpdate = true
    }
  }
  dispose(): void {
    this.pos.dispose()
    this.nrm.dispose()
  }
}

function personGeometry(p: Person, scale: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry()
  g.setIndex(new THREE.BufferAttribute(p.index, 1))
  const rest = new Float32Array(p.verts * 3), reg = new Float32Array(p.verts)
  for (let i = 0; i < p.verts; i++) {
    for (let k = 0; k < 3; k++) rest[i * 3 + k] = p.rest[i * 4 + k]! / scale
    reg[i] = p.rest[i * 4 + 3]!
  }
  g.setAttribute('position', new THREE.BufferAttribute(rest, 3))
  g.setAttribute('aRegion', new THREE.BufferAttribute(reg, 1))
  return g
}

/** Reading the tables: vertex `gl_VertexID` of the person in pose `k`. */
const TABLES = `
precision highp isampler2D;
uniform isampler2D tPos;
uniform sampler2D tNrm;
uniform ivec2 uPerson; // first texel, vertices
ivec2 texel(int k) { int i = uPerson.x + k * uPerson.y + gl_VertexID; return ivec2(i % ${TABLE_W}, i / ${TABLE_W}); }
vec3 poseAt(int k) { return vec3(texelFetch(tPos, texel(k), 0).xyz) / 4096.0; }
vec4 normalAt(int k) {
  vec4 c = floor(texelFetch(tNrm, texel(k), 0) * 255.0 + 0.5);
  return vec4(mix(c.xyz, c.xyz - 256.0, step(127.5, c.xyz)) / 127.0, c.w / 255.0);
}`

/**
 * What a spot on him is made of, from where it lies on the figure at rest: x sweater, y skin, z hair, w trousers; `trim` the
 * sweater's stripes and crest, `ink` how far it is darkened (eyes, seams, a zip, quilting).
 */
const PAINT = `
void paintPerson(vec3 r, float region, vec4 kind, float jersey, float luck, out vec4 mat, out float trim, out float ink, out float hat) {
  mat = vec4(0.0); trim = 0.0; ink = 0.0; hat = 0.0;
  float ax = abs(r.x);
  if (region < 0.5) {
    mat.x = 1.0;
    vec2 q = vec2(ax - 0.56, r.y - 4.8);
    float t = dot(q, vec2(0.6157, -0.788));     // down the sleeve
    float across = dot(q, vec2(0.788, 0.6157));
    bool sleeve = t > 0.25 && across > -0.34;
    if (kind.x < 0.5) {
      if (jersey > 0.5) {
        trim = sleeve ? step(1.02, t) * step(t, 1.2) + step(1.27, t) * step(t, 1.33) : step(2.86, r.y) * step(r.y, 3.06) + step(3.13, r.y) * step(r.y, 3.2);
        // (a third of the sweaters have a yoke over the shoulders)
        if (luck > 0.66 && r.y > 4.72 - 0.2 * ax && t < 0.3) trim = 1.0;
        // the crest: a badge on the chest; on the back two figures
        vec2 c = (vec2(r.x, r.y) - vec2(0.0, 4.12)) / vec2(0.25, 0.27);
        if (r.z > 0.0 && !sleeve) { float d = length(c); trim = max(trim, step(d, 1.0) - step(d, 0.8) * step(0.35, abs(c.x + c.y * 0.3))); }
        if (r.z < 0.0 && !sleeve) {
          vec2 n = vec2(ax - 0.17, r.y - 4.08);
          trim = max(trim, step(max(abs(n.x) / 0.13, abs(n.y) / 0.27), 1.0) - step(max(abs(n.x) / 0.05, abs(abs(n.y) - 0.13) / 0.07), 1.0));
        }
      }
    } else if (kind.x < 1.5) {
      // a hoodie: the pocket's edge, ribbed hem and cuffs, the strings
      float pocket = max(abs(ax - (0.36 - 0.1 * smoothstep(3.3, 3.75, r.y))) , 0.0);
      if (r.z > 0.0 && !sleeve) ink = 0.45 * step(pocket, 0.018) * step(3.22, r.y) * step(r.y, 3.75) + 0.5 * step(abs(ax - 0.09), 0.012) * step(4.4, r.y) + 0.4 * step(ax, 0.3) * step(abs(r.y - 3.75), 0.016);
      ink += 0.25 * (sleeve ? step(1.66, t) : step(r.y, 3.1));
    } else if (kind.x < 2.5) {
      // a down coat: stitched rows, a zip
      float s = sleeve ? t : r.y;
      ink = 0.42 * smoothstep(0.32, 0.5, abs(fract(s / 0.27) - 0.5));
      if (r.z > 0.0 && !sleeve) ink = max(ink, 0.7 * step(ax, 0.022));
    } else {
      // a suit: shirt and tie in the opening, lapels, buttons
      float v = 0.27 * smoothstep(3.7, 4.95, r.y);
      if (r.z > 0.0 && !sleeve && r.y > 3.7) {
        if (ax < v) { trim = 1.0; if (ax < 0.052 + 0.03 * smoothstep(4.4, 3.9, r.y)) { trim = 0.0; ink = 0.5; } }
        else ink = 0.35 * step(abs(ax - v - 0.13), 0.012);
      }
      if (r.z > 0.0 && !sleeve && r.y <= 3.7) ink = 0.4 * step(ax, 0.012);
      if (r.y > 4.98) trim = 1.0;
    }
  } else if (region < 1.5) { mat.y = 1.0; }
  else if (region < 2.5) { mat.z = 1.0; }
  else if (region < 3.5) { mat.w = 1.0; ink = 0.3 * step(abs(ax - 0.52), 0.012) * step(r.y, 2.9); }
  else if (region < 4.5) { mat.w = 1.0; ink = r.y < 0.07 ? -0.6 : 0.55; }
  else if (region < 5.5) { mat.z = 1.0; hat = 1.0; ink = 0.25 * step(abs(r.y - 5.8), 0.012); }
  else {
    mat.y = 1.0;
    if (r.z > 0.1) {
      vec2 e = vec2(ax - 0.1, r.y - 5.525);
      float lid = length(e / vec2(0.05, 0.022));
      ink = max(ink, 0.35 * (1.0 - smoothstep(0.7, 2.1, length(e / vec2(0.052, 0.034)))));
      // the sides of the nose, the hollow under the cheekbone, the fold from the nose to the mouth: what makes it a face and not a mask
      ink = max(ink, 0.20 * (1.0 - smoothstep(0.0, 0.022, abs(ax - 0.05 - 0.05 * (5.5 - r.y)))) * smoothstep(5.38, 5.42, r.y) * smoothstep(5.54, 5.48, r.y));
      ink = max(ink, 0.16 * (1.0 - smoothstep(0.3, 1.0, length(vec2(ax - 0.19, r.y - 5.36) / vec2(0.07, 0.06)))));
      ink = max(ink, 0.16 * (1.0 - smoothstep(0.0, 0.014, abs(ax - 0.062 - 0.35 * (5.4 - r.y)))) * step(5.30, r.y) * step(r.y, 5.4));
      // the eye: the upper lid lies over it, a soft lash line, no staring ring of white
      if (lid < 1.0) ink = e.y > 0.008 ? 0.55 : length(e - vec2(-0.003, 0.002)) < 0.0185 ? 0.9 : 0.12;
      // brows, nostrils, the mouth and the shade under the lip
      float brow = abs(e.y - 0.062 + 0.5 * e.x * e.x * 6.0);
      if (brow < 0.012 && abs(e.x) < 0.062) mat = vec4(0.0, 0.45, 0.55, 0.0);
      if (length((vec2(ax - 0.022, r.y - 5.402)) / vec2(0.014, 0.009)) < 1.0) ink = 0.7;
      float lips = length(vec2(r.x, r.y - 5.318) / vec2(0.075, 0.026));
      if (lips < 1.0) ink = abs(r.y - 5.32) < 0.005 ? 0.6 : 0.2;
      if (kind.z > 0.5 && abs(max(abs(e.x + 0.005) / 0.075, abs(e.y) / 0.047) - 1.0) < 0.14) { mat = vec4(0.0); ink = 0.9; mat.w = 1.0; }
    }
    // a beard; a day's growth on the other men
    float jaw = smoothstep(5.42, 5.36, r.y + 0.35 * max(0.0, ax - 0.12)) * smoothstep(-0.05, 0.02, r.z) * step(5.13, r.y) * (1.0 - 0.8 * step(length(vec2(r.x, r.y - 5.318) / vec2(0.06, 0.02)), 1.0));
    if (kind.y > 0.5) mat = mix(mat, vec4(0.0, 0.0, 1.0, 0.0), jaw * 0.9);
    else if (kind.w < 0.5) ink = max(ink, 0.14 * jaw);
  }
}`

/**
 * The light on a fan. The lamps hang over the ice, so it comes from above and in front of him: hats, shoulders and
 * forearms catch it, laps and the row behind fall away; near the ice the sheet throws some back up under his chin. n: the
 * surface (world), sky: how open it is, fwd: toward the ice, up01: 0 at the floor .. 1 at a seated man's head.
 */
export const FAN_LIGHT = `
uniform vec4 uHouse; // key, bounce off the ice, fill, what is left at the feet
uniform vec4 uShow; // the goal show's colour
varying float vShow;
// (edge: 0 where he faces the camera .. 1 at his outline)
vec3 fanLight(vec3 n, float sky, vec3 fwd, float high, float outFt, float luck, float edge) {
  float near = exp(-max(outFt - 6.0, 0.0) / 30.0);
  vec3 key = normalize(fwd * 0.62 + vec3(0.0, 0.8, 0.0));
  float k = pow(max(dot(n, key), 0.0), 1.15) * sky;
  float b = max(dot(n, normalize(fwd - vec3(0.0, 0.45, 0.0))), 0.0) * sky * exp(-max(outFt, 0.0) / 24.0);
  float fall = mix(uHouse.w, 1.0, smoothstep(1.1, 3.6, high));
  float lucky = (0.8 + 0.4 * luck) * mix(0.5, 1.0, near);
  // the sheet and the lamps over it, along his shoulders and the top of his head: strong in the first rows, a trace at the top
  float rim = pow(edge, 1.6) * smoothstep(-0.1, 0.7, n.y + 0.45 * dot(n, fwd)) * (0.12 + 0.88 * near) * uHouse.x * 0.75;
  return (vec3(1.0, 0.985, 0.95) * uHouse.x * k * lucky + vec3(0.92, 0.97, 1.0) * uHouse.y * b + vec3(0.8, 0.9, 1.1) * uHouse.z * (0.35 + 0.65 * sky)) * fall + vec3(0.9, 0.96, 1.05) * rim + uShow.rgb * vShow * (0.3 + 0.7 * k) * sky * mix(0.35, 1.0, fall);
}`

/** How far out from the boards a point is, near enough (ft). */
export const OUT_FT = `
float outOfRink(vec2 p) { vec2 q = max(abs(p) - vec2(72.0, 14.5), 0.0); return length(q) - 28.0; }`

const kindOf = (p: Person): THREE.Vector4 => new THREE.Vector4(TOP_IX[p.spec.top], p.spec.beard ? 1 : 0, p.spec.glasses ? 1 : 0, p.spec.fem ? 1 : 0)

// ── the bowl's cards ─────────────────────────────────────────────────────────────────────────
/** The poses the cards carry, and the angles they are drawn from (0 = face on; the other side is the mirror image). */
export const CARD_POSES: readonly PeoplePose[] = ['sit', 'cross', 'lean', 'clapA', 'clapB', 'glum', 'stand', 'cheer', 'fist', 'dismay']
export const CARD_VIEWS = [0, 45, 90, 180] as const
export const CARD = { w: 3.4, h: 8, anchorV: 0.8, elevDeg: 16, cols: 20, pxPerFt: 28 } as const

/** Draw every person in every card pose from every side: `mask` = sweater, skin, hair weights and coverage; `form` = normal x, y (as seen), sky, trim. */
export function bakePeopleCards(renderer: THREE.WebGLRenderer, tables: PeopleTables): { mask: THREE.WebGLRenderTarget; form: THREE.WebGLRenderTarget; rows: number } {
  const { people } = tables.art
  const cells = people.length * CARD_POSES.length * CARD_VIEWS.length
  const rows = Math.ceil(cells / CARD.cols)
  const W = Math.round(CARD.w * CARD.pxPerFt) * CARD.cols, H = Math.round(CARD.h * CARD.pxPerFt) * rows
  const target = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(W, H, {
    samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, stencilBuffer: false,
  })
  const out = { mask: target(), form: target(), rows }
  const scene = new THREE.Scene(), cam = new THREE.Camera(), mats: THREE.Material[] = [], geos: THREE.BufferGeometry[] = []
  const uMode = { value: 0 }
  people.forEach((p, i) => {
    const g = personGeometry(p, tables.art.scale), info: number[] = []
    CARD_POSES.forEach((pose, k) => CARD_VIEWS.forEach((deg, v) => {
      const c = i * CARD_POSES.length * CARD_VIEWS.length + k * CARD_VIEWS.length + v
      info.push(c % CARD.cols, Math.floor(c / CARD.cols), poseIx(pose), (deg * Math.PI) / 180)
    }))
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(info), 4))
    g.instanceCount = info.length / 4
    const m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
      uniforms: { tPos: { value: tables.pos }, tNrm: { value: tables.nrm }, uPerson: { value: [p.base, p.verts] }, uKind: { value: kindOf(p) }, uMode, uGrid: { value: new THREE.Vector2(CARD.cols, rows) } },
      vertexShader: `precision highp float; precision highp int;
in vec3 position; in float aRegion; in vec4 aCell;
uniform vec2 uGrid;
out vec3 vRest; out vec3 vN; out float vSky; flat out float vRegion;
${TABLES}
void main() {
  int k = int(aCell.z + 0.5);
  vec3 p = poseAt(k); vec4 n = normalAt(k);
  float c = cos(aCell.w), s = sin(aCell.w), e = ${((CARD.elevDeg * Math.PI) / 180).toFixed(4)};
  mat3 yaw = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  mat3 tip = mat3(1.0, 0.0, 0.0, 0.0, cos(e), sin(e), 0.0, -sin(e), cos(e));
  p = tip * yaw * p; vN = tip * yaw * n.xyz; vSky = n.w; vRest = position; vRegion = aRegion;
  vec2 cell = vec2(p.x / ${CARD.w.toFixed(2)} + 0.5, (p.y + ${CARD.anchorV.toFixed(2)}) / ${CARD.h.toFixed(2)});
  vec2 uv = vec2(aCell.x + cell.x, uGrid.y - 1.0 - aCell.y + cell.y) / uGrid;
  gl_Position = vec4(uv * 2.0 - 1.0, -p.z / 12.0, 1.0);
}`,
      fragmentShader: `precision highp float; precision highp int;
in vec3 vRest; in vec3 vN; in float vSky; flat in float vRegion;
uniform vec4 uKind; uniform int uMode;
out vec4 o;
${PAINT}
void main() {
  vec4 m; float trim, ink, hat;
  paintPerson(vRest, vRegion, uKind, 1.0, 0.0, m, trim, ink, hat);
  vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
  o = uMode == 0 ? vec4(m.xyz, 1.0) : vec4(n.xy * 0.5 + 0.5, vSky * (1.0 - 0.8 * clamp(ink, 0.0, 1.0)), trim * m.x);
}`,
    })
    mats.push(m); geos.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.frustumCulled = false
    scene.add(mesh)
  })
  const was = renderer.getRenderTarget(), colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear
  renderer.autoClear = true
  renderer.setClearColor(0x000000, 0)
  for (const [k, t] of [out.mask, out.form].entries()) {
    uMode.value = k
    renderer.setRenderTarget(t)
    renderer.clear()
    renderer.render(scene, cam)
  }
  renderer.setRenderTarget(was)
  renderer.setClearColor(colour, alpha)
  renderer.autoClear = auto
  for (const m of mats) m.dispose()
  for (const g of geos) g.dispose()
  return out
}

// ── the people near the ice ──────────────────────────────────────────────────────────────────
export interface NearPerson {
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
  /** A member of staff holds this pose; a fan has none. */
  pose?: PeoplePose
  scale?: number
}
/** His colours (linear), as the cards carry them too. */
export interface PersonColours { shirt: THREE.Color; trim: THREE.Color; skin: THREE.Color; hair: THREE.Color; hat: THREE.Color; pants: THREE.Color }

/** People are drawn in groups by where they stand round the rink, so the ones behind the camera cost nothing. */
const SECTORS = 5

export class PeopleNear {
  readonly group = new THREE.Group()
  private readonly geos: Array<{ geo: THREE.InstancedBufferGeometry; list: number[] }> = []
  private readonly mats: THREE.Material[] = []
  private readonly crests = { value: null as THREE.Texture | null }
  private readonly crestsOn = { value: new THREE.Vector2() }

  /** `fan` = the shader of what a fan does (crowdImpostor.ts), `uniforms` its uniforms, shared with the cards. */
  constructor(readonly people: NearPerson[], private readonly tables: PeopleTables, uniforms: Record<string, { value: unknown }>, fan: string) {
    const { art } = tables
    art.people.forEach((p, who) => {
      const u = {
        ...uniforms,
        tPos: { value: tables.pos }, tNrm: { value: tables.nrm }, uPerson: { value: [p.base, p.verts] }, uKind: { value: kindOf(p) },
        uHeads: { value: p.heads }, tCrests: this.crests, uCrests: this.crestsOn,
      }
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u)
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
${TABLES}
${OUT_FT}
uniform vec3 uHeads[${PEOPLE_POSES.length}];
uniform vec3 uPuck;
attribute float aRegion;
attribute vec4 aAnchor;
attribute vec4 aInfo;
attribute vec2 aStaff;
attribute vec3 aShirt; attribute vec3 aTrim; attribute vec3 aSkin; attribute vec3 aHair; attribute vec3 aHat; attribute vec3 aPants;
varying vec3 vRest; varying vec3 vN; varying vec3 vFwd; varying vec4 vHow; varying float vHigh; varying vec3 vEye;
varying vec3 vShirt; varying vec3 vTrim; varying vec3 vSkin; varying vec3 vHair; varying vec3 vHat; varying vec3 vPants;
flat varying float vRegion; flat varying vec2 vWho;
${fan}`)
          .replace('#include <project_vertex>', `
  vec3 fwd = vec3(sin(aAnchor.w), 0.0, cos(aAnchor.w));
  float h = aInfo.x;
  bool sits = aStaff.x < 0.0 && nearRowSits(aAnchor.xyz, fwd, uCamPos);
  vec3 p = vec3(0.0), hd = vec3(0.0); vec4 n = vec4(0.0); float bob = 0.0;
  // where he is now is the mean of what he was doing over the last third of a second: he moves from one to the next
  for (int i = 0; i < 4; i++) {
    float lift;
    int k = aStaff.x >= 0.0 ? int(aStaff.x + 0.5) : int(fanPose(aAnchor.xyz, h, aInfo.y, sits, float(i) * 0.085, lift) + 0.5);
    p += poseAt(k) * 0.25; n += normalAt(k) * 0.25; hd += uHeads[k] * 0.25;
    if (aStaff.x < 0.0) bob += lift * 0.25;
  }
  // breathing, and small shifts of the weight
  float t = uTime * (0.5 + 0.5 * h) + h * 40.0;
  p.xz += vec2(sin(t * 0.7), cos(t * 0.53)) * 0.035 * clamp((p.y - 1.5) / 3.0, 0.0, 1.0);
  p.y += sin(t * 2.1) * 0.012 * step(2.4, p.y);
  float c = cos(aAnchor.w), s = sin(aAnchor.w);
  // the head, and a little of the shoulders, follow the puck
  vec3 toPuck = uPuck - aAnchor.xyz;
  float turn = atan(toPuck.x * c - toPuck.z * s, toPuck.x * s + toPuck.z * c);
  turn = clamp(turn, -1.05, 1.05) * (0.8 + 0.2 * sin(h * 91.0)) * step(abs(turn), 2.6);
  turn *= aStaff.x >= 0.0 ? 0.6 : 1.0;
  float isHead = smoothstep(4.98, 5.16, position.y) * step(abs(position.x), 0.5) * step(1.5, aRegion + step(5.16, position.y) * 2.0);
  float share = turn * (isHead > 0.0 ? isHead : 0.18 * smoothstep(3.4, 4.8, position.y));
  float cs = cos(share), sn = sin(share);
  vec3 d = p - hd;
  p = hd + vec3(d.x * cs + d.z * sn, d.y, d.z * cs - d.x * sn);
  n.xyz = vec3(n.x * cs + n.z * sn, n.y, n.z * cs - n.x * sn);
  p *= aStaff.y; p.y += bob;
  vHigh = p.y;
  vec3 wp = aAnchor.xyz + vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
  if (sits) wp.y -= NEAR_SINK;
  vEye = cameraPosition - wp;
  vN = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s);
  vFwd = fwd; vRest = position; vRegion = aRegion;
  vHow = vec4(n.w, aInfo.w, outOfRink(aAnchor.xz), fract(h * 53.91 + 0.41));
  vWho = vec2(aInfo.y, fract(h * 17.3));
  vShow = showAt(aAnchor.xz);
  vShirt = aShirt; vTrim = aTrim; vSkin = aSkin; vHair = aHair; vHat = aHat; vPants = aPants;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (aStaff.x < 0.0 && nearRowHidden(aAnchor.xyz, fwd, uCamPos)) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`)
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
${FAN_LIGHT}
uniform vec4 uKind;
uniform float uBright;
uniform sampler2D tCrests;
uniform vec2 uCrests;
varying vec3 vRest; varying vec3 vN; varying vec3 vFwd; varying vec4 vHow; varying float vHigh; varying vec3 vEye;
varying vec3 vShirt; varying vec3 vTrim; varying vec3 vSkin; varying vec3 vHair; varying vec3 vHat; varying vec3 vPants;
flat varying float vRegion; flat varying vec2 vWho;
${PAINT}`)
          .replace('#include <map_fragment>', `{
  vec4 m; float trim, ink, hat;
  paintPerson(vRest, vRegion, uKind, abs(vWho.x) > 0.5 ? 1.0 : 0.0, vWho.y, m, trim, ink, hat);
  // his club's own crest, sewn on where the plain badge would be
  vec2 cr = (vRest.xy - vec2(0.0, 4.1)) / 0.7 + 0.5;
  vec4 crest = texture2D(tCrests, vec2((clamp(cr.x, 0.0, 1.0) + (vWho.x < 0.0 ? 1.0 : 0.0)) * 0.5, cr.y));
  bool chest = abs(vWho.x) > 0.5 && (vWho.x > 0.0 ? uCrests.x : uCrests.y) > 0.5 && uKind.x < 0.5 && vRegion < 0.5 && vRest.z > 0.0 && max(abs(cr.x - 0.5), abs(cr.y - 0.5)) < 0.5;
  if (chest) trim = 0.0;
  // a cold rink: colour in the cheeks, the nose, the ears and the lips; every face a little different
  float warm = vRegion > 5.5 ? max(max(1.0 - smoothstep(0.4, 1.3, length(vec2(abs(vRest.x) - 0.16, vRest.y - 5.42) / vec2(0.1, 0.07))), 1.0 - smoothstep(0.5, 1.4, length(vec2(vRest.x, vRest.y - 5.42) / vec2(0.05, 0.04)))) * step(0.0, vRest.z), max(smoothstep(0.24, 0.3, abs(vRest.x)), (1.0 - step(1.0, length(vec2(vRest.x, vRest.y - 5.318) / vec2(0.075, 0.026)))) * step(0.1, vRest.z))) : 0.0;
  vec3 skin = vSkin * mix(vec3(1.0), vec3(1.12, 0.74, 0.70), warm * (0.35 + 0.5 * vWho.y));
  vec3 base = mix(vShirt, vTrim, trim) * m.x + skin * m.y + mix(vHair, vHat, hat) * m.z + vPants * m.w;
  if (chest) base = mix(base, crest.rgb / max(crest.a, 1e-3), crest.a);
  base = ink >= 0.0 ? base * (1.0 - ink) : mix(base, vec3(0.62), -ink);
  base = base * 0.94 + 0.014; // black cloth is never black under lamps
  // weave and worn creases, so cloth is not plastic
  float grain = fract(sin(dot(floor(vRest * 70.0), vec3(12.9, 78.2, 37.7))) * 43758.5);
  base *= 1.0 + (grain - 0.5) * 0.16 * (m.x + m.w);
  vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
  float sky = vHow.x * (gl_FrontFacing ? 1.0 : 0.25);
  base /= 1.0 + 0.5 * dot(base, vec3(0.33));
  diffuseColor.rgb = base * fanLight(n, sky, vFwd, vHigh, vHow.z, vHow.w, 1.0 - abs(dot(n, normalize(vEye)))) * uBright * vHow.y;
}`)
      }
      mat.customProgramCacheKey = () => 'people-near'
      this.mats.push(mat)
      const by: number[][] = Array.from({ length: SECTORS }, () => [])
      people.forEach((q, i) => {
        if (q.who === who) by[Math.floor(((Math.atan2(q.z * 1.6, q.x) / (2 * Math.PI)) + 1) * SECTORS) % SECTORS]!.push(i)
      })
      for (const list of by) {
        if (!list.length) continue
        const g = personGeometry(p, art.scale), n = list.length
        g.instanceCount = n
        const a = new Float32Array(n * 4), b = new Float32Array(n * 4), st = new Float32Array(n * 2), box = new THREE.Box3()
        list.forEach((ix, k) => {
          const q = people[ix]!
          a.set([q.x, q.y, q.z, q.ry], k * 4)
          b.set([q.seed, q.team, q.who, q.light], k * 4)
          st.set([q.pose ? poseIx(q.pose) : -1, q.scale ?? 1], k * 2)
          box.expandByPoint(new THREE.Vector3(q.x, q.y + 3.4, q.z))
        })
        g.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(a, 4))
        g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(b, 4))
        g.setAttribute('aStaff', new THREE.InstancedBufferAttribute(st, 2))
        for (const c of ['aShirt', 'aTrim', 'aSkin', 'aHair', 'aHat', 'aPants']) g.setAttribute(c, new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
        g.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
        g.boundingSphere.radius += 5
        const mesh = new THREE.Mesh(g, mat)
        mesh.name = 'people-near'
        this.group.add(mesh)
        this.geos.push({ geo: g, list })
      }
    })
  }

  /** The clubs' crests on the sweaters (null = the plain badge). */
  setCrests(home: LogoImage | null, away: LogoImage | null): void {
    this.crests.value?.dispose()
    this.crests.value = null
    this.crestsOn.value.set(home ? 1 : 0, away ? 1 : 0)
    if (!home && !away) return
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 256
    const x = c.getContext('2d')!
    if (home) drawLogo(x, home, 8, 8, 240, 240)
    if (away) drawLogo(x, away, 264, 8, 240, 240)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.premultiplyAlpha = true
    t.anisotropy = 4
    this.crests.value = t
  }

  dress(colours: (p: NearPerson, index: number) => PersonColours): void {
    for (const { geo, list } of this.geos) {
      const at = (k: string): THREE.InstancedBufferAttribute => geo.getAttribute(k) as THREE.InstancedBufferAttribute
      list.forEach((ix, k) => {
        const c = colours(this.people[ix]!, ix)
        for (const [a, v] of [['aShirt', c.shirt], ['aTrim', c.trim], ['aSkin', c.skin], ['aHair', c.hair], ['aHat', c.hat], ['aPants', c.pants]] as const) at(a).setXYZ(k, v.r, v.g, v.b)
      })
      for (const a of ['aShirt', 'aTrim', 'aSkin', 'aHair', 'aHat', 'aPants']) at(a).needsUpdate = true
    }
  }

  dispose(): void {
    this.crests.value?.dispose()
    for (const g of this.geos) g.geo.dispose()
    for (const m of this.mats) m.dispose()
    this.tables.dispose()
  }
}
