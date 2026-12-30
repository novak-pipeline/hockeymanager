/**
 * The marks of a fight on his own skin (domain/faceMarks.ts says which and how bad): reckoned in the material of the head itself, at the
 * same place on the undressed head whoever's face it wears, before the light falls on it. So nothing floats beside him, it lies in shade
 * when his cheek does, and a man without marks costs one question. Also his knuckles (handSkin.ts) and a few drops on his sweater.
 */
import * as THREE from 'three'
import type { FightBeat, MarkPlace, WornMark } from '@domain'
import { addMarks, blowsOn, bruiseLook, cutLook, knucklesOf, type Blow, type FaceMark } from '@domain'

/** Where each lies on his LEFT (ft, the undressed body; the right is its mirror) and how wide it is. */
const SPOT: Record<MarkPlace, { at: [number, number, number]; wide: [number, number, number] }> = {
  cheek: { at: [0.146, 5.695, 0.245], wide: [0.07, 0.06, 0.12] },
  // (the lids and the hollow under them, as a black eye is)
  eye: { at: [0.108, 5.772, 0.25], wide: [0.066, 0.046, 0.12] },
  jaw: { at: [0.143, 5.525, 0.21], wide: [0.075, 0.055, 0.12] },
  brow: { at: [0.13, 5.85, 0.285], wide: [0.055, 0.034, 0.1] },
  nose: { at: [0.012, 5.735, 0.35], wide: [0.034, 0.055, 0.1] },
  lip: { at: [0.036, 5.565, 0.32], wide: [0.045, 0.032, 0.1] },
}
export const MARK_PLACES = Object.keys(SPOT) as MarkPlace[]
const N = MARK_PLACES.length * 2
const slotOf = (m: FaceMark): number => MARK_PLACES.indexOf(m.place) + (m.side === 'R' ? MARK_PLACES.length : 0)

/** (three starts a Vector4 with w = 1) */
const none = (): THREE.Vector4[] => Array.from({ length: N }, () => new THREE.Vector4(0, 0, 0, 0))

export interface MarkUniforms { uMarksOn: { value: number }; /** red, dark, yellow, swollen */ uMarks: { value: THREE.Vector4[] }; /** the open line, wet, how far it ran, dried */ uCuts: { value: THREE.Vector4[] } }
export const markUniforms = (): MarkUniforms => ({ uMarksOn: { value: 0 }, uMarks: { value: none() }, uCuts: { value: none() } })

const f3 = (v: readonly number[]): string => `vec3(${v.map((x) => x.toFixed(4)).join(', ')})`
const TABLE = `const vec3 MARK_AT[${N / 2}] = vec3[](${MARK_PLACES.map((p) => f3(SPOT[p].at)).join(', ')});
const vec3 MARK_WIDE[${N / 2}] = vec3[](${MARK_PLACES.map((p) => f3(SPOT[p].wide)).join(', ')});
uniform float uMarksOn; uniform vec4 uMarks[${N}];`

/** Swollen skin stands up a few millimetres. */
export const MARK_VERT = {
  pars: TABLE,
  move: `
  if (uMarksOn > 0.5 && position.y > 5.35 && position.z > 0.0) {
    for (int i = 0; i < ${N}; i++) {
      if (uMarks[i].w <= 0.0) continue;
      vec3 d = position; if (i >= ${N / 2}) d.x = -d.x;
      d = (d - MARK_AT[i % ${N / 2}]) / (MARK_WIDE[i % ${N / 2}] * 1.1);
      transformed += normalize(objectNormal) * 0.016 * uMarks[i].w * exp(-dot(d, d));
    }
  }`,
}
/** After his skin has its colour (`diffuseColor`), before the light. Needs `grain`, `vRest`, and `skin` (0 to 1: his skin is here). `markWet` stays for the shine. */
export const MARK_FRAG = {
  pars: `${TABLE}
uniform vec4 uCuts[${N}];
float markWet = 0.0;
// a cut's line: how near this point is to a stroke of half-length l, bent and frayed
float markLine(vec2 p, vec2 to, float l, float thick) {
  float a = dot(p, to), b = dot(p, vec2(-to.y, to.x)) + 0.0013 * sin(a * 150.0);
  return smoothstep(thick, thick * 0.35, abs(b) + 0.4 * thick * smoothstep(0.4, 1.0, abs(a) / l)) * smoothstep(l, l * 0.8, abs(a));
}`,
  colour: `
    if (uMarksOn > 0.5 && skin > 0.05 && vRest.y > 5.35 && vRest.z > 0.02) {
      float broad = grain(vRest.xy * 31.0 + vRest.z * 19.0), fine = grain(vRest.xy * 150.0 + vRest.z * 90.0), red = 0.0, dark = 0.0, old = 0.0, line = 0.0, wet = 0.0, dry = 0.0;
      for (int i = 0; i < ${N}; i++) {
        vec4 k = uMarks[i], c = uCuts[i];
        if (k.x + k.y + k.z + c.x + c.w <= 0.0) continue;
        int q = i % ${N / 2};
        vec3 p = vRest; if (i >= ${N / 2}) p.x = -p.x;
        vec3 d = (p - MARK_AT[q]) / MARK_WIDE[q];
        float r = length(d) + (broad - 0.5) * 0.5;
        red = max(red, k.x * smoothstep(1.45, 0.25, r));
        // (a black eye is darkest in the hollow under it and at the root of the nose)
        dark = max(dark, k.y * smoothstep(1.15, 0.3, r) * (0.78 + 0.35 * fine) * (q == 1 ? mix(0.85, 1.3, smoothstep(0.35, -0.6, d.y)) : 1.0));
        old = max(old, k.z * smoothstep(1.5, 0.35, r));
        if (q < 3 || c.x + c.w <= 0.0) continue;
        // where the skin is open, and the way the blood takes from there: a brow's down past the outer corner of his eye, a nose's to his lip, a lip's down his chin
        vec2 at = q == 3 ? vec2(0.128, 5.848) : q == 4 ? vec2(0.004, 5.752) : vec2(0.036, 5.549), way = q == 3 ? vec2(0.956, -0.292) : q == 4 ? vec2(0.99, 0.14) : vec2(0.12, 0.993);
        line = max(line, c.x * markLine(p.xy - at, way, q == 3 ? 0.03 : q == 4 ? 0.017 : 0.013, 0.0045));
        vec2 from = q == 3 ? vec2(0.152, 5.842) : q == 4 ? vec2(0.02, 5.645) : vec2(0.038, 5.545);
        float down = from.y - p.y, far = (q == 3 ? 0.3 : q == 4 ? 0.085 : 0.1) * c.z, bend = q == 3 ? 0.014 * smoothstep(0.0, 0.07, down) - 0.02 * smoothstep(0.12, 0.3, down) : 0.008 * smoothstep(0.0, 0.08, down);
        float off = abs(p.x - from.x - bend - 0.004 * sin(down * 47.0 + 1.3 * float(q))), thick = 0.0066 * (0.7 + 0.6 * broad) * mix(1.0, 0.6, smoothstep(0.0, 0.25, down));
        // (it gathers in a drop at its end, and a thinner one goes beside it)
        float end_ = far - down; thick += 0.0024 * smoothstep(0.03, 0.0, abs(end_ - 0.008));
        float stream = far > 0.004 ? smoothstep(thick * 1.1, thick * 0.4, off + 0.0016 * (fine - 0.5)) * step(0.0, down) * smoothstep(0.0, 0.006, end_) : 0.0;
        float side_ = abs(p.x - from.x + 0.012 - 0.6 * bend - 0.003 * sin(down * 61.0));
        stream = max(stream, far > 0.05 ? 0.8 * smoothstep(0.0038, 0.0008, side_) * step(0.0, down) * smoothstep(0.0, 0.006, far * 0.55 - down) : 0.0);
        // what has been wiped about, thin and patchy
        float smear = smoothstep(1.3, 0.2, length((p.xy - at + vec2(-0.012, 0.022)) / vec2(0.05, 0.05)) + (broad - 0.5) * 0.9) * smoothstep(0.35, 0.75, fine * 0.5 + broad * 0.5);
        wet = max(wet, c.y * max(stream, 0.45 * smear * smoothstep(0.2, 0.7, c.z)));
        dry = max(dry, c.w * (0.55 * smear + 0.7 * smoothstep(0.012, 0.002, off) * step(0.0, down) * smoothstep(0.35, 0.0, down / max(far, 0.07)) * smoothstep(0.4, 0.65, fine)));
      }
      float lit = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), fair = smoothstep(0.03, 0.22, lit);
      vec3 own = diffuseColor.rgb;
      // (redness shows through fair skin; on dark skin a knock is a deeper, warmer brown)
      own = mix(own, own * mix(vec3(0.92, 0.66, 0.62), vec3(1.08, 0.56, 0.52), fair), clamp(red, 0.0, 1.0));
      own = mix(own, own * mix(vec3(0.78, 0.8, 0.5), vec3(0.94, 0.92, 0.46), fair), clamp(old, 0.0, 1.0));
      own = mix(own, own * mix(vec3(0.36, 0.27, 0.34), vec3(0.4, 0.235, 0.36), fair), clamp(dark, 0.0, 1.0) * 0.92);
      own = mix(own, vec3(0.075, 0.016, 0.012), clamp(dry, 0.0, 1.0) * 0.72);
      own = mix(own, mix(vec3(0.21, 0.012, 0.01), vec3(0.13, 0.004, 0.005), smoothstep(0.55, 1.0, wet)), smoothstep(0.0, 0.85, wet) * 0.93);
      own = mix(own, mix(vec3(0.085, 0.012, 0.01), vec3(0.13, 0.004, 0.004), min(1.0, wet * 2.0)), clamp(line, 0.0, 1.0) * 0.95);
      diffuseColor.rgb = mix(diffuseColor.rgb, own, clamp(skin * 1.4, 0.0, 1.0));
      markWet = clamp(max(wet, line * step(0.01, wet)), 0.0, 1.0);
    }`,
  /** After `lights_physical_fragment`. */
  shine: '\n  if (markWet > 0.0) { material.roughness = mix(material.roughness, 0.3, markWet); }',
}

/** A few drops down the front of a light sweater. Per man: `vDrops` = how many (0 to 1), how dry, a number of his own (follow.ts `stained`). */
export const DROPS_GLSL = {
  pars: `varying vec4 vDrops;
float dropsAt(vec2 p, float many, float own) {
  float out_ = 0.0;
  for (int k = 0; k < 2; k++) {
    vec2 g = p * (k == 0 ? vec2(9.0, 6.5) : vec2(17.0, 12.0)) + own * vec2(37.0, 91.0) + float(k) * 17.3, i = floor(g), f = fract(g);
    float h = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453), h2 = fract(h * 97.13), h3 = fract(h * 311.7);
    // (thickest under his chin)
    float here = many * (k == 0 ? 0.5 : 0.36) * smoothstep(0.36, 0.05, abs(p.x)) * smoothstep(3.9, 5.0, p.y);
    vec2 d = (f - vec2(0.3 + 0.4 * h2, 0.35 + 0.3 * h3)) / vec2(0.1 + 0.07 * h3, 0.11 + 0.1 * h2);
    d.y *= d.y > 0.0 ? 0.55 : 1.0;
    out_ = max(out_, step(h, here) * smoothstep(1.0, 0.7, length(d)));
  }
  return out_;
}`,
  colour: `
  if (vDrops.x > 0.0 && vRest.z > 0.1 && vRest.y < 5.25 && vRest.y > 3.7) {
    float light_ = smoothstep(0.16, 0.42, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.24, 0.012, 0.012), vec3(0.13, 0.026, 0.018), vDrops.y), dropsAt(vRest.xy, vDrops.x, vDrops.z) * light_ * 0.9);
  }`,
}

/** A fight as the marks need it: when (on the playback clock), who, and its beats. */
export interface MarkedFight { absT: number; home: string; away: string; beats: readonly FightBeat[]; boxAt: number; blows?: Record<'home' | 'away', Blow[]> }
/** What is on him now. */
export interface Marked { marks: THREE.Vector4[]; cuts: THREE.Vector4[]; drops: number; dry: number; knuckles: { L: number; R: number; blood: number } }
/** From the second fighter's door on the trainer has time for him (s after `boxAt`). */
const WIPED_S = 20

/** His marks at playback time `t`: what he brought tonight, and every punch of tonight's fights that has landed by then. Null = none. */
export function markedAt(id: string, t: number, worn: readonly WornMark[] | undefined, fights: readonly MarkedFight[], blood = true): Marked | null {
  let out: Marked | null = null
  const make = (): Marked => (out ??= { marks: none(), cuts: none(), drops: 0, dry: 0, knuckles: { L: 0, R: 0, blood: 0 } })
  const lay = (m: FaceMark, days: number, since: number, wiped: number): void => {
    const o = make(), k = slotOf(m), b = bruiseLook(m, days, since), at = o.marks[k]!
    at.set(Math.max(at.x, b.red), Math.max(at.y, b.dark), Math.max(at.z, b.yellow), Math.max(at.w, b.swell))
    if (!blood || !m.cut) return
    const c = cutLook(m, days, since, wiped), to = o.cuts[k]!
    to.set(Math.max(to.x, c.line), Math.max(to.y, c.wet), Math.max(to.z, c.run), Math.max(to.w, c.dry))
    if (days <= 0 && since > 1.5) { o.drops = Math.max(o.drops, (0.4 + 0.6 * m.force) * Math.min(1, (since - 1.5) / 20)); o.dry = Math.min(1, Math.max(0, wiped / 120)) }
  }
  for (const m of worn ?? []) lay(m, m.days, Infinity, Infinity)
  for (const f of fights) {
    const who = id === f.home ? 'home' : id === f.away ? 'away' : null, tau = t - f.absT
    if (!who || tau <= 0) continue
    f.blows ??= { home: blowsOn(f.beats, 'home'), away: blowsOn(f.beats, 'away') }
    const landed = f.blows[who].filter((b) => b.at <= tau), wiped = tau - f.boxAt - WIPED_S
    // (two on one spot are one worse mark, as old as the first of them; blood runs from the first cut)
    for (const m of addMarks(landed)) lay(m, 0, tau - landed.find((b) => b.place === m.place && b.side === m.side && (!m.cut || b.cut))!.at, wiped)
    const n = knucklesOf(f.beats, who, tau), cutHim = blood && f.blows[who === 'home' ? 'away' : 'home'].some((b) => b.cut && b.at < tau)
    if (n.L + n.R > 0) { const k = make().knuckles; k.L = Math.min(1, n.L / 4); k.R = Math.min(1, n.R / 4); k.blood = cutHim && n.L + n.R >= 2 ? 1 : 0 }
  }
  return out
}

/** Puts them on the man who wears this gear (null = none). */
export function putMarks(gear: THREE.Material | undefined, m: Marked | null): void {
  const u = gear?.userData.marks as MarkUniforms | undefined
  if (!u) return
  u.uMarksOn.value = m ? 1 : 0
  if (m) { u.uMarks.value = m.marks; u.uCuts.value = m.cuts }
}
