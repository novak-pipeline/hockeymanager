/**
 * The skater Max bought, whole (docs/SKATER-REWORK.md): his own mesh, weights, bones (follow.ts) and maps, packed by
 * scripts/blender/skater/whole.py into the git-ignored owner folder. Plain standard materials; the only shader lines of
 * ours are the club's: its kit laid over his cloth, its colours on his helmet, gloves and skates, and each man's skin tone.
 */
import * as THREE from 'three'
import type { AthleteTemplate, OwnerGroup } from './gltfAthlete'
import { BONE_NAMES } from './athlete'
import type { Follow } from './follow'
import { PRESS_SLOTS, pressGlsl, SLIM } from './press'
import { LEG_FRAG, legVert } from './legs'
import { CREASE_GLSL } from './creases'
import { sleeveGlsl, type Sleeves } from './sleeves'
import { SHEET_PARS, SHEET_SAMPLE, type SheetUniforms } from './kitSheet'
import { ARENA_MIRROR, noMirror, type ArenaMirror } from './arenaMirror'
import { SKIN_TONES } from '../domain/skinTone'
import { DROPS_GLSL, MARK_FRAG, MARK_VERT, markUniforms } from './faceMarks'
import { FACE_FRAG, FACE_VERT, faceUniforms } from './manFace'
import { BEARD_GLSL, lookUniforms } from './manHair'

export interface WholeTex { cloth: THREE.Texture; clothN: THREE.Texture; gearD: THREE.Texture; gearN: THREE.Texture; gearR: THREE.Texture; gearM: THREE.Texture }
export const WHOLE_FILES = ['skater.bin', 'cloth.avif', 'cloth_n.avif', 'gear_d.avif', 'gear_n.avif', 'gear_r.avif', 'gear_m.avif', 'sleeves.bin'].map((f) => `whole_${f}`)

interface WholeHead { count: number; unique: number; levels: Array<Array<{ start: number; count: number; group: OwnerGroup }>>; groups: Array<{ start: number; count: number; group: OwnerGroup }>; stickLen: number; bones: string[]; parents: number[]; joints: Array<[number, number, number]>; fast: Follow['fast'] }

/**
 * whole.py's file: a length, a JSON head, then each different point's position, normal, his uv, uv on the kit sheet and
 * weights (floats), which point every corner is, the lighter versions' corners, and the points' bones (bytes).
 */
export function wholeTemplate(buf: ArrayBuffer, today: AthleteTemplate, sleeves?: Sleeves): AthleteTemplate {
  const n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as WholeHead, c = head.count
  let at = 4 + n
  const u = head.unique, light = head.levels.flat().reduce((s, g) => s + g.count, 0)
  if (buf.byteLength !== at + u * (12 + 12 + 8 + 8 + 16 + 4) + (c + light) * 4) throw new Error('whole skater: file cut short')
  // Written out corner by corner, as every other body is; `index` still lets the card work each point out once.
  const point = new Uint32Array(buf, at + u * 56, c + light), first = new Uint32Array(u).fill(0xffffffff), index = new Uint32Array(c + light)
  for (let i = 0; i < c; i++) { const p = point[i]!; if (first[p] === 0xffffffff) first[p] = i; index[i] = first[p]! }
  for (let i = c; i < c + light; i++) index[i] = first[point[i]!]!
  const floats = (k: number): Float32Array => {
    const a = new Float32Array(buf, at, u * k), out = new Float32Array(c * k)
    for (let i = 0; i < c; i++) for (let j = 0; j < k; j++) out[i * k + j] = a[point[i]! * k + j]!
    at += u * k * 4
    return out
  }
  const position = floats(3), normal = floats(3), own = floats(2), kit = floats(2), weight = floats(4), bytes = new Uint8Array(buf, at + (c + light) * 4, u * 4)
  // his bones follow ours in the skeleton (follow.ts); the last two are the stick's, which are ours
  const ours = BONE_NAMES.length, hers = head.bones.length, stick = [BONE_NAMES.indexOf('stick'), BONE_NAMES.indexOf('stick_blade')]
  const bone = new Uint16Array(c * 4)
  for (let i = 0; i < c * 4; i++) { const b = bytes[point[i >> 2]! * 4 + (i & 3)]!; bone[i] = b < hers ? ours + b : stick[b - hers]! }
  if (sleeves && sleeves.at.length !== u) throw new Error('whole skater: his sleeves are another body\'s')
  const roles: string[] = []
  for (const g of head.groups) for (let i = 0; i < g.count; i++) roles.push(`own:${g.group}`)
  return {
    ...today,
    position: new THREE.BufferAttribute(position, 3),
    normal: new THREE.BufferAttribute(normal, 3),
    skinIndex: new THREE.BufferAttribute(bone, 4),
    skinWeight: new THREE.BufferAttribute(weight, 4),
    uvLocal: kit,
    uvOwn: new THREE.BufferAttribute(own, 2),
    follow: { names: head.bones, parents: head.parents, joints: head.joints, fast: head.fast, ...(sleeves ? { hung: sleeves.poses, plain: sleeves.plain, ...(sleeves.trunk ? { folds: sleeves.trunk.poses } : {}) } : {}) },
    ...(sleeves ? { sleeves, sleeveAt: new THREE.BufferAttribute(Uint16Array.from({ length: c }, (_, i) => sleeves.at[point[i]!]!), 1), ...(sleeves.trunk ? { trunkAt: new THREE.BufferAttribute(Uint16Array.from({ length: c }, (_, i) => sleeves.trunk!.at[point[i]!]!), 1) } : {}) } : {}),
    roles,
    groups: head.groups,
    index,
    levels: head.levels.map((l) => l.map((g) => ({ ...g, start: g.start + c }))),
    triangles: c / 3,
  }
}

/** Where in his skeleton the sleeves' poses are written (follow.ts). */
export const sleeveSlot = (bones: readonly string[]): number => BONE_NAMES.length + bones.length + PRESS_SLOTS / 4

const swap = (s: string, at: string, by: string): string => { if (!s.includes(at)) throw new Error(`whole skater: ${at} is gone from three's shader`); return s.replace(at, by) }

/** How worn he is, for a material's vertex shader: snow on boots, on clothes, sweat, a number of his own; and where on him we are. */
const wornVert = (v: string, bones: readonly string[]): string => swap(swap(v, '#include <common>', '#include <common>\nvarying vec4 vWorn;\nvarying vec3 vRest;'), '#include <skinning_vertex>', `#include <skinning_vertex>
  vWorn = getBoneMatrix(${(sleeveSlot(bones) + 1).toFixed(1)})[2];
  vRest = position;`)
/** Snow lies in clumps: how much of it is here (0 to 1) for `much` of it. */
const SNOW = `varying vec4 vWorn;
varying vec3 vRest;
float snowHere(float much) {
  if (much <= 0.0) return 0.0;
  vec3 p = vRest * 7.0 + vWorn.w * 7.0;
  // (a dusting first, packed white where it lies thick; powder has a fine soft edge, not a painted one)
  float lie = 0.6 * grain(p.xy + p.z * 0.7) + 0.4 * grain(p.zy * 2.3 + p.x), powder = 0.5 * grain(vRest.xy * 90.0 + vRest.z * 60.0) + 0.5 * grain(vRest.zy * 170.0 + vRest.x * 40.0);
  return smoothstep(0.5, 1.1, much * 0.95 + lie * 0.45 + (powder - 0.5) * 0.35);
}`

/** Dyed cloth is never paper white or pitch black: the club's colour stays its own, the light has room on it. */
const DYED = 'diffuseColor.rgb = mix(vec3(0.026), diffuseColor.rgb, 0.88);'

/** His sweater, pants and socks in the club's kit: `atlas` holds each man's numbers and name, `sheet` the outfit they share. */
export function wholeCloth(t: WholeTex, atlas: THREE.Texture, sheet: SheetUniforms, bones: readonly string[], sleeves?: Sleeves, shade = { value: 1 }): THREE.MeshStandardMaterial {
  t.cloth.channel = t.clothN.channel = 2
  // (his sweater has no relief of its own: pants and socks fill the right third of the clothes' sheet)
  t.clothN.repeat.set(3, 1)
  t.clothN.offset.set(-2, 0)
  const give = pressGlsl(BONE_NAMES.length, bones, sleeves ? `mix(1.0, ${SLIM.toFixed(2)}, goalieHere())` : '1.0'), hang = sleeves ? sleeveGlsl(sleeveSlot(bones), sleeves) : null, leg = legVert(bones)
  const m = new THREE.MeshStandardMaterial({ map: atlas, normalMap: t.clothN, roughnessMap: t.cloth, roughness: 1, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.FrontSide })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tKitSheet: sheet.sheet, uKitSlots: sheet.slots, uKitFrom: sheet.from, uKitTo: sheet.to, uKitLetter: sheet.letter, uShade: shade })
    shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', '#include <common>\nvarying vec2 vKitUv;\nvarying float vShut;\nattribute vec2 uv1;'), '#include <uv_vertex>', '#include <uv_vertex>\n  vKitUv = uv1;\n  vShut = uv2.x < 0.6665 && abs(position.x) < 1.8 && position.y > 3.7 && (position.y < 5.0 || abs(position.x) > 0.5) ? 1.0 : 0.0;')
    shader.vertexShader = swap(swap(shader.vertexShader, '#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>\n${give.pars}${leg.pars}`), '#include <skinning_vertex>', `#include <skinning_vertex>\n  vec3 pressedN = normalize(objectNormal);\n  ${hang ? 'if (uv2.x < 0.6665 || position.y < 1.9) transformed += swingCloth(boneTexture, position, pressedN);' : ''}\n  ${hang ? '' : 'float official_ = 0.0;'}${give.main}${leg.main}\n  vNormal = normalize(normalMatrix * pressedN);`)
    shader.vertexShader = wornVert(shader.vertexShader, bones)
    shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', '#include <common>\nvarying vec4 vDrops;'), '#include <skinning_vertex>', `#include <skinning_vertex>\n  vDrops = getBoneMatrix(${(sleeveSlot(bones) + 1).toFixed(1)})[3];`)
    if (hang) {
      shader.uniforms.tSleeves = { value: sleeves!.tex }
      shader.vertexShader = swap(swap(swap(shader.vertexShader, give.pars, `${give.pars}\n${hang.pars}`), '#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n  ${hang.main}`), '#include <begin_vertex>', '#include <begin_vertex>\n  transformed += sleeveMove;')
    }
    let f = swap(shader.fragmentShader, '#include <common>', `#include <common>\nvarying vec2 vKitUv;\nvarying float vShut;\n${hang ? `varying float vFold;\nvarying vec3 vCrease;${CREASE_GLSL}` : 'const float vFold = 0.0;\nconst vec3 vCrease = vec3(0.0);\nfloat creaseAt(vec3 p, vec3 how) { return 0.0; }'}\nfloat crease_ = 0.0;\n${GRAIN}\n${SNOW}\n${DROPS_GLSL.pars}\n${LEG_FRAG.pars}\n${SHEET_PARS}\nvec2 kitEdge = vec2(0.0);`)
    f = swap(f, '#include <map_fragment>', `#include <map_fragment>
{
  vec2 p = vec2(vKitUv.x, 1.0 - vKitUv.y);
  ${SHEET_SAMPLE}
  // numbers and names are twill, sewn on: they stand up at their edge (painted at 80% alpha)
  vec2 px = 1.0 / vec2(textureSize(map, 0));
  #define KIT_A(d) textureGrad(map, kitOwn.xy + d, kitDx * kitOwnPx, kitDy * kitOwnPx).a
  kitEdge = vec2(KIT_A(vec2(px.x, 0.0)) - KIT_A(-vec2(px.x, 0.0)), KIT_A(vec2(0.0, px.y)) - KIT_A(-vec2(0.0, px.y))) * 2.4 * kitOwn.z;
  ${DYED}
  if (!gl_FrontFacing && vShut < 0.5) diffuseColor.rgb *= 0.3; // (up an open sleeve or under the hem it is dark)
  ${LEG_FRAG.colour}
  float plain_ = vLeg.z > 1.2 && vLeg.z < 1.6 ? 0.9 : 0.0;
  diffuseColor.rgb *= mix(texture2D(roughnessMap, vRoughnessMapUv).r * 2.0, 1.0, plain_); // his cloth's own seams, holes and creases
${DROPS_GLSL.colour}
  // down on the ice he comes up white at the knees, thighs and seat; a stop only dusts his shins
  float low_ = vRest.y < 3.2 ? vWorn.y * (0.28 + 0.3 * smoothstep(0.7, 0.0, abs(vRest.y - 2.0))) : vWorn.y * 0.28 * smoothstep(4.6, 3.4, vRest.y);
  low_ = max(low_, vWorn.x * 0.3 * smoothstep(1.15, 0.6, vRest.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.88), 0.9 * snowHere(low_));
}`)
    // (a fold that has gone through itself shows a sliver of its inside: lit as the cloth round it)
    f = swap(f, '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  if (!gl_FrontFacing && vShut > 0.5) { normal = -normal; nonPerturbedNormal = normal; tbn = getTangentFrame(-vViewPosition, normal, vNormalMapUv); }')
    f = swap(f, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (dot(kitEdge, kitEdge) > 1e-4) normal = normalize(normal + getTangentFrame(-vViewPosition, normal, vKitUv) * vec3(kitEdge, 0.0));
  ${LEG_FRAG.relief}
  if (vCrease.z > 0.0) {
    crease_ = creaseAt(vRest, vec3(normalize(vCrease.xy), vCrease.z));
    vec3 p_ = -vViewPosition, sx_ = dFdx(p_), sy_ = dFdy(p_), r1_ = cross(sy_, normal), r2_ = cross(normal, sx_);
    float det_ = dot(sx_, r1_);
    normal = normalize(abs(det_) * normal - sign(det_) * (dFdx(crease_) * r1_ + dFdy(crease_) * r2_));
  }
  // a fold drawn steeper than it hangs may not turn its back on the camera: it would shine white
  { vec3 eye_ = normalize(vViewPosition); float seen_ = dot(normal, eye_); if (seen_ < 0.12) normal = normalize(normal + eye_ * (0.12 - seen_)); }`)
    // knit has no polish: a smooth wall shines white where it turns away, wool does not
    f = swap(f, '#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  material.specularF90 = 0.15;\n  // on dark cloth the folds only show by their sheen: a broad soft one on the ridges, the cloth itself stays as dark\n  float dark = 1.0 - smoothstep(0.02, 0.2, dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)));\n  material.roughness = mix(material.roughness, 0.8, dark); material.specularColor *= 1.0 + 0.25 * dark;\n  // (black cloth is no hole: its threads scatter a little, and that shows its folds)\n  material.diffuseColor += 0.02 * dark; material.specularF90 += 0.05 * dark;\n  // (the sheen sits on the threads, not in the holes of the knit)\n  float knit_ = texture2D(roughnessMap, vRoughnessMapUv).r * 2.0; material.specularColor *= mix(1.0, clamp(1.0 + 1.6 * (knit_ - 0.92), 0.6, 1.3), dark);' + LEG_FRAG.shine)
    // the armpit lies in the shade of the arm, whichever way a crumple there faces
    f = swap(f, '#include <lights_fragment_end>', '#include <lights_fragment_end>\n  float pit_ = vShut * smoothstep(0.62, 0.85, abs(vRest.x)) * smoothstep(1.75, 1.1, abs(vRest.x)) * smoothstep(5.1, 4.8, vRest.y) * smoothstep(4.0, 4.5, vRest.y);\n  // a fold shuts out light by how deep it is: most from the room, some from the lamps, and none of it on the ridges\n  float hollow_ = smoothstep(0.25, -0.9, vFold + 16.0 * min(crease_ + 0.01 * vCrease.z, 0.0));\n  reflectedLight.directDiffuse *= (1.0 - 0.2 * pit_) * (1.0 - 0.5 * hollow_); reflectedLight.directSpecular *= (1.0 - 0.6 * pit_) * (1.0 - 0.6 * hollow_);\n  reflectedLight.indirectDiffuse *= 1.0 - 0.75 * hollow_; reflectedLight.indirectSpecular *= 1.0 - 0.8 * hollow_;' + LEG_FRAG.light)
    // the shade painted into his folds holds back the light of the room, never the lamps
    f = swap(f, '#include <aomap_fragment>', '{ float open = vLeg.z > 1.2 && vLeg.z < 1.6 ? 1.0 : clamp(texture2D(roughnessMap, vRoughnessMapUv).b * 2.0, 0.0, 1.0); reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open; }')
    shader.fragmentShader = f
  }
  m.customProgramCacheKey = () => `whole-cloth-v40${hang ? `${sleeves!.poses.length}-${sleeves!.trunk?.poses.length ?? 0}` : ''}`
  return m
}

/** Smooth noise, 0 to 1, a bump a unit. */
const GRAIN = `float grainAt(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(grainAt(i), grainAt(i + vec2(1.0, 0.0)), f.x), mix(grainAt(i + vec2(0.0, 1.0)), grainAt(i + vec2(1.0, 1.0)), f.x), f.y); }`

/** Face, helmet, gloves and skates on one sheet. The mask: R what the club colours, G its accent, B his skin. `lampsUp`: how far the lamps are up that the shell mirrors. */
export function wholeGear(t: WholeTex, accent: number, helmet: number, glove: number, bones: readonly string[], lampsUp: { value: number } = { value: 1 }, headFrom = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: t.gearD, normalMap: t.gearN, roughnessMap: t.gearR, metalnessMap: t.gearR, roughness: 1, metalness: 1 })
  const uAccent = { value: new THREE.Color(accent) }, uHelmet = { value: new THREE.Color(helmet) }, uSkin = { value: new THREE.Color(SKIN_TONES[2]) }, uGlove = { value: new THREE.Color(glove) }
  Object.assign(m.userData, { uAccent, uHelmet, uSkin, uGlove, uMask: { value: new THREE.Color() }, uMaskLine: { value: new THREE.Color() } })
  const asMade = new THREE.Color(SKIN_TONES[3]), face = faceUniforms(headFrom), look = lookUniforms(), marks = markUniforms()
  m.userData.face = face
  m.userData.lookOn = look
  m.userData.marks = marks
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uAccent, uHelmet, uSkin, uGlove, uLampsUp: lampsUp, tGearM: { value: t.gearM }, ...face, ...look, ...marks })
    shader.vertexShader = wornVert(shader.vertexShader, bones)
    shader.vertexShader = swap(swap(swap(shader.vertexShader, '#include <common>', `#include <common>\n${FACE_VERT.pars}\n${MARK_VERT.pars}`), '#include <beginnormal_vertex>', `#include <beginnormal_vertex>${FACE_VERT.normal}`), '#include <begin_vertex>', `#include <begin_vertex>${FACE_VERT.move}${MARK_VERT.move}`)
    let f = swap(shader.fragmentShader, '#include <common>', '#include <common>\nuniform vec3 uAccent; uniform vec3 uHelmet; uniform vec3 uSkin; uniform vec3 uGlove; uniform float uLampsUp; uniform sampler2D tGearM;\n' + GRAIN + '\n' + SNOW + '\n' + FACE_FRAG.pars + '\nuniform vec3 uLookHair; uniform vec4 uLookBeard; uniform float uLookNape;\n' + BEARD_GLSL + '\n' + MARK_FRAG.pars)
    f = swap(f, '#include <map_fragment>', `#include <map_fragment>
  float skin = 0.0, snow = 0.0;
  {
    vec3 k = texture2D(tGearM, vMapUv).rgb, c = diffuseColor.rgb;
    vec3 club = mix(vec3(0.018), vMapUv.y > 0.5 ? uHelmet : uGlove, 0.92) * 1.25; // (what it colours is painted at 0.8)
    // his skin is as it was made for tone 3; the others are that picture darker or lighter
    vec3 tone = uSkin / vec3(${asMade.r.toFixed(4)}, ${asMade.g.toFixed(4)}, ${asMade.b.toFixed(4)});
    tone = pow(tone, mix(vec3(1.0), vec3(0.6), step(1.0, tone)));
    // (the picture is of a fair man: his flush, made darker, is brick red. The darker the skin, the more it keeps only that picture's light and shade)
    float deep = smoothstep(0.75, 0.25, dot(tone, vec3(0.333))) * k.b * 0.8;
    float shade_ = dot(c, vec3(0.3, 0.5, 0.2)) / dot(vec3(${asMade.r.toFixed(4)}, ${asMade.g.toFixed(4)}, ${asMade.b.toFixed(4)}), vec3(0.3, 0.5, 0.2));
    // (the whites of his eyes are nobody's skin)
    float eye = step(vMapUv.y, 0.56) * step(0.5, vMapUv.y);
    skin = k.b * (1.0 - eye) * step(vMapUv.x, 0.5) * step(0.5, vMapUv.y);
    diffuseColor.rgb = c * mix(vec3(1.0), club, k.r) * mix(vec3(1.0), uAccent * 1.25, k.g) * mix(vec3(1.0), tone, k.b * (1.0 - eye));
    diffuseColor.rgb = mix(diffuseColor.rgb, uSkin * vec3(0.94, 1.03, 1.05) * shade_, deep * (1.0 - eye) * step(k.r + k.g, 0.5));${FACE_FRAG.colour}
    // what a mod's words say of a real man, on the general head: his beard as shade on the skin (close up single hairs), and his hair at the neck and before the ear, where his helmet ends
    if (uManOn < 0.5 && skin > 0.3 && vRest.y > 5.3 && vRest.y < 5.9) {
      vec3 p = vRest;
      float nape = smoothstep(-0.06, -0.13, p.z) * smoothstep(5.5 - 0.07 * uLookNape, 5.59 - 0.07 * uLookNape, p.y), burn = smoothstep(0.19, 0.23, abs(p.x)) * smoothstep(-0.03, 0.01, p.z) * smoothstep(0.13, 0.08, p.z) * smoothstep(5.62, 5.68, p.y);
      float grows = max(beardHere(p, uLookBeard), max(nape, burn) * min(uLookNape * 1.4, 1.0));
      if (grows > 0.01) {
        vec2 h = p.xy * vec2(330.0, 210.0) + p.z * 260.0;
        float one = mix(grain(h), 0.5, smoothstep(0.35, 1.2, max(length(dFdx(h)), length(dFdy(h)))));
        diffuseColor.rgb = mix(diffuseColor.rgb, beardColour(uLookHair) * (0.4 + 0.7 * one), clamp(grows * (0.55 + 0.6 * one), 0.0, 0.93 - 0.2 * smoothstep(0.05, 0.2, uLookHair.g)));
        skin *= 1.0 - 0.85 * grows;
      }
    }${MARK_FRAG.colour}
  }`)
    // His shell mirrors the four banks of lamps the men are lit by (rink3dRenderer.ts buildBanks) as broad, sharp-edged
    // shapes that run over its round form. The plain shine of so smooth a shell is a point: on the edges of the vents it
    // broke into white scratches, so there it is spread.
    // His gloves: grain in the leather, seams that hold shade, palms and fingers worn dull in patches
    f = swap(f, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  bool glove = vMapUv.x < 0.5 && vMapUv.y < 0.5;
  float gloveWorn = 0.0;
  // his skates: scuffed leather with a grain, white with snow about the toe and the holder after a stop
  bool skate = vMapUv.x > 0.5 && vMapUv.y < 0.5;
  if (skate) {
    float scuff = grain(vMapUv * 60.0) * 0.55 + grain(vMapUv * 190.0) * 0.45;
    gloveWorn = scuff;
    diffuseColor.rgb = mix(diffuseColor.rgb * mix(0.85, 1.1, scuff), vec3(0.22), 0.35 * smoothstep(0.72, 0.9, scuff) * smoothstep(0.5, 0.2, vRest.y));
    vec2 g = vMapUv * 520.0, e = vec2(0.35, 0.0);
    float seen = 1.0 - smoothstep(0.25, 0.9, max(fwidth(g.x), fwidth(g.y))), h = seen > 0.0 ? grain(g) : 0.0;
    if (seen > 0.0) normal = normalize(normal + getTangentFrame(-vViewPosition, normal, vMapUv) * vec3((h - grain(g + e)) * 0.5, (h - grain(g + e.yx)) * 0.5, 0.0) * seen);
    snow = snowHere(vWorn.x * mix(0.68, 0.2, smoothstep(0.25, 0.75, vRest.y)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.88), 0.92 * snow);
  }
  // skin up close is not a sheet of plastic: pores, and beads of sweat that catch the lamps
  float bead = 0.0;
  if (skin > 0.3) {
    vec2 g = vMapUv * 620.0, e = vec2(0.4, 0.0);
    float seen = 1.0 - smoothstep(0.3, 1.0, max(fwidth(g.x), fwidth(g.y)));
    if (seen > 0.0) {
      float h = grain(g);
      bead = smoothstep(0.8 - 0.12 * vWorn.z, 0.92, grain(vMapUv * 330.0)) * vWorn.z * seen;
      normal = normalize(normal + getTangentFrame(-vViewPosition, normal, vMapUv) * vec3((h - grain(g + e)) * 0.35, (h - grain(g + e.yx)) * 0.35, 0.0) * seen * mix(1.0, 0.5, uManOn));
    }
  }
  if (glove) {
    vec2 g = vMapUv * 420.0;
    float seen = 1.0 - smoothstep(0.25, 0.9, max(fwidth(g.x), fwidth(g.y)));
    gloveWorn = grain(vMapUv * 26.0) * 0.6 + grain(vMapUv * 71.0) * 0.4;
    float seam = smoothstep(0.02, 0.22, 1.0 - dot(normal, nonPerturbedNormal));
    diffuseColor.rgb *= mix(1.0, 0.55, seam) * mix(0.8, 1.12, gloveWorn);
    if (seen > 0.0) {
      vec2 e = vec2(0.35, 0.0);
      float h = grain(g);
      normal = normalize(normal + getTangentFrame(-vViewPosition, normal, vMapUv) * vec3((h - grain(g + e)) * 0.7, (h - grain(g + e.yx)) * 0.7, 0.0) * seen);
    }
  }`)
    f = swap(f, '#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  if (glove) { material.roughness = clamp(mix(0.42, 0.85, gloveWorn), 0.3, 1.0); material.specularColor *= 1.3; }
  if (skate) { material.roughness = clamp(mix(material.roughness * mix(0.75, 1.15, gloveWorn), 0.95, snow), 0.2, 1.0); material.diffuseColor = mix(material.diffuseColor, diffuseColor.rgb, snow); }
  // (a wet face shines broadly on brow, nose and cheeks)
  if (skin > 0.3) material.roughness = clamp(mix(material.roughness, mix(0.36, 0.5, uManOn), 0.75 * vWorn.z * skin) - mix(0.15, 0.07, uManOn) * bead, 0.2, 1.0);
  // dark skin shows its form by sheen and by what the ice throws back, not by its own colour: without them brow, cheek and jaw run together in the shade
  float own_l = max(dot(uManOn > 0.5 ? uManSkin : uSkin, vec3(0.2126, 0.7152, 0.0722)), 0.01), dark_ = skin * smoothstep(0.2, 0.06, own_l);
  float bare_ = smoothstep(0.35, 0.8, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / own_l);
  material.roughness = mix(material.roughness, min(material.roughness, 0.46), dark_ * bare_);
  material.specularColor *= 1.0 + 0.7 * dark_ * bare_;
${MARK_FRAG.shine}
  if (manEye > 0.5) { material.roughness = 0.08; normal = nonPerturbedNormal; }
  bool shell = vMapUv.x > 0.5 && vMapUv.y > 0.5;
  if (shell) {
    vec3 nx = dFdx(normal), ny = dFdy(normal);
    material.roughness = min(1.0, max(0.3, material.roughness) + min(0.4, 2.0 * sqrt(dot(nx, nx) + dot(ny, ny))));
  }`)
    f = swap(f, '#include <lights_fragment_end>', `#include <lights_fragment_end>
  // light goes a little way into skin and comes out red: where it runs out into shade the edge is warm, not grey
  if (skin > 0.3) {
    vec3 lit_ = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.02));
    float l = dot(lit_, vec3(0.333)), turn_ = smoothstep(0.0, 0.12, l) * smoothstep(0.75, 0.2, l);
    reflectedLight.directDiffuse *= mix(vec3(1.0), vec3(1.16, 0.95, 0.9), turn_ * skin * smoothstep(0.02, 0.25, diffuseColor.g));
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(1.05, 0.985, 0.965), skin);
    // (the building's light is blue: a made-up man's fair skin went mauve where it lay in shade. What gets through thin skin is red)
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(1.09, 0.99, 0.72), uManOn * skin * smoothstep(0.2, 0.45, own_l));
    // (a warm brown: under these lamps and the picture's contrast dark skin went to deep red. The general head's is painted browner than the portraits' and needs less of it)
    reflectedLight.directDiffuse *= mix(vec3(1.0), mix(vec3(1.0, 1.04, 1.0), vec3(0.93, 1.12, 0.94), uManOn), dark_);
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), mix(vec3(2.35, 2.35, 2.25), vec3(1.9, 2.15, 1.75), uManOn), dark_);
  }
  if (shell) {
    vec3 round = normalize(mix(nonPerturbedNormal, normal, 0.1)), up = inverseTransformDirection(reflect(-geometryViewDir, round), viewMatrix);
    vec2 on = vec2(abs(atan(abs(up.z), abs(up.x)) - 0.785), abs(asin(clamp(up.y, -1.0, 1.0)) - 0.78));
    vec2 size = vec2(0.34, 0.17), soft = vec2(0.02) + min(fwidth(on), vec2(0.1)), lamp = smoothstep(size + soft, size - soft, on);
    float gloss = 1.0 - smoothstep(0.25, 0.6, texture2D(roughnessMap, vRoughnessMapUv).g), flat_ = smoothstep(0.75, 0.95, dot(normal, nonPerturbedNormal));
    reflectedLight.directSpecular += vec3(7.0, 6.9, 6.7) * uLampsUp * lamp.x * lamp.y * gloss * flat_ * (0.04 + 0.96 * pow(1.0 - saturate(dot(geometryViewDir, round)), 5.0));
  }`)
    shader.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'whole-gear-v17'
  return m
}

/** His visor: as clear as it came, and what it mirrors is not thinned with the plastic. */
export function wholeVisor(mirror: ArenaMirror = noMirror()): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ forceSinglePass: true, color: 0xd9dde2, transparent: true, opacity: 0.05, roughness: 0.03, metalness: 0, envMapIntensity: 1, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tArena = mirror.picture
    shader.uniforms.uArena = mirror.on
    shader.uniforms.uArenaUp = mirror.level
    shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', '#include <common>\nvarying float vRim;\nattribute vec2 uv1;'), '#include <uv_vertex>', '#include <uv_vertex>\n  vRim = uv1.y;')
    // What it mirrors is laid over the face as light: its colour goes through the tone curve at full strength and is
    // thinned after it (a faint shine thinned before the curve comes out white)
    shader.fragmentShader = swap(swap(shader.fragmentShader, '#include <common>', `#include <common>\nvarying float vRim;\n${ARENA_MIRROR}`), '#include <opaque_fragment>', `vec3 mirrored = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
  // what stands round him, bent over the plastic: the ice below, the boards' bright line, dark stands, four banks of lamps
  vec3 out_ = normalize(vNormal) * (dot(vNormal, vViewPosition) < 0.0 ? -1.0 : 1.0), eyeTo = normalize(vViewPosition), to = inverseTransformDirection(reflect(-eyeTo, out_), viewMatrix);
  float edge = mix(0.045, 0.024, uArena) + 0.955 * pow(1.0 - saturate(dot(eyeTo, out_)), 5.0), blur_ = 0.015 + min(fwidth(to.y), 0.1);
  vec2 bank = vec2(abs(atan(abs(to.z), abs(to.x)) - 0.785), abs(asin(clamp(to.y, -1.0, 1.0)) - 0.78)), lit = smoothstep(vec2(0.36, 0.16) + blur_, vec2(0.36, 0.16) - blur_, bank);
  vec3 around = mix(vec3(0.2, 0.21, 0.225), vec3(0.015, 0.018, 0.025), smoothstep(-0.06 - blur_, 0.05 + blur_, to.y)) + vec3(1.6, 1.6, 1.55) * smoothstep(0.05 + blur_, 0.05 - blur_, abs(to.y + 0.02));
  // (the building itself where there is a picture of it)
  if (uArena > 0.5) around = min(arenaSeen(cameraPosition - inverseTransformDirection(eyeTo, viewMatrix) * length(vViewPosition), to), vec3(6.0));
  around += vec3(24.0, 23.7, 23.0) * lit.x * lit.y;
  mirrored = max(mirrored, around * uArenaUp * edge);
  float seen = max(mirrored.r, max(mirrored.g, mirrored.b)), shine = 0.85 * pow(clamp(seen, 0.0, 1.0), mix(0.7, 0.95, uArena));
  // (it thins out to its lower rim, or the plastic draws a line across his cheek)
  shine *= mix(0.1, 1.0, vRim * vRim);
  float cover = shine + diffuseColor.a * vRim * (1.0 - shine);
  gl_FragColor = vec4(mix((outgoingLight - mirrored), mirrored / max(seen, 1e-4) * max(seen, 1.0), shine / max(cover, 1e-4)), cover);`)
  }
  m.customProgramCacheKey = () => 'whole-visor-v9'
  return m
}
