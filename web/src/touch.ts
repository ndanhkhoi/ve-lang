import { Vector2, Vector4 } from 'three';
import { clock } from './clock';

/** What the land and water feel: who is walking through the plants, and the rings spreading on the canals. */
const RINGS = 10;
export const touch = {
  /** The walker now (x, z), and a place that follows a moment later, so plants spring back instead of snapping. */
  walkers: { value: [new Vector2(999, 999), new Vector2(999, 999)] },
  /** x, z, moment it began, strength. */
  rings: { value: Array.from({ length: RINGS }, () => new Vector4(0, 0, -99, 0)) },
  raining: { value: 0 },
};
let next = 0;

export function ring(x: number, z: number, strength = 1): void {
  touch.rings.value[next].set(x, z, clock.value, strength);
  next = (next + 1) % RINGS;
}

export function walkThrough(x: number, z: number, delta: number): void {
  const [now, trail] = touch.walkers.value;
  if (now.x > 900) trail.set(x, z);
  now.set(x, z);
  trail.lerp(now, 1 - Math.exp(-2.6 * delta));
}

/** Pushes leaves out of the walker's way. Runs after `transformed` has its sway; `stand` is where the plant stands. */
export const PUSH = /* glsl */ `
vec3 here = (stand * vec4(transformed, 1.0)).xyz;
if (here.y < 1.7) {
  float reachUp = clamp(position.y / min(swingHeight, 0.8), 0.0, 1.0);
  vec3 shove = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec2 away = here.xz - walkers[i];
    float close = (1.0 - smoothstep(0.1, 0.62, length(away))) * (i == 0 ? 1.0 : 0.6);
    shove += vec3(normalize(away + 0.001) * close * 0.24, close * -0.22).xzy;
  }
  shove.y *= max(position.y, 0.0);
  shove.xz *= min(swingHeight, 0.8) * 1.3;
  mat3 turn = mat3(stand);
  transformed += (shove * reachUp) * turn / dot(turn[0], turn[0]);
}
`;

/** Slope of the water from spreading rings and raindrops; `vFogPlace` is the place in the world. */
export const WAVES = /* glsl */ `
vec2 ringSlope(vec2 p) {
  vec2 slope = vec2(0.0);
  for (int i = 0; i < ${RINGS}; i++) {
    float age = worldTime - rings[i].z;
    if (age > 4.0) continue;
    vec2 away = p - rings[i].xy;
    float d = length(away);
    float crest = d - age * 0.85;
    slope += away / (d + 0.01) * sin(crest * 20.0) * exp(-crest * crest * 9.0 - age * 1.1) * rings[i].w;
  }
  return slope;
}
vec2 dropSlope(vec2 p) {
  vec2 cell = floor(p / 0.42);
  vec3 chance = fract(sin(vec3(dot(cell, vec2(12.9, 78.2)), dot(cell, vec2(39.3, 11.1)), dot(cell, vec2(73.1, 52.2)))) * 43758.5);
  float age = fract(worldTime * 1.1 + chance.z);
  vec2 away = p - (cell + 0.25 + 0.5 * chance.xy) * 0.42;
  float d = length(away);
  float crest = d - age * 0.2;
  return away / (d + 0.01) * sin(crest * 70.0) * exp(-crest * crest * 900.0) * (1.0 - age);
}
`;
