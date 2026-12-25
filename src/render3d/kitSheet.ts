/**
 * Sharp uniforms without a big picture per man (Max, 2026-12-23: "the jerseys look pretty choppy up close").
 *
 * What a whole club wears alike (cloth, stripes, yoke, pants, socks) is painted once, large, on one shared sheet: four
 * quarters, one per club and role. What is a man's own (number, name) and the crests go into his cell of the kit atlas,
 * packed tight as a few cut-outs at the same scale. The cloth shader (kitDetail.ts) puts the two together. A cell whose
 * sheet index is -1 is the old way: the whole outfit in the cell (officials, coaches).
 */
import * as THREE from 'three'
import type { OwnerKitLayout } from './gltfAthlete'
import { ATLAS_GRID } from './textures'
import { LETTER_HALF, LETTER_PAD, LETTER_SPOTS, letterRoom } from './captainLetter'

/** Pixels across one quarter of the shared sheet: one outfit. */
export const SHEET_PX = 2048
/** Spare cloth round each cut-out (UV): hides the join and keeps the smaller mip levels clean. */
export const CUT_PAD = 0.008
/** Most cut-outs a role can have (the shader's array length). */
export const CUT_MAX = 6

type BoxKey = keyof OwnerKitLayout['boxes']

/** One cut-out: what it covers on the outfit (UV, v down) and where it lies in the man's cell (0..1, down). */
export interface Cut { keys: BoxKey[]; u0: number; v0: number; u1: number; v1: number; x: number; y: number }
export interface Cuts { cuts: Cut[]; /** cell widths per outfit width */ scale: number }

/** Lay the cut-outs on shelves in a unit cell, as large as they will go. `areas` are the painted areas, unpadded. */
export function packCuts(areas: ReadonlyArray<{ keys: BoxKey[]; box: readonly [number, number, number, number] }>): Cuts {
  const items = areas
    .map((a) => ({ keys: a.keys, u0: a.box[0] - CUT_PAD, v0: a.box[1] - CUT_PAD, u1: a.box[2] + CUT_PAD, v1: a.box[3] + CUT_PAD }))
    .sort((a, b) => b.v1 - b.v0 - (a.v1 - a.v0))
  const GAP = 0.006 // (three pixels of a 512 cell)
  const lay = (scale: number): Cut[] | null => {
    const out: Cut[] = []
    let x = GAP, y = GAP, shelf = 0
    for (const it of items) {
      const w = (it.u1 - it.u0) * scale, h = (it.v1 - it.v0) * scale
      if (x + w + GAP > 1) { x = GAP; y += shelf + GAP; shelf = 0 }
      if (x + w + GAP > 1 || y + h + GAP > 1) return null
      out.push({ ...it, x, y })
      x += w + GAP
      shelf = Math.max(shelf, h)
    }
    return out
  }
  let lo = 0.5, hi = 12
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (lay(mid)) lo = mid; else hi = mid }
  return { cuts: lay(lo)!, scale: lo }
}

/** The uniforms one clothes material reads. */
export interface SheetUniforms { sheet: { value: THREE.Texture | null }; slots: { value: Float32Array }; from: { value: THREE.Vector4[] }; to: { value: THREE.Vector4[] }; /** the captain's letter in the cell (captainLetter.ts): where, and cell widths per outfit width */ letter: { value: THREE.Vector3 } }

export function sheetUniforms(sheet: THREE.Texture | null, slots: Float32Array, cuts: Cuts | null): SheetUniforms {
  const from: THREE.Vector4[] = [], to: THREE.Vector4[] = []
  for (let i = 0; i < CUT_MAX; i++) {
    const c = cuts?.cuts[i]
    from.push(c ? new THREE.Vector4(c.u0, c.v0, c.u1, c.v1) : new THREE.Vector4(9, 9, 9, 9))
    to.push(c ? new THREE.Vector4(c.x, c.y, cuts!.scale, 0) : new THREE.Vector4())
  }
  const room = cuts && letterRoom(cuts)
  return { sheet: { value: sheet }, slots: { value: slots }, from: { value: from }, to: { value: to }, letter: { value: room ? new THREE.Vector3(room.x, room.y, room.scale) : new THREE.Vector3(0, 0, 1) } }
}

/** Every cell of an atlas on the old way until it is painted. */
export const plainSlots = (): Float32Array => new Float32Array(ATLAS_GRID * ATLAS_GRID).fill(-1)

export const SHEET_PARS = `
uniform sampler2D tKitSheet;
uniform float uKitSlots[${ATLAS_GRID * ATLAS_GRID}];
uniform vec4 uKitFrom[${CUT_MAX}];
uniform vec4 uKitTo[${CUT_MAX}];
uniform vec3 uKitLetter;
// where this pixel's own artwork lies in the atlas; z: how much of it shows (it fades in at a cut-out's rim)
vec3 kitOwn = vec3(0.0);
float kitOwnPx = 0.0; // (atlas widths per outfit width there)
`
/** Follows map_fragment; p is the place on the outfit (v down). */
export const SHEET_SAMPLE = `
  kitOwn = vec3(vMapUv, 1.0);
  kitOwnPx = 1.0 / ${ATLAS_GRID}.0;
  vec2 kitCell = floor(vMapUv * ${ATLAS_GRID}.0);
  float kitQ = uKitSlots[int(kitCell.x + (${ATLAS_GRID - 1}.0 - kitCell.y) * ${ATLAS_GRID}.0 + 0.5)];
  vec2 kitDx = dFdx(p), kitDy = dFdy(p);
  int kitLetter = kitQ > 3.5 ? int(kitQ * 0.25 + 0.01) : 0; // (markCell: the letter's spot + 1)
  if (kitLetter > 0) kitQ -= 4.0 * float(kitLetter);
  if (kitQ > -0.5) {
    vec2 flip = vec2(1.0, -1.0);
    vec2 at = (vec2(mod(kitQ, 2.0), floor(kitQ * 0.5)) + p) * 0.5;
    vec4 cloth = textureGrad(tKitSheet, vec2(at.x, 1.0 - at.y), kitDx * 0.5 * flip, kitDy * 0.5 * flip);
    kitOwn.z = 0.0;
    for (int i = 0; i < ${CUT_MAX}; i++) {
      vec4 r = uKitFrom[i];
      vec2 lo = p - r.xy, hi = r.zw - p;
      float in_ = min(min(lo.x, lo.y), min(hi.x, hi.y));
      if (in_ > 0.0) {
        vec4 t = uKitTo[i];
        vec2 c = vec2(kitCell.x, ${ATLAS_GRID - 1}.0 - kitCell.y) + t.xy + lo * t.z;
        kitOwn = vec3(c.x / ${ATLAS_GRID}.0, 1.0 - c.y / ${ATLAS_GRID}.0, smoothstep(0.001, 0.004, in_));
        kitOwnPx = t.z / ${ATLAS_GRID}.0;
        cloth = mix(cloth, textureGrad(map, kitOwn.xy, kitDx * kitOwnPx * flip, kitDy * kitOwnPx * flip), kitOwn.z);
        break;
      }
    }
    // a captain's or an alternate's letter, over whatever else is there
    if (kitLetter > 0) {
      vec2 lo = p - (${LETTER_SPOTS.map(([u, v], i) => (i < LETTER_SPOTS.length - 1 ? `kitLetter == ${i + 1} ? ` : '') + `vec2(${u.toFixed(4)}, ${v.toFixed(4)})`).join(' : ')}) + ${(LETTER_HALF + LETTER_PAD).toFixed(4)};
      vec2 hi = ${(2 * (LETTER_HALF + LETTER_PAD)).toFixed(4)} - lo;
      float in_ = min(min(lo.x, lo.y), min(hi.x, hi.y));
      if (in_ > 0.0) {
        vec2 c = vec2(kitCell.x, ${ATLAS_GRID - 1}.0 - kitCell.y) + uKitLetter.xy + lo * uKitLetter.z;
        kitOwn = vec3(c.x / ${ATLAS_GRID}.0, 1.0 - c.y / ${ATLAS_GRID}.0, smoothstep(0.001, 0.004, in_));
        kitOwnPx = uKitLetter.z / ${ATLAS_GRID}.0;
        cloth = mix(cloth, textureGrad(map, kitOwn.xy, kitDx * kitOwnPx * flip, kitDy * kitOwnPx * flip), kitOwn.z);
      }
    }
    sampledDiffuseColor = cloth;
    diffuseColor = vec4(diffuse, opacity) * cloth;
  }
`
