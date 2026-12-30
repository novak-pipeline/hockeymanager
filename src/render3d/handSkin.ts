/** Skin for bare hands seen close (a fight): grain, tendons, knuckles, nails and an uneven tone, reckoned from the hand's own shape, no pictures. */
import * as THREE from 'three'

/**
 * Asks for an attribute `hand` on the geometry: the point in the hand's own space (officialHands.ts: fingers down -y, thumb to +x,
 * palm to +z, ft), which stays with the skin however the hand moves. w is 1 where the fingers are closed to a fist.
 */
export function handSkin(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.68, vertexColors: true })
  // (raw from what he landed: left, right; blood on them; which bone is his left hand's)
  const uRaw = { value: new THREE.Vector4(0, 0, 0, -1) }
  m.userData.uRaw = uRaw
  m.onBeforeCompile = (s) => {
    s.uniforms.uRaw = uRaw
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 hand; varying vec4 vHand; varying float vRaw; uniform vec4 uRaw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHand = hand; vRaw = abs(skinIndex.x - uRaw.w) < 0.5 ? uRaw.x : uRaw.y;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${TONE}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor + 0.12 * (skinSpot - 0.5), 0.36, skinNail);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${GRAIN}`)
  }
  m.customProgramCacheKey = () => 'hand-skin-v4'
  return m
}

const PARS = `varying vec4 vHand; varying float vRaw; uniform vec4 uRaw;
float skHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float skNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skHash(i), skHash(i + vec3(1, 0, 0)), f.x), mix(skHash(i + vec3(0, 1, 0)), skHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(skHash(i + vec3(0, 0, 1)), skHash(i + vec3(1, 0, 1)), f.x), mix(skHash(i + vec3(0, 1, 1)), skHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float skBump(vec3 d, vec3 r) { d /= r; return exp(-dot(d, d)); }
// the middle of the finger this point is nearest to (index 0 .. little 3)
float skFinger(float x) { return (1.5 - clamp(floor(1.5 - x / 0.074 + 0.5), 0.0, 3.0)) * 0.074; }
// a nail: 1 inside, and its rim
vec2 skNail(vec2 d, vec2 r) { float q = length(d / r); return vec2(1.0 - smoothstep(0.86, 0.98, q), smoothstep(0.8, 0.98, q) * (1.0 - smoothstep(1.02, 1.3, q))); }`

/** Blood near the surface at the joints, paler and darker patches, nails. */
const TONE = `  vec3 hq = vHand.xyz; float hx = skFinger(hq.x), skinSpot = skNoise(hq * 26.0), hBroad = skNoise(hq * 9.0 + 4.7);
  float hKnuckle = skBump(hq - vec3(hx, -0.296, -0.035), vec3(0.03, 0.036, 0.04)) + vHand.w * skBump(hq - vec3(hx, -0.385, 0.1), vec3(0.03, 0.036, 0.042));
  // (in a fist the finger nails are in the palm: the thumb's is the one you see)
  vec2 hNail = vHand.w > 0.5 && hq.z > 0.195 ? skNail(vec2(hq.x - 0.012, hq.y + 0.283), vec2(0.025, 0.02)) : vec2(0.0);
  float skinNail = hNail.x;
  diffuseColor.rgb *= 1.0 + 0.2 * (hBroad - 0.5) + 0.14 * (skinSpot - 0.5);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.03, 0.72, 0.66), clamp(hKnuckle * 0.75 + 0.35 * smoothstep(0.5, 0.85, hBroad), 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.06, 1.08) + 0.05, skinNail) * (1.0 - 0.32 * hNail.y);
  // his knuckles after a fight: skinned red, and somebody's blood in the creases
  if (vRaw > 0.0 && vHand.w > 0.0) {
    float hRaw = clamp(vRaw * clamp(hKnuckle * 1.5, 0.0, 1.0) * (0.55 + 0.8 * hBroad), 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.98, 0.46, 0.42), hRaw);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.012, 0.01), uRaw.z * vRaw * 0.85 * smoothstep(0.52, 0.72, skinSpot * 0.55 + hBroad * 0.45) * smoothstep(0.12, 0.5, hKnuckle));
  }`

/** Height of the skin (ft): grain, the cords on the back of the hand, wrinkles over the knuckles; it fades as it gets too small to draw. */
const GRAIN = `  {
    float cell = max(length(dFdx(hq)), length(dFdy(hq))), back = smoothstep(0.0, -0.05, hq.z) * smoothstep(-0.27, -0.23, hq.y) * smoothstep(-0.03, -0.1, hq.y);
    float high = 0.0, narrow = mix(1.0, 0.45, smoothstep(-0.27, -0.05, hq.y));
    for (int i = 0; i < 4; i++) high += 0.004 * back * exp(-pow((hq.x - (1.5 - float(i)) * 0.074 * narrow) / 0.01, 2.0));
    high += 0.0016 * skNoise(vec3(hq.x * 60.0, hq.y * 210.0, hq.z * 60.0)) * clamp(hKnuckle, 0.0, 1.0) * (1.0 - smoothstep(0.002, 0.005, cell));
    high += (0.0005 * skNoise(hq * 190.0) + 0.0005 * skNoise(hq * 330.0)) * (1.0 - skinNail) * (1.0 - smoothstep(0.0012, 0.0035, cell));
    high += 0.0012 * skinNail;
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    normal = normalize(abs(det) * normal - sign(det) * (dFdx(high) * r1 + dFdy(high) * r2));
  }`
