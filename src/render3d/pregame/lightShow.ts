/**
 * The dark house and what runs in it: the building's lights go down, four of its own lamps turn into moving spots (they
 * light the men and throw their shadows, and since they are the lamps that were there all along no material is built
 * again), soft beams stand under them, and the club's colours and crest lie on the ice as one projected picture.
 * Nothing here changes faster than about once a second.
 */
import * as THREE from 'three'
import { mulberry32 } from '../rng'

type Img = CanvasImageSource & { width: number; height: number }

/** One spot: where it hangs, where it points, how wide (ft across on the ice), how strong (0..1), its colour. */
export interface Spot { x: number; z: number; ax: number; az: number; /** Up in the air (0 = on the ice). */ ay?: number; /** Hung lower than the show's own lamps (ft). */ high?: number; wide: number; k: number; color: THREE.Color; beam: number }
export interface LightState {
  /** 0 = the lights as in play, 1 = the house is dark. */
  dark: number
  /** The seats and the signs, when they do not go with the lamps (else `dark`): they come back a breaker at a time. */
  bowl?: number
  /** The projected picture: how strong, how far through its programme (s). */
  picture: number
  s: number
  /** Which picture: 0 = the crest at centre ice, 1 = one at each end, for whoever looks out from behind a net. */
  scene?: number
  spots: Spot[]
}
/** What the renderer lets the show turn down. */
export interface HouseDials {
  /** The lamps that become moving spots. */
  banks: THREE.SpotLight[]
  /** The building's dimmer (Rink3dRenderer.setHouse); it also sets every lamp's own strength, so it goes first. */
  house: (k: number, club: THREE.Color, turn: number, bowl: number, ice: number) => void
}

const RIG_Y = 84, BEAMS = 10
const CRESTPX = 1024

function crestCanvas(crest: Img | null, name: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = CRESTPX
  const x = c.getContext('2d')!
  if (crest) {
    const k = (CRESTPX * 0.94) / Math.max(crest.width, crest.height), w = crest.width * k, h = crest.height * k
    x.drawImage(crest, (CRESTPX - w) / 2, (CRESTPX - h) / 2, w, h)
  } else {
    x.strokeStyle = '#fff'; x.lineWidth = 34
    x.beginPath(); x.arc(CRESTPX / 2, CRESTPX / 2, CRESTPX * 0.44, 0, 7); x.stroke()
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `900 ${CRESTPX * 0.62}px Arial`
    x.fillText((name.trim()[0] ?? 'H').toUpperCase(), CRESTPX / 2, CRESTPX * 0.53)
  }
  return c
}
function nameCanvas(name: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 2048; c.height = 192
  const x = c.getContext('2d')!, text = name.toUpperCase()
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'
  let px = 170
  do { x.font = `900 ${px}px "Arial Narrow", Arial`; px -= 6 } while (px > 40 && x.measureText(text).width > 1960)
  x.fillText(text, 1024, 102)
  return c
}

const sheet = (c: HTMLCanvasElement): THREE.CanvasTexture => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t }

export class LightShow {
  readonly group = new THREE.Group()
  private readonly u = {
    tCrest: { value: null as THREE.Texture | null }, tName: { value: null as THREE.Texture | null },
    uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uOn: { value: 0 }, uS: { value: 0 }, uKind: { value: 0 }, uScene: { value: 0 },
  }
  private readonly beamMesh: THREE.InstancedMesh
  private readonly beamLook: THREE.InstancedBufferAttribute
  private readonly was: { banks: Array<{ i: number; a: number; p: number; c: THREE.Color; at: THREE.Vector3; to: THREE.Vector3; near: number }> }
  private readonly club = new THREE.Color()

  private crest: Img | null = null
  /** The club's crest, whole, as soon as it has loaded (the show may have started before): a letter stands in only for a club without one. */
  setCrest(crest: Img | null): void {
    if (this.u.tCrest.value && crest === this.crest) return
    this.crest = crest
    this.u.tCrest.value?.dispose()
    this.u.tCrest.value = sheet(crestCanvas(crest, this.name))
  }

  constructor(private readonly d: HouseDials, club: number, accent: number, crest: Img | null, private readonly name: string, seed: number) {
    this.was = {
      banks: d.banks.map((l) => ({ i: l.intensity, a: l.angle, p: l.penumbra, c: l.color.clone(), at: l.position.clone(), to: l.target.position.clone(), near: l.shadow.camera.near })),
    }
    const [a, b] = pair(club, accent)
    this.club.copy(a)
    this.u.uA.value.copy(a)
    this.u.uB.value.copy(b)
    this.u.uKind.value = Math.floor(mulberry32(seed ^ 0x51de)() * 3)
    this.setCrest(crest)
    this.u.tName.value = sheet(nameCanvas(name))
    this.group.add(this.picture())
    const geo = new THREE.CylinderGeometry(0.02, 1, 1, 40, 1, true).translate(0, -0.5, 0)
    this.beamLook = new THREE.InstancedBufferAttribute(new Float32Array(BEAMS * 4), 4)
    geo.setAttribute('look', this.beamLook)
    this.beamMesh = new THREE.InstancedMesh(geo, beamMaterial(), BEAMS)
    this.beamMesh.frustumCulled = false
    this.beamMesh.renderOrder = 5
    this.group.add(this.beamMesh)
    this.group.name = 'pregame-lights'
  }

  /** The picture on the ice: one sheet just over it, light added to light, so a man on it stands dark against it. */
  private picture(): THREE.Mesh {
    const L = 100, W = 42.5, R = 28, shape = new THREE.Shape()
    shape.absarc(L - R, W - R, R, 0, Math.PI / 2, false)
    shape.absarc(-L + R, W - R, R, Math.PI / 2, Math.PI, false)
    shape.absarc(-L + R, -W + R, R, Math.PI, Math.PI * 1.5, false)
    shape.absarc(L - R, -W + R, R, Math.PI * 1.5, Math.PI * 2, false)
    const geo = new THREE.ShapeGeometry(shape, 20)
    geo.rotateX(-Math.PI / 2)
    geo.translate(0, 0.02, 0)
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tCrest; uniform sampler2D tName; uniform vec3 uA; uniform vec3 uB; uniform float uOn; uniform float uS; uniform float uKind; uniform float uScene; varying vec2 vP;
float band(float x, float w) { float f = abs(fract(x) - 0.5) * 2.0, e = fwidth(x) * 2.0 + 0.02; return smoothstep(1.0 - w - e, 1.0 - w + e, f); }
void main() {
  // (the picture is read from the camera's side of the rink, like the crest at centre ice)
  bool ends = uScene > 0.5;
  vec2 p = ends ? vec2(abs(vP.x) - 52.0, vP.y) : vP; float r = length(p), a = atan(p.y, p.x) / 6.2831853, far = length(vP);
  float open = smoothstep(0.0, 1.0, uS / 2.4);                    // it opens from centre ice
  float lit = 1.0 - smoothstep(open * 125.0 - 14.0, open * 125.0, r);
  vec3 c = uA * 0.16;
  if (uKind < 0.5) {                                              // rays, slowly turning, over a ring that travels out
    c += uA * 0.75 * band(a * 14.0 + uS * 0.16, 0.5) * smoothstep(16.0, 44.0, r);
    c += uB * 0.8 * exp(-pow((r - mod(uS * 26.0, 150.0)) / 4.5, 2.0));
  } else if (uKind < 1.5) {                                       // slanted bars running toward both ends
    float x = abs(p.x) - uS * 9.0 + p.y * 0.55;
    c += uA * 0.75 * band(x / 26.0, 0.48);
    c += uB * 0.7 * band(x / 26.0 + 0.36, 0.07);
  } else {                                                        // rings from centre ice, broken into plates
    float q = r / 13.0 - uS * 0.55;
    c += uA * 0.8 * band(q, 0.5) * (0.45 + 0.55 * step(0.5, fract(a * 9.0 + floor(q) * 0.37 + uS * 0.05)));
    c += uB * 0.65 * band(q + 0.44, 0.08);
  }
  // the crest over centre ice, breathing a little; its ground is dark so it reads
  float size = (ends ? 46.0 : 50.0) * (1.0 + 0.025 * sin(uS * 1.3)) * mix(0.7, 1.0, smoothstep(0.4, 2.2, uS));
  // (which way is up: away from the camera by the benches' far side, or away from the net behind which one stands)
  vec2 q = (ends ? vec2(-sign(vP.x) * vP.y, -p.x) : vec2(-p.x, p.y)) / size + 0.5;
  vec4 crest = all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0))) ? texture2D(tCrest, q) : vec4(0.0);
  float ground = 1.0 - smoothstep(size * 0.5, size * 0.56, r), shown = smoothstep(0.6, 1.8, uS);
  c = mix(c, uA * 0.1, ground * shown);
  c += uB * 0.9 * shown * (smoothstep(size * 0.535, size * 0.54, r) - smoothstep(size * 0.56, size * 0.565, r));
  c = mix(c, crest.rgb * 1.15, crest.a * shown);
  // the name, once at each end
  vec2 n = vec2((62.0 - abs(vP.x)) * sign(vP.x) / 58.0 + 0.5, vP.y / 5.6 + 0.5);
  if (!ends && all(greaterThan(n, vec2(0.0))) && all(lessThan(n, vec2(1.0)))) { float t = texture2D(tName, n).a; c = mix(c, vec3(1.05), t * smoothstep(2.0, 3.0, uS)); }
  // it falls off toward the boards, as a projector's light does
  float edge = 1.0 - 0.45 * smoothstep(60.0, 108.0, far);
  gl_FragColor = vec4(c * lit * edge * uOn, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    })
    const m = new THREE.Mesh(geo, mat)
    m.renderOrder = 1
    return m
  }

  private drawn = false
  update(s: LightState): void {
    this.house(s.dark, s.s, s.bowl, s.picture)
    this.u.uOn.value = s.picture
    this.u.uS.value = s.s
    this.u.uScene.value = s.scene ?? 0
    this.group.children[0]!.visible = s.picture > 0.003 || !this.drawn // (once unseen at the start: its program is not built at the cut)
    this.drawn = true
    let n = 0
    s.spots.forEach((p, i) => {
      if (n < BEAMS && p.k * p.beam > 0.004) this.beam(n++, p)
      const l = this.d.banks[i], w = this.was.banks[i]
      if (!l || !w || s.dark < 0.02) return
      const high = p.high ?? RIG_Y
      l.position.set(p.x, high, p.z)
      l.target.position.set(p.ax, p.ay ?? 0, p.az)
      const far = Math.hypot(p.ax - p.x, high - (p.ay ?? 0), p.az - p.z)
      l.angle = Math.atan2(p.wide / 2, far)
      l.penumbra = 0.55
      l.color.copy(p.color)
      l.intensity = w.i * (1 - s.dark) + p.k * 5 * s.dark
      settle(l)
      if (l.shadow.camera.near !== 20) { l.shadow.camera.near = 20; l.shadow.camera.updateProjectionMatrix() }
    })
    this.beamMesh.count = n
    this.beamMesh.instanceMatrix.needsUpdate = true
    this.beamLook.needsUpdate = true
    this.beamMesh.visible = n > 0
  }

  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly v = new THREE.Vector3()
  private beam(i: number, p: Spot): void {
    this.v.set(p.x - p.ax, RIG_Y - (p.ay ?? 0), p.z - p.az)
    const far = this.v.length()
    this.q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.v.normalize())
    this.m.compose(new THREE.Vector3(p.x, RIG_Y, p.z), this.q, new THREE.Vector3(p.wide * 0.42, far, p.wide * 0.42))
    this.beamMesh.setMatrixAt(i, this.m)
    this.beamLook.setXYZW(i, p.color.r, p.color.g, p.color.b, p.k * p.beam)
  }

  /** The house: every light down together (`k` 0 = as in play). */
  private house(k: number, s: number, bowl = k, ice = 0): void {
    const left = 1 - k
    this.d.house(k, this.club, s * 0.5, bowl, ice)
    if (k < 0.02) this.d.banks.forEach((l, i) => {
      const w = this.was.banks[i]!
      l.intensity = w.i; l.angle = w.a; l.penumbra = w.p; l.color.copy(w.c); l.position.copy(w.at); l.target.position.copy(w.to); settle(l)
      if (l.shadow.camera.near !== w.near) { l.shadow.camera.near = w.near; l.shadow.camera.updateProjectionMatrix() }
    })
    else this.d.banks.forEach((l, i) => { l.intensity = this.was.banks[i]!.i * left })
  }

  /** Everything as it was. */
  end(): void {
    this.house(1e-9, 0)
    this.d.house(0, this.club, 0, 0, 0)
    this.group.removeFromParent()
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } })
    this.u.tCrest.value?.dispose()
    this.u.tName.value?.dispose()
  }
}

/** (the scene does not walk its own tree every frame: what moves says so) */
const settle = (l: THREE.SpotLight): void => { l.updateMatrix(); l.updateMatrixWorld(true); l.target.updateMatrix(); l.target.updateMatrixWorld(true) }

/** Light has no navy and no black: the club's colour as a lamp shows it. */
export function vivid(hex: number): THREE.Color {
  const c = new THREE.Color(hex), h = { h: 0, s: 0, l: 0 }
  c.getHSL(h)
  return h.s < 0.12 ? c.setRGB(0.72, 0.8, 0.95) : c.setHSL(h.h, Math.max(0.78, h.s), Math.min(0.56, Math.max(0.42, h.l)))
}
/** What the club's light show is made of. A black, white or grey club shows its second colour first (black and gold: gold, then white). */
export function pair(club: number, accent: number): [THREE.Color, THREE.Color] {
  const sat = (v: number): number => new THREE.Color(v).getHSL({ h: 0, s: 0, l: 0 }).s
  const dull = new THREE.Color(club).getHSL({ h: 0, s: 0, l: 0 }).l < 0.02 || sat(club) < 0.2
  return dull && sat(accent) > 0.3 ? [vivid(accent), new THREE.Color(0.85, 0.92, 1)] : [vivid(club), second(club, accent)]
}
/** The second colour, as long as it can be told from the first; else a clean cool white. */
export function second(hex: number, accent: number): THREE.Color {
  const a = vivid(hex), b = vivid(accent)
  return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > 0.55 ? b : new THREE.Color(0.85, 0.92, 1)
}

function beamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 look; varying vec4 vLook; varying float vFar; varying float vDown; varying vec3 vN; varying vec3 vE;
void main() {
  vLook = look; vDown = -position.y;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  // (the side of a cone this thin faces straight out)
  vN = normalize(mat3(modelMatrix * instanceMatrix) * vec3(position.x, 0.0, position.z) + vec3(1e-5));
  vE = cameraPosition - w.xyz;
  // (close by it is only haze over the picture: a beam is for looking at from across the rink)
  vFar = smoothstep(18.0, 75.0, length(vE));
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: `varying float vFar; varying vec4 vLook; varying float vDown; varying vec3 vN; varying vec3 vE;
void main() {
  // thickest through the middle, nothing at the rim; strong at the lamp, thinned out by the time it is down
  float mid = abs(dot(normalize(vN), normalize(vE)));
  float a = mid * mid * mix(0.5, 0.05, smoothstep(0.0, 0.9, vDown)) * smoothstep(0.0, 0.03, vDown) * (1.0 - smoothstep(0.86, 1.0, vDown));
  gl_FragColor = vec4(vLook.rgb * a * vLook.w * vFar, 1.0);
}`,
  })
}
