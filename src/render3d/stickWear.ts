/**
 * What a used stick looks like close up (WORK-QUEUE 1f): the shaft is no clean plastic rod. Painted once per colour, wrapped round
 * all four sides, u = round the shaft, v = up it: edges rubbed pale, scratches along it, puck and post marks and rubbed paint
 * low down where it is hit, a plain graphic (no maker, no words), and cloth tape wound in a spiral at the knob, dirty where the
 * glove sits. From the broadcast camera the mipmaps average it back to the plain colour. No per-frame cost.
 */
import * as THREE from 'three'

const W = 128, H = 1024
const rnd = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }
const s01 = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }
const rgb = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]

function texture(px: Uint8Array, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(px, w, h)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

/** The four sides laid side by side round the shaft (a box repeats the whole picture on each). */
export function wrapSides(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = g.getAttribute('uv'), n = g.getAttribute('normal')
  for (let i = 0; i < uv.count; i++) {
    const x = n.getX(i), z = n.getZ(i)
    const side = z > 0.5 ? 0 : x > 0.5 ? 1 : z < -0.5 ? 2 : 3
    uv.setX(i, (side + uv.getX(i)) / 4)
  }
  return g
}

/** The shaft's paint, `base` worn. Exported for the test. */
export function shaftPixels(base: number): Uint8Array {
  const px = new Uint8Array(W * H * 4)
  const [r, g, b] = rgb(base)
  const light = (r + g + b) / 3 > 128
  const v = new Float32Array(W * H * 3)
  const mix = (o: number, c: readonly number[], k: number): void => { for (let i = 0; i < 3; i++) v[o + i]! += (c[i]! - v[o + i]!) * k }
  const core = light ? [120, 122, 126] : [140, 143, 148]
  const mark = light ? [40, 42, 46] : [190, 192, 195]
  const trim = light ? [70, 74, 82] : [92, 97, 106]
  for (let y = 0; y < H; y++) {
    const up = y / H
    // hardest used from the blade to the low hand
    const low = 1 - s01(up / 0.55)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3
      v[o] = r; v[o + 1] = g; v[o + 2] = b
      const f = (x % (W / 4)) / (W / 4), edge = Math.min(f, 1 - f)
      // a plain graphic: two pinstripes and a fade on the wide sides
      const wide = Math.floor((x * 4) / W) % 2 === 0
      if (wide && up > 0.3 && up < 0.56 && Math.abs(f - 0.5) > 0.2 && Math.abs(f - 0.5) < 0.27) mix(o, trim, 0.8 * s01((0.56 - up) / 0.16))
      // the paint gone along the corners, in patches, and the grain of the weave
      const patch = rnd(Math.floor(y / 14) + Math.floor((x * 4) / W + 0.5) * 97)
      if (edge < 0.1) mix(o, core, (0.34 + 0.45 * low) * (patch > 0.45 ? 1 : 0.35) * (1 - edge / 0.1))
      mix(o, light ? [150, 152, 155] : [70, 73, 78], 0.07 * (((x + y) >> 1) % 4 < 2 ? 1 : 0))
    }
  }
  // scratches along it, and the puck's and posts' marks across it
  for (let i = 0; i < 190; i++) {
    const y0 = Math.floor(H * rnd(i) ** 1.7 * 0.95), x0 = Math.floor(W * rnd(i + 500)), len = 6 + Math.floor(46 * rnd(i + 900) ** 2), k = 0.25 + 0.55 * rnd(i + 1300)
    const slant = (rnd(i + 1700) - 0.5) * 0.24
    for (let j = 0; j < len && y0 + j < H; j++) mix(((y0 + j) * W + ((x0 + Math.round(j * slant) + W) % W)) * 3, mark, k * (1 - Math.abs((2 * j) / len - 1)))
  }
  for (let i = 0; i < 26; i++) {
    const y0 = Math.floor(H * rnd(i + 60) ** 1.5 * 0.5), x0 = Math.floor(W * rnd(i + 560)), w = 5 + Math.floor(16 * rnd(i + 960)), h = 2 + Math.floor(5 * rnd(i + 1360))
    for (let y = 0; y < h && y0 + y < H; y++) for (let x = 0; x < w; x++) if (rnd(x * 7 + y * 131 + i * 977) > 0.35) mix(((y0 + y) * W + ((x0 + x) % W)) * 3, i % 3 ? mark : core, 0.45)
  }
  for (let i = 0; i < W * H; i++) { px[i * 4] = v[i * 3]!; px[i * 4 + 1] = v[i * 3 + 1]!; px[i * 4 + 2] = v[i * 3 + 2]!; px[i * 4 + 3] = 255 }
  return px
}

/** Cloth tape wound up the top of the shaft: `turns` overlaps in a spiral, grubby where the palm is. */
export function tapePixels(base: number, w = 64, h = 128, turns = 7): Uint8Array {
  const px = new Uint8Array(w * h * 4)
  const [r, g, b] = rgb(base)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = (y / h) * turns + x / w, f = at - Math.floor(at)
    // the lap's shadow, its lip, then flat cloth
    let k = f < 0.1 ? 0.5 + 3 * f : f < 0.2 ? 1.04 : 0.98 - 0.06 * f
    k *= 0.95 + 0.07 * (((x >> 1) + (y >> 1)) % 2)
    k *= 1 - 0.28 * s01((1 - Math.abs((2 * y) / h - 0.7)) * 1.2) * (0.6 + 0.4 * rnd(Math.floor(x / 5) + 31 * Math.floor(y / 6)))
    const o = (y * w + x) * 4
    px[o] = Math.min(255, r * k); px[o + 1] = Math.min(255, g * k); px[o + 2] = Math.min(255, b * k * 0.98); px[o + 3] = 255
  }
  return px
}

const shafts = new Map<number, THREE.MeshStandardMaterial>()
const tapes = new Map<number, THREE.MeshStandardMaterial>()
export function wornShaft(base: number, roughness: number): THREE.MeshStandardMaterial {
  let m = shafts.get(base)
  if (!m) shafts.set(base, (m = new THREE.MeshStandardMaterial({ map: texture(shaftPixels(base), W, H), roughness, metalness: 0 })))
  return m
}
export function knobTape(base: number): THREE.MeshStandardMaterial {
  let m = tapes.get(base)
  if (!m) tapes.set(base, (m = new THREE.MeshStandardMaterial({ map: texture(tapePixels(base), 64, 128), roughness: 0.92, metalness: 0 })))
  return m
}
