/**
 * What a goalie's pads, blocker and catching glove look like: a few plain designs of our own, painted by the gear shader in the
 * club's colours over the flat patches of the gear sheet, so every club has its own set and nothing of the old one's swirls
 * shows. White gear with trim for most clubs, full colour for some. The inside of the glove is leather with a pocket and a laced web.
 */
import * as THREE from 'three'
import { luminance, type Kit } from './palette'

export const DESIGNS = ['bands', 'edge', 'chevron', 'panel'] as const
export interface GoalieGear { design: number; base: number; main: number; second: number }

const WHITE = 0xf2f2f0
const apart = (a: number, b: number): boolean => {
  const d = [16, 8, 0].map((s) => ((a >> s) & 255) - ((b >> s) & 255))
  return Math.hypot(...d) > 90
}

/** A club's set: the same at home and on the road, because it hangs on the club's own colour (its helmet), not on the sweater. */
export function goalieGear(kit: Kit): GoalieGear {
  if (kit.old?.goalie) return kit.old.goalie
  const all = [kit.helmet, kit.jersey, kit.trim, kit.trim2, kit.number, kit.numberOutline, kit.pants]
  const main = all.find((c) => apart(c, WHITE)) ?? 0x202020
  const second = all.find((c) => apart(c, WHITE) && apart(c, main)) ?? (luminance(main) > 0.4 ? 0x202020 : 0xa8acb0)
  // (the club's colour picks the design: spread its bits, or neighbours in blue would all get the same)
  const h = (Math.imul(main ^ 0x5bd1e9, 0x9e3779b1) >>> 0) / 2 ** 32
  const full = h * 16 % 1 < 0.25 && luminance(main) < 0.4
  return { design: Math.floor(h * DESIGNS.length), base: full ? main : WHITE, main: full ? WHITE : main, second: full && luminance(second) > 0.75 ? main : second }
}

export type GoalieUniforms = ReturnType<typeof goalieUniforms>
export const goalieUniforms = () => ({ uGearBase: { value: new THREE.Color() }, uGearMain: { value: new THREE.Color() }, uGearSecond: { value: new THREE.Color() }, uGearDesign: { value: 0 } })
export function paintGoalie(u: GoalieUniforms, g: GoalieGear): GoalieUniforms {
  u.uGearBase.value.setHex(g.base); u.uGearMain.value.setHex(g.main); u.uGearSecond.value.setHex(g.second); u.uGearDesign.value = g.design
  return u
}

/** GLSL: `goaliePaint(p, c, flat_)`: p on the sheet (v down), c = the colour so far, flat_ = how much of the old relief goes. */
export const GOALIE_PAINT = `
uniform vec3 uGearBase; uniform vec3 uGearMain; uniform vec3 uGearSecond; uniform float uGearDesign;
float gearFlat = 0.0, gearHeight = 0.0;
// 1 inside a..b, soft over a pixel
float gearBand(float v, float a, float b) { float w = max(fwidth(v), 1e-4); return smoothstep(a - w, a + w, v) * (1.0 - smoothstep(b - w, b + w, v)); }
// q: 0 to 1 across (outer edge first) and down a face. x = main colour, y = second, z = seam
vec3 gearDesign(vec2 q) {
  float m = 0.0, s = 0.0, seam = 0.0;
  if (uGearDesign < 0.5) { // bands across
    m = max(gearBand(q.y, 0.17, 0.31), gearBand(q.y, 0.80, 1.1)); s = max(gearBand(q.y, 0.335, 0.365), gearBand(q.y, 0.745, 0.775));
    seam = max(gearBand(q.y, 0.312, 0.32), gearBand(q.y, 0.79, 0.798));
  } else if (uGearDesign < 1.5) { // the outer edge, cut on the slant
    float d = q.x - 0.36 + 0.24 * q.y; m = 1.0 - smoothstep(-fwidth(d), fwidth(d), d); s = gearBand(d, 0.05, 0.10); seam = gearBand(d, 0.0, 0.012);
  } else if (uGearDesign < 2.5) { // chevrons
    float d = q.y - 0.34 * abs(q.x - 0.5) * 2.0 * 0.6; m = max(gearBand(d, 0.24, 0.38), gearBand(d, 0.66, 0.74)); s = gearBand(d, 0.42, 0.47);
    seam = max(gearBand(d, 0.38, 0.388), gearBand(d, 0.232, 0.24));
  } else { // a panel down the middle
    vec2 e = abs(q - vec2(0.5, 0.47)) - vec2(0.13, 0.30); float d = max(e.x, e.y); m = 1.0 - smoothstep(-fwidth(d), fwidth(d), d); s = gearBand(d, 0.035, 0.07); seam = gearBand(d, 0.0, 0.01);
  }
  return vec3(m, s, seam);
}
vec3 gearFace(vec2 q, float rolls) {
  vec3 d = gearDesign(q);
  vec3 c = mix(mix(uGearBase, uGearMain, d.x), uGearSecond, d.y);
  // the seams of the thing itself: round the edge, and across a pad at the knee and the ankle
  float edge = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)), piping = gearBand(edge, 0.055, 0.066);
  float roll = rolls * max(max(gearBand(q.y, 0.395, 0.403), gearBand(q.y, 0.47, 0.478)), gearBand(q.y, 0.545, 0.553));
  float line = max(max(d.z, piping), roll);
  gearFlat = 1.0; gearHeight = -line;
  return c * (1.0 - 0.45 * line);
}
vec2 inFace(vec2 p, vec4 b) { return (p - b.xy) / (b.zw - b.xy); }
const vec3 LEATHER = vec3(0.150, 0.075, 0.038);
vec3 goaliePaint(vec2 p, vec3 c) {
  if (p.x < 0.5 || p.y > 0.5) return c;
  vec2 g = (p - vec2(0.5, 0.0)) * 2.0; // the gear's quarter of the sheet
  if (g.y < 0.385 && g.x < 0.455) { vec2 q = inFace(g, g.x < 0.237 ? vec4(0.022, 0.018, 0.227, 0.381) : vec4(0.452, 0.018, 0.247, 0.381)); return gearFace(q, 1.0); }
  if (g.y > 0.67 && g.y < 0.875 && g.x < 0.136) return gearFace(inFace(g, vec4(0.012, 0.672, 0.134, 0.872)), 0.0); // blocker, its face
  if (g.y < 0.39 && g.x < 0.87) return uGearBase; // the pads' backs and flanks
  if (g.y > 0.40 && g.y < 0.665 && g.x < 0.79) return uGearBase; // their sides and toes
  if (g.y > 0.665 && g.y < 0.89 && g.x < 0.545 && g.x > 0.136) { // the blocker's back, thumb and cuff
    gearFlat = g.x < 0.265 ? 0.0 : 0.7;
    return g.x > 0.265 && g.x < 0.445 && g.y < 0.80 ? uGearBase : uGearMain;
  }
  if (g.x > 0.46 && g.x < 0.68 && g.y > 0.89) return uGearMain; // its straps
  if (g.x > 0.545 && g.x < 0.665 && g.y > 0.80 && g.y < 0.90) return uGearBase;
  if (g.x > 0.636 && g.x < 0.776 && g.y > 0.67 && g.y < 0.817) { // the glove from behind: one broad bar, a thin one beside it
    float d = inFace(g, vec4(0.636, 0.67, 0.776, 0.817)).x; gearFlat = 0.6;
    return mix(mix(uGearBase, uGearMain, gearBand(d, 0.34, 0.66)), uGearSecond, gearBand(d, 0.72, 0.79));
  }
  if (g.x > 0.70 && g.x < 0.80 && g.y > 0.90 && g.y < 0.96) return LEATHER * 0.55; // (the crescent that shows at the bottom of the pocket)
  if (g.x > 0.68 && g.x < 0.845 && g.y > 0.785) { gearFlat = 0.5; return uGearBase; } // the rest of its back
  if (g.x > 0.845 && g.y > 0.715) { // its inside: leather, a pocket worn dark, the web laced at the top; then the cuff
    if (g.y > 0.832) { gearFlat = 0.4; return mix(uGearBase, uGearMain, gearBand(g.y, 0.85, 0.885)); }
    vec2 o = (g - vec2(0.914, 0.785)) / vec2(0.052, 0.050); float r = length(o);
    vec3 hide = LEATHER * mix(0.62, 1.0, smoothstep(0.25, 1.1, r));
    vec2 k = abs(fract((g - vec2(0.86, 0.72)) * mat2(0.7071, 0.7071, -0.7071, 0.7071) / 0.0105) - 0.5);
    float web = smoothstep(0.765, 0.755, g.y), lace = smoothstep(0.30, 0.38, max(k.x, k.y));
    hide *= mix(1.0, mix(0.35, 1.25, lace), web);
    return hide * (1.0 - 0.4 * gearBand(r, 1.0, 1.05));
  }
  return c;
}
`
