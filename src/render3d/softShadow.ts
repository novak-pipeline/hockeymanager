/**
 * The men's shadows on the ice, softened the way a big light bank softens them (WORK-QUEUE 1f; Max: "just no overly distracting
 * shadows"): sharp and dark where the skate meets the ice, wide and faint for whatever stands well above it. The shadow map only
 * says lit or not, so the ice asks twice: about anything at all in the way, and about anything higher than `liftFt`. What is low
 * keeps a tight edge, the rest gets the wide one. On the ice only: the men's own shading keeps three's filter.
 */
export const SOFT_SHADOW = {
  /** Penumbra under the high parts and at the skates (ft), how high "high" is (ft), and how dark the high parts' shadow is (1 = as cast). */
  wideFt: 0.95, tightFt: 0.24, liftFt: 1.1, dark: 0.88,
} as const

/**
 * The spot bank's numbers for the ice shader: penumbras in shadow-map lengths, the lift in its depth, the darkness.
 * `span` = ft across the map at the ice, `near` / `far` / `dist` = its camera and how far the ice is from it.
 */
export function softShadowParams(span: number, near: number, far: number, dist: number, s: { wideFt: number; tightFt: number; liftFt: number; dark: number } = SOFT_SHADOW): [number, number, number, number] {
  return [s.wideFt / span, s.tightFt / span, (s.liftFt * far * near) / ((far - near) * dist * dist), s.dark]
}

/** After three's own shadow functions: the same call, answered softly. uSoftShadow.x = 0 hands it back to three (and costs nothing). */
export const SOFT_SHADOW_PARS = `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_SPOT_LIGHT_SHADOWS > 0
uniform vec4 uSoftShadow;
float iceShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  if ( uSoftShadow.x <= 0.0 ) return getShadow( shadowMap, shadowMapSize, shadowIntensity, shadowBias, shadowRadius, shadowCoord );
  vec3 c = shadowCoord.xyz / shadowCoord.w;
  c.z += shadowBias;
  if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
  float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
  float up = c.z - uSoftShadow.z;
  float high = 0.0;
  for ( int i = 0; i < 9; i ++ ) high += texture( shadowMap, vec3( c.xy + vogelDiskSample( i, 9, phi ) * uSoftShadow.x, up ) );
  high /= 9.0;
  float all = 0.0, above = 0.0;
  for ( int i = 0; i < 4; i ++ ) {
    vec2 at = c.xy + vogelDiskSample( i, 4, phi ) * uSoftShadow.y;
    all += texture( shadowMap, vec3( at, c.z ) );
    above += texture( shadowMap, vec3( at, up ) );
  }
  // what stops the light low down only, by the skates and the blade
  float low = 1.0 - clamp( ( above - all ) * 0.25, 0.0, 1.0 );
  return mix( 1.0, min( low, 1.0 - ( 1.0 - high ) * uSoftShadow.w ), shadowIntensity );
}
#define getShadow iceShadow
#endif
`
