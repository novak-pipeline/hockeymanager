/**
 * The ice sheet's surface, drawn in its shader over the painted canvas (iceCanvas.ts), matched to broadcast footage
 * (2026-12-22): hairline skate cuts that show white across the paint and as faint grey on bare ice, snow hazing the
 * busy areas as the period goes on, and the dasher boards' soft, vertically smeared reflection at the foot of the wall.
 *
 * GPU only: a few texture reads per ice pixel, no second pass over the scene (so nothing pixelated or blocky, which is
 * why the old mirror and light panels were turned off by the owner, 2026-12-14; men are not reflected).
 */
import * as THREE from 'three'
import { RINK_CORNER_R, RINK_HALF_L, RINK_HALF_W } from './iceCanvas'
import { mulberry32 } from './rng'

/** Feet of ice one scratch tile covers. */
const TILE_FT = 26
const SIZE = 1024

export interface IceSurfaceSpec {
  /** Skate cuts and snow at the end of a period (0 = a fresh flood, 1 = heavy). */
  wear: number
  /** How white the sheet is (1 = as painted). A TV picture's ice is light grey, so a white sweater still reads on it. */
  tone?: number
  /** Strength of the boards' reflection at a grazing view. */
  boards: number
}

/**
 * Tileable skate marks. R: the cut's white snow edge, G: the dark groove, B: loose snow (soft patches and specks).
 * Mostly long shallow curves; some hockey stops (a fan of short parallel scrapes).
 */
export function buildScratchCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get 2D context for ice scratches')
  const rng = mulberry32(0x5ca7c4)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, SIZE, SIZE)
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'
  const px = SIZE / TILE_FT
  /** Draw at every wrap that can reach the tile. */
  const wrapped = (draw: (ox: number, oy: number) => void): void => {
    for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) draw(ox, oy)
  }
  const arc = (x: number, y: number, r: number, a: number, sweep: number, color: string, width: number): void => {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    wrapped((ox, oy) => {
      ctx.beginPath()
      ctx.arc(x + ox - Math.cos(a) * r, y + oy - Math.sin(a) * r, r, a, a + sweep, sweep < 0)
      ctx.stroke()
    })
  }
  for (let i = 0; i < 46; i++) {
    const x = rng() * SIZE, y = rng() * SIZE, r = (1.2 + rng() * 3.4) * px, v = Math.round(16 + rng() * 26)
    wrapped((ox, oy) => {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r)
      g.addColorStop(0, `rgba(0,0,${v},1)`)
      g.addColorStop(1, 'rgba(0,0,0,1)')
      ctx.fillStyle = g
      ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2)
    })
  }
  for (let i = 0; i < 520; i++) {
    const x = rng() * SIZE, y = rng() * SIZE, a = rng() * Math.PI * 2
    // a glide's edge: a long arc, 2-9 ft
    const r = (6 + rng() * rng() * 60) * px
    const sweep = ((1.5 + rng() * 6.5) * px) / r * (rng() < 0.5 ? -1 : 1)
    const v = Math.round(50 + rng() * rng() * 190)
    const w = 0.7 + rng() * 1.1
    arc(x, y, r, a, sweep, `rgb(${v},0,0)`, w)
    if (rng() < 0.45) arc(x + 1.4, y + 1.1, r, a, sweep, `rgb(0,${Math.round(v * 0.9)},0)`, w * 0.9)
  }
  for (let i = 0; i < 1500; i++) {
    // chips and flecks of snow
    const v = Math.round(60 + rng() * rng() * 195), r = 0.5 + rng() * rng() * 1.9
    ctx.fillStyle = `rgb(${v},0,0)`
    ctx.beginPath()
    ctx.arc(rng() * SIZE, rng() * SIZE, r, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 15; i++) {
    // a hockey stop: many short scrapes side by side, snow thrown along them
    const x = rng() * SIZE, y = rng() * SIZE, a = rng() * Math.PI * 2, r = (3 + rng() * 6) * px
    const n = 6 + Math.floor(rng() * 9)
    for (let k = 0; k < n; k++) {
      const off = (k - n / 2) * (1.5 + rng() * 2.2)
      const v = Math.round(60 + rng() * 120)
      arc(x + Math.cos(a) * off, y + Math.sin(a) * off, r, a, ((0.5 + rng() * 1.6) * px) / r, `rgb(${v},0,${Math.round(v * 0.45)})`, 0.8 + rng() * 1.6)
    }
  }
  return canvas
}

/** The sheet's uniforms (Arena owns one set; the values are the art style's and the clock's). */
export class IceSurface {
  readonly uniforms = {
    tScratch: { value: null as THREE.Texture | null },
    tBoards: { value: null as THREE.Texture | null },
    /** The marks this game has made (iceWear.ts), and whether there are any to read. */
    tSheet: { value: null as THREE.Texture | null },
    uSheet: { value: 0 },
    /** x: wear now, y: boards' reflection, z: boards texture period (ft), w: how white the sheet is. */
    uSurface: { value: new THREE.Vector4(0, 0, 96, 1) },
  }
  private spec: IceSurfaceSpec = { wear: 0, boards: 0 }
  private period01 = 0
  private boardShare = 1

  constructor(anisotropy: number) {
    const t = new THREE.CanvasTexture(buildScratchCanvas())
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = anisotropy
    this.uniforms.tScratch.value = t
  }

  setSpec(spec: IceSurfaceSpec): void {
    this.spec = spec
    this.apply()
  }

  /** How far through the period it is (0 = just flooded): the cuts and the snow build up. */
  setPeriodProgress(p: number): void {
    this.period01 = Math.max(0, Math.min(1, p))
    this.apply()
  }

  private apply(): void {
    this.uniforms.uSurface.value.x = iceWearAt(this.spec.wear, this.period01)
    this.uniforms.uSurface.value.y = this.spec.boards * this.boardShare
    this.uniforms.uSurface.value.w = this.spec.tone ?? 1
  }

  /** A slower machine shows less of the boards in the ice, down to none (qualityLadder.ts). */
  setBoardShare(k: number): void {
    this.boardShare = k
    this.apply()
  }

  dispose(): void {
    this.uniforms.tScratch.value?.dispose()
  }
}

/** Wear on the sheet `p` of the way through a period: marked within a shift or two, heavy by the end. */
export function iceWearAt(wear: number, p: number): number {
  return wear * (0.16 + 0.84 * Math.sqrt(Math.max(0, Math.min(1, p))))
}

/** "12:34" left on the clock → how far through a period of `lengthS` it is (null if it is not a clock). */
export function periodProgress(clock: string, lengthS = 1200): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(clock)
  if (!m) return null
  return Math.max(0, Math.min(1, 1 - (Number(m[1]) * 60 + Number(m[2])) / lengthS))
}

const f = (n: number): string => n.toFixed(4)

export const ICE_SURFACE_PARS = `
uniform sampler2D tScratch;
uniform sampler2D tBoards;
uniform sampler2D tSheet;
uniform float uSheet;
uniform vec4 uSurface;
// what the surface does to the shine: x cut or snowy here (dulls it), y a cut's bright edge
vec2 iceTop = vec2(0.0);
// How far along the boards (ft, as rinkShape.ts lays the dasher's texture) the wall point h is.
float boardsArc(vec2 h) {
  const vec2 c = vec2(${f(RINK_HALF_L - RINK_CORNER_R)}, ${f(RINK_HALF_W - RINK_CORNER_R)});
  const float r = ${f(RINK_CORNER_R)};
  const float q = ${f((RINK_CORNER_R * Math.PI) / 2)};
  vec2 s = vec2(h.x < 0.0 ? -1.0 : 1.0, h.y < 0.0 ? -1.0 : 1.0);
  vec2 d = max(abs(h) - c, 0.0);
  float a = atan(d.y, d.x) * r; // 0 on the end boards, q on the side boards
  float base = 2.0 * c.x + 2.0 * q + 2.0 * c.y;
  if (d.y <= 0.0) return s.x > 0.0 ? base + 2.0 * c.x + 2.0 * q + c.y + h.y : base - c.y - h.y; // the end boards
  if (s.y > 0.0) return s.x > 0.0 ? a + (d.x > 0.0 ? 0.0 : c.x - h.x) : 2.0 * c.x + 2.0 * q - a - (d.x > 0.0 ? 0.0 : c.x + h.x);
  return s.x < 0.0 ? base + a + (d.x > 0.0 ? 0.0 : c.x + h.x) : base + 2.0 * c.x + 2.0 * q - a - (d.x > 0.0 ? 0.0 : c.x - h.x);
}
`

/** After the painted sheet is read: cuts and snow over the paint. */
export const ICE_SURFACE_MAP = `
#ifdef USE_ROUGHNESSMAP
{
  // the paint lies an inch down in clear ice: seen from low it slides under the marks on top
  vec3 look = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
  vec2 bent = look.xz * 0.76 / sqrt(max(1.0 - 0.58 * dot(look.xz, look.xz), 0.2));
  vec2 deep = vMapUv - vec2(bent.x, -bent.y) * 0.09 / vec2(${f(RINK_HALF_L * 2)}, ${f(RINK_HALF_W * 2)});
  diffuseColor.rgb = texture2D(map, deep).rgb * diffuse;
  vec2 ft = vMapUv * vec2(${f(RINK_HALF_L * 2)}, ${f(RINK_HALF_W * 2)});
  // where play happens (the worn map, blurred until the single marks are gone)
  float busy = smoothstep(0.235, 0.40, textureLod(roughnessMap, vMapUv, 5.0).g);
  vec3 a = texture2D(tScratch, ft / ${f(TILE_FT)}).rgb;
  // the same marks turned and stretched, so no tile shows
  vec3 b = texture2D(tScratch, mat2(0.819, 0.574, -0.574, 0.819) * ft / ${f(TILE_FT * 1.63)} + 0.37).rgb;
  float k = uSurface.x * mix(0.45, 1.0, busy) * mix(1.0, 0.55, uSheet);
  float cut = clamp(max(a.r, b.r) + 0.5 * min(a.r, b.r), 0.0, 1.0);
  float snow = clamp((a.b + b.b) * 1.5, 0.0, 1.0);
  // this period's own marks: single cuts stand out against the ice round them, and where hundreds have crossed it is frosted
  vec2 here = texture2D(tSheet, vMapUv).rg * uSheet, around = textureLod(tSheet, vMapUv, 4.5).rg * uSheet;
  float fresh = clamp((here.r - around.r * 0.8) * 2.1, 0.0, 1.0);
  cut = max(cut, fresh);
  // snow is pushed into the corners and along the wall, and lies in clumps, never as a film
  vec2 wallAt = abs((vMapUv - 0.5) * vec2(${f(RINK_HALF_L * 2)}, ${f(RINK_HALF_W * 2)})) - vec2(${f(RINK_HALF_L - RINK_CORNER_R)}, ${f(RINK_HALF_W - RINK_CORNER_R)});
  float toWall = ${f(RINK_CORNER_R)} - (min(max(wallAt.x, wallAt.y), 0.0) + length(max(wallAt, 0.0)));
  float clump = clamp((a.b + b.b) * 2.6, 0.0, 1.0);
  float banked = uSurface.x * exp(-max(toWall, 0.0) / 1.1) * (0.35 + 0.65 * clump);
  float loose = clamp((here.g * 0.75 + around.g * 0.45) * (0.45 + 0.9 * clump) + around.r * 0.30, 0.0, 0.8);
  snow = clamp(snow + (loose + banked * 0.7) / max(k, 0.05) * 0.8, 0.0, 1.0 / max(k, 0.05));
  iceTop = vec2(clamp(loose * 1.1 + banked + cut * 0.55 * max(k, uSheet * 0.5), 0.0, 1.0), cut);
  // (the lines are what the picture is read by: the loose snow lies thinner on them, the cuts stay white)
  float hue = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), paint = smoothstep(0.08, 0.4, (hue - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) / max(hue, 1e-3));
  // (black and grey paint has no colour to know it by, only that it is dark: a black crest was hazed over like bare ice)
  paint = max(paint, 1.0 - smoothstep(0.3, 0.62, hue));
  float haze = (snow * 0.6 + 0.06) * (1.0 - 0.7 * paint);
  diffuseColor.rgb *= 1.0 - 0.2 * paint;
  // ice is cloudy white: the paint shows through it a little less where it is cut up
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.93, 0.935), clamp(max(cut * 1.05 * k, fresh * 0.6) * (1.0 - 0.45 * paint) + haze * k, 0.0, 0.85));
  diffuseColor.rgb *= 1.0 - k * (0.42 * max(a.g, b.g) + 0.03 * (1.0 - snow) * busy);
  // a sheet is never one grey: the flood's long passes while it is fresh, cloudy ice all the time, a shade darker where it is polished
  float pass = smoothstep(-0.25, 0.25, sin(ft.y * 0.483)) - 0.5;
  float cloud = texture2D(tScratch, ft / 171.0 + 0.13).b + texture2D(tScratch, ft.yx / 117.0).b;
  // (snow is as white as the sheet has ever been; clear ice under it is a shade darker and cooler, so a cut shows on it too)
  float frost = clamp(fresh * 0.75 + cut * k * 0.5 + around.r * 1.5 + loose * 1.2 + banked, 0.0, 1.0);
  diffuseColor.rgb *= 1.0 + 0.03 * pass * (1.0 - uSurface.x) + 0.3 * (cloud - 0.14);
  diffuseColor.rgb *= mix(mix(vec3(1.0), vec3(0.80, 0.825, 0.85), uSheet), vec3(1.0), frost);
  diffuseColor.rgb *= uSurface.w;
}
#endif
`

/** Before the pixel is written: the boards mirrored at the foot of the wall. Needs \`eye\` (unit, surface → camera) and \`ice\` (world xz). */
export const ICE_SURFACE_REFLECT = `
if (uSurface.y > 0.0) {
  float flatLen = max(length(eye.xz), 1e-3);
  vec2 d = -eye.xz / flatLen;
  float slope = eye.y / flatLen;
  // walk the mirrored ray to the wall (exact on the straights, two steps more in a corner)
  float t = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 p = ice + d * t;
    vec2 q = abs(p) - vec2(${f(RINK_HALF_L - RINK_CORNER_R)}, ${f(RINK_HALF_W - RINK_CORNER_R)});
    float sd; vec2 n;
    if (q.x > 0.0 && q.y > 0.0) { float l = length(q); sd = l; n = q / max(l, 1e-3); }
    else if (q.x > q.y) { sd = q.x; n = vec2(1.0, 0.0); }
    else { sd = q.y; n = vec2(0.0, 1.0); }
    n *= vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
    t += (${f(RINK_CORNER_R)} - sd) / max(dot(n, d), 0.12);
    if (t * slope > 9.0) break;
  }
  float hgt = t * slope;
  float fade = 1.0 - smoothstep(0.4, 5.2, hgt);
  if (t > 0.0 && fade > 0.0) {
    float u = boardsArc(ice + d * t) / uSurface.z;
    // rough ice stretches the picture up and down and blurs it, more the further the wall is
    float lod = 3.0 + min(t * 0.25, 2.0);
    float blur = 0.09 + 0.05 * hgt;
    float v = hgt / 3.5;
    vec3 wall = (textureLod(tBoards, vec2(u, clamp(v, 0.02, 0.98)), lod).rgb * 2.0
      + textureLod(tBoards, vec2(u, clamp(v - blur, 0.02, 0.98)), lod).rgb
      + textureLod(tBoards, vec2(u, clamp(v + blur, 0.02, 0.98)), lod).rgb) * 0.25;
    float fres = 0.25 + 0.75 * pow(1.0 - clamp(eye.y, 0.0, 1.0), 2.0);
    // (the wall is lit about as bright as the sheet it stands on)
    float lum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
    outgoingLight = mix(outgoingLight, wall * max(lum, 0.2 * uRigUp) * 1.02, clamp(uSurface.y * fres * fade, 0.0, 0.8));
  }
}
`
