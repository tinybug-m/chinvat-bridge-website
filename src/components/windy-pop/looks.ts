/*
 * Windy Pup's looks ("skins"): scene input `skin`, read once. The homepage shows the hologram
 * (DEFAULT_LOOK). A look compiles the dog's shaders with `#define LOOK n`; without
 * it (the original dog) none of this is in the shaders, which compile exactly as before.
 *
 * Only the colour side changes: the built light and its dark glass. The ink drawing outside the colour
 * window keeps its strokes.
 *
 *   hologram  a projection: one cool hue, scanlines, a chromatic fresnel edge, a faint scan rising
 *             from the paws, and the odd glitch.
 */

export const LOOKS = { classic: 0, hologram: 1 } as const;
export type Look = keyof typeof LOOKS;
export const DEFAULT_LOOK: Look = "hologram";

/* Shared by every LOOK shader: the screen, the varying that carries the colour side's brightness, a hash. */
const BASE = /* glsl */ `
  uniform vec3 uScreen;
  varying float vLook;
  float lookHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

/* The scan's height (world units) at a time; the dog stands 0 to 2. */
const SCAN = /* glsl */ `
  float lookScan(float y, float clock) {
    float band = mod(clock * 0.5, 3.6) - 0.35;
    return exp(-pow((y - band) * 10.0, 2.0));
  }
  float lookWake(float y, float clock) {
    float band = mod(clock * 0.5, 3.6) - 0.35;
    return smoothstep(band - 0.6, band, y) * step(y, band);
  }
`;

/* Vertex: where a point lands (clip space) and how the colour side lights it. Needs uClock and uPower. */
export const LOOK_VERTEX = /* glsl */ `
  #ifdef LOOK
  ${BASE}
  ${SCAN}

  vec4 lookClip(vec4 clip) {
    // Glitch: now and then, for a frame or two, thin slices of the picture slip sideways.
    float tick = floor(uClock * 12.0);
    float burst = step(0.95, lookHash(vec2(tick, 3.1)));
    float slice = floor((clip.y / clip.w) * 46.0);
    float slip = (lookHash(vec2(slice, tick)) - 0.5) * 0.06 * step(0.55, lookHash(vec2(slice, tick + 7.0)));
    clip.x += slip * burst * uPower * clip.w;
    return clip;
  }

  /* Tints the colour side's light and returns its brightness. line: 1 for strands, 0 for points. */
  float lookLight(vec3 w, inout vec3 colour, float line) {
    float lum = dot(colour, vec3(0.3, 0.5, 0.2));
    float warm = clamp((colour.r - colour.b) * 2.4, 0.0, 1.0);
    // One cool hue (the ears keep a little gold), the rising scan, a rare flicker.
    float scan = lookScan(w.y, uClock);
    vec3 holo = mix(vec3(0.16, 0.55, 1.0), vec3(0.82, 0.98, 1.0), smoothstep(0.3, 0.95, lum));
    colour = mix(mix(holo, colour, 0.08 + 0.3 * warm), vec3(0.94, 1.0, 1.0), scan * 0.35);
    float flicker = 1.0 - 0.45 * step(0.975, lookHash(vec2(floor(uClock * 20.0), 1.7)));
    return (0.95 + scan * 0.8 + lookWake(w.y, uClock) * 0.12) * flicker;
  }
  #endif
`;

/* Vertex, for the mouth's light (moved on the CPU): it needs only the declarations. */
export const LOOK_MOUTH = /* glsl */ `
  #ifdef LOOK
  ${BASE}
  #endif
`;

/* Fragment, points and strands: the colour side's light. */
export const LOOK_FRAGMENT = /* glsl */ `
  #ifdef LOOK
  ${BASE}
  uniform float uClock;
  float lookShade() {
    // Scanlines: one dark pixel row in every three.
    return vLook * (0.5 + 0.5 * step(1.0 / 3.0, fract(gl_FragCoord.y / (3.0 * uScreen.z))));
  }
  #endif
`;

/* The glass (volume): its vertex passes where it is on the dog; its fragment paints it. */
export const LOOK_GLASS_VERTEX = /* glsl */ `
  #ifdef LOOK
  varying vec3 vRest;
  varying vec3 vRestNormal;
  varying vec3 vWorld;
  #endif
`;

export const LOOK_GLASS = /* glsl */ `
  #ifdef LOOK
  ${BASE}
  ${SCAN}
  uniform float uClock;
  varying vec3 vRest;
  varying vec3 vRestNormal;
  varying vec3 vWorld;

  /* The glass's colour on the colour side, from its light (rim, key), its normal (view space) and where it is. */
  vec3 lookGlass(vec3 colour, float rim, float key, vec3 n) {
    // Thin cool glass: scanlines, the rising scan, and a fresnel edge split into colour like a projection.
    float lines = 0.45 + 0.55 * step(1.0 / 3.0, fract(gl_FragCoord.y / (3.0 * uScreen.z)));
    vec3 fringe = mix(vec3(0.55, 0.25, 1.0), vec3(0.15, 0.85, 1.0), smoothstep(-0.6, 0.6, n.x));
    vec3 glass = vec3(0.012, 0.045, 0.095) + vec3(0.02, 0.08, 0.16) * key + fringe * rim * 0.95;
    float sweep = pow(fract(vWorld.y * 0.9 - uClock * 1.6), 30.0) * 0.04;
    return glass * lines + vec3(0.12, 0.45, 0.85) * (lookScan(vWorld.y, uClock) * 0.18 + sweep);
  }
  #endif
`;
