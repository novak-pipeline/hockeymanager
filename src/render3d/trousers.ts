/**
 * An official wears long black trousers, not hockey shorts over socks. The bought skater came with shorts: here an official's are
 * drawn in to one leg with the socks let out under them, down over the boot. Done in the vertex shader before his bones, for his
 * looks (wholeSkater.ts) and his shadow (sleeves.ts) alike; players are not touched.
 */

/** By height (ft, as made): the middle of his left leg (x, z) and half its width and depth. */
export const TROUSERS = [[0.6, 0.735, -0.13, 0.27, 0.385], [0.95, 0.71, -0.1, 0.262, 0.345], [1.5, 0.63, -0.03, 0.31, 0.345], [2, 0.56, 0.06, 0.35, 0.385], [2.5, 0.48, 0.05, 0.42, 0.45]] as const
/** Up to the first height a leg is all as above, from the second on he is as made. */
const WAIST = [2.35, 2.9] as const
/** How much of the shorts' own bulges is kept; how far a sock's top lies inside them. */
const KEEP = 0.12, INSIDE = 0.06

const f = (x: number): string => x.toFixed(4)
const row = (r: readonly number[]): string => `vec4(${r.slice(1).map(f).join(', ')})`

/** The leg at height `y`: middle x, z, half width, half depth. */
export function trouserLeg(y: number): number[] {
  let leg: number[] = [...TROUSERS[0].slice(1)]
  for (const [i, r] of TROUSERS.slice(1).entries()) { const from = TROUSERS[i]![0], t = Math.min(1, Math.max(0, (y - from) / (r[0] - from))); leg = leg.map((v, k) => v + (r[k + 1]! - v) * t) }
  return leg
}

/** `trousers(p, n, on, sock)` moves a point of his legs and turns its normal. */
export const TROUSER_GLSL = `
void trousers(inout vec3 p, inout vec3 n, float on, bool sock) {
  on *= 1.0 - smoothstep(${f(WAIST[0])}, ${f(WAIST[1])}, p.y);
  if (on <= 0.0) return;
  float s = p.x > 0.0 ? 1.0 : -1.0; vec4 leg = ${row(TROUSERS[0])};
${TROUSERS.slice(1).map((r, i) => `  leg = mix(leg, ${row(r)}, clamp((p.y - ${f(TROUSERS[i]![0])}) / ${f(r[0] - TROUSERS[i]![0])}, 0.0, 1.0));`).join('\n')}
  vec2 q = (vec2(p.x * s, p.z) - leg.xy) / leg.zw; float r = max(length(q), 1e-3);
  vec2 to = leg.xy + q / r * mix(1.0, r, ${f(KEEP)}) * (sock ? 1.0 - ${f(INSIDE)} * smoothstep(1.95, 2.1, p.y) : 1.0) * leg.zw;
  vec3 round_ = normalize(vec3(q.x / leg.z * s, 0.0, q.y / leg.w));
  p = mix(p, vec3(to.x * s, p.y, to.y), on); n = normalize(mix(n, round_, 0.75 * on));
}`
