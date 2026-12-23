////////////////////////////////////////////////////////////
// chaseAir.js — the sky and the haze in the chase view.
//
// Everything the chase view draws fades into the same haze with distance:
// the satellite ground and water, the Helsinki mesh and the shore. The sky
// meets that haze at the horizon. So the far edge of what has loaded melts
// into the air instead of ending in a line, and tiles that arrive out
// there come up out of the haze instead of appearing from nowhere.
//
// The haze lives in the low air. From higher up the camera looks down
// through less of it, so the race zoom and the overhead views stay clear.
////////////////////////////////////////////////////////////

export const HAZE_RGB = [0.73, 0.80, 0.86];
export const ZENITH_RGB = [0.22, 0.45, 0.76];
// Where the sun stands, in world axes (x east, y south, z up): south by a
// little east, 40° up, which is about where it was for the satellite photos.
export const SUN_DIR = [0.2624, 0.7209, 0.6414];
// The dark wash the game lays over the map so the course reads on top.
export const WASH_RGB = [6 / 255, 14 / 255, 20 / 255];

// Clear from the board out to HAZE_START_M, about 30 % air at 1300 m and
// 90 % at 4 km. Far hills stand in clearer air (chaseHills.js).
const HAZE_START_M = 250;
const HAZE_SCALE_M = 2200;
// Haze is thickest near the water. An eye this high or lower sees all of
// it; twice as high, half.
const HAZE_LAYER_M = 150;

const glslVec3 = (c) => `vec3(${c.map(v => v.toFixed(4)).join(', ')})`;

/**
 * Haze for any chase-view shader. Needs `u_hazeThin` (0 turns it off)
 * and gives `hazeAmount(metres)`, 0 = clear, 1 = all air.
 */
export const AIR_GLSL = `
const vec3 HAZE = ${glslVec3(HAZE_RGB)};
const vec3 ZENITH = ${glslVec3(ZENITH_RGB)};
const vec3 WASH = ${glslVec3(WASH_RGB)};
const vec3 SUN = ${glslVec3(SUN_DIR)};
uniform float u_hazeThin;
float hazeAmount(float distM) {
  float d = max(distM * u_hazeThin - ${HAZE_START_M.toFixed(1)}, 0.0) / ${HAZE_SCALE_M.toFixed(1)};
  return 1.0 - exp(-pow(d, 1.4));
}
`;

/**
 * Screen-door fade for a patch that has just arrived: `fadeOut()` drops
 * the pixels not yet on at `u_fade` (0..1). A fixed 4×4 pattern, so no
 * blending and no sorting, and a half-faded patch does not shimmer.
 */
export const FADE_GLSL = `
uniform float u_fade;
float bayer2(vec2 a) {
  a = floor(a);
  return fract(dot(a, vec2(0.5, a.y * 0.75)));
}
bool fadeOut() {
  if (u_fade >= 1.0) return false;
  vec2 p = gl_FragCoord.xy;
  return bayer2(0.5 * p) * 0.25 + bayer2(p) >= u_fade;
}
`;

/** How much of the haze an eye this many metres up looks through. */
export function hazeThin(eyeM) {
  return Math.min(1, HAZE_LAYER_M / Math.max(1, eyeM));
}

/**
 * Per-frame values the chase-view city materials share by reference:
 * spread this object into a ShaderMaterial's uniforms.
 */
export const airUniforms = {
  u_hazeThin: { value: 0 },
  u_dim: { value: 0.32 },
  u_ppm: { value: 1 }
};

/**
 * Density for three's FogExp2 on the plain shore materials, per world
 * pixel. Its curve is close to hazeAmount() over the first kilometre.
 */
export function fogDensity(ppm, thin) {
  return 4.2e-4 * thin / Math.max(ppm, 1e-6);
}

/**
 * For three.js ShaderMaterials in the chase scene (with airUniforms).
 * Vertex: declare CITY_AIR_VERT and call `airVertex(position)`.
 * Fragment: declare CITY_AIR_FRAG and finish with `cityAir(colour)`,
 * which lays the game's wash and then the haze.
 */
export const CITY_AIR_VERT = `
varying vec2 vAirRel;
void airVertex(vec3 p) {
  vAirRel = (modelMatrix * vec4(p, 1.0)).xy - cameraPosition.xy;
}
`;

export const CITY_AIR_FRAG = `${AIR_GLSL}
uniform float u_ppm;
uniform float u_dim;
varying vec2 vAirRel;
vec3 cityAir(vec3 c) {
  c = mix(c, WASH, u_dim);
  return mix(c, HAZE, hazeAmount(length(vAirRel) / u_ppm));
}
`;
