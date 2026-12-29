/**
 * The people in the building (assets/people.bin, modelled and draped by scripts/blender/arena/people.py): sixteen fans in
 * 39 poses, as tables the graphics card reads. Two ways to draw them, so near and far are the same crowd:
 *
 *   crowdBodies.ts  real meshes for whoever is near the lens; a fan moves from pose to pose
 *   bakePeopleCards the cards of the rest (crowdImpostor.ts), drawn from the same meshes when the arena is built
 *
 * Pure shader motion, like the cards: nothing per fan on the processor.
 */
import * as THREE from 'three'

export const PEOPLE_POSES = ['sit', 'cross', 'lean', 'phone', 'clapA', 'clapB', 'glum', 'stand', 'sclapA', 'sclapB', 'cheer', 'fist', 'dismay',
  'drink', 'cup', 'edge', 'hold', 'bangA', 'bangB', 'flinch', 'sign', 'cheer2', 'xstand', 'shout', 'film',
  'chin', 'arm', 'half', 'legs', 'legs2', 'slouch', 'upA', 'upB', 'upC', 'upD', 'dnA', 'dnB', 'dnC', 'dnD'] as const
export type PeoplePose = (typeof PEOPLE_POSES)[number]
export const poseIx = (p: PeoplePose): number => PEOPLE_POSES.indexOf(p)

export type Top = 'jersey' | 'hoodie' | 'coat' | 'suit' | 'tee' | 'flannel'
interface PersonHeader {
  name: string
  verts: number
  tris: number
  index: number
  rest: number
  pos: number
  nrm: number
  spec: { h: number; top: Top; hair: string; hat?: string; beard?: boolean; glasses?: boolean; fem?: boolean; old?: boolean; mid?: boolean; kid?: boolean; scarf?: boolean }
}

export interface Person {
  name: string
  verts: number
  index: Uint16Array
  /** Rest position (ft × scale) and region, 4 a vertex; everybody's head on the one plain head the faces are painted on. */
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

/** A table as people_pack.py wrote it: the step from the vertex before, low bytes first, an axis at a time. */
function unpack16(b: Uint8Array, at: number, n: number, axes: number): Int16Array {
  const out = new Int16Array(n * axes), all = n * axes
  for (let i = 0; i < all; i++) out[i] = (b[at + i]! | (b[at + all + i]! << 8)) + (i >= axes ? out[i - axes]! : 0)
  return out
}
function unpack8(b: Uint8Array, at: number, n: number, axes: number): Uint8Array {
  const out = new Uint8Array(n * axes)
  for (let k = 0; k < axes; k++) for (let i = 0, was = 0; i < n; i++) out[i * axes + k] = was = (was + b[at + k * n + i]!) & 255
  return out
}

/** The file as people_pack.py wrote it: 'PPL2', then a gzip of header length, JSON, tables. */
export async function parsePeople(file: ArrayBuffer): Promise<PeopleArt | null> {
  if (file.byteLength < 8 || new DataView(file).getUint32(0) !== 0x50504c32) return null
  const buf = await new Response(new Blob([new Uint8Array(file, 4)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const bytes = new Uint8Array(buf), n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n))) as { version: number; scale: number; poses: string[]; people: PersonHeader[] }
  if (head.version !== 2 || head.poses.join() !== PEOPLE_POSES.join()) return null
  const at = 4 + n, P = PEOPLE_POSES.length
  const total = head.people.reduce((s, p) => s + p.verts * P, 0)
  const h = Math.ceil(total / TABLE_W)
  const pos = new Int16Array(TABLE_W * h * 4), nrm = new Uint8Array(TABLE_W * h * 4)
  let base = 0
  const people = head.people.map((p): Person => {
    const src = unpack16(bytes, at + p.pos, p.verts * P, 3)
    for (let i = 0; i < p.verts * P; i++) for (let k = 0; k < 3; k++) pos[(base + i) * 4 + k] = src[i * 3 + k]!
    nrm.set(unpack8(bytes, at + p.nrm, p.verts * P, 4), base * 4)
    const rest = unpack16(bytes, at + p.rest, p.verts, 4)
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
    const out = { name: p.name, verts: p.verts, index: new Uint16Array(unpack16(bytes, at + p.index, p.tris, 3).buffer), rest, spec: p.spec, base, heads }
    base += p.verts * P
    return out
  })
  return { people, scale: head.scale, pos, nrm, w: TABLE_W, h }
}

let cached: Promise<PeopleArt | null> | null = null
export function loadPeople(): Promise<PeopleArt | null> {
  cached ??= (async () => {
    const { default: url } = await import('./assets/people.bin?url&inline')
    return await parsePeople(await (await fetch(url)).arrayBuffer())
  })().catch((e) => {
    console.warn('[render3d] the crowd is unavailable, simple figures instead', e)
    return null
  })
  return cached
}

const REGION = { shirt: 0, skin: 1, hair: 2, pants: 3, shoe: 4, hat: 5, face: 6, cup: 7, phone: 8, sign: 9, scarf: 10, specs: 11 } as const
const TOP_IX: Record<Top, number> = { jersey: 0, hoodie: 1, coat: 2, suit: 3, tee: 4, flannel: 5 }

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

/**
 * The same person with about a third of the triangles: vertices that lie close together on the figure at rest become one of them.
 * It reads the same tables (a vertex keeps its number), so it costs an index list and nothing else.
 */
export function lightIndex(p: Person, { scale, nrm }: Pick<PeopleArt, 'scale' | 'nrm'>): Uint16Array {
  // (cells, in feet, by region: a head keeps more than a back)
  const cell = [0.29, 0.17, 0.17, 0.36, 0.24, 0.18, 0.125, 0.2, 1, 1, 0.22, 0.09]
  // (which way it faces as he stands, and how much of the light it sees)
  const at = (p.base + poseIx('stand') * p.verts) * 4, face = (i: number, k: number): number => ((nrm[at + i * 4 + k]! << 24) >> 24) / 127
  const heap = new Map<string, number[]>(), to = new Uint16Array(p.verts)
  for (let i = 0; i < p.verts; i++) {
    const r = p.rest[i * 4 + 3]!, c = cell[r]! * scale * (p.spec.top === 'tee' && r === REGION.shirt ? 0.55 : 1) // (a short sleeve must not melt into the chest)
    // (a flat thing keeps its corners)
    const k = r === REGION.phone || r === REGION.sign ? `v${i}` : `${r},${Math.floor(p.rest[i * 4]! / c)},${Math.floor(p.rest[i * 4 + 1]! / c)},${Math.floor(p.rest[i * 4 + 2]! / c)}`
    const l = heap.get(k)
    if (l) l.push(i); else heap.set(k, [i])
  }
  for (const l of heap.values()) {
    const m = [0, 1, 2].map((k) => l.reduce((s, i) => s + p.rest[i * 4 + k]!, 0) / l.length)
    const f = [0, 1, 2].map((k) => l.reduce((s, i) => s + face(i, k), 0) / l.length)
    let best = l[0]!, d = Infinity
    for (const i of l) { const q = [0, 1, 2].reduce((s, k) => s + (p.rest[i * 4 + k]! - m[k]!) ** 2, 0) + scale * scale * 0.02 * ((1 - [0, 1, 2].reduce((s, k) => s + face(i, k) * f[k]!, 0)) + (1 - nrm[at + i * 4 + 3]! / 255)); if (q < d) { d = q; best = i } }
    for (const i of l) to[i] = best
  }
  const out: number[] = [], seen = new Set<string>()
  for (let i = 0; i < p.index.length; i += 3) {
    const a = to[p.index[i]!]!, b = to[p.index[i + 1]!]!, c = to[p.index[i + 2]!]!
    if (a === b || b === c || a === c) continue
    const k = [a, b, c].sort((x, y) => x - y).join()
    if (!seen.has(k)) { seen.add(k); out.push(a, b, c) }
  }
  return new Uint16Array(out)
}

export function personGeometry(p: Person, scale: number, index: Uint16Array = p.index): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry()
  g.setIndex(new THREE.BufferAttribute(index, 1))
  const rest = new Float32Array(p.verts * 3), reg = new Float32Array(p.verts), at = new Float32Array(p.verts)
  for (let i = 0; i < p.verts; i++) {
    for (let k = 0; k < 3; k++) rest[i * 3 + k] = p.rest[i * 4 + k]! / scale
    reg[i] = p.rest[i * 4 + 3]!
    at[i] = i
  }
  g.setAttribute('position', new THREE.BufferAttribute(rest, 3))
  g.setAttribute('aRegion', new THREE.BufferAttribute(reg, 1))
  g.setAttribute('aVertex', new THREE.BufferAttribute(at, 1))
  return g
}

/**
 * Reading the tables: vertex `aVertex` of the person in pose `k`. Not gl_VertexID: the app's Chromium (Electron 42, Direct3D) then reads the
 * attribute after it as a whole number. That was aRegion, so all but the sweaters came out as black cloth, in the app only; a newer Chrome is right.
 */
export const TABLES = `
precision highp isampler2D;
in float aVertex;
uniform isampler2D tPos;
uniform sampler2D tNrm;
uniform ivec2 uPerson; // first texel, vertices
uniform float uScale;
ivec2 texel(int k) { int i = uPerson.x + k * uPerson.y + int(aVertex + 0.5); return ivec2(i % ${TABLE_W}, i / ${TABLE_W}); }
vec3 poseAt(int k) { return vec3(texelFetch(tPos, texel(k), 0).xyz) / uScale; }
vec4 normalAt(int k) {
  vec4 c = floor(texelFetch(tNrm, texel(k), 0) * 255.0 + 0.5);
  return vec4(mix(c.xyz, c.xyz - 256.0, step(127.5, c.xyz)) / 127.0, c.w / 255.0);
}`

/**
 * What a spot on him is made of, from where it lies on the figure at rest: x sweater, y skin, z hair, w trousers; `trim` the
 * sweater's stripes and crest, `ink` how far it is darkened (eyes, seams, a zip, quilting).
 */
/** Round the head from the forehead (0 degrees) to the nape (180): how low the hair comes (people.py LINE). */
const HAIRLINE = [[0, 5.79], [16, 5.80], [34, 5.775], [47, 5.71], [60, 5.61], [70, 5.49], [82, 5.49], [90, 5.6], [104, 5.62], [122, 5.5], [142, 5.33], [180, 5.29]] as const
export const PAINT = `
float gazeX = 0.0, gazeY = 0.0, blink = 0.0; // where his eyes are in their lids (-1 .. 1, x to his left), and shut
float hairline(float a) { return ${HAIRLINE.slice(1).map(([d, y], i) => `a < ${d}.0 ? mix(${HAIRLINE[i]![1].toFixed(3)}, ${y.toFixed(3)}, (a - ${HAIRLINE[i]![0]}.0) / ${d - HAIRLINE[i]![0]}.0) : `).join('')}5.29; }
void paintPerson(vec3 r, float region, vec4 kind, float jersey, float luck, out vec4 mat, out float trim, out float ink, out float hat, out float glow) {
  mat = vec4(0.0); trim = 0.0; ink = 0.0; hat = 0.0; glow = 0.0;
  float ax = abs(r.x);
  if (region < 0.5) {
    mat.x = 1.0;
    vec2 q = vec2(ax - 0.5, r.y - 4.72);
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
    } else if (kind.x > 4.5) {
      // a checked shirt, open over a light one
      vec2 q2 = sleeve ? vec2(across, t) : r.xy;
      vec2 b = abs(fract(q2 / 0.3) - 0.5);
      ink = 0.3 * step(b.x, 0.14) + 0.3 * step(b.y, 0.14);
      if (r.z > 0.0 && !sleeve && ax < 0.03 + 0.09 * smoothstep(3.2, 5.0, r.y)) { trim = 1.0; ink = 0.0; }
    } else if (kind.x > 3.5) {
      // the club's T-shirt: its badge large on the chest
      vec2 c = (r.xy - vec2(0.0, 4.15)) / vec2(0.32, 0.3);
      if (r.z > 0.0 && !sleeve) { float d = length(c); trim = step(d, 1.0) - step(d, 0.78) * step(0.35, abs(c.x + c.y * 0.3)); }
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
  else if (region < 2.5) {
    // locks: light and dark strands running back from the forehead and down
    mat.z = 1.0;
    float a = atan(r.x - 0.04, 0.38 - r.z); a += 0.03 * sin(r.y * 9.0 + a * 13.0) + 0.012 * sin(r.y * 23.0 - a * 31.0); // (no two strands run side by side for long)
    float k = 0.5 + 0.5 * sin(a * 47.0 + 3.0 * r.y), l = 0.5 + 0.5 * sin(a * 113.0 - 5.0 * r.y + 1.7);
    // (long hair falls from its parting to both sides)
    if (kind.z > 2.5) {
      float up = smoothstep(5.6, 5.76, r.y), z = r.z * 1.4 + 0.25 * r.y;
      k = mix(k, 0.5 + 0.5 * sin(z * 61.0 + 0.8 * sin(ax * 7.0)), up); l = mix(l, 0.5 + 0.5 * sin(z * 137.0 + 1.7), up);
    }
    ink = 0.27 * k * k + 0.2 * l * l - 0.04; // (below 0 = a light strand)
  }
  else if (region < 3.5) { mat.w = 1.0; ink = 0.3 * step(abs(ax - 0.52), 0.012) * step(r.y, 2.9); }
  else if (region < 4.5) { mat.w = 1.0; ink = r.y < 0.07 ? -0.6 : 0.55; }
  else if (region < 5.5) { mat.z = 1.0; hat = 1.0; ink = 0.25 * step(abs(r.y - 5.8), 0.012); }
  // (all three at once = white)
  else if (region > 6.5 && region < 7.5) { mat = vec4(1.0, 1.0, 1.0, 0.0); if (abs(r.y + 0.02) < 0.1) { mat = vec4(0.0, 0.0, 1.0, 0.0); hat = 1.0; } }
  else if (region > 7.5 && region < 8.5) { mat.w = 1.0; ink = 0.8; glow = step(r.z, 0.0); }
  else if (region > 8.5 && region < 9.5) { mat = vec4(1.0, 1.0, 1.0, 0.0); }
  else if (region > 10.5) { mat.w = 1.0; ink = 0.88; }
  else if (region > 9.5) { mat.z = 1.0; hat = 1.0; float a = r.y > 4.9 ? atan(r.x, r.z) * 1.6 : r.y * 2.6; ink = step(0.5, fract(a)) * -0.75; }
  else {
    mat.y = 1.0;
    float hair = 0.0;
    float age = floor(kind.w * 0.5 + 0.01); // 0 grown, 1 old, 2 a child, 3 in middle age
    bool fem = kind.w - 2.0 * age > 0.5, kid = age > 1.5 && age < 2.5, man = !fem && !kid;
    float soft = man ? 1.0 : kid ? 0.35 : 0.6;
    if (r.z > 0.08) {
      vec2 e = vec2(ax - 0.098, r.y - 5.528);
      // the socket's shade, the sides of the nose, the hollow of the cheek, the fold from the nose to the mouth
      ink = 0.2 * soft * (1.0 - smoothstep(0.5, 1.9, length(e / vec2(0.052, 0.03))));
      ink = max(ink, 0.12 * soft * (1.0 - smoothstep(0.0, 0.022, abs(ax - 0.048 - 0.05 * (5.5 - r.y)))) * smoothstep(5.38, 5.42, r.y) * smoothstep(5.54, 5.48, r.y));
      ink = max(ink, 0.10 * soft * (1.0 - smoothstep(0.0, 0.016, abs(ax - 0.06 - 0.35 * (5.4 - r.y)))) * step(5.30, r.y) * step(r.y, 5.4));
      // the eye between its lids: a lash line, the iris, a dull white
      float lidY = 0.0175 * (1.0 - (e.x * e.x) / 0.00185);
      vec2 ir = e - vec2(0.019 * gazeX * sign(r.x), 0.0025 + 0.006 * gazeY);
      if (blink > 0.5) ink = max(ink, 0.7 * (1.0 - smoothstep(0.002, 0.006, abs(e.y + 0.4 * lidY))) * step(abs(e.x), 0.043));
      else if (abs(e.x) < 0.043 && e.y < lidY + 0.004 && e.y > -0.62 * lidY) {
        if (e.y > lidY - (fem ? 0.0055 : kid ? 0.0025 : 0.0035)) ink = 0.82;
        else if (length(ir) < 0.0165) ink = length(ir) < 0.0075 ? 0.96 : 0.76 + 0.14 * luck;
        else { mat = vec4(1.0, 1.0, 1.0, 0.0); ink = 0.26 + 0.24 * smoothstep(0.0, lidY, e.y); }
      }
      else ink = max(ink, 0.24 * (1.0 - smoothstep(0.0, 0.005, abs(e.y - lidY - 0.012))) * step(abs(e.x), 0.04));
      // the brows: hair, thicker on a man, thinning outward
      float bx = e.x + 0.004, wide = (man ? 0.0125 : kid ? 0.0055 : 0.0062) * (0.8 + 0.5 * luck) * (1.0 - smoothstep(-0.02, 0.066, bx) * 0.6);
      hair = max(hair, (kid ? 0.45 : 0.72) * (1.0 - smoothstep(wide * 0.6, wide * 1.25, abs(r.y - 5.597 + 4.2 * bx * bx - 0.06 * bx))) * step(abs(bx), 0.062));
      if (length((vec2(ax - 0.024, r.y - 5.404)) / vec2(0.013, 0.007)) < 1.0) ink = 0.62;
      // the mouth: a line that is darkest in the corners, a little shade under the lip
      float lips = length(vec2(r.x, r.y - 5.316) / vec2(0.07, r.y > 5.316 ? 0.021 : 0.026));
      ink = max(ink, (fem && !kid ? 0.2 + 0.16 * luck : 0.14) * (1.0 - smoothstep(0.75, 1.05, lips)));
      ink = max(ink, (0.42 + 0.2 * smoothstep(0.03, 0.065, ax)) * (1.0 - smoothstep(0.0015, 0.005, abs(r.y - 5.3165 + 0.9 * ax * ax))) * step(ax, 0.069));
      ink = max(ink, 0.16 * (1.0 - smoothstep(0.3, 1.0, length(vec2(r.x, r.y - 5.276) / vec2(0.05, 0.013)))));
    }
    // beards: his own full one, or by the dice a short one, a moustache, a chin beard, a day's growth
    float rough = 0.006 * sin(r.x * 61.0 + r.y * 40.0) + 0.004 * sin(r.y * 97.0 - r.x * 33.0);
    float lip = length(vec2(r.x, r.y - 5.314) / vec2(0.07, 0.022));
    float jaw = smoothstep(5.41, 5.34, r.y - 0.9 * max(0.0, ax - 0.13) + rough) * smoothstep(-0.07, 0.0, r.z) * smoothstep(5.10, 5.15, r.y) * smoothstep(0.85, 1.1, lip);
    float tache = (1.0 - smoothstep(0.75, 1.05, length(vec2(r.x, r.y - 5.352 + 2.5 * ax * ax) / vec2(0.088, 0.024)) + rough * 6.0)) * step(0.1, r.z) * smoothstep(0.85, 1.1, lip);
    float chin = (1.0 - smoothstep(0.8, 1.1, length(vec2(r.x, r.y - 5.235) / vec2(0.075, 0.075)) + rough * 5.0)) * step(0.1, r.z) * smoothstep(0.85, 1.1, lip);
    if (kind.y > 0.5) hair = max(hair, 0.86 * max(jaw, tache));
    else if (kind.y > -0.5) hair = max(hair, luck > 0.90 ? 0.8 * tache : luck > 0.82 ? 0.75 * max(chin, tache) : luck > 0.70 ? 0.5 * max(jaw, tache) : 0.10 * max(jaw, tache));
    // the scalp shows its hair, thinning out into the skin along the hairline
    if (kind.z > 0.5) {
      float over = r.y - hairline(degrees(atan(ax, r.z + 0.05))) + 0.006 * sin(r.x * 57.0 + r.z * 40.0) + 0.004 * sin(r.x * 121.0 - r.z * 60.0);
      hair = max(hair, 0.95 * smoothstep(-0.026, 0.02, over) * (kind.z > 1.5 && kind.z < 2.5 ? 1.0 - smoothstep(5.66, 5.72, r.y) : 1.0));
    }
    // an old face: the brow's lines, the folds beside the mouth, under the eyes
    if (age > 0.5 && !kid && r.z > 0.1) {
      float worn = age > 1.5 ? 0.5 : 1.0;
      ink = max(ink, worn * 0.17 * step(5.63, r.y) * step(r.y, 5.74) * smoothstep(0.3, 0.5, abs(fract(r.y / 0.036) - 0.5)) * step(ax, 0.16));
      ink = max(ink, worn * 0.24 * (1.0 - smoothstep(0.0, 0.014, abs(ax - 0.072 - 0.5 * (5.42 - r.y)))) * step(5.26, r.y) * step(r.y, 5.42));
      ink = max(ink, worn * 0.18 * (1.0 - smoothstep(0.0, 0.012, abs(r.y - 5.482 + 2.0 * (ax - 0.1) * (ax - 0.1)))) * step(abs(ax - 0.1), 0.05));
    }
    mat = mix(mat, vec4(0.0, 0.0, 1.0, 0.0), hair);
    ink *= 1.0 - hair;
    // (a flat cap lies lower than his skull: what comes through it is cap)
    if (kind.z > 2.2 && kind.z < 2.4 && r.y > 5.76) { mat = vec4(0.0, 0.0, 1.0, 0.0); hat = 1.0; ink = 0.0; }
  }
}
/** What he is made of, painted: his colours by region. */
vec3 personColour(vec4 m, float trim, float ink, float hat, vec3 shirt, vec3 stripe, vec3 skin, vec3 hair, vec3 cap, vec3 pants) {
  vec3 c = mix(shirt, stripe, trim) * m.x + skin * m.y + mix(hair, cap, hat) * m.z + pants * m.w;
  c = mix(c, vec3(0.72), clamp((m.x + m.y + m.z - 1.0) * 0.5, 0.0, 1.0));
  return ink >= 0.0 ? c * (1.0 - ink) : mix(c, vec3(0.62), -ink);
}`

/** The lamps behind a fan, against the ones over the ice. */
const BEHIND = 0.9
/**
 * The light on a fan. The lamps hang over the ice, so it comes from above and in front of him: hats, shoulders and
 * forearms catch it, laps and the row behind fall away; near the ice the sheet throws some back up under his chin. n: the
 * surface (world), sky: how open it is, fwd: toward the ice, up01: 0 at the floor .. 1 at a seated man's head.
 */
export const FAN_LIGHT = `
uniform vec4 uHouse; // key, bounce off the ice, fill, what is left at the feet
uniform vec4 uShow; // the goal show's colour
uniform vec4 uPre; // the pregame: how far the house is down, its rim light
varying float vShow;
// black cloth is never black under lamps, and a white sweater is one light spot among the rest, not a lamp
vec3 fanCloth(vec3 c) { c = c * 0.94 + 0.016; return c / (1.0 + 0.6 * dot(c, vec3(0.33))); }
// (edge: 0 where he faces the camera .. 1 at his outline)
vec3 fanLight(vec3 n, float sky, vec3 fwd, float high, float outFt, float luck, float edge) {
  float near = exp(-max(outFt - 6.0, 0.0) / 40.0);
  vec3 key = normalize(fwd * 0.55 + vec3(0.0, 0.83, 0.0));
  // (a broad bank of lamps, not one bulb: it wraps round a shoulder and a cheek before it is gone)
  float d = dot(n, key), open = sky * (0.6 + 0.4 * sky);
  float k = smoothstep(-0.45, 1.0, d); k = k * (0.35 + 0.65 * k) * open;
  float b = max(dot(n, normalize(fwd - vec3(0.0, 0.45, 0.0))) * 0.7 + 0.3, 0.0) * sky * exp(-max(outFt, 0.0) / 30.0);
  // down among the seats it is darker, softly: his own knees and the row in front keep the light off
  float fall = mix(uHouse.w, 1.0, smoothstep(0.4, 3.4, high));
  float lucky = (0.86 + 0.28 * luck) * mix(0.72, 1.0, near);
  // the lamps on this side of the roof, behind him: on the crown of his head and across his shoulders. It is all there is to see of
  // the fans between the main camera and the ice; without it they were black
  float behind = smoothstep(-0.35, 0.9, dot(n, normalize(vec3(0.0, 0.8, 0.0) - fwd * 0.6))) * open;
  // the sheet and the lamps over it, along his shoulders and the top of his head
  float rim = pow(edge, 1.8) * smoothstep(-0.1, 0.7, n.y + 0.45 * dot(n, fwd));
  vec3 lit = (vec3(1.0, 0.98, 0.94) * uHouse.x * k * lucky + vec3(0.92, 0.97, 1.0) * uHouse.y * b + vec3(0.93, 0.97, 1.03) * uHouse.z * (0.25 + 0.75 * sky) * (0.8 + 0.2 * n.y) + vec3(1.0, 0.98, 0.95) * uHouse.x * ${BEHIND} * behind) * fall
    + vec3(0.9, 0.96, 1.05) * rim * (0.1 + 0.5 * near) * uHouse.x * 0.5;
  return lit * (1.0 - uPre.x) + uPre.yzw * rim * 2.2 + uShow.rgb * vShow * (0.3 + 0.7 * k) * sky * mix(0.35, 1.0, fall);
}`

/**
 * Skin beside cloth: it is lit from inside too, so a face under a cap or turned from the lamps keeps its colour (the sheet of ice is one big soft lamp in
 * front of him). Hair, beards and hats get a good part of it too: they are most of a head, and were the black balls in the near rows. `bare`: how much of
 * this spot is skin (HAIR_LIFT times that for hair). For the cards and the bodies alike, or a man would change as he comes near.
 */
export const SKIN_LIFT = 0.6
export const HAIR_LIFT = 0.7
export const FAN_SKIN = `
vec3 fanSkin(vec3 lit, float bare, vec3 n, vec3 fwd, float sky) {
  float to = 0.45 + 0.55 * max(dot(n, normalize(fwd - vec3(0.0, 0.15, 0.0))), 0.0);
  return lit + vec3(1.05, 0.98, 0.93) * (bare * ${SKIN_LIFT} * to * (0.4 + 0.6 * sky) * uHouse.x * (1.0 - uPre.x));
}`

/** His head, and a little of the shoulders, turned to his left by `turn` (rad) about the middle of his head. */
export const HEAD_TURN = `
void turnHead(inout vec3 p, inout vec3 n, vec3 head, vec3 rest, float region, float turn) {
  float on = smoothstep(4.98, 5.16, rest.y) * step(abs(rest.x), 0.6) * step(1.5, region + step(5.16, rest.y) * 2.0);
  float share = turn * (on > 0.0 ? on : 0.18 * smoothstep(3.4, 4.8, rest.y) * step(abs(rest.x), 2.0));
  float c = cos(share), s = sin(share);
  vec3 d = p - head;
  p = head + vec3(d.x * c + d.z * s, d.y, d.z * c - d.x * s);
  n = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s);
}`

/** How far out from the boards a point is, near enough (ft). */
export const OUT_FT = `
float outOfRink(vec2 p) { vec2 q = max(abs(p) - vec2(72.0, 14.5), 0.0); return length(q) - 28.0; }`

/** What he wears; a beard (1), a man's chin (0) or a smooth one (-1); hair on his scalp: none, all of it, a ring of it (2; 2.3 under a flat cap), long and parted (3); a woman + twice her age (0 grown, 1 old, 2 a child, 3 in middle age). */
export const kindOf = (p: Person): THREE.Vector4 => new THREE.Vector4(TOP_IX[p.spec.top], p.spec.beard ? 1 : p.spec.fem || p.spec.kid ? -1 : 0, p.spec.hair === 'bald' ? 0 : p.spec.hair === 'horseshoe' ? (p.spec.hat === 'flat' ? 2.3 : 2) : p.spec.hair === 'long' || p.spec.hair === 'bob' ? 3 : 1, (p.spec.fem ? 1 : 0) + (p.spec.old ? 2 : p.spec.kid ? 4 : p.spec.mid ? 6 : 0))

// ── the bowl's cards ─────────────────────────────────────────────────────────────────────────
/** A pose on the cards, and how far his head is turned in it (rad, to his left). */
interface CardSlot { pose: PeoplePose; yaw: number }
const TURN = 0.72
/** Poses drawn with the head three ways, so a whole stand looks where the puck is: ahead, to his left, to his right. */
const TURNED: readonly PeoplePose[] = ['sit', 'cross', 'lean']
const straight = (p: PeoplePose): CardSlot => ({ pose: p, yaw: 0 })
const SEATED: readonly CardSlot[] = [...TURNED.flatMap((pose) => [0, TURN, -TURN].map((yaw) => ({ pose, yaw }))), ...(['clapA', 'clapB', 'glum', 'phone', 'drink', 'cup', 'edge', 'hold', 'chin', 'arm', 'half', 'legs', 'legs2', 'slouch'] as const).map(straight)]
const UPRIGHT: readonly CardSlot[] = (['stand', 'sclapA', 'sclapB', 'cheer', 'fist', 'dismay', 'sign', 'cheer2', 'xstand', 'shout', 'upA', 'upC', 'dnA', 'dnC'] as const).map(straight)
/** Drawn as the nearest one there is (only near the lens, where people are bodies, does it show). */
const LIKE: Partial<Record<PeoplePose, PeoplePose>> = { film: 'stand', bangA: 'sclapA', bangB: 'sclapB', flinch: 'dismay', upB: 'upA', upD: 'upC', dnB: 'dnA', dnD: 'dnC' }
/** For each pose, its card: the slot, +100 for the tall cells, +0.5 when the two after it turn the head. */
export const CARD_OF: readonly number[] = PEOPLE_POSES.map((p) => {
  const q = LIKE[p] ?? p, s = SEATED.findIndex((c) => c.pose === q), u = UPRIGHT.findIndex((c) => c.pose === q)
  return s >= 0 ? s + (TURNED.includes(q) ? 0.5 : 0) : 100 + u
})
/** The angles they are drawn from (0 = face on; the other side is the mirror image). */
export const CARD_VIEWS = [0, 45, 90, 180] as const
export const CARD = { w: 3.4, seatedFt: 5.7, tallFt: 8.4, anchorV: 0.8, elevDeg: 12, cols: 66, pxPerFt: 18, seated: SEATED.length, tall: UPRIGHT.length } as const

/** The sheet for `n` people: seated cells first, tall ones under them. In cells and feet, so any size of picture will do. */
export function cardSheet(n: number): { seatedRows: number; tallRows: number; feet: number; W: number; H: number } {
  const seatedRows = Math.ceil((n * CARD.seated * CARD_VIEWS.length) / CARD.cols), tallRows = Math.ceil((n * CARD.tall * CARD_VIEWS.length) / CARD.cols)
  const feet = seatedRows * CARD.seatedFt + tallRows * CARD.tallFt
  return { seatedRows, tallRows, feet, W: Math.round(CARD.w * CARD.pxPerFt) * CARD.cols, H: Math.ceil(feet * CARD.pxPerFt) }
}

export interface PeopleCards { mask: THREE.WebGLRenderTarget; form: THREE.WebGLRenderTarget; people: number }
/** Smooth edges are made a strip at a time and handed over: the big picture itself never needs four samples a pixel. */
const CARD_STRIPS = 4
/** What the cards are painted with. Its program takes a while to build: whoever has time builds it first (renderer.compileAsync, the office). */
export function cardMaterial(people: number, uniforms: Record<string, THREE.IUniform> = {}): THREE.RawShaderMaterial {
  const SH = Math.ceil(cardSheet(people).H / CARD_STRIPS)
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
    uniforms,
    vertexShader: `precision highp float; precision highp int;
in vec3 position; in float aRegion; in vec4 aCell; in float aYaw;
uniform vec3 uHeads[${PEOPLE_POSES.length}];
uniform float uStrip;
out vec3 vRest; out vec3 vN; out float vSky; flat out float vRegion;
${TABLES}
${HEAD_TURN}
void main() {
  int k = int(aCell.z + 0.5);
  vec3 p = poseAt(k); vec4 n = normalAt(k);
  turnHead(p, n.xyz, uHeads[k], position, aRegion, aYaw);
  float c = cos(aCell.w), s = sin(aCell.w), e = ${((CARD.elevDeg * Math.PI) / 180).toFixed(4)};
  mat3 yaw = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  mat3 tip = mat3(1.0, 0.0, 0.0, 0.0, cos(e), sin(e), 0.0, -sin(e), cos(e));
  p = tip * yaw * p; vN = tip * yaw * n.xyz; vSky = n.w; vRest = position; vRegion = aRegion;
  float u = (aCell.x + clamp(p.x / ${CARD.w.toFixed(2)} + 0.5, 0.0, 1.0)) / ${CARD.cols}.0;
  float down = (aCell.y - max(p.y + ${CARD.anchorV.toFixed(2)}, 0.0)) * ${CARD.pxPerFt.toFixed(1)}; // pixels from the top of the sheet
  gl_Position = vec4(u * 2.0 - 1.0, 1.0 - 2.0 * (down / ${SH}.0 - uStrip), -p.z / 12.0, 1.0);
}`,
    fragmentShader: `precision highp float; precision highp int;
in vec3 vRest; in vec3 vN; in float vSky; flat in float vRegion;
uniform vec4 uKind; uniform int uMode;
out vec4 o;
${PAINT}
void main() {
  vec4 m; float trim, ink, hat, glow;
  paintPerson(vRest, vRegion, uKind, 1.0, 0.0, m, trim, ink, hat, glow);
  // a sign's lettering, as much as shows from the far side
  if (vRegion > 8.5 && vRegion < 9.5) { vec2 q = vec2((vRest.x - 5.0) / 0.24, (vRest.y + 0.22) / 0.42); vec2 f = fract(q); if (abs(vRest.x - 5.0) < 0.95 && vRest.y > -0.2 && f.x > 0.24 && f.y > 0.24 && f.y < 0.96 && !(f.x > 0.5 && f.x < 0.78 && abs(f.y - 0.6) < 0.16)) ink = 0.85; }
  vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
  o = uMode == 0 ? vec4(m.xyz, 1.0) : vec4(n.xy * 0.5 + 0.5, vSky * (1.0 - 0.8 * clamp(ink, 0.0, 1.0)), trim * min(m.x, 1.0) * (1.0 - step(2.5, m.x + m.y + m.z)));
}`,
  })
}

/** Draw every person in every card pose from every side: `mask` = sweater, skin, hair weights (all three = white) and coverage; `form` = normal x, y (as seen), sky, trim. */
export function bakePeopleCards(renderer: THREE.WebGLRenderer, tables: PeopleTables): PeopleCards {
  const { people, scale } = tables.art, sheet = cardSheet(people.length), { W, H } = sheet
  const STRIPS = CARD_STRIPS, SH = Math.ceil(H / STRIPS)
  const target = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(W, H, {
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, depthBuffer: false, stencilBuffer: false,
  })
  const out: PeopleCards = { mask: target(), form: target(), people: people.length }
  const strip = new THREE.WebGLRenderTarget(W, SH, { samples: 4, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, stencilBuffer: false })
  const scene = new THREE.Scene(), cam = new THREE.Camera(), mats: THREE.Material[] = [], geos: THREE.BufferGeometry[] = []
  const uMode = { value: 0 }, uStrip = { value: 0 }, V = CARD_VIEWS.length
  people.forEach((p, i) => {
    const g = personGeometry(p, scale), info: number[] = [], yaw: number[] = []
    for (const [slots, tall] of [[SEATED, false], [UPRIGHT, true]] as const) slots.forEach((slot, k) => CARD_VIEWS.forEach((deg, v) => {
      const c = (i * slots.length + k) * V + v, row = Math.floor(c / CARD.cols), h = tall ? CARD.tallFt : CARD.seatedFt
      const top = (tall ? sheet.seatedRows * CARD.seatedFt : 0) + row * h
      // the cell's left (in cells) and foot (ft from the top of the sheet), the pose, the side he is seen from
      info.push(c % CARD.cols, top + h, poseIx(slot.pose), (deg * Math.PI) / 180)
      yaw.push(slot.yaw)
    }))
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(info), 4))
    g.setAttribute('aYaw', new THREE.InstancedBufferAttribute(new Float32Array(yaw), 1))
    g.instanceCount = yaw.length
    const m = cardMaterial(people.length, { tPos: { value: tables.pos }, tNrm: { value: tables.nrm }, uScale: { value: scale }, uPerson: { value: [p.base, p.verts] }, uKind: { value: kindOf(p) }, uHeads: { value: p.heads }, uMode, uStrip })
    mats.push(m); geos.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.frustumCulled = false
    scene.add(mesh)
  })
  const hand = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { t: { value: strip.texture } },
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'precision highp float; uniform sampler2D t; uniform vec2 foot; out vec4 o; void main() { o = texelFetch(t, ivec2(gl_FragCoord.xy - foot), 0); }',
  })
  hand.uniforms.foot = { value: new THREE.Vector2() }
  const sheetScene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), hand)
  quad.frustumCulled = false
  sheetScene.add(quad)
  const was = renderer.getRenderTarget(), colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear
  renderer.setClearColor(0x000000, 0)
  for (const [k, t] of [out.mask, out.form].entries()) {
    uMode.value = k
    t.texture.generateMipmaps = false
    for (let i = 0; i < STRIPS; i++) {
      uStrip.value = i
      renderer.autoClear = true
      renderer.setRenderTarget(strip)
      renderer.render(scene, cam)
      renderer.autoClear = i === 0
      // (the sheet counts from its top, the card from its foot)
      const foot = H - (i + 1) * SH
      ;(hand.uniforms.foot.value as THREE.Vector2).set(0, foot)
      t.viewport.set(0, foot, W, SH)
      if (i === STRIPS - 1) t.texture.generateMipmaps = true
      renderer.setRenderTarget(t)
      renderer.render(sheetScene, cam)
    }
    t.viewport.set(0, 0, W, H)
  }
  renderer.setRenderTarget(was)
  renderer.setClearColor(colour, alpha)
  renderer.autoClear = auto
  strip.dispose(); hand.dispose(); quad.geometry.dispose()
  for (const m of mats) m.dispose()
  for (const g of geos) g.dispose()
  return out
}

/** His colours (linear), the same for a body and a card. */
export interface PersonColours { shirt: THREE.Color; trim: THREE.Color; skin: THREE.Color; hair: THREE.Color; hat: THREE.Color; pants: THREE.Color }
