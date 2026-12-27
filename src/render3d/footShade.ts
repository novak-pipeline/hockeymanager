/**
 * The shade a man stands in. The lamps hang in four long rows over the sheet, so no one shadow is dark: each row throws a
 * faint one, a little to its own side, and they lie over each other round his feet. Worked out per ice pixel from where his
 * skates and his chest are (a body is a slanted post between the two), so it leans when he leans and lies along the ice when
 * he is down; and under each blade there is the thin dark line that puts him ON the ice. One draw call, small quads, drawn
 * by multiplying: the lines and the marks under it keep their colour.
 */
import * as THREE from 'three'

export interface FootShadeSpec {
  /** How dark the soft pool round the feet gets where all the rows are hidden (0..1). */
  pool: number
  /** How dark it is right under a blade (0..1). */
  contact: number
}

/** The lamp rows (arena.ts buildRig): how high, and where across the ice (ft). */
export const LAMP_ROWS = { y: 85, z: [-36, -12, 12, 36], spreadX: 26 } as const

export interface FootAt { x: number; z: number; /** which way the blade points (unit) */ fx: number; fz: number; /** how far off the ice (ft) */ up: number }

const VERT = `
attribute vec4 aFootA;
attribute vec4 aFootB;
attribute vec4 aTop;
attribute vec2 aUp;
varying vec2 vP;
varying vec4 vFootA;
varying vec4 vFootB;
varying vec4 vTop;
varying vec2 vUp;
void main() {
  vec2 feet = (aFootA.xy + aFootB.xy) * 0.5;
  vec2 mid = (feet + aTop.xz) * 0.5;
  vec2 half2 = max(abs(aFootA.xy - aFootB.xy), abs(feet - aTop.xz)) * 0.5 + 2.2 + aTop.y * 0.55 + aTop.w;
  vP = mid + position.xz * 2.0 * half2;
  vFootA = aFootA; vFootB = aFootB; vTop = aTop; vUp = aUp;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP.x, 0.04, vP.y, 1.0);
}`

const FRAG = `
uniform vec2 uShade; // pool, contact
varying vec2 vP;
varying vec4 vFootA;
varying vec4 vFootB;
varying vec4 vTop;
varying vec2 vUp;
// under one skate: a thin dark line along the blade in a small soft oval, gone as the skate comes off the ice
vec2 blade(vec4 f, float up) {
  vec2 d = vP - f.xy;
  float along = dot(d, f.zw), side = dot(d, vec2(-f.w, f.z));
  float off = length(vec2(max(abs(along) - 0.42, 0.0), side));
  float down = 1.0 - smoothstep(0.02, 0.55, up);
  return vec2(exp(-off * off / (0.045 + 0.2 * up)) * down, exp(-off * off / (0.5 + 0.6 * up)) * (0.35 + 0.65 * down));
}
void main() {
  vec2 a = blade(vFootA, vUp.x), b = blade(vFootB, vUp.y);
  vec2 low = (vFootA.xy + vFootB.xy) * 0.5;
  float pool = 0.0, all = 0.0;
  for (int i = 0; i < 4; i++) for (int j = 0; j < 2; j++) {
    vec2 lamp = vec2(low.x + (float(j) - 0.5) * ${(LAMP_ROWS.spreadX * 2).toFixed(1)}, -36.0 + 24.0 * float(i));
    vec2 to = vTop.xz + (vTop.xz - lamp) * vTop.y / (${LAMP_ROWS.y.toFixed(1)} - vTop.y);
    vec2 s = to - low;
    float t = clamp(dot(vP - low, s) / max(dot(s, s), 1e-3), 0.0, 1.0);
    float d = length(vP - low - s * t), h = vTop.y * t;
    float r = (0.8 + 0.3 * sin(3.1416 * min(t * 1.1, 1.0))) * (1.0 + vTop.w), soft = 0.4 + 0.2 * h;
    // (a lamp far across the sheet shines at a slant and weaker)
    float far = (lamp.y - low.y) / ${LAMP_ROWS.y.toFixed(1)}, w = 1.0 / ((1.0 + far * far) * (1.0 + far * far));
    pool += w * exp(-d * d / ((r + soft) * (r + soft) * 0.9)) * r / (r + soft * 0.6);
    all += w;
  }
  pool /= all;
  float open = (1.0 - uShade.x * min(1.0, pool * 1.5)) * (1.0 - uShade.y * 0.45 * max(a.y, b.y)) * (1.0 - uShade.y * max(a.x, b.x));
  // what light is left comes off the ice round him: a shade cooler
  gl_FragColor = vec4(open * mix(vec3(1.0), vec3(0.94, 1.0, 1.05), 1.0 - open), 1.0);
}`

export class FootShade {
  readonly mesh: THREE.Mesh
  private readonly geo = new THREE.InstancedBufferGeometry()
  private readonly at: Record<'aFootA' | 'aFootB' | 'aTop' | 'aUp', THREE.InstancedBufferAttribute>
  private readonly shade = { value: new THREE.Vector2() }
  private n = 0

  constructor(readonly max: number) {
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.geo.index = quad.index
    this.geo.setAttribute('position', quad.getAttribute('position'))
    const attr = (name: string, size: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute
      this.geo.setAttribute(name, a)
      return a
    }
    this.at = { aFootA: attr('aFootA', 4), aFootB: attr('aFootB', 4), aTop: attr('aTop', 4), aUp: attr('aUp', 2) }
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uShade: this.shade }, transparent: true, depthWrite: false, toneMapped: false, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      polygonOffset: true, polygonOffsetFactor: -2,
    }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.visible = false
  }

  set(spec: FootShadeSpec | undefined): void {
    this.mesh.visible = !!spec
    if (spec) this.shade.value.set(spec.pool, spec.contact)
  }

  begin(): void { this.n = 0 }

  /** One man: his two skates, his chest, and how much wider than a skater he is (a goalie in his pads: 0.5). */
  add(a: FootAt, b: FootAt, top: { x: number; y: number; z: number }, wide = 0): void {
    if (this.n >= this.max) return
    const i = this.n++
    this.at.aFootA.setXYZW(i, a.x, a.z, a.fx, a.fz)
    this.at.aFootB.setXYZW(i, b.x, b.z, b.fx, b.fz)
    this.at.aTop.setXYZW(i, top.x, Math.max(0.3, top.y), top.z, wide)
    this.at.aUp.setXY(i, Math.max(0, a.up), Math.max(0, b.up))
  }

  end(): void {
    this.geo.instanceCount = this.n
    for (const a of Object.values(this.at)) a.needsUpdate = true
  }

  get count(): number { return this.n }

  dispose(): void {
    this.geo.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}
