/**
 * THE WATER BOTTLE: the squeeze bottle every bench has. Soft translucent green, a waist with ribs to hold it by, a round
 * shoulder, a wide orange screw cap with a ridged edge and a pull-up spout, a light band with plain stripes (no brand of any
 * kind), and the water in it, which stays level when it is tipped. Its holder on top of the net, and the jet out of it.
 * Shapes and paint in code. Feet; the bottle stands on y = 0, its spout up +y.
 */
import * as THREE from 'three'

/** 10.5 in to the tip of the spout, 3.2 in across: a quart sideline bottle. */
export const BOTTLE = {
  tall: 0.875, r: 0.133,
  /** The waist: from, to, and how thick it is there; the middle of the hand on it. */
  waist: [0.31, 0.57] as const, waistR: 0.108, grip: 0.44,
  /** The light band round the foot of it, the cap's rim, and where the spout begins. */
  band: [0.075, 0.245] as const, cap: 0.7, spout: 0.79,
} as const

/** Half-profile, foot to spout: [height, radius]; `null` = a sharp edge at the point before it (the corner is there twice). */
const FULL: ReadonlyArray<readonly [number, number] | null> = [
  [0.012, 0], [0.012, 0.09], [0, 0.104], [0.006, 0.12], [0.028, 0.131], [0.07, 0.133], null, [0.073, 0.1345], [0.247, 0.1345], null, [0.25, 0.133], [0.275, 0.131],
  [0.3, 0.12], [0.32, 0.109],
  // (the ribs)
  [0.335, 0.105], [0.352, 0.111], [0.369, 0.111], [0.386, 0.105], [0.403, 0.105], [0.42, 0.111], [0.437, 0.111], [0.454, 0.105], [0.471, 0.105], [0.488, 0.111], [0.505, 0.111], [0.522, 0.105],
  [0.54, 0.107], [0.56, 0.118], [0.585, 0.129], [0.612, 0.13], [0.64, 0.123], [0.668, 0.107], [0.688, 0.09], [0.7, 0.084],
]
const CAP: ReadonlyArray<readonly [number, number] | null> = [
  [0.697, 0.09], [0.7, 0.101], [0.765, 0.1], null, [0.765, 0.1], [0.776, 0.092], [0.784, 0.06], [0.79, 0.037], null,
  [0.79, 0.034], [0.822, 0.031], null, [0.822, 0.039], [0.836, 0.04], [0.846, 0.032], null, [0.846, 0.028], [0.87, 0.024], [0.875, 0.018], [0.875, 0],
]
const LIGHT: ReadonlyArray<readonly [number, number] | null> = [
  [0, 0.12], [0.06, 0.133], [0.26, 0.133], [0.33, 0.108], [0.54, 0.108], [0.6, 0.13], [0.69, 0.088], null,
  [0.7, 0.1], [0.77, 0.098], null, [0.785, 0.036], [0.875, 0.022], [0.875, 0],
]

function turned(profiles: ReadonlyArray<ReadonlyArray<readonly [number, number] | null>>, around: number, ridged: boolean): THREE.BufferGeometry {
  const pos: number[] = [], index: number[] = []
  for (const p of profiles) {
    let was = -1
    let had: readonly [number, number] | null = null
    for (const step of p) {
      const q: readonly [number, number] | null = step ?? had
      if (!q) continue
      if (!step) was = -1
      had = q
      const at = pos.length / 3
      // (the ridges of the cap's edge)
      const edge = ridged && q[1] > 0.095 && q[0] > 0.698 && q[0] < 0.77
      for (let i = 0; i < around; i++) {
        const a = (i / around) * Math.PI * 2, r = q[1] * (edge && i % 2 ? 0.955 : 1)
        pos.push(Math.sin(a) * r, q[0], Math.cos(a) * r)
      }
      if (was >= 0) for (let i = 0; i < around; i++) {
        const j = (i + 1) % around
        index.push(was + i, was + j, at + i, was + j, at + j, at + i)
      }
      was = at
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
/** The one on the net and in his hand. */
export const bottleGeometry = (): THREE.BufferGeometry => turned([FULL, CAP], 44, true)
/** The ones on the benches and in the penalty boxes. */
export const lightBottleGeometry = (): THREE.BufferGeometry => turned([LIGHT], 12, false)

const f = (n: number): string => n.toFixed(4)
/** Its paint. `userData.squeeze` (0..1) presses the waist in; it works for instances too. */
export function bottleMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0 })
  const squeeze = { value: 0 }
  m.userData.squeeze = squeeze
  m.onBeforeCompile = (s) => {
    s.uniforms.uSqueeze = squeeze
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSqueeze;\nvarying vec3 vAt;\nvarying float vDry;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vAt = position;
  transformed.x *= 1.0 - 0.24 * uSqueeze * smoothstep(0.2, 0.36, position.y) * (1.0 - smoothstep(0.52, 0.66, position.y));
  {
    // how far above the water this is: the water lies level in the world whichever way the bottle is held
    mat4 toWorld = modelMatrix;
    #ifdef USE_INSTANCING
      toWorld = modelMatrix * instanceMatrix;
    #endif
    vec3 mid = (toWorld * vec4(0.0, 0.35, 0.0, 1.0)).xyz, here = (toWorld * vec4(position, 1.0)).xyz;
    float upright = abs(normalize((toWorld * vec4(0.0, 1.0, 0.0, 0.0)).xyz).y);
    vDry = here.y - mid.y - mix(0.03, 0.11, upright);
  }`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nvarying float vDry;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  float soft = 0.0; // the green plastic, that light goes through
  if (vAt.y < ${f(BOTTLE.cap - 0.004)}) {
    float px = fwidth(vAt.y) + 1e-5;
    float band = smoothstep(${f(BOTTLE.band[0])} - px, ${f(BOTTLE.band[0])} + px, vAt.y) * (1.0 - smoothstep(${f(BOTTLE.band[1])} - px, ${f(BOTTLE.band[1])} + px, vAt.y));
    float wet = 1.0 - smoothstep(-0.006, 0.006, vDry), line = 1.0 - smoothstep(0.003, 0.009, abs(vDry));
    vec3 green = mix(vec3(0.075, 0.42, 0.115), vec3(0.022, 0.255, 0.05), wet) + 0.05 * line;
    // two plain stripes on the band
    float a = abs(vAt.y - 0.115), b = abs(vAt.y - 0.196);
    float stripe = max(1.0 - smoothstep(0.018 - px, 0.018 + px, a), 1.0 - smoothstep(0.008 - px, 0.008 + px, b));
    diffuseColor.rgb = mix(green, mix(vec3(0.74, 0.77, 0.72), vec3(0.012, 0.13, 0.035), stripe), band);
    soft = 1.0 - band;
  } else if (vAt.y < 0.8455) diffuseColor.rgb = vec3(0.86, 0.17, 0.012);
  else diffuseColor.rgb = vec3(0.78, 0.8, 0.76);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  // light comes through it: most at its edges, where one looks along the wall
  float rim = 1.0 - abs(dot(normalize(vViewPosition), normal));
  totalEmissiveRadiance += soft * diffuseColor.rgb * (0.10 + 0.55 * rim * rim);`)
  }
  m.customProgramCacheKey = () => 'bottle-v1'
  return m
}

/** The holder: a shallow cup with a rim, on two straps from the crossbar. `bar` = from the middle of the cup to the bar's axis (ft, along -x); y = 0 is the cup's floor. */
export const HOLDER = { r: 0.15, tall: 0.15, floor: 0.012 } as const
export function holderGeometry(bar: number, barUp: number): THREE.BufferGeometry[] {
  const H = HOLDER
  const cup = new THREE.LatheGeometry([[0, 0], [H.r - 0.012, 0], [H.r, 0.012], [H.r, H.tall - 0.008], [H.r + 0.01, H.tall], [H.r - 0.012, H.tall], [H.r - 0.012, H.floor], [0, H.floor]].map(([r, y]) => new THREE.Vector2(r, y)), 28)
  const straps = [-0.085, 0.085].flatMap((z) => {
    // (flat from the cup's side to the bar, and round over it)
    const reach = bar - H.r, flat = new THREE.BoxGeometry(reach + 0.03, 0.014, 0.05).translate(-(H.r + reach / 2) + 0.005, barUp + 0.105, z)
    const hook = new THREE.CylinderGeometry(0.112, 0.112, 0.05, 20, 1, true, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(-bar, barUp, z)
    return [flat, hook]
  })
  return [cup, ...straps]
}

/** The jet: from the spout along +y, one foot long, a little thinner at its end (scaled to where it ends). */
export function jetGeometry(): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(0.0075, 0.011, 1, 7, 1, true).translate(0, 0.5, 0)
}

/** How the blocker hand goes round it (hand bone's frame; goalieRig.ts HOLD): the shaft it was made to hold, and how far off that the bottle's axis lies toward the open palm. */
export const FIST = { off: [0.02, -0.35, -0.19], shaft: [0.12, 0.5, -0.86], toPalm: 0.08, along: 0.15, push: 0.092, near: 0.21, far: 0.42 } as const
/** The frame of the fist: `p` across the palm (away from the board), `f` the way the fingers go round, `s` the way the knob of the stick points. */
export function fistFrame(): { off: THREE.Vector3; p: THREE.Vector3; f: THREE.Vector3; s: THREE.Vector3 } {
  const s = new THREE.Vector3(...FIST.shaft).normalize(), p = new THREE.Vector3(1, 0, 0)
  p.addScaledVector(s, -p.dot(s)).normalize()
  return { off: new THREE.Vector3(...FIST.off), p, f: s.clone().cross(p), s }
}
/**
 * How far each point of the fist moves to open it round the bottle: the model's fingers are closed tight on a thin shaft.
 * They go straight out from the shaft by the bottle's thickness, and the whole ring over to where the bottle lies in the palm;
 * nothing past the hand moves. `at` and the answer in the hand bone's frame.
 */
export function fistOpens(at: THREE.Vector3, out: THREE.Vector3, F = fistFrame()): THREE.Vector3 {
  const d = at.clone().sub(F.off), a = d.dot(F.s), x = d.dot(F.p), y = d.dot(F.f), r = Math.hypot(x, y)
  const ease = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k) }
  const w = (1 - ease((r - FIST.near) / (FIST.far - FIST.near))) * ease((a + 0.95) / 0.2) * (1 - ease((a - 0.12) / 0.2))
  if (w <= 0) return out.set(0, 0, 0)
  const u = r > 1e-3 ? 1 / r : 0
  return out.copy(F.p).multiplyScalar((FIST.toPalm + x * u * FIST.push) * w).addScaledVector(F.f, y * u * FIST.push * w)
}
