/**
 * The wall round the ice, as one lit set with it: the glass (panes with seams, puck streaks, smears and what they mirror)
 * and what the boards' paint carries besides the picture (textures.ts buildDasherCanvas): joints between the panels, gates,
 * skid marks, the dark under the rail and at the foot, and the shine of polished plastic over the ice.
 *
 * Shader text and small canvases; arena.ts owns the meshes. No second pass over the scene.
 */
import { mulberry32 } from './rng'

/** Glass marks: feet of wall one tile covers, across and up. */
export const MARKS_FT = { w: 32, h: 6 } as const

/** R: black rubber streaks off pucks, G: smears (hands, gloves, a wiped cloth), B: fine wet specks thrown up from the ice. */
export function buildGlassMarksCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 384
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  const rng = mulberry32(0x91a55)
  const W = c.width, H = c.height, px = W / MARKS_FT.w
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'
  const wrap = (draw: () => void): void => { for (const o of [-W, 0, W]) { ctx.save(); ctx.translate(o, 0); draw(); ctx.restore() } }
  // a cloth's long arcs, barely there
  for (let i = 0; i < 70; i++) {
    const x = rng() * W, y = rng() * H, r = (1.5 + rng() * 3) * px, a = rng() * 6.28, v = Math.round(2 + rng() * 6), lw = (0.1 + rng() * 0.35) * px
    ctx.strokeStyle = `rgb(0,${v},0)`
    ctx.lineWidth = lw
    wrap(() => { ctx.beginPath(); ctx.arc(x, y, r, a, a + 0.6 + (i % 5) * 0.2); ctx.stroke() })
  }
  // hands and gloves: soft smudges, most of them where men lean, some dragged
  for (let i = 0; i < 90; i++) {
    const x = rng() * W, y = H * (0.45 + 0.55 * Math.sqrt(rng())), r = (0.12 + rng() * 0.4) * px, v = Math.round(8 + rng() * 26), s = 1 + rng() * 2.2
    wrap(() => {
      ctx.save(); ctx.translate(x, y); ctx.rotate((rng() - 0.5) * 0.02 + (i % 7) * 0.3); ctx.scale(s, 1)
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
      g.addColorStop(0, `rgb(0,${v},0)`); g.addColorStop(0.6, `rgb(0,${Math.round(v * 0.5)},0)`); g.addColorStop(1, 'rgb(0,0,0)')
      ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore()
    })
  }
  // rubber: a puck glances off along the wall, long and thin, mostly level, denser low down
  for (let i = 0; i < 74; i++) {
    const x = rng() * W, y = H * (1 - Math.pow(rng(), 1.5) * 0.92), len = (0.3 + rng() * rng() * 3.4) * px, tilt = (rng() - 0.5) * 0.24, v = Math.round(70 + rng() * 185), w = 0.8 + rng() * 2.6
    wrap(() => {
      const g = ctx.createLinearGradient(x, 0, x + len, 0)
      g.addColorStop(0, 'rgb(0,0,0)'); g.addColorStop(0.25, `rgb(${v},0,0)`); g.addColorStop(1, 'rgb(0,0,0)')
      ctx.strokeStyle = g; ctx.lineWidth = w
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + len / 2, y + tilt * len * 0.7, x + len, y + tilt * len); ctx.stroke()
    })
  }
  for (let i = 0; i < 26; i++) {
    // where one hit flat: a small ring
    const x = rng() * W, y = H * (0.35 + 0.6 * rng()), v = Math.round(90 + rng() * 120), r = 0.125 * px
    ctx.strokeStyle = `rgb(${v},0,0)`; ctx.lineWidth = 1.4
    wrap(() => { ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.4 + 0.6 * ((i % 4) / 3)), i, 0.4, 5.2); ctx.stroke() })
  }
  // wet snow thrown up by a stop: it lands in bursts, a few big drops among fine ones, low down, some run a little; whole panes have none
  for (let i = 0; i < 19; i++) {
    const cx = rng() * W, cy = H * (1.02 - rng() * rng() * 0.62), wide = (0.35 + rng() * 1.5) * px, n = 5 + Math.floor(rng() * rng() * 46)
    for (let k = 0; k < n; k++) {
      const a = rng() * 6.28, d = rng() * rng() * wide, x = cx + Math.cos(a) * d * 1.5, y = cy + Math.sin(a) * d * 0.7
      const big = rng() ** 5, r = 0.45 + 2.1 * big, v = Math.round(22 + rng() * 60 + 90 * big)
      ctx.fillStyle = `rgb(0,0,${v})`
      ctx.beginPath(); ctx.ellipse(x, y, r, r * (1 + rng() * 0.5), 0, 0, 7); ctx.fill()
      if (big > 0.35) { ctx.fillStyle = `rgb(0,0,${v >> 2})`; ctx.fillRect(x - 0.6, y, 1.2, (0.05 + rng() * 0.2) * px) }
    }
  }
  return c
}

/** Uniforms of the glass; `uPane`: pane width (ft), where the first seam is, the total length round, haze (artStyle.ts). */
export const GLASS_PARS = `
uniform sampler2D tMarks;
uniform vec4 uPane;
uniform vec3 uRibbonTint;
uniform float uRigUp; // how far the lamps over the ice are up
uniform float uGlassFocus; // how far the man the camera is on stands (ft): what is on glass well behind him drops out of the picture
uniform vec4 uGoalLamp; // where the lit lamp behind a net is, and how bright
varying vec3 vWallW;
varying vec3 vWallN;
varying float vWallS;
float paneHash(float n) { return fract(sin(n * 91.345) * 47453.5453); }`

/**
 * One pixel of glass, premultiplied: what it mirrors and what is on it, over what is behind it. A clear pane hides 4% face
 * on and nearly all of it edge on; the mirror picture is worked out from the ray (the lit sheet, the boards across, the
 * dark stands, the lit ribbon), and every pane hangs a hair off true, so the picture steps at each seam.
 */
export const GLASS_FRAGMENT = `
  vec3 toEye = normalize(cameraPosition - vWallW);
  float yy = vWallW.y - 3.6;
  float sp = (vWallS - uPane.y) / uPane.x;
  float pane = floor(sp);
  float inPane = (sp - pane) * uPane.x;
  float ph = paneHash(pane), ph2 = paneHash(pane + 37.0);
  vec3 wn = normalize(vWallN);
  vec3 along = vec3(-wn.z, 0.0, wn.x);
  vec3 gn = normalize(wn + along * (ph - 0.5) * 0.02 + vec3(0.0, (ph2 - 0.5) * 0.024, 0.0));
  float facing = abs(dot(toEye, gn));
  float fres = min(1.0, 1.3 * (0.04 + 0.96 * pow(1.0 - facing, 5.0)));
  // (from straight above every pane is seen along its face and mirrored the sheet: a grey band down both sides of the rink)
  fres *= 1.0 - 0.85 * smoothstep(0.86, 0.96, toEye.y);
  bool fromOutside = dot(toEye, wn) > 0.0;
  vec3 ray = reflect(-toEye, gn);
  vec3 seen;
  if (fromOutside) seen = vec3(0.012, 0.014, 0.018);
  else {
    // across the rink to the far wall, or down to the sheet
    float wallT = min((sign(ray.x) * 100.0 - vWallW.x) / (abs(ray.x) < 1e-3 ? 1e-3 : ray.x), (sign(ray.z) * 42.5 - vWallW.z) / (abs(ray.z) < 1e-3 ? 1e-3 : ray.z));
    float atY = vWallW.y + ray.y * max(wallT, 0.0);
    seen = mix(vec3(0.24, 0.25, 0.265), vec3(0.02, 0.023, 0.03), smoothstep(0.5, 7.0, atY)) * uRigUp;
    // the ribbon board round the bowl, and the lamps over the ice
    float el = ray.y / max(length(ray.xz), 1e-3);
    seen += uRibbonTint * 0.5 * smoothstep(0.02, 0.0, abs(el - 0.27) - 0.012);
  }
  vec2 muv = vec2(vWallS / ${MARKS_FT.w}.0 + floor(ph * 16.0) / 16.0, clamp(yy / ${MARKS_FT.h}.0, 0.003, 0.997));
  if (ph2 > 0.5) muv.x = -muv.x;
  vec3 mark = texture2D(tMarks, muv).rgb * (fromOutside ? 0.35 : 1.0) * uPane.w;
  mark.r *= 0.35 + 0.65 * ph;
  // snow gets on the glass where men stop hard and pile up: the corners and the ends; low on the pane, and not on every pane
  vec2 bend = abs(vWallW.xz) - vec2(66.0, 12.0);
  float corner = smoothstep(0.0, 14.0, bend.x) * (0.45 + 0.55 * smoothstep(0.0, 10.0, bend.y));
  mark.b *= (0.12 + 0.88 * corner) * smoothstep(0.25, 0.8, ph2 + 0.35 * corner) * (1.0 - 0.75 * smoothstep(0.8, 3.6, yy));
  float behind = smoothstep(1.5, 9.0, distance(cameraPosition, vWallW) - uGlassFocus);
  mark *= vec3(1.0 - 0.6 * behind, 1.0 - 0.8 * behind, 1.0 - 0.95 * behind);
  // light on what is on the glass: the sheet in front of it
  float glow = (0.55 - 0.2 * smoothstep(0.0, 6.0, yy)) * uRigUp;
  vec3 rgb = seen * fres;
  float cover = fres + 0.03;
  rgb += glow * (mark.g * 0.30 + mark.b * 0.22 + 0.035 * exp(-yy * 2.6) * uPane.w * (fromOutside ? 0.3 : 1.0));
  cover += mark.g * 0.24 + mark.b * 0.2;
  rgb = mix(rgb, vec3(0.012), mark.r * 0.75); cover = max(cover, mark.r * 0.75);
  // the goal lamp: it catches the marks and the wet on the panes round it, and stands in them itself as a soft red spot
  if (uGoalLamp.w > 0.0) {
    vec3 toLamp = uGoalLamp.xyz - vWallW;
    float close = uGoalLamp.w / (1.0 + dot(toLamp, toLamp) / 90.0);
    float spot = pow(max(dot(ray, normalize(toLamp)), 0.0), 60.0);
    rgb += vec3(1.0, 0.07, 0.04) * close * (0.05 + mark.g * 0.9 + mark.b * 0.7 + 0.35 * spot * fres);
  }
  // the seam: two polished edges with a dark gap between them
  float edge = min(inPane, uPane.x - inPane), aw = fwidth(vWallS) * 0.75 + 1e-4;
  float gap = 1.0 - smoothstep(0.012, 0.012 + aw, edge), lip = (1.0 - smoothstep(0.045, 0.045 + aw, edge)) * (1.0 - gap);
  float far = 0.05 / (0.05 + aw);
  rgb = mix(rgb, vec3(0.03, 0.045, 0.045), gap * 0.7 * far); cover = max(cover, gap * 0.7 * far);
  rgb += vec3(0.20, 0.27, 0.26) * uRigUp * lip * far; cover = max(cover, lip * 0.45 * far);
`

/** Gates in the boards: middle (ft along x), half width; +z side is the benches', -z the penalty boxes'. */
export const GATES = { benches: [-22, 22, -30, 30], boxes: [-9, 9], half: 1.55 } as const

/** Over the boards' picture: joints, gates, rubber, the dark in the corners of the profile. Needs vCutWorld, vMapUv; `boardsFt` = feet of wall. */
export const BOARD_DETAIL = (periodFt: number): string => `{
  float along = vMapUv.x * ${periodFt.toFixed(1)};
  float y = vCutWorld.y;
  float ja = fwidth(along) + 1e-4;
  float j = abs(fract(along / 8.0 + 0.5) - 0.5) * 8.0;
  float thin = 0.03 / (0.03 + ja);
  float groove = 1.0 - smoothstep(0.012, 0.012 + ja, j);
  float glint = (1.0 - smoothstep(0.035, 0.035 + ja, abs(j - 0.03))) * (1.0 - groove);
  // the gates: a door's outline and its latch
  float ax = abs(vCutWorld.x);
  float side = step(30.0, abs(vCutWorld.z));
  float d = 1e3;
  if (vCutWorld.z > 0.0) d = min(abs(ax - ${GATES.benches[1]}.0), abs(ax - ${GATES.benches[3]}.0)); else d = abs(ax - ${GATES.boxes[1]}.0);
  float wx = fwidth(vCutWorld.x) + 1e-4, wy = fwidth(y) + 1e-4;
  float door = side * step(0.18, y) * (1.0 - smoothstep(0.018, 0.018 + wx, abs(d - ${GATES.half}))) + side * step(d, ${GATES.half}) * (1.0 - smoothstep(0.015, 0.015 + wy, abs(y - 0.18)));
  diffuseColor.rgb *= 1.0 - 0.62 * thin * max(groove, 0.0) - 0.7 * clamp(door, 0.0, 1.0);
  diffuseColor.rgb += 0.05 * glint * thin;
  // rubber: streaks along the wall, thickest at stick height
  vec3 mk = texture2D(tMarks, vec2(along / 24.0 + 0.31, fract(y / 7.0 + 0.02))).rgb;
  vec3 mk2 = texture2D(tMarks, vec2(-along / 41.0 + 0.7, fract(y / 5.0 + 0.4))).rgb;
  float low = 1.0 - smoothstep(0.7, 3.2, y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), clamp(mk.r * (0.5 + 0.4 * low) + mk2.r * (0.25 + 0.45 * low), 0.0, 0.8));
  diffuseColor.rgb *= 1.0 - 0.5 * (mk.g + mk2.g);
  // the kick plate takes the skates and the sticks: scraped pale, and black along its top
  vec3 kick = texture2D(tMarks, vec2(along / 11.0, fract(y / 1.6 + 0.35))).rgb;
  float plate = 1.0 - smoothstep(0.66, 0.72, y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.55, 0.36), plate * clamp(kick.b * 1.2 + kick.g * 1.5, 0.0, 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.045, 0.04), plate * clamp(kick.r * 0.9, 0.0, 0.75));
  // no light gets in under the rail or where the wall meets the sheet; snow lies along the foot
  diffuseColor.rgb *= (1.0 - 0.42 * exp(-max(3.42 - y, 0.0) * 9.0)) * (1.0 - 0.4 * exp(-max(y, 0.0) * 14.0)) * (y > 0.7 && y < 0.8 ? 0.8 : 1.0);
  float drift = 0.05 + 0.07 * mk2.g + 0.05 * sin(along * 0.7) * sin(along * 0.23 + 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.84, 0.86), smoothstep(drift + 0.03, drift - 0.02, y) * 0.8);
}`

/** Polished plastic: the wall mirrors the sheet in front of it at a shallow look (added before the pixel is written). */
export const BOARD_SHINE = `{
  vec3 e = normalize(cameraPosition - vCutWorld), gn = inverseTransformDirection(normal, viewMatrix);
  float f = 0.045 + 0.955 * pow(1.0 - clamp(abs(dot(e, gn)), 0.0, 1.0), 5.0);
  vec3 r = reflect(-e, gn);
  float down = smoothstep(0.03, -0.05, r.y);
  outgoingLight = mix(outgoingLight, mix(vec3(0.02, 0.024, 0.03), vec3(0.42, 0.44, 0.46), down) * uRigUp, f * 0.8);
}`
