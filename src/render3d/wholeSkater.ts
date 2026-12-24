/**
 * The skater Max bought, whole (docs/SKATER-REWORK.md): his own mesh, weights, bones (follow.ts) and maps, packed by
 * scripts/blender/skater/whole.py into the git-ignored owner folder. Plain standard materials; the only shader lines of
 * ours are the club's: its kit laid over his cloth, its colours on his helmet, gloves and skates, and each man's skin tone.
 */
import * as THREE from 'three'
import type { AthleteTemplate, OwnerGroup } from './gltfAthlete'
import { BONE_NAMES } from './athlete'
import type { Follow } from './follow'
import { SHEET_PARS, SHEET_SAMPLE, type SheetUniforms } from './kitSheet'
import { SKIN_TONES } from '../domain/skinTone'

export interface WholeTex { cloth: THREE.Texture; clothN: THREE.Texture; gearD: THREE.Texture; gearN: THREE.Texture; gearR: THREE.Texture; gearM: THREE.Texture }
export const WHOLE_FILES = ['skater.bin', 'cloth.png', 'cloth_n.png', 'gear_d.png', 'gear_n.png', 'gear_r.png', 'gear_m.png'].map((f) => `whole_${f}`)

interface WholeHead { count: number; groups: Array<{ start: number; count: number; group: OwnerGroup }>; stickLen: number; bones: string[]; parents: number[]; joints: Array<[number, number, number]>; fast: Follow['fast'] }

/** whole.py's file: a length, a JSON head, then positions, normals, his uv, uv on the kit sheet, weights (floats) and bones (bytes). */
export function wholeTemplate(buf: ArrayBuffer, today: AthleteTemplate): AthleteTemplate {
  const n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as WholeHead, c = head.count
  let at = 4 + n
  if (buf.byteLength !== at + c * (12 + 12 + 8 + 8 + 16 + 4)) throw new Error('whole skater: file cut short')
  const floats = (k: number): Float32Array => { const a = new Float32Array(buf, at, c * k); at += c * k * 4; return a }
  const position = floats(3), normal = floats(3), own = floats(2), kit = floats(2), weight = floats(4), bytes = new Uint8Array(buf, at, c * 4)
  // his bones follow ours in the skeleton (follow.ts); the last two are the stick's, which are ours
  const ours = BONE_NAMES.length, hers = head.bones.length, stick = [BONE_NAMES.indexOf('stick'), BONE_NAMES.indexOf('stick_blade')]
  const bone = Uint16Array.from(bytes, (b) => (b < hers ? ours + b : stick[b - hers]!))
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
    follow: { names: head.bones, parents: head.parents, joints: head.joints, fast: head.fast },
    roles,
    groups: head.groups,
    triangles: c / 3,
  }
}

const swap = (s: string, at: string, by: string): string => { if (!s.includes(at)) throw new Error(`whole skater: ${at} is gone from three's shader`); return s.replace(at, by) }

/** Dyed cloth is never paper white or pitch black: the club's colour stays its own, the light has room on it. */
const DYED = 'diffuseColor.rgb = mix(vec3(0.026), diffuseColor.rgb, 0.88);'

/** His sweater, pants and socks in the club's kit: `atlas` holds each man's numbers and name, `sheet` the outfit they share. */
export function wholeCloth(t: WholeTex, atlas: THREE.Texture, sheet: SheetUniforms): THREE.MeshStandardMaterial {
  t.cloth.channel = t.clothN.channel = 2
  // (his sweater has no relief of its own: pants and socks fill the right third of the clothes' sheet)
  t.clothN.repeat.set(3, 1)
  t.clothN.offset.set(-2, 0)
  const m = new THREE.MeshStandardMaterial({ map: atlas, normalMap: t.clothN, roughnessMap: t.cloth, roughness: 1, metalness: 0 })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tKitSheet: sheet.sheet, uKitSlots: sheet.slots, uKitFrom: sheet.from, uKitTo: sheet.to })
    shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', '#include <common>\nvarying vec2 vKitUv;\nattribute vec2 uv1;'), '#include <uv_vertex>', '#include <uv_vertex>\n  vKitUv = uv1;')
    let f = swap(shader.fragmentShader, '#include <common>', `#include <common>\nvarying vec2 vKitUv;\n${SHEET_PARS}\nvec2 kitEdge = vec2(0.0);`)
    f = swap(f, '#include <map_fragment>', `#include <map_fragment>
{
  vec2 p = vec2(vKitUv.x, 1.0 - vKitUv.y);
  ${SHEET_SAMPLE}
  // numbers and names are twill, sewn on: they stand up at their edge (painted at 80% alpha)
  vec2 px = 1.0 / vec2(textureSize(map, 0));
  #define KIT_A(d) textureGrad(map, kitOwn.xy + d, kitDx * kitOwnPx, kitDy * kitOwnPx).a
  kitEdge = vec2(KIT_A(vec2(px.x, 0.0)) - KIT_A(-vec2(px.x, 0.0)), KIT_A(vec2(0.0, px.y)) - KIT_A(-vec2(0.0, px.y))) * 2.4 * kitOwn.z;
  ${DYED}
  diffuseColor.rgb *= texture2D(roughnessMap, vRoughnessMapUv).r * 2.0; // his cloth's own seams, holes and creases
}`)
    f = swap(f, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (dot(kitEdge, kitEdge) > 1e-4) normal = normalize(normal + getTangentFrame(-vViewPosition, normal, vKitUv) * vec3(kitEdge, 0.0));`)
    // knit has no polish: a smooth wall shines white where it turns away, wool does not
    f = swap(f, '#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  material.specularF90 = 0.15;')
    // the shade painted into his folds holds back the light of the room, never the lamps
    f = swap(f, '#include <aomap_fragment>', '{ float open = clamp(texture2D(roughnessMap, vRoughnessMapUv).b * 2.0, 0.0, 1.0); reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open; }')
    shader.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'whole-cloth-v1'
  return m
}

/** Face, helmet, gloves and skates on one sheet. The mask: R what the club colours, G its accent, B his skin. */
export function wholeGear(t: WholeTex, accent: number, helmet: number, glove: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: t.gearD, normalMap: t.gearN, roughnessMap: t.gearR, metalnessMap: t.gearR, roughness: 1, metalness: 1 })
  const uAccent = { value: new THREE.Color(accent) }, uHelmet = { value: new THREE.Color(helmet) }, uSkin = { value: new THREE.Color(SKIN_TONES[2]) }, uGlove = { value: new THREE.Color(glove) }
  Object.assign(m.userData, { uAccent, uHelmet, uSkin, uGlove, uMask: { value: new THREE.Color() }, uMaskLine: { value: new THREE.Color() } })
  const asMade = new THREE.Color(SKIN_TONES[3])
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uAccent, uHelmet, uSkin, uGlove, tGearM: { value: t.gearM } })
    let f = swap(shader.fragmentShader, '#include <common>', '#include <common>\nuniform vec3 uAccent; uniform vec3 uHelmet; uniform vec3 uSkin; uniform vec3 uGlove; uniform sampler2D tGearM;')
    f = swap(f, '#include <map_fragment>', `#include <map_fragment>
  {
    vec3 k = texture2D(tGearM, vMapUv).rgb, c = diffuseColor.rgb;
    vec3 club = mix(vec3(0.018), vMapUv.y > 0.5 ? uHelmet : uGlove, 0.92) * 1.25; // (what it colours is painted at 0.8)
    // his skin is as it was made for tone 3; the others are that picture darker or lighter
    vec3 tone = uSkin / vec3(${asMade.r.toFixed(4)}, ${asMade.g.toFixed(4)}, ${asMade.b.toFixed(4)});
    tone = pow(tone, mix(vec3(1.0), vec3(0.6), step(1.0, tone)));
    // (the whites of his eyes are nobody's skin)
    float eye = step(vMapUv.y, 0.56) * step(0.5, vMapUv.y);
    diffuseColor.rgb = c * mix(vec3(1.0), club, k.r) * mix(vec3(1.0), uAccent * 1.25, k.g) * mix(vec3(1.0), tone, k.b * (1.0 - eye));
  }`)
    // the shell of his helmet mirrors the lamps up in the rig as they are, long and sharp (arena.ts hangs the same rows in
    // the light of the room, where they are too blurred to be seen as lamps)
    f = swap(f, '#include <lights_fragment_end>', `#include <lights_fragment_end>
  if (vMapUv.x > 0.5 && vMapUv.y > 0.5) {
    vec3 up = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
    vec2 on = up.xz / max(up.y, 0.05) * 85.0, gap = vec2(22.0, 26.0), soft = vec2(0.5) + fwidth(on) + material.roughness * 14.0;
    vec2 off = abs(fract(on / gap + vec2(0.5, 0.0)) - 0.5) * gap, lamp = smoothstep(vec2(6.0, 2.4) + soft, vec2(6.0, 2.4) - soft, off);
    float row = lamp.x * lamp.y * step(abs(on.x), 99.0) * step(abs(on.y), 52.0) * smoothstep(0.2, 0.4, up.y) * (1.0 - smoothstep(0.15, 0.4, material.roughness));
    float edge = 1.0 - saturate(dot(geometryViewDir, normal));
    reflectedLight.directSpecular += vec3(14.0, 13.5, 13.0) * row * (0.04 + 0.96 * pow(edge, 5.0));
  }`)
    shader.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'whole-gear-v2'
  return m
}

/** His visor: as clear as it came, and what it mirrors is not thinned with the plastic. */
export function wholeVisor(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ forceSinglePass: true, color: 0xd9dde2, transparent: true, opacity: 0.05, roughness: 0.03, metalness: 0, envMapIntensity: 1, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', '#include <common>\nvarying float vRim;\nattribute vec2 uv1;'), '#include <uv_vertex>', '#include <uv_vertex>\n  vRim = uv1.y;')
    // What it mirrors is laid over the face as light: its colour goes through the tone curve at full strength and is
    // thinned after it (a faint shine thinned before the curve comes out white)
    shader.fragmentShader = swap(swap(shader.fragmentShader, '#include <common>', '#include <common>\nvarying float vRim;'), '#include <opaque_fragment>', `vec3 mirrored = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
  float seen = max(mirrored.r, max(mirrored.g, mirrored.b)), shine = 0.85 * pow(clamp(seen, 0.0, 1.0), 0.7);
  // (it thins out to its lower rim, or the plastic draws a line across his cheek)
  shine *= mix(0.1, 1.0, vRim * vRim);
  float cover = shine + diffuseColor.a * vRim * (1.0 - shine);
  gl_FragColor = vec4(mix((outgoingLight - mirrored), mirrored / max(seen, 1e-4) * max(seen, 1.0), shine / max(cover, 1e-4)), cover);`)
  }
  m.customProgramCacheKey = () => 'whole-visor-v2'
  return m
}
