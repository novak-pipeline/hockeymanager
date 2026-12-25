/**
 * The sheet as this game has skated it. Every man's path since the period began is cut into one picture of the ice (R: the
 * blades' cuts, G: loose snow), so the marks lie where the play has been: thick in the creases, at the dots and along the
 * boards, and gone again when the ice has been flooded between periods. Read by iceLook.ts.
 *
 * Paths come from the match timeline, so a jump to any moment finds the ice as it would be: the period up to then is cut in
 * over the next few frames. Drawn on the graphics card a few times a second; nothing is kept per mark.
 */
import * as THREE from 'three'
import { RINK_HALF_L, RINK_HALF_W } from './iceCanvas'

export interface SheetSnapshot { home: ReadonlyArray<{ x: number; y: number }>; away: ReadonlyArray<{ x: number; y: number }>; homeGoalie: { x: number; y: number }; awayGoalie: { x: number; y: number }; homeIds?: ReadonlyArray<unknown>; awayIds?: ReadonlyArray<unknown> }
export interface SheetSource { sampleAt(t: number): SheetSnapshot | null; /** The real clock, not the board's (that one stands still through a stoppage). */ clockAt(t: number): { period: number; text: string } }

/** Seconds between two looks at a man; the picture is brought up to date every `drawS`; marks a frame while catching up. */
export const WEAR = { stepS: 0.2, drawS: 0.4, stepsAFrame: 500, max: 16384 } as const

export interface Mark { x0: number; z0: number; x1: number; z1: number; /** ft */ width: number; cut: number; snow: number }
interface Man { x: number; z: number; vx: number; vz: number; phase: number; lx: number; lz: number; rx: number; rz: number; id: unknown }

/** What one man leaves behind in one step: two blades that push in turn, scrapes and snow where he stops, shuffles or digs in. */
export function marksOf(m: Man | null, x: number, z: number, dt: number, goalie: boolean, id: unknown, out: (k: Mark) => void): Man {
  const fresh: Man = { x, z, vx: 0, vz: 0, phase: ((x * 7.3 + z * 3.1) % 6.28 + 6.28) % 6.28, lx: x, lz: z, rx: x, rz: z, id }
  if (!m || m.id !== id) return fresh
  const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz)
  if (d > 40 * dt + 1) return fresh // put somewhere else, not skated there
  const vx = dx / dt, vz = dz / dt, v = d / dt, was = Math.hypot(m.vx, m.vz)
  const s: Man = { ...m, x, z, vx, vz, id }
  if (d < 0.02) return s
  const ux = dx / d, uz = dz / d
  if (goalie) {
    // he never glides far: short scrapes across, and the snow he scrapes up
    if (d < 0.25) return { ...m, id } // (settling on his feet: nothing yet)
    // (his skates and pads are never in the same place twice, so a night of it fills the crease instead of drawing a ring)
    const j = (n: number): number => { const q = Math.sin((x * 12.9 + z * 78.2 + n * 37.7) * 43.7) * 4375.8; return q - Math.floor(q) - 0.5 }
    const ox = j(1) * 3.4, oz = j(2) * 2.6, k = 0.5 + Math.abs(j(3))
    out({ x0: m.x + ox, z0: m.z + oz, x1: x + ox + j(4) * 0.8, z1: z + oz + j(5) * 0.8, width: 0.5 + Math.abs(j(6)) * 1.2, cut: 0.5 * k, snow: 0.05 * k })
    s.lx = s.rx = x; s.lz = s.rz = z
    return s
  }
  s.phase = m.phase + (d / 11) * Math.PI * 2
  for (const side of [-1, 1] as const) {
    const push = Math.max(0, side * Math.sin(s.phase)), off = side * (0.35 + 0.75 * push)
    const px = x - uz * off, pz = z + ux * off
    const fx = side < 0 ? m.lx : m.rx, fz = side < 0 ? m.lz : m.rz
    if (Math.hypot(px - fx, pz - fz) < d + 2) out({ x0: fx, z0: fz, x1: px, z1: pz, width: 0.07, cut: 0.35 + 0.5 * push, snow: 0 })
    if (side < 0) { s.lx = px; s.lz = pz } else { s.rx = px; s.rz = pz }
  }
  const slowed = (was - v) / dt, turned = was > 6 && v > 4 ? (Math.abs(m.vx * vz - m.vz * vx) / (was * v)) * (v / dt) : 0
  if (slowed > 18 && was > 10) out({ x0: m.x, z0: m.z, x1: x + ux * 0.8, z1: z + uz * 0.8, width: 1.5, cut: 0.9, snow: Math.min(0.5, 0.012 * slowed) })
  else if (turned > 30) out({ x0: m.x, z0: m.z, x1: x, z1: z, width: 0.55, cut: 0.5, snow: 0.06 })
  return s
}

export class IceWear {
  readonly target: THREE.WebGLRenderTarget
  private readonly geo = new THREE.InstancedBufferGeometry()
  private readonly seg = new THREE.InstancedBufferAttribute(new Float32Array(WEAR.max * 4), 4)
  private readonly how = new THREE.InstancedBufferAttribute(new Float32Array(WEAR.max * 4), 4)
  private readonly scene = new THREE.Scene()
  private readonly cam = new THREE.OrthographicCamera(-RINK_HALF_L, RINK_HALF_L, RINK_HALF_W, -RINK_HALF_W, -1, 1)
  private readonly mat: THREE.ShaderMaterial
  /** The finest cut the sheet can hold (ft): a number, not shader text, so another size needs no new program. */
  private readonly finest = { value: 0 }
  private n = 0
  private at = -1
  private drawn = -1
  private period = 0
  private dirty = true
  private men = new Map<string, Man>()

  constructor(pxPerFt: number, anisotropy: number) {
    this.target = new THREE.WebGLRenderTarget(Math.round(RINK_HALF_L * 2 * pxPerFt), Math.round(RINK_HALF_W * 2 * pxPerFt), {
      depthBuffer: false, format: THREE.RGFormat, type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy,
    })
    this.geo.setIndex([0, 1, 2, 2, 1, 3])
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0], 3))
    this.geo.setAttribute('aSeg', this.seg)
    this.geo.setAttribute('aHow', this.how)
    this.seg.setUsage(THREE.DynamicDrawUsage)
    this.how.setUsage(THREE.DynamicDrawUsage)
    this.finest.value = 1.3 / pxPerFt
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uFinest: this.finest },
      side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor,
      vertexShader: `uniform float uFinest; attribute vec4 aSeg; attribute vec4 aHow; varying vec2 vAt; varying vec4 vHow;
void main() {
  vec2 a = aSeg.xy, b = aSeg.zw, d = b - a; float len = max(length(d), 1e-3); d /= len;
  float pad = aHow.x > 0.3 ? aHow.x * 0.5 : 0.0;
  // (never thinner than the picture can hold: a finer cut is a fainter one)
  float w = max(aHow.x, uFinest);
  float along = mix(-pad, len + pad, position.x);
  vec2 p = a + d * along + vec2(-d.y, d.x) * position.y * w * 0.5;
  vAt = vec2(along / max(len, 1e-3), position.y); vHow = vec4(aHow.x, aHow.y * min(1.0, 0.35 + 0.65 * aHow.x / w), aHow.z, aHow.w);
  gl_Position = projectionMatrix * vec4(p.x, -p.y, 0.0, 1.0);
}`,
      fragmentShader: `varying vec2 vAt; varying vec4 vHow;
float h1(float n) { return fract(sin(n * 127.1 + vHow.w * 311.7) * 43758.5); }
void main() {
  float cut = vHow.y * 0.4, snow = vHow.z;
  if (vHow.x > 0.3) {
    // a scrape: a dozen lines side by side, each starting and ending where it likes, in soft snow
    float k = floor((vAt.y * 0.5 + 0.5) * 11.0), line = step(0.45, h1(k)) * step(h1(k + 20.0) * 0.5 - 0.25, vAt.x) * step(vAt.x, 0.7 + h1(k + 40.0) * 0.5);
    float soft = (1.0 - vAt.y * vAt.y) * smoothstep(-0.4, 0.3, vAt.x) * smoothstep(1.5, 0.9, vAt.x);
    cut *= line * soft; snow *= soft;
  }
  gl_FragColor = vec4(cut, snow, 0.0, 1.0);
}`,
    })
    const mesh = new THREE.Mesh(this.geo, this.mat)
    mesh.frustumCulled = false
    this.scene.add(mesh)
  }

  /** A coarser sheet in the middle of a game (qualityLadder.ts): the same programs; the period's marks are drawn again. */
  resize(pxPerFt: number): void {
    this.target.setSize(Math.round(RINK_HALF_L * 2 * pxPerFt), Math.round(RINK_HALF_W * 2 * pxPerFt))
    this.finest.value = 1.3 / pxPerFt
    this.reset()
  }

  /** Another game: a clean sheet. */
  reset(): void { this.at = -1; this.period = 0; this.men.clear(); this.n = 0; this.dirty = true }

  /** Bring the sheet up to `t`. */
  update(renderer: THREE.WebGLRenderer, src: SheetSource, t: number): void {
    const period = src.clockAt(t).period
    if (this.at < 0 || t < this.at - WEAR.stepS || period !== this.period) {
      // from the flood: the first moment of this period
      let lo = 0, hi = t
      while (hi - lo > 0.05) { const m = (lo + hi) / 2; if (src.clockAt(m).period < period) lo = m; else hi = m }
      this.reset()
      this.at = lo
      this.period = period
      this.drawn = -1
    }
    let steps = 0
    while (this.at + WEAR.stepS <= t && steps++ < WEAR.stepsAFrame && this.n < WEAR.max - 60) {
      this.at += WEAR.stepS
      const s = src.sampleAt(this.at)
      if (!s) continue
      const go = (key: string, p: { x: number; y: number } | undefined, goalie: boolean, id: unknown): void => {
        if (p) this.men.set(key, marksOf(this.men.get(key) ?? null, p.x, p.y, WEAR.stepS, goalie, id, (k) => this.push(k)))
      }
      s.home.forEach((p, i) => go(`h${i}`, p, false, s.homeIds?.[i]))
      s.away.forEach((p, i) => go(`a${i}`, p, false, s.awayIds?.[i]))
      go('hg', s.homeGoalie, true, 0)
      go('ag', s.awayGoalie, true, 0)
    }
    if (this.dirty || (this.n && (this.n > 2000 || Math.abs(t - this.drawn) >= WEAR.drawS))) {
      this.drawn = t
      this.draw(renderer)
    }
  }

  private push(k: Mark): void {
    if (this.n >= WEAR.max) return
    this.seg.setXYZW(this.n, k.x0, k.z0, k.x1, k.z1)
    this.how.setXYZW(this.n, k.width, k.cut, k.snow, (this.n * 0.618) % 1)
    this.n++
  }

  private draw(r: THREE.WebGLRenderer): void {
    const was = r.getRenderTarget(), auto = r.autoClear, colour = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha()
    r.setRenderTarget(this.target)
    r.autoClear = false
    if (this.dirty) { r.setClearColor(0x000000, 0); r.clear() }
    this.dirty = false
    for (const a of [this.seg, this.how]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true }
    this.geo.instanceCount = this.n
    if (this.n) r.render(this.scene, this.cam)
    this.n = 0
    r.setRenderTarget(was)
    r.autoClear = auto
    r.setClearColor(colour, alpha)
  }

  dispose(): void { this.target.dispose(); this.geo.dispose(); this.mat.dispose() }
}
