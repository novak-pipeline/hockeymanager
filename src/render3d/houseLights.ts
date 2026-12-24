/**
 * What still shines in a dark building: over the last row a ring of suites and concourse doors, exit signs above the doors,
 * a breath of light up the outer wall for the roof steel to stand against, and phones in the hands of the crowd. All of it
 * dim: it says how big the house is and never pulls the eye off the ice. Two draw calls.
 */
import * as THREE from 'three'
import { sweptMesh } from './arenaFit'
import { mulberry32 } from './rng'

/** The ring over the upper deck: how far out from the boards it stands, its foot, its rooms' height, and the wall over it (ft). */
export const HOUSE_RING = { o: 117.5, y0: 68, rooms: 11, top: 104, leanFt: 6 } as const
/** How bright the ring is. */
const HOUSE_LEVEL = 0.3
/** Feet of wall one picture covers. */
const TILE_FT = 160

/** One stretch of the ring: suites two by two, a concourse door between, exit signs, and the wall going up into the dark. */
function ringCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 512
  const x = c.getContext('2d')!, rng = mulberry32(0xb0b), W = c.width, H = c.height, px = W / TILE_FT
  const foot = H, head = H - (HOUSE_RING.rooms / (HOUSE_RING.top - HOUSE_RING.y0)) * H
  const up = x.createLinearGradient(0, head, 0, 0)
  up.addColorStop(0, '#2a2f39')
  up.addColorStop(0.35, '#161a21')
  up.addColorStop(1, '#07080b')
  x.fillStyle = up
  x.fillRect(0, 0, W, H)
  // the wall's own ribs, and a cool pool of light from a fitting between each pair
  for (let i = 0; i < 20; i++) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(i * (W / 20), 0, 5, head) }
  for (let i = 0; i < 10; i++) {
    const cx = (i + 0.5) * (W / 10), g = x.createRadialGradient(cx, head - 8, 2, cx, head - 8, 90)
    g.addColorStop(0, 'rgba(150,165,195,.30)'); g.addColorStop(1, 'rgba(150,165,195,0)')
    x.fillStyle = g
    x.fillRect(cx - 90, head - 100, 180, 100)
  }
  x.fillStyle = '#0b0c0f'
  x.fillRect(0, head, W, foot - head)
  const person = (cx: number, base: number, h: number): void => {
    x.fillStyle = 'rgba(5,6,8,.92)'
    x.beginPath(); x.roundRect(cx - h * 0.15, base - h * 0.82, h * 0.3, h * 0.82, h * 0.1); x.fill()
    x.beginPath(); x.arc(cx, base - h * 0.9, h * 0.095, 0, 7); x.fill()
  }
  const y = head + 0.8 * px, h = 7.4 * px
  for (let k = 0; k < 4; k++) {
    const x0 = k * 40 * px
    // a door to the concourse, warm down the corridor
    const dx = x0 + 2 * px, dw = 9 * px, g = x.createLinearGradient(dx, 0, dx + dw, 0)
    g.addColorStop(0, '#3f3222'); g.addColorStop(0.45, '#94764c'); g.addColorStop(1, '#352a1c')
    x.fillStyle = g
    x.fillRect(dx, y + 1.6 * px, dw, foot - y)
    if (k !== 2) person(dx + dw * (0.3 + 0.4 * rng()), foot - 1.2 * px, 5.8 * px)
    // the sign over it
    x.fillStyle = '#3fd08a'
    x.fillRect(dx + dw / 2 - 1.3 * px, y - 0.1 * px, 2.6 * px, 1.1 * px)
    x.fillStyle = '#08301d'
    x.font = `900 ${px * 0.95}px Arial`
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText('EXIT', dx + dw / 2, y + 0.5 * px)
    // two suites: glass front, a lamp or two, a screen, people at the rail; now and then an empty one
    for (let s = 0; s < 2; s++) {
      const sx = x0 + (13 + s * 13.2) * px, sw = 12.2 * px, lit = rng() < 0.22 ? 0.12 : 0.4 + 0.6 * rng(), warm = 24 + rng() * 18
      const r = x.createLinearGradient(0, y, 0, y + h)
      r.addColorStop(0, `hsl(${warm},30%,${6 + 27 * lit}%)`)
      r.addColorStop(1, `hsl(${warm},26%,${3 + 10 * lit}%)`)
      x.fillStyle = r
      x.fillRect(sx, y, sw, h)
      if (lit > 0.2) {
        for (let j = 0; j < 3; j++) { x.fillStyle = `hsla(${warm + 10},70%,80%,${0.8 * lit})`; x.fillRect(sx + (2 + j * 3.6) * px, y + 0.5 * px, 1.1 * px, 0.35 * px) }
        if (rng() < 0.7) { x.fillStyle = `rgba(110,150,205,${0.5 + 0.4 * rng()})`; x.fillRect(sx + (1 + rng() * 6) * px, y + 2 * px, 3.2 * px, 1.8 * px) }
        for (let j = 0, n = 1 + Math.floor(rng() * 4); j < n; j++) person(sx + (1.4 + rng() * 9.4) * px, y + h, (4.6 + rng()) * px)
      }
      x.fillStyle = '#0b0c0f'
      x.fillRect(sx + sw / 2 - 2, y, 4, h)
    }
  }
  return c
}

export interface PhoneSeat { x: number; y: number; z: number; ry: number }

/** `seats`: everybody's; a few of them, picked here, have their phone out. */
export class HouseLights {
  readonly group = new THREE.Group()
  private readonly time = { value: 0 }
  private readonly lit = { value: 1 }
  private readonly map: THREE.CanvasTexture
  private readonly wall: THREE.MeshBasicMaterial

  constructor(total: number, seats: readonly PhoneSeat[], anisotropy: number) {
    this.map = new THREE.CanvasTexture(ringCanvas())
    this.map.colorSpace = THREE.SRGBColorSpace
    this.map.wrapS = THREE.RepeatWrapping
    this.map.anisotropy = anisotropy
    const R = HOUSE_RING
    this.wall = new THREE.MeshBasicMaterial({ map: this.map, side: THREE.DoubleSide, fog: false, color: new THREE.Color().setScalar(HOUSE_LEVEL) })
    this.group.add(sweptMesh([{ o: R.o, y: R.y0 }, { o: R.o + R.leanFt, y: R.top }], this.wall, 0, total / Math.round(total / TILE_FT)))
    this.group.add(this.phones(seats))
  }

  /** Small cool screens, held up at the chest: each comes on for a while, then goes back in the pocket. */
  private phones(seats: readonly PhoneSeat[]): THREE.Points {
    const rng = mulberry32(0x9403e), pos: number[] = [], die: number[] = []
    for (const s of seats) {
      if (s.y < 12 || rng() > 0.022) continue // (the first rows are near the camera: no lit screen there)
      pos.push(s.x + Math.sin(s.ry) * 0.9, s.y + 2.7 + rng() * 0.5, s.z + Math.cos(s.ry) * 0.9)
      die.push(rng(), Math.sin(s.ry), Math.cos(s.ry))
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('die', new THREE.Float32BufferAttribute(die, 3))
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uLit: this.lit, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 die; uniform float uTime; uniform float uPx; varying float vOn;
void main() {
  vec4 p = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  float size = 0.24 * uPx * projectionMatrix[1][1] / max(-p.z, 1.0);
  // (never smaller than a pixel or so: it dims instead, and does not sparkle as the camera pans)
  gl_PointSize = max(size, 1.6);
  float t = fract(uTime / (38.0 + 50.0 * die.x) + die.x * 7.0);
  float shown = dot(normalize(cameraPosition.xz - position.xz), die.yz); // the screen faces him: from the ice only its glow on his hands
  vOn = smoothstep(0.0, 0.015, t) * smoothstep(0.62, 0.6, t) * min(1.0, size * size / 2.56) * mix(1.0, 0.45, smoothstep(-0.2, 0.6, shown));
  if (vOn < 0.004) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}`,
      fragmentShader: `uniform float uLit; varying float vOn;
void main() {
  vec2 q = abs(gl_PointCoord - 0.5) * vec2(1.7, 1.0);
  float a = smoothstep(0.5, 0.38, max(q.x, q.y));
  gl_FragColor = vec4(vec3(0.13, 0.16, 0.21) * a * vOn * uLit, 1.0);
}`,
    })
    const pts = new THREE.Points(g, m)
    const size = new THREE.Vector2()
    pts.onBeforeRender = (r) => { m.uniforms.uPx!.value = (r.getRenderTarget()?.height ?? r.getDrawingBufferSize(size).y) * 0.5 }
    pts.frustumCulled = false
    pts.renderOrder = 1.5
    return pts
  }

  update(time: number): void { this.time.value = time }

  /** The goal show on the outer wall: the club's colour washed up it (`on` 0 = as always). */
  show(colour: THREE.Color, on: number): void {
    this.wall.color.setScalar(HOUSE_LEVEL * (1 - 0.7 * (1 - this.level))).lerp(this.tint.copy(colour).multiplyScalar(2.2).addScalar(HOUSE_LEVEL * 0.5), on * 0.8)
  }
  private readonly tint = new THREE.Color()
  /** How far the house is up; doors and suites keep 30%. */
  level = 1

  dispose(): void { this.map.dispose() }
}

/** 1 = as in play, 0 = dark. `stands`: people and building; `signs`: ribbon board and the club-colour bands; `rig`: the lamps on the ice and the men. */
export interface HouseState { stands: number; signs: number; rig: number }

/** The building's dimmer: remembers each surface's colour as built and turns them down together. All at 1 is what was built, to the bit. */
export class HouseDimmer {
  private readonly parts = new Map<THREE.Material & { color: THREE.Color }, { as: THREE.Color; least: number }>()
  private level = 1
  /** `least`: how much of it stays on in a dark house. Say it again when its own colour changes. */
  keep<T extends THREE.Material & { color: THREE.Color }>(m: T, least = 0): T {
    this.parts.set(m, { as: m.color.clone(), least })
    return m
  }
  set(level: number): void {
    if (level === this.level) return
    this.level = level
    for (const [m, p] of this.parts) m.color.copy(p.as).multiplyScalar(1 - (1 - p.least) * (1 - level))
  }
}
