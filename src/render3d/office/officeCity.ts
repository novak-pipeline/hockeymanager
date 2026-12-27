// The Office — the street window (round 5): the club's city across the street, by the day's light and weather.
//
// Drawn, not modelled: a sky, a ground and a few hundred boxes whose windows are painted in the shader, so it costs two
// draws and no textures. The skyline comes from the city's name (its own seed, never the sim's), so a club's window
// always shows the same street. Office space (metres, y up): the window is in the wall at z = +3, looking to +z, the
// street about eighteen metres below the floor.
import * as THREE from 'three'
import type { OfficeMood } from './officeMood'

const STREET_Y = -18
const FAR = 360

interface Palette { zenith: number; horizon: number; ground: number; facade: number; lit: number; key: number; stars: number; cloud: number }
const PALETTES: Record<string, Palette> = {
  'day-clear': { zenith: 0x3f79c4, horizon: 0xc9dcec, ground: 0x6f7274, facade: 1.0, lit: 0.04, key: 1.0, stars: 0, cloud: 0.35 },
  'day-cloud': { zenith: 0x8c99a8, horizon: 0xc6ccd2, ground: 0x5f6264, facade: 0.72, lit: 0.14, key: 0.15, stars: 0, cloud: 0.9 },
  'day-rain': { zenith: 0x6a7480, horizon: 0x9aa4ad, ground: 0x44494d, facade: 0.5, lit: 0.3, key: 0.0, stars: 0, cloud: 1 },
  'day-snow': { zenith: 0xa3adb8, horizon: 0xd3d9de, ground: 0xc4cad0, facade: 0.7, lit: 0.22, key: 0.05, stars: 0, cloud: 1 },
  'evening-clear': { zenith: 0x0a1530, horizon: 0x453d4a, ground: 0x0c0e14, facade: 0.055, lit: 0.42, key: 0.0, stars: 1, cloud: 0.15 },
  'evening-cloud': { zenith: 0x11182a, horizon: 0x3c3a48, ground: 0x0b0d12, facade: 0.05, lit: 0.42, key: 0.0, stars: 0, cloud: 0.7 },
  'evening-rain': { zenith: 0x0e1420, horizon: 0x2c2f3a, ground: 0x0a0c10, facade: 0.04, lit: 0.4, key: 0.0, stars: 0, cloud: 0.8 },
  'evening-snow': { zenith: 0x1a2032, horizon: 0x474553, ground: 0x34384a, facade: 0.06, lit: 0.42, key: 0.0, stars: 0, cloud: 0.8 },
}

function rng(seed: string): () => number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) }
  let s = (h >>> 0) % 2147483646 + 1
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/** Blocks of the skyline: x, z of the middle, width, depth, height above the street, a tint 0–1. Exported for the test. */
export function skyline(city: string): Array<{ x: number; z: number; w: number; d: number; h: number; tint: number; seed: number }> {
  const r = rng(`${city}|skyline`)
  const out: ReturnType<typeof skyline> = []
  // rows of blocks going away from the window: the first across the street and low enough to see over, then taller
  const downtown = -60 + r() * 120
  for (let row = 0; row < 9; row++) {
    const z = 44 + row * 32
    const half = 40 + z * 1.15
    for (let x = -half; x < half;) {
      const w = 13 + r() * 17
      if (r() > 0.12) {
        const near = Math.exp(-(((x - downtown) / 75) ** 2))
        const tall = row < 1 ? 9 + r() * 9 : 12 + r() * 16 + near * (12 + row * 7) * r() * 1.6
        out.push({ x: x + w / 2, z: z + r() * 8, w: w - 1.5, d: 16 + r() * 8, h: tall, tint: r(), seed: Math.floor(r() * 1000) })
      }
      x += w + (r() < 0.18 ? 12 : 1.5)
    }
  }
  return out
}

const SKY_FRAG = `
  varying vec3 vDir; uniform vec3 zenith, horizon; uniform float stars, cloud, seedv; uniform vec3 sunCol; uniform float sunAmt;
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32 + seedv); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.0, k = 0.5; for (int i = 0; i < 5; i++){ a += k * vn(p); p = p * 2.03 + 7.1; k *= 0.5; } return a; }
  void main(){
    vec3 d = normalize(vDir); float up = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(horizon, zenith, pow(up, 0.55));
    vec2 q = d.xz / (d.y + 0.16) * 1.1;
    float n = smoothstep(0.62 - cloud * 0.42, 0.95 - cloud * 0.15, fbm(q + seedv));
    vec3 cc = mix(horizon * 1.05, vec3(dot(horizon, vec3(0.333))) * 1.25, 0.5);
    c = mix(c, cc, n * 0.75 * smoothstep(0.0, 0.12, d.y));
    if (stars > 0.0) { vec2 g = floor(d.xy * 260.0); float s = step(0.9965, h21(g)); c += vec3(0.75, 0.8, 1.0) * s * stars * smoothstep(0.12, 0.4, up) * 0.5; }
    gl_FragColor = vec4(c * GAIN, 1.0);
  }`

const B_VERT = `
  attribute vec4 aInfo; varying vec3 vP; varying vec3 vN; flat varying vec4 vInfo; varying float vDist; varying vec3 vSize;
  void main(){
    vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vP = position * vSize; vN = normal; vInfo = aInfo;
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vDist = w.z;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

const B_FRAG = `
  varying vec3 vP; varying vec3 vN; flat varying vec4 vInfo; varying float vDist; varying vec3 vSize;
  uniform vec3 horizon, keyDir; uniform float facade, lit, key, snow;
  float h(vec2 p){ p = fract(p * vec2(0.3183, 0.3679) + vInfo.y * 0.137); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 17.0); }
  void main(){
    vec3 brick = vec3(0.17, 0.085, 0.06), stone = vec3(0.3, 0.27, 0.23), glassy = vec3(0.1, 0.15, 0.2), dark = vec3(0.09, 0.095, 0.11);
    float t = vInfo.x; vec3 base = t < 0.3 ? brick : t < 0.6 ? stone : t < 0.82 ? glassy : dark;
    base *= 0.85 + 0.3 * fract(vInfo.y * 0.731);
    vec3 c; vec3 glow = vec3(0.0);
    float shade = 0.42 + 0.58 * key * max(dot(vN, keyDir), 0.0) + 0.3 * (1.0 - key);
    if (vN.y > 0.5) { c = mix(base * 0.55, vec3(0.86, 0.9, 0.96), snow) * (0.75 + 0.4 * key); }
    else {
      float u = abs(vN.x) > 0.5 ? vP.z : vP.x; float v = vP.y + vSize.y * 0.5;
      float pw = t < 0.6 ? 2.6 : 1.9, ph = 3.4;
      vec2 cell = vec2(floor(u / pw), floor(v / ph)); vec2 f = vec2(fract(u / pw), fract(v / ph));
      float aa = clamp(fwidth(u / pw) * 1.2, 0.02, 0.5);
      float wx = smoothstep(0.2 - aa, 0.2 + aa, f.x) * (1.0 - smoothstep(0.8 - aa, 0.8 + aa, f.x));
      float wy = smoothstep(0.22 - aa, 0.22 + aa, f.y) * (1.0 - smoothstep(0.8 - aa, 0.8 + aa, f.y));
      float win = wx * wy * step(ph, v) * step(v, vSize.y - 1.2);
      float on = step(1.0 - lit, h(cell + step(0.5, abs(vN.x)) * 91.0));
      // floor lines and a darker foot: a wall has a scale
      base *= (0.9 + 0.1 * smoothstep(0.0, 0.1, f.y)) * (0.72 + 0.28 * smoothstep(0.0, 22.0, v));
      c = mix(base * shade, vec3(0.05, 0.075, 0.105) * (0.6 + key), win * 0.8);
      vec3 warm = mix(vec3(1.0, 0.63, 0.3), vec3(0.85, 0.9, 1.0), step(0.78, h(cell + 13.0)));
      glow = warm * win * on * (0.35 + 0.65 * h(cell + 5.0));
      // shopfronts along the street
      float shop = (1.0 - step(ph, v)) * step(0.4, v) * step(0.35, h(vec2(floor(u / 6.0), 3.0)));
      glow += vec3(1.0, 0.72, 0.42) * shop * lit * 1.6;
      float cap = step(vSize.y - 0.5, v); c = mix(c, vec3(0.86, 0.9, 0.96) * (0.6 + 0.4 * key), cap * snow);
    }
    c = c * facade + glow * GLOW;
    float fog = 1.0 - exp(-max(vDist - 30.0, 0.0) / FOGD);
    c = mix(c, horizon * GAIN, fog * 0.86);
    gl_FragColor = vec4(c, 1.0);
  }`

export class OfficeCity {
  readonly group = new THREE.Group()
  private sky: THREE.ShaderMaterial
  private blocks: THREE.ShaderMaterial
  private ground: THREE.MeshBasicMaterial
  private fall: THREE.Points
  private fallMat: THREE.ShaderMaterial

  constructor(city: string) {
    const r = rng(`${city}|sky`)
    this.sky = new THREE.ShaderMaterial({
      name: 'street_sky', side: THREE.BackSide, depthWrite: false, defines: { GAIN: '1.0' },
      uniforms: { zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, stars: { value: 0 }, cloud: { value: 0 }, seedv: { value: r() * 9 }, sunCol: { value: new THREE.Color(0xfff2dc) }, sunAmt: { value: 0 } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: SKY_FRAG,
    })
    const dome = new THREE.Mesh(new THREE.SphereGeometry(FAR, 32, 16, 0, Math.PI, 0, Math.PI / 2 + 0.12), this.sky)
    dome.name = 'street-sky'; dome.renderOrder = -5
    this.group.add(dome)

    this.ground = new THREE.MeshBasicMaterial({ name: 'street_ground', color: 0x555555 })
    const g = new THREE.Mesh(new THREE.PlaneGeometry(FAR * 2, FAR), this.ground)
    g.rotation.x = -Math.PI / 2; g.position.set(0, STREET_Y, FAR / 2 + 4)
    this.group.add(g)

    const list = skyline(city)
    const box = new THREE.BoxGeometry(1, 1, 1)
    const info = new Float32Array(list.length * 4)
    list.forEach((b, i) => { info[i * 4] = b.tint; info[i * 4 + 1] = b.seed })
    box.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4))
    this.blocks = new THREE.ShaderMaterial({
      name: 'street_blocks', defines: { GAIN: '1.0', GLOW: '1.0', FOGD: '420.0' },
      uniforms: { horizon: { value: new THREE.Color() }, keyDir: { value: new THREE.Vector3(0.55, 0.6, -0.58).normalize() }, facade: { value: 1 }, lit: { value: 0 }, key: { value: 1 }, snow: { value: 0 } },
      vertexShader: B_VERT, fragmentShader: B_FRAG,
    })
    const im = new THREE.InstancedMesh(box, this.blocks, list.length)
    im.name = 'street-blocks'
    const m = new THREE.Matrix4(), q = new THREE.Quaternion()
    list.forEach((b, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, STREET_Y + b.h / 2, b.z), q, new THREE.Vector3(b.w, b.h, b.d))))
    im.computeBoundingSphere()
    this.group.add(im)

    // rain or snow, between the glass and the far side of the street
    const N = 1400, at = new Float32Array(N * 3), sp = new Float32Array(N)
    for (let i = 0; i < N; i++) { at[i * 3] = -14 + r() * 32; at[i * 3 + 1] = r() * 18; at[i * 3 + 2] = 3.9 + r() * r() * 26; sp[i] = r() }
    const fg = new THREE.BufferGeometry()
    fg.setAttribute('position', new THREE.BufferAttribute(at, 3))
    fg.setAttribute('aS', new THREE.BufferAttribute(sp, 1))
    this.fallMat = new THREE.ShaderMaterial({
      name: 'street_fall', transparent: true, depthWrite: false,
      uniforms: { t: { value: 0 }, rain: { value: 0 }, tone: { value: new THREE.Color() }, px: { value: 900 } },
      vertexShader: `attribute float aS; uniform float t, rain, px; varying float vA;
        void main(){ vec3 p = position; float v = mix(0.9 + aS * 0.7, 9.0 + aS * 3.0, rain);
          p.y = mod(p.y - t * v, 18.0) - 7.0; p.x += (1.0 - rain) * sin(t * 0.7 + aS * 40.0) * 0.5 + rain * p.y * 0.05;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(px * mix(0.035 + aS * 0.03, 0.3, rain) / -mv.z, 1.0, 64.0); vA = mix(0.85, 0.22, rain); }`,
      fragmentShader: `uniform float rain; uniform vec3 tone; varying float vA;
        void main(){ vec2 d = gl_PointCoord - 0.5; float a = mix(1.0 - smoothstep(0.2, 0.5, length(d)), (1.0 - smoothstep(0.012, 0.035, abs(d.x + d.y * 0.05))) * (1.0 - smoothstep(0.3, 0.5, abs(d.y))), rain);
          if (a < 0.01) discard; gl_FragColor = vec4(tone, a * vA); }`,
    })
    this.fall = new THREE.Points(fg, this.fallMat)
    this.fall.frustumCulled = false
    this.group.add(this.fall)
    this.group.traverse((o) => { o.castShadow = false; o.receiveShadow = false })
    this.setMood({ light: 'day', sky: 'clear', snowOnRoofs: false })
  }

  setMood(m: Pick<OfficeMood, 'light' | 'sky' | 'snowOnRoofs'>): void {
    const p = PALETTES[`${m.light}-${m.sky}`]!
    const day = m.light === 'day'
    const u = this.sky.uniforms
    u.zenith!.value.setHex(p.zenith); u.horizon!.value.setHex(p.horizon)
    u.stars!.value = p.stars; u.cloud!.value = p.cloud
    // a day outside is brighter than the room it lights; the sky's own exposure, not a filter
    const gain = day ? (m.sky === 'clear' ? 2.6 : 2.1) : 0.9
    u.zenith!.value.multiplyScalar(gain); u.horizon!.value.multiplyScalar(gain)
    const b = this.blocks.uniforms
    b.horizon!.value.copy(u.horizon!.value)
    b.facade!.value = p.facade * (day ? 1.15 : 0.9); b.lit!.value = p.lit; b.key!.value = p.key; b.snow!.value = m.snowOnRoofs ? 1 : 0
    this.ground.color.setHex(m.snowOnRoofs && day ? 0xc4cad0 : p.ground).multiplyScalar(day ? 1.6 : 1)
    this.fall.visible = m.sky === 'rain' || m.sky === 'snow'
    this.fallMat.uniforms.rain!.value = m.sky === 'rain' ? 1 : 0
    this.fallMat.uniforms.tone!.value.setHex(m.sky === 'rain' ? 0xb8c4d0 : 0xf2f5fa).multiplyScalar(day ? 2.2 : 0.35)
  }

  /** Something is coming down outside. */
  get falling(): boolean { return this.fall.visible }

  /** Rain and snow fall; everything else outside stands still. `still` for reduced motion. */
  update(t: number, pixelHeight: number, still: boolean): void {
    if (!this.fall.visible) return
    this.fallMat.uniforms.t!.value = still ? 3.7 : t
    this.fallMat.uniforms.px!.value = pixelHeight
  }

  dispose(): void {
    this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose() })
  }
}
