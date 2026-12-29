/**
 * A face of his own for the whole skater (docs/FACES-AND-CRESTS.md, "One face in both"): scripts/faces/fit.py bends the head to an
 * invented man's portrait and takes his colouring off it without its light. Here both go on: the bend in the vertex shader (the
 * head's corners only), the colouring over the front of the face, his skin on the rest, his eyes drawn in his own colour.
 */
import * as THREE from 'three'
import type { HairKind } from './manHair'

/** The head is the first of the gear's corners, in the skater's and the goalie's lists alike. */
export const FACE_CORNERS = 6279
/** How many places a row of its shape picture has. */
export const FACE_ROW = 128
const ROW = FACE_ROW
/** The part of the head's unwrap his picture covers (u0, v0, u1, v1; v down): fit.py RECT. */
export const FACE_RECT = [0.32, 0.4, 0.68, 0.78] as const
/** The bought head's own skin as painted, linear: divided out, so what is left is its grain. */
const PLAIN = [0.71, 0.312, 0.206] as const

export interface FaceInfo { /** His skin tone's number (domain/skinTone.ts), as read off his portrait. */ tone?: number; skin: [number, number, number]; iris: [number, number, number]; hair?: FaceHair }
/** How his hair grows when his helmet is off: colour (linear), how far it stands off on the crown (1 = usual, 0 = shaved), how far his hairline has gone back (0 to 1). */
export interface FaceHair { colour: [number, number, number]; long: number; back: number; /** The hair over his ears where it is greyer than on top (linear). */ side?: [number, number, number]; /** Which cut it is, and his hairline over the brow (manHair.ts). */ kind?: HairKind; line?: number[]; /** How bare he is on top (0 to 1); the ring over his ears and round the back stays. */ bald?: number }
export interface ManFace extends FaceInfo { /** How grey he has gone since this picture (faceAge.ts). */ grey?: number; shape: THREE.DataTexture; picture: THREE.Texture }

export interface FaceUniforms { uManOn: { value: number }; uManFrom: { value: number }; tManShape: { value: THREE.Texture }; tManFace: { value: THREE.Texture }; uManSkin: { value: THREE.Vector3 }; uManIris: { value: THREE.Vector3 }; uManHair: { value: THREE.Vector3 }; uManGrow: { value: THREE.Vector2 } }

let none: { shape: THREE.DataTexture; picture: THREE.DataTexture } | null = null
const blank = (): { shape: THREE.DataTexture; picture: THREE.DataTexture } => {
  if (!none) {
    none = { shape: new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType), picture: new THREE.DataTexture(new Uint8Array(4), 1, 1) }
    none.shape.needsUpdate = none.picture.needsUpdate = true
  }
  return none
}

/** Where his head begins among all his corners. In a suit (wholeCoach.ts) the head is a group of its own, and the same corners in the same order. */
export const headStart = (t: { groups?: Array<{ start: number; group: string }> | null } | null | undefined, suited = false): number => t?.groups?.find((g) => g.group === (suited ? 'helmet' : 'gear'))?.start ?? 0

export function faceUniforms(from: number): FaceUniforms {
  const b = blank()
  return { uManOn: { value: 0 }, uManFrom: { value: from }, tManShape: { value: b.shape }, tManFace: { value: b.picture }, uManSkin: { value: new THREE.Vector3(...PLAIN) }, uManIris: { value: new THREE.Vector3(0.1, 0.09, 0.06) }, uManHair: { value: new THREE.Vector3(0.03, 0.02, 0.012) }, uManGrow: { value: new THREE.Vector2(1, 0) } }
}

/** fit.py's table (per corner: how far it moves, how its normal turns; half floats) as a picture the card can read. */
export function shapeTexture(buf: ArrayBuffer): THREE.DataTexture {
  if (buf.byteLength !== FACE_CORNERS * 12) throw new Error('man face: not this head\'s')
  const from = new Uint16Array(buf), rows = Math.ceil((FACE_CORNERS * 2) / ROW), to = new Uint16Array(ROW * rows * 4)
  for (let i = 0; i < FACE_CORNERS; i++) for (let k = 0; k < 6; k++) to[i * 8 + (k < 3 ? k : k + 1)] = from[i * 6 + k]!
  const t = new THREE.DataTexture(to, ROW, rows, THREE.RGBAFormat, THREE.HalfFloatType)
  t.needsUpdate = true
  return t
}

/** The three parts of a man's head: his shape (raw), what fit.py says of him, and his colouring. */
export interface HeadFiles { shape: ArrayBuffer; info: FaceInfo; picture: Blob }
export type HeadSource = (key: string) => Promise<HeadFiles | null>
/** The harness: fit.py's own files, by their common start. */
const loose: HeadSource = async (base) => {
  const [shape, info, picture] = await Promise.all([fetch(`${base}.head.bin`).then((r) => r.arrayBuffer()), fetch(`${base}.head.json`).then((r) => r.json()) as Promise<FaceInfo>, fetch(`${base}.head.png`).then((r) => r.blob())])
  return { shape, info, picture }
}
let packed: HeadSource | null = null
/** The app's way to the head pack (renderer/lib/heads.ts), for keys like `dhm-0423@28`. */
export function setHeadSource(from: HeadSource | null): void { packed = from }

/** One after the other, a picture apart: forty heads that come in one bunch cost a slow processor 40 ms in the picture they land in. */
const inLine = (): (() => Promise<void>) => {
  let last = Promise.resolve()
  return () => (last = last.then(() => new Promise<void>((go) => {
    if (typeof requestAnimationFrame !== 'function') return go()
    // (a hidden window draws no pictures)
    const late = setTimeout(go, 50)
    requestAnimationFrame(() => { clearTimeout(late); go() })
  })))
}
const toRead = inLine(), toWear = inLine(), toSend = inLine()

const loaded = new Map<string, Promise<ManFace | null>>()
/** Two line-ups and their benches; beyond that the face not asked for the longest is let go, or a long career would fill the card. */
export const FACES_KEPT = 64
/** How many faces are held (tests). */
export const facesHeld = (): number => loaded.size
/** A man's face by its files' common start (`<base>.head.bin`, `.head.png`, `.head.json`); null when they are not there. Kept (the last FACES_KEPT), so a man who comes back costs nothing. */
export function loadManFace(base: string): Promise<ManFace | null> {
  let p = loaded.get(base)
  if (p) { loaded.delete(base); loaded.set(base, p); return p }
  loaded.set(base, (p = (async () => {
    try {
      await toRead()
      const files = await (/^dhm-/.test(base) ? packed : loose)?.(base)
      if (!files) return null
      // (his skin's colours stand under a picture that is see-through at its rim: they may not be multiplied by it)
      const image = await createImageBitmap(files.picture, { premultiplyAlpha: 'none', imageOrientation: 'none', colorSpaceConversion: 'none' })
      await toWear()
      const info = files.info, shape = shapeTexture(files.shape), picture = new THREE.Texture(image)
      picture.colorSpace = THREE.SRGBColorSpace
      picture.flipY = false
      picture.anisotropy = 8
      picture.needsUpdate = true
      return { ...info, shape, picture }
    } catch (e) {
      console.warn('[render3d] no face of his own', base, e)
      return null
    }
  })()))
  if (loaded.size > FACES_KEPT) {
    const [oldest, gone] = loaded.entries().next().value!
    loaded.delete(oldest)
    // (should he still be worn, three.js sends his pictures to the card again)
    void gone.then((face) => { face?.shape.dispose(); face?.picture.dispose() })
  }
  return p
}

/** A game closes: the kept faces stay read, but let go of the card they were on (a picture remembers every renderer that drew it, and would keep a closed game in memory). */
export function facesOffCard(): void {
  for (const p of loaded.values()) void p.then((face) => { face?.shape.dispose(); face?.picture.dispose() })
}

/** While a game opens: the heads of everybody dressed tonight are read and sent to the card, one a picture, so that nobody comes on without his own or costs the picture he comes on in. */
export async function readFacesAhead(heads: Iterable<string>, send: (t: THREE.Texture) => void, still: () => boolean): Promise<void> {
  for (const coming of [...new Set(heads)].slice(0, FACES_KEPT).map(loadManFace)) {
    const face = await coming
    if (!face) continue
    await toSend()
    if (!still()) return
    send(face.shape)
    send(face.picture)
  }
}

/** Puts a face on the man who wears this gear, or takes it off again (null). */
export function putFace(gear: THREE.Material | undefined, face: ManFace | null): void {
  const u = gear?.userData.face as FaceUniforms | undefined
  if (!u) return
  gear!.userData.man = face
  const b = blank()
  u.uManOn.value = face ? 1 : 0
  u.tManShape.value = face?.shape ?? b.shape
  u.tManFace.value = face?.picture ?? b.picture
  if (!face) return
  u.uManSkin.value.set(...face.skin)
  u.uManIris.value.set(...face.iris)
  if (face.hair) { u.uManHair.value.set(...face.hair.colour); u.uManGrow.value.set(face.hair.long, face.hair.back) }
}

export const FACE_VERT = {
  // (a mesh cut from this one, cup/heads.ts, says itself which corner each point was; on the whole man the attribute is absent and reads 0)
  pars: 'attribute float manCorner; uniform float uManOn; uniform int uManFrom; uniform highp sampler2D tManShape;',
  normal: `
  int manAt = (manCorner > 0.5 ? int(manCorner + 0.5) - 1 : gl_VertexID) - uManFrom;
  bool manOn = uManOn > 0.5 && manAt >= 0 && manAt < ${FACE_CORNERS};
  if (manOn) objectNormal = normalize(objectNormal + texelFetch(tManShape, ivec2((manAt * 2 + 1) % ${ROW}, (manAt * 2 + 1) / ${ROW}), 0).xyz);`,
  move: `
  if (manOn) transformed += texelFetch(tManShape, ivec2((manAt * 2) % ${ROW}, (manAt * 2) / ${ROW}), 0).xyz;`,
}

const [u0, v0, u1, v1] = FACE_RECT
/** How far a fair skin is taken down (0 = as bright as the studio made it). With 1.6 made-up men stood grey beside the general head; at 0.75 their brightest skin is still well under the ice. */
export const SKIN_DOWN = 0.75
/** After the bought picture `c` is read: his own colours in place of `diffuseColor`. `eye` = the eyeballs' part of the sheet. */
export const FACE_FRAG = {
  pars: 'uniform float uManOn; uniform sampler2D tManFace; uniform vec3 uManSkin; uniform vec3 uManIris;\nfloat manFace = 0.0, manEye = 0.0;',
  colour: `
    if (uManOn > 0.5 && vMapUv.x < 0.5 && vMapUv.y > 0.5) {
      vec2 h = vec2(vMapUv.x * 2.0, 2.0 - 2.0 * vMapUv.y);
      if (eye > 0.5) {
        // the painted eye is twenty points wide with a lamp in it: his is drawn, and the lamps of the building shine in it
        vec2 d = h.x > 0.5 ? h - vec2(0.7516, 0.9488) : h - vec2(0.1775, 0.9505);
        float r = length(d) / 0.0057, w = max(fwidth(r), 0.02), a = atan(d.y, d.x);
        if (r < 6.0) {
          // (the lids shade the white, more under a heavy brow, and beside dark skin a white as bright as paper stares)
          vec3 white = mix(vec3(0.36, 0.32, 0.29), vec3(0.3, 0.17, 0.14), smoothstep(1.6, 3.8, r)) * mix(0.72, 1.0, smoothstep(0.03, 0.3, uManSkin.g));
          float ray = 0.8 + 0.4 * grain(vec2(a * 9.0, r * 2.5));
          vec3 ring = uManIris * ray * mix(1.35, 0.8, smoothstep(0.35, 0.95, r)) * mix(1.0, 0.35, smoothstep(0.78, 1.0, r));
          diffuseColor.rgb = mix(mix(vec3(0.004), ring, smoothstep(0.36 - w, 0.36 + w, r)), white, smoothstep(1.0 - w, 1.0 + w, r));
          // (the upper lid and its lashes throw their shade on the ball: without it he stares)
          diffuseColor.rgb *= mix(1.0, 0.42, smoothstep(0.25, 1.0, -d.y / 0.0057));
          manEye = 1.0;
        } else diffuseColor.rgb = uManSkin * 0.6;
      } else {
        float grain_ = dot(c, vec3(0.2126, 0.7152, 0.0722)) / ${(PLAIN[0] * 0.2126 + PLAIN[1] * 0.7152 + PLAIN[2] * 0.0722).toFixed(4)};
        // (the ears and lips keep a little of their red)
        vec3 plain_ = uManSkin * mix(vec3(grain_), clamp(c / vec3(${PLAIN.join(', ')}), 0.0, 1.6), 0.35);
        vec2 q = (h - vec2(${u0}, ${v0})) / vec2(${(u1 - u0).toFixed(3)}, ${(v1 - v0).toFixed(3)});
        vec4 his = textureGrad(tManFace, q, dFdx(vMapUv) * vec2(${(2 / (u1 - u0)).toFixed(4)}, ${(-2 / (v1 - v0)).toFixed(4)}), dFdy(vMapUv) * vec2(${(2 / (u1 - u0)).toFixed(4)}, ${(-2 / (v1 - v0)).toFixed(4)}));
        manFace = q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 ? his.a : 0.0;
        vec3 own_ = mix(plain_, his.rgb, manFace);
        // His colours are as bright as the studio made them, up to 0.9: no skin throws back more than about 0.6, and under the
        // lamps of a rink the fair men went white. Dark skin is hardly touched; what is taken down keeps its colour. The cold
        // light of the building takes the red out of rosy skin: it gets that back. Yellowish skin turns orange under it and is
        // held in. (faceAge.ts shownSkin is the same sum for his hands)
        float lit_ = dot(own_, vec3(0.2126, 0.7152, 0.0722)), fair_ = smoothstep(0.1, 0.5, lit_), yellow_ = smoothstep(0.75, 0.5, own_.b / max(own_.g, 0.001));
        own_ *= mix(vec3(1.0), vec3(1.1, 0.975, 0.98), smoothstep(0.06, 0.3, lit_) * (1.0 - yellow_));
        own_ *= lit_ / max(dot(own_, vec3(0.2126, 0.7152, 0.0722)), 0.001);
        diffuseColor.rgb = max(mix(vec3(lit_), own_, 1.0 + fair_ * mix(0.14, -0.14, yellow_)), vec3(0.0)) / (1.0 + ${SKIN_DOWN.toFixed(2)} * lit_);
      }
    }`,
}
