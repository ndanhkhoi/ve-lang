import { Vector2, Vector4 } from 'three';
import { clock } from '../core/clock';

/** What the land and water feel: who is walking through the plants, and the rings spreading on the canals. */
const RINGS = 10;
export const touch = {
  /** The walker now (x, z), and a place that follows a moment later, so plants spring back instead of snapping. */
  walkers: { value: [new Vector2(999, 999), new Vector2(999, 999)] },
  /** x, z, moment it began, strength. */
  rings: { value: Array.from({ length: RINGS }, () => new Vector4(0, 0, -99, 0)) },
  raining: { value: 0 },
  /** Somebody standing in the water: x, z, how deep, and how much they stir it. */
  body: { value: new Vector4(0, 0, 0, 0) },
  /** Whether the floating market's boats lie on the water. */
  trading: { value: 0 },
  /** The player's boat under way: x, z, the way its bow points, metres a second. */
  boat: { value: new Vector4(0, 0, 0, 0) },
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
  trail.lerp(now, 1 - Math.exp(-1.7 * delta));
}

/** Pushes leaves out of the walker's way. Runs after `transformed` has its sway; `stand` is where the plant stands. */
export const PUSH = /* glsl */ `
vec3 here = (stand * vec4(transformed, 1.0)).xyz;
if (here.y < 1.7) {
  float reachUp = clamp(position.y / min(swingHeight, 0.8), 0.0, 1.0);
  vec3 shove = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec2 away = here.xz - walkers[i];
    float close = (1.0 - smoothstep(0.12, 0.85, length(away))) * (i == 0 ? 1.0 : 0.75);
    shove += vec3(normalize(away + 0.001) * close * 0.4, close * -0.34).xzy;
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
    slope += away / (d + 0.01) * sin(crest * 20.0) * exp(-crest * crest * 9.0 - age * 1.7) * rings[i].w * 0.8 * (0.55 + 0.45 * sin(atan(away.y, away.x) * 3.0 + rings[i].z * 7.0 + d * 2.0));
  }
  return slope;
}
/** Little waves that keep running out from a body in the water, and the white water against it. */
vec2 bodySlope(vec2 p) {
  vec2 away = p - body.xy;
  float d = length(away);
  return away / (d + 0.01) * sin(d * 26.0 - worldTime * 7.0) * exp(-max(d - 0.16, 0.0) * 2.4) * body.z * body.w * 0.6 * (0.6 + 0.4 * sin(p.x * 5.1 + p.y * 3.7 + worldTime));
}
/** Kielwater: two arms of waves that run out from the bow, and low rollers between them. x, y are the slope, z the foam. */
vec3 wakeAt(vec2 p) {
  vec2 off = p - boat.xy;
  if (boat.w < 0.05 || dot(off, off) > 190.0) return vec3(0.0);
  vec2 ahead = vec2(sin(boat.z), cos(boat.z));
  vec2 right = vec2(ahead.y, -ahead.x);
  float back = 1.75 - dot(off, ahead);
  if (back < 0.0) return vec3(0.0);
  float side = dot(off, right);
  float arm = abs(side) - 0.1 - back * 0.27;
  float fade = exp(-back * 0.2) * smoothstep(0.0, 0.6, back) * min(boat.w, 2.6);
  float crest = exp(-arm * arm * (26.0 / (1.0 + back * 0.35)));
  vec2 slope = (right * sign(side) * 0.9 - ahead * 0.35) * sin(arm * 15.0 + 0.6) * crest * fade * 0.2;
  float within = smoothstep(0.1, -0.4, arm);
  slope += ahead * sin(back * 5.2) * within * fade * 0.07;
  float flecks = 0.5 + 0.5 * sin(p.x * 9.0 + 2.2 * sin(p.y * 6.0)) * sin(p.y * 8.0 + 1.5 * sin(p.x * 4.0));
  // White along the hull and where the water closes behind it.
  float churn = exp(-pow(side * 3.4, 2.0)) * smoothstep(3.1, 3.6, back) * exp(-(back - 3.4) * 0.9);
  return vec3(slope, (crest * smoothstep(5.0, 0.6, back) * 0.5 + churn * 0.55) * fade * 0.5 * flecks);
}
float foamAt(vec2 p) {
  float d = length(p - body.xy);
  float rim = d + 0.035 * sin(atan(p.y - body.y, p.x - body.x) * 7.0 + worldTime * 2.3) + 0.02 * sin(p.x * 60.0 + worldTime * 3.0);
  // Broken flecks that drift and dissolve, never a closed ring.
  float flecks = smoothstep(0.25, 0.85, 0.5 + 0.28 * sin(p.x * 31.0 + 2.4 * sin(p.y * 17.0 - worldTime * 1.3)) + 0.28 * sin(p.y * 37.0 + 2.1 * sin(p.x * 21.0 + worldTime * 1.7)));
  float foam = (1.0 - smoothstep(0.0, 0.16, abs(rim - 0.24))) * body.z * (0.2 + 0.8 * body.w) * (0.35 + 0.65 * flecks);
  for (int i = 0; i < 10; i++) {
    float age = worldTime - rings[i].z;
    if (age > 1.6 || rings[i].w < 0.95) continue;
    foam = max(foam, (1.0 - smoothstep(0.0, 0.11, abs(length(p - rings[i].xy) - age * 0.85))) * (1.0 - age / 1.6) * 0.32 * (0.5 + 0.5 * sin(p.x * 6.0 + 2.0 * sin(p.y * 4.3)) * sin(p.y * 5.1)));
  }
  return foam;
}
`;
/** Slope of standing water under falling rain. */
export const DROPLETS = /* glsl */ `
vec2 dropSlope(vec2 p) {
  vec2 cell = floor(p / 0.34);
  vec3 chance = fract(sin(vec3(dot(cell, vec2(12.9, 78.2)), dot(cell, vec2(39.3, 11.1)), dot(cell, vec2(73.1, 52.2)))) * 43758.5);
  float age = fract(worldTime * 1.3 + chance.z);
  vec2 away = p - (cell + 0.25 + 0.5 * chance.xy) * 0.34;
  float d = length(away);
  // A thin ring that fades as it grows; drops fall here and there, never one in every place at once.
  float crest = d - age * 0.13;
  return away / (d + 0.01) * sin(crest * 95.0) * exp(-crest * crest * 1900.0) * (1.0 - age) * (1.0 - age) * step(chance.x, 0.7);
}
`;
