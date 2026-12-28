/**
 * What the men wear in the old looks: no helmets and brown leather gloves in the black-and-white years, still no helmets in the
 * early colour years, helmets without visors on tape; goalies in brown leather with a plain mask until then; wooden sticks
 * throughout. Everything is made in memory from what the match has loaded: the bought model's files are never touched.
 */
import * as THREE from 'three'
import { BONE_NAMES } from '../athlete'
import type { ClassicEra } from '../../domain/classicEra'
import type { AthleteTemplate, OwnerAssets, OwnerGroup } from '../gltfAthlete'
import type { GoalieGear } from '../goalieGear'
import type { Kit } from '../palette'
import type { StickLook } from '../stickMesh'
import { HAIR } from '../wholeCoach'
import { ease, pick, plain } from '../wholeGoalie'

export const BARE: Record<ClassicEra, boolean> = { film: true, earlyColour: true, videotape: false }

/** His skull, for the hairline: the top of it, how far it goes forward and back (ft, standing). */
export interface Skull { top: number; front: number; back: number }
/** How far the hair stands off on the crown (ft): cropped sides, a combed top. */
const CROWN = 0.052

const skullOf = new WeakMap<AthleteTemplate, Skull>()
/** The bareheaded man's skull, if this is one: the gear shader draws his hair with it. */
export const bareSkull = (t: AthleteTemplate | undefined): Skull | undefined => (t ? skullOf.get(t) : undefined)

/** Over the hairline: 0 on it, 1 on the crown (wholeCoach.ts draws the coaches' the same way). */
export function overHairline(s: Skull, y: number, z: number): number {
  const t = (s.front - z) / (s.front - s.back)
  const drop = HAIR.front + (HAIR.ear - HAIR.front) * ease(0.2, 0.5, t) + (HAIR.nape - HAIR.ear) * ease(0.62, 0.8, t)
  return (y - (s.top - drop)) / drop
}
/** The same in GLSL, `vRest` = the place on him. */
export const hairGlsl = (s: Skull, own = false): string => `float overHair() {
  float t = (${s.front.toFixed(4)} - vRest.z) / ${(s.front - s.back).toFixed(4)};
  float drop = ${HAIR.front.toFixed(3)} + ${(HAIR.ear - HAIR.front).toFixed(3)} * ${own ? '(uManOn > 0.5 ? smoothstep(0.24, 0.44, t) : smoothstep(0.2, 0.5, t))' : 'smoothstep(0.2, 0.5, t)'} + ${(HAIR.nape - HAIR.ear).toFixed(3)} * smoothstep(0.62, 0.8, t);
  return (vRest.y - (${s.top.toFixed(4)} - drop)) / drop;
}`

/** The bought skater without his helmet and visor: both folded away to nothing inside his head, and his own scalp raised a little for hair. */
export function bareHeaded(man: AthleteTemplate): AthleteTemplate {
  const own = man.uvOwn, P = man.position, N = man.normal
  if (!own || !man.groups) return man
  const of = (g: OwnerGroup): Array<{ start: number; count: number }> => man.groups!.filter((q) => q.group === g)
  const all = (g: OwnerGroup, ok: (i: number) => boolean): number[] => of(g).flatMap((q) => pick(q.start, q.count, ok))
  const head = all('gear', (i) => own.getX(i) < 0.5 && own.getY(i) > 0.5 && P.getY(i) > 1)
  // (his helmet is on the gear sheet's upper right; the pack may hang it on a group of its own)
  const shell = [...all('gear', (i) => own.getX(i) >= 0.5 && own.getY(i) >= 0.5 && P.getY(i) > 5), ...all('helmet', () => true), ...all('visor', () => true)]
  if (!head.length || !shell.length) return man
  const s: Skull = { top: 0, front: -Infinity, back: Infinity }
  for (const i of head) if (P.getY(i) > 5.5) { s.top = Math.max(s.top, P.getY(i)); s.front = Math.max(s.front, P.getZ(i)); s.back = Math.min(s.back, P.getZ(i)) }
  const at = Float32Array.from(P.array as ArrayLike<number>), mid = [0, s.top - 0.45, (s.front + s.back) / 2] as const
  for (const i of shell) at.set(mid, i * 3)
  for (const i of head) {
    const over = overHairline(s, P.getY(i), P.getZ(i))
    // (eyes, teeth and tongue lie under the face: only what faces outward grows hair)
    if (over <= 0 || P.getX(i) * N.getX(i) + (P.getY(i) - mid[1]) * N.getY(i) + (P.getZ(i) - mid[2]) * N.getZ(i) <= 0.05) continue
    const by = HAIR.edge + (CROWN - HAIR.edge) * Math.sqrt(Math.min(1, over * 1.2)) * (0.45 + 0.55 * ease(0.25, 0.85, over))
    at[i * 3]! += N.getX(i) * by; at[i * 3 + 1]! += N.getY(i) * by; at[i * 3 + 2]! += N.getZ(i) * by
  }
  const t: AthleteTemplate = { ...man, position: new THREE.BufferAttribute(at, 3) }
  skullOf.set(t, s)
  return t
}

/** The same body without its visor: the helmets of the tape years. */
function noVisor(man: AthleteTemplate): AthleteTemplate {
  const at = Float32Array.from(man.position.array as ArrayLike<number>), top = man.joints.head?.y ?? 5.6
  for (const q of man.groups ?? []) if (q.group === 'visor') for (let i = q.start; i < q.start + q.count; i++) at.set([0, top, 0], i * 3)
  return { ...man, position: new THREE.BufferAttribute(at, 3) }
}
/**
 * A goalie of the black-and-white years: no mask. wholeGoalie.ts drew his skull in to fit under one, so his head is put back as
 * the skater's is (it lists the same corners in the same order), and the mask folds away inside it.
 */
function bareGoalie(goalie: AthleteTemplate, man: AthleteTemplate, bare: AthleteTemplate): AthleteTemplate {
  const own = man.uvOwn!, gear = man.groups!.find((q) => q.group === 'gear')!, head = goalie.groups?.find((q) => q.group === 'gear'), worn = goalie.groups?.find((q) => q.group === 'helmet'), s = bareSkull(bare)
  if (!head || !worn || !s) return goalie
  const from = pick(gear.start, gear.count, (i) => own.getX(i) < 0.5 && (own.getY(i) > 0.5 || plain(own, i - ((i - gear.start) % 3))))
  if (from.length !== head.count) return goalie
  const at = Float32Array.from(goalie.position.array as ArrayLike<number>)
  from.forEach((i, k) => { for (let c = 0; c < 3; c++) at[(head.start + k) * 3 + c] = bare.position.getComponent(i, c) })
  // (his mask and its throat guard: all of today's gear above his collar and near his middle)
  for (let i = worn.start; i < worn.start + worn.count; i++) if (at[i * 3 + 1]! > s.top - 1.15 && Math.abs(at[i * 3]!) < 0.6) at.set([0, s.top - 0.45, (s.front + s.back) / 2], i * 3)
  return { ...goalie, position: new THREE.BufferAttribute(at, 3) }
}

const dressed = new WeakMap<OwnerAssets, Map<ClassicEra, OwnerAssets>>()
/** The bought men as this era's: copies where they differ, the loaded ones left as they are. */
export function oldMen(own: OwnerAssets, era: ClassicEra): OwnerAssets {
  if (!own.fresh?.whole) return own
  const had = dressed.get(own) ?? new Map<ClassicEra, OwnerAssets>()
  dressed.set(own, had)
  const hit = had.get(era)
  if (hit) return hit
  const { template, goalie } = own.fresh, man = BARE[era] ? bareHeaded(template) : noVisor(template)
  const out = { ...own, fresh: { ...own.fresh, template: man, ...(goalie && era === 'film' ? { goalie: bareGoalie(goalie, template, man) } : {}) } }
  had.set(era, out)
  return out
}

/** His hair, drawn over the raised scalp by the gear shader: brown for most, black, fair, a little grey; combed, not a cap. */
export function growHair(m: THREE.MeshStandardMaterial, s: Skull): void {
  const was = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey(), own = !!m.userData.face
  m.onBeforeCompile = (shader, renderer) => {
    was(shader, renderer)
    const at = '#include <color_fragment>', f = shader.fragmentShader
    if (!f.includes(at)) throw new Error('old gear: the gear shader has no colour step')
    // (a man with a face of his own has his own hair: colour, length, how far it has gone back)
    if (own) shader.vertexShader = shader.vertexShader.replace('void main() {', `uniform vec2 uManGrow;\n${hairGlsl(s, own).replaceAll('vRest', 'position')}\nvoid main() {`).replace('#include <skinning_vertex>', `{
    float over_ = overHair();
    vec3 out_ = position - vec3(0.0, ${(s.top - 0.45).toFixed(4)}, ${((s.front + s.back) / 2).toFixed(4)});
    if (uManOn > 0.5 && uv.x < 0.5 && uv.y > 0.5 && over_ > 0.0 && dot(out_, normal) > 0.05) transformed += normal * (uManGrow.x - 1.0) * ${(CROWN * 0.8).toFixed(4)} * sqrt(min(1.0, over_ * 1.2));
  }
#include <skinning_vertex>`)
    shader.fragmentShader = f.replace('void main() {', `${own ? 'uniform vec3 uManHair; uniform vec2 uManGrow;\n' : ''}${hairGlsl(s, own)}\nfloat hairOn = 0.0, strand_ = 0.5;\nvoid main() {`).replace(at, `${at}
  if (vMapUv.x < 0.5 && vMapUv.y > 0.5) {
    // combed back from the brow, a little to one side; its edge breaks into locks
    vec2 comb = vec2(vRest.x + 0.22 * vRest.z, vRest.z * 0.12 + vRest.y * 0.1);
    float lock_ = grain(comb * vec2(38.0, 60.0)), fine = grain(comb * vec2(170.0, 90.0));
    strand_ = 0.6 * lock_ + 0.4 * fine;
    float cropped = 0.0;${own ? `
    // (cropped hair stands up: no locks, a fine even nap, and its edge thins out)
    if (uManOn > 0.5) { cropped = 1.0 - smoothstep(0.3, 0.9, uManGrow.x); float nap = 0.5 * grain(vRest.xy * 190.0 + vRest.z * 130.0) + 0.5 * grain(vRest.zy * 260.0 + vRest.x * 90.0); strand_ = mix(clamp((strand_ - 0.5) * 1.7 + 0.5, 0.0, 1.0), 0.3 + 0.4 * nap, cropped); lock_ = 0.5 + (lock_ - 0.5) * 0.3 * (1.0 - cropped) + (nap - 0.5) * 0.5; fine = nap; }` : ''}
    float over_ = overHair() + (lock_ - 0.5) * ${own ? 'mix(0.3, 0.12, uManOn)' : '0.3'} + (fine - 0.5) * ${own ? 'mix(0.14, 0.07, uManOn)' : '0.14'};${own ? `
    // (gone back at the temples and thin on top)
    if (uManOn > 0.5 && uManGrow.y > 0.0) over_ -= uManGrow.y * (0.42 * smoothstep(0.02, 0.2, vRest.z) + 0.1);` : ''}
    hairOn = smoothstep(-0.03 - 0.05 * cropped${own ? ' - 0.07 * uManOn' : ''}, 0.1 + 0.16 * cropped${own ? ' + 0.12 * uManOn' : ''}, over_ - ${own ? 'uManOn * 0.05' : '0.0'});
    if (hairOn > 0.0) {
      float who = fract(vWorn.w * 7.31);
      vec3 hair = who < 0.44 ? vec3(0.04, 0.022, 0.012) : who < 0.7 ? vec3(0.013, 0.009, 0.008) : who < 0.88 ? vec3(0.1, 0.058, 0.028) : who < 0.95 ? vec3(0.12, 0.04, 0.016) : vec3(0.075, 0.07, 0.066);${own ? '\n      if (uLookNape > 0.0) hair = uLookHair;\n      if (uManOn > 0.5) { hair = min(uManHair * 1.1, mix(uManSkin * 0.42, vec3(1.0), smoothstep(0.0, 0.1, uManGrow.x))); hairOn *= mix(0.6, 1.0, smoothstep(0.0, 0.3, uManGrow.x)); }' : ''}
      diffuseColor.rgb = mix(diffuseColor.rgb, hair * mix(0.35, 1.7, strand_), hairOn);
      skin *= 1.0 - hairOn;
    }
  }`).replace('#include <lights_fragment_begin>', `if (hairOn > 0.0) { normal = normalize(normal + vec3(strand_ - 0.5, 0.25 * (strand_ - 0.5), 0.0) * 0.9 * hairOn); material.roughness = mix(material.roughness, 0.72, hairOn); material.specularColor *= 1.0 - 0.6 * hairOn;${own ? ' if (uManOn > 0.5) { material.roughness = mix(material.roughness, 0.85, hairOn); material.specularColor *= 1.0 - 0.6 * hairOn; material.specularF90 = mix(material.specularF90, 0.15, hairOn); }' : ''} }
#include <lights_fragment_begin>`)
  }
  m.customProgramCacheKey = () => `${key} hair`
}

/** What the era changes on a kit; the shaders' colours ask for it (palette.ts, goalieGear.ts). */
export interface OldKit { accent?: number; goalie?: GoalieGear; mask?: { base: number; line: number }; visor: boolean }
const LEATHER = { gloves: 0x5f3f25, cuff: 0x4a2f1a, pads: 0x8a5c34, dark: 0x6b4526, seam: 0x9c6f42 }
export function oldKit(kit: Kit, era: ClassicEra): Kit {
  const pads: GoalieGear = { design: 0, base: LEATHER.pads, main: era === 'film' ? LEATHER.pads : LEATHER.dark, second: era === 'film' ? LEATHER.dark : LEATHER.seam }
  if (era === 'film') return { ...kit, gloves: LEATHER.gloves, old: { accent: LEATHER.cuff, goalie: pads, mask: { base: 0xd9cdb4, line: 0xd9cdb4 }, visor: false } }
  if (era === 'earlyColour') return { ...kit, old: { goalie: pads, mask: { base: 0xefece2, line: 0xefece2 }, visor: false } }
  return { ...kit, old: { visor: false } }
}

/** A goalie's stick in wood: whatever hangs on the stick's bones, in the grain and marks of the picture it had. */
export function woodenGoalieStick(m: THREE.MeshStandardMaterial): void {
  const was = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey(), on = [BONE_NAMES.indexOf('stick'), BONE_NAMES.indexOf('stick_blade')]
  m.onBeforeCompile = (shader, renderer) => {
    was(shader, renderer)
    const hung = on.map((b) => `dot(skinWeight, vec4(equal(skinIndex, vec4(${b}.0))))`).join(' + ')
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWood;').replace('#include <skinning_vertex>', `#include <skinning_vertex>\n  vWood = ${hung};`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWood;').replace('#include <color_fragment>', `#include <color_fragment>
  if (vWood > 0.5) diffuseColor.rgb = vec3(0.56, 0.33, 0.14) * clamp(0.25 + dot(diffuseColor.rgb, vec3(0.333)), 0.3, 1.0);`)
  }
  m.customProgramCacheKey = () => `${key} wood`
}

/** Ash and hickory, a little different from man to man, a stamp near the top, black friction tape. */
export function woodenStick(slot: number): StickLook {
  const k = (slot * 7 + 3) % 5
  return { shaft: [0xc79a63, 0xbd8c54, 0xd1a872, 0xb98a58, 0xc9a06c][k]!, accent: [0x8e2320, 0x2c3f63, 0x5a3a1f, 0x20252b][slot % 4]!, bladeTape: (slot * 5) % 7 === 0 ? 0xe9e9e6 : 0x15171a, knobTape: (slot * 3) % 4 === 0 ? 0xe9e9e6 : 0x15171a }
}
