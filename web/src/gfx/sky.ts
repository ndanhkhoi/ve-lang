import {
  BackSide, BufferAttribute, Color, type DirectionalLight, DoubleSide, type FogExp2, type HemisphereLight, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Mesh, type Scene,
  ShaderMaterial, SphereGeometry, type Texture, Vector3,
} from 'three';
import { isWet, type WeatherId } from '../rules/weather';
import { nature, share } from './look';
import { clock } from '../core/clock';
import type { Point } from '../world/layout';
import { Fireflies } from './fireflies';
import { EaveDrips, RainSplash } from './rain-splash';

/** What the weather does to the light of the hour. */
type Mood = { sun: number; sky: number; around: number; fill: number; haze: string; grey: number; thick: number; wind: number; clouds: number };
const MOODS: Record<WeatherId, Mood> = {
  nang: { sun: 1, sky: 1, around: 1, fill: 1, haze: '#b8dcf4', grey: 0, thick: 0.0115, wind: 0.75, clouds: 0.26 },
  gat: { sun: 1.1, sky: 1.06, around: 1.06, fill: 1.1, haze: '#f0e8cc', grey: 0.15, thick: 0.008, wind: 0.35, clouds: 0.1 },
  mua: { sun: 0.05, sky: 0.36, around: 0.84, fill: 1.60, haze: '#b9c6c8', grey: 0.97, thick: 0.016, wind: 1.3, clouds: 0 },
  dong: { sun: 0.14, sky: 0.4, around: 0.97, fill: 1.59, haze: '#909fa6', grey: 0.95, thick: 0.02, wind: 2.3, clouds: 0 },
};

/** The light through the day, by the hour. Between two rows everything blends. */
const HOURS = [
  { at: 0, sun: '#8ccdf2', power: 2.6, around: 0.22, fill: 1.6, haze: '#24425e', sky: '#1d3a5c', glow: 1, stars: 1 },
  { at: 4.8, sun: '#8ccdf2', power: 3.2, around: 0.23, fill: 1.6, haze: '#2f5070', sky: '#27466c', glow: 1, stars: 1 },
  { at: 5.5, sun: '#ffae84', power: 0.8, around: 0.85, fill: 1.3, haze: '#c2a8b4', sky: '#93a0b4', glow: 1.35, stars: 0.1 },
  { at: 6.2, sun: '#ffbe80', power: 5.2, around: 0.86, fill: 1.0, haze: '#f5d8b8', sky: '#e6d3cc', glow: 1.3, stars: 0 },
  { at: 7.5, sun: '#ffdba8', power: 5.7, around: 0.7, fill: 0.62, haze: '#c4e2f2', sky: '#f4f6f4', glow: 1.14, stars: 0 },
  { at: 10, sun: '#fff0d8', power: 5.6, around: 0.72, fill: 0.6, haze: '#b8dcf4', sky: '#ffffff', glow: 1.06, stars: 0 },
  { at: 14, sun: '#fff0d8', power: 5.6, around: 0.72, fill: 0.6, haze: '#b8dcf4', sky: '#ffffff', glow: 1.06, stars: 0 },
  { at: 16, sun: '#ffcb85', power: 5.7, around: 0.67, fill: 0.68, haze: '#f3dcae', sky: '#fbe6c6', glow: 1.3, stars: 0 },
  { at: 17.7, sun: '#ffab66', power: 5.0, around: 0.82, fill: 0.95, haze: '#f4c79c', sky: '#ecc4ae', glow: 1.38, stars: 0 },
  { at: 18.3, sun: '#ff9e74', power: 0.8, around: 0.62, fill: 1.2, haze: '#a8989c', sky: '#9a9ba6', glow: 1.35, stars: 0.15 },
  { at: 19.2, sun: '#8ccdf2', power: 3.2, around: 0.23, fill: 1.6, haze: '#284664', sky: '#213e62', glow: 1, stars: 1 },
  { at: 24, sun: '#8ccdf2', power: 2.6, around: 0.22, fill: 1.6, haze: '#24425e', sky: '#1d3a5c', glow: 1, stars: 1 },
].map((row) => ({ ...row, sun: new Color(row.sun), haze: new Color(row.haze), sky: new Color(row.sky) }));

const DAY = { above: new Color('#e9f0ff'), below: new Color('#c9a982') };
/** Under rain clouds the light is cool and comes from everywhere. */
const WET = { above: new Color('#c3d2e6'), below: new Color('#8f9690') };
const NIGHT = { above: new Color('#5f8fd6'), below: new Color('#274a55') };

const DROPS = 11000;
const BOX = { x: 24, y: 10, z: 24 };
const MOON = new Vector3(-0.45, 0.72, -0.53).normalize();
/** Hours the sun comes up and goes down. */
const [RISE, SET] = [5.6, 18.2];

/** The sky and its light: hour by hour, in sunshine, heat, rain and storm. */
export class Sky {
  private rain: Mesh;
  private dome: Mesh<SphereGeometry, ShaderMaterial>;
  private flash = 0;
  private nextFlash = 6;
  private weather: WeatherId = 'nang';
  private hour = 7;
  private middle = new Vector3();
  /** From 0 in daylight to 1 in the dark. */
  dark = 0;
  /** How far the lamps are turned up: fully at night, and a little on a gloomy wet day. */
  get lamps(): number { return Math.max(this.dark, isWet(this.weather) ? 0.42 : 0); }
  /** Where the shadows come from. */
  readonly way = new Vector3();

  private splash: RainSplash;

  constructor(private scene: Scene, private sun: DirectionalLight, private fill: HemisphereLight, picture: Texture, private onThunder: (delay: number) => void) {
    this.dome = new Mesh(new SphereGeometry(140, 40, 24), new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false,
      uniforms: { picture: { value: picture }, tint: { value: new Color() }, haze: { value: new Color() }, sunColor: { value: new Color() }, stars: { value: 0 }, moonWay: { value: MOON }, grey: { value: 0 } },
      vertexShader: 'varying vec3 way;\nvoid main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D picture; uniform vec3 tint, haze, sunColor, moonWay, sunWay, glow; uniform float stars, grey, worldTime; varying vec3 way;
        void main() {
          vec3 d = normalize(way);
          vec3 c = texture2D(picture, vec2(atan(d.z, d.x) * 0.15915494 + 0.5 + worldTime * 0.00022, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5)).rgb;
          float light = dot(c, vec3(0.3, 0.6, 0.1));
          c = mix(c, vec3(light) * vec3(0.95, 1.0, 1.04), grey) * 1.35 * tint;
          float clear = 1.0 - grey;
          // By day the gaps between the clouds are a deep clean blue, and the clouds white.
          float day = clear * (1.0 - stars) * smoothstep(0.12, 0.45, sunWay.y);
          float cloud = smoothstep(0.84, 1.02, c.r / max(c.b, 0.001));
          vec3 blue = mix(vec3(0.34, 0.7, 1.2), vec3(0.06, 0.3, 0.95), smoothstep(0.0, 0.5, d.y));
          c = mix(c, mix(blue, max(c, vec3(light * 1.5)) * vec3(1.0, 1.02, 1.05), cloud), 0.82 * day);
          float s = max(dot(d, sunWay), 0.0);
          c += sunColor * (pow(s, 1500.0) * 9.0 + pow(s, 40.0) * 0.22 + pow(s, 6.0) * 0.1) * clear * (1.0 - stars);
          if (stars > 0.01) {
            vec3 cell = floor(d * 90.0);
            float chance = fract(sin(dot(cell, vec3(12.99, 78.23, 37.72))) * 43758.5);
            float point = (1.0 - smoothstep(0.0, 0.32, length(fract(d * 90.0) - 0.5)));
            c += vec3(0.9, 0.95, 1.0) * step(0.985, chance) * point * stars * clear * (0.7 + 0.3 * sin(worldTime * 2.0 + chance * 900.0)) * smoothstep(0.02, 0.3, d.y);
            float m = dot(d, moonWay);
            c += vec3(1.0, 0.97, 0.86) * (smoothstep(0.99962, 0.99972, m) * 1.3 + pow(max(m, 0.0), 260.0) * 0.16) * stars * clear;
          }
          c = mix(c, haze * mix(vec3(1.0), glow, pow(s, 3.0)), exp(-max(d.y - 0.02, 0.0) * mix(6.5, 17.0, day)) * 0.92);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    share(this.dome.material);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1;
    scene.add(this.dome);

    // Each drop is a slim streak that always turns its flat side to the camera, bright at its head and fading behind.
    const drop = new InstancedBufferGeometry();
    drop.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    drop.setIndex([0, 1, 2, 0, 2, 3]);
    const seeds = new Float32Array(DROPS * 4);
    for (let i = 0; i < DROPS; i++) seeds.set([Math.random() * BOX.x, Math.random() * BOX.y, Math.random() * BOX.z, Math.random()], i * 4);
    drop.setAttribute('seed', new InstancedBufferAttribute(seeds, 4));
    const streaks = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide,
      uniforms: { middle: { value: this.middle }, tint: this.dome.material.uniforms.haze },
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform vec3 middle; uniform float worldTime, wind; varying vec2 at; varying float thin;
        void main() {
          vec3 box = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)});
          vec3 fall = vec3(-0.2 * wind, 1.0, -0.1 * wind);
          vec3 corner = middle - box * 0.5;
          vec3 head = mod(seed.xyz - fall * worldTime * (9.5 + 3.0 * seed.w) - corner, box) + corner;
          vec3 side = normalize(cross(fall, cameraPosition - head));
          float away = distance(cameraPosition, head);
          vec3 p = head + fall * position.y * (0.1 + 0.34 * seed.w * seed.w) * (1.0 + 0.05 * away) + side * position.x * (0.0011 + 0.00062 * away);
          at = vec2(position.x, position.y);
          // Close drops rush past as a blur; further off they thin out into a grey veil.
          thin = (0.16 + 0.42 * seed.w) * smoothstep(0.8, 3.0, away) * mix(1.0, 0.42, smoothstep(4.0, 9.0, away)) * (1.0 - smoothstep(10.0, 12.0, away));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'uniform vec3 tint; varying vec2 at; varying float thin;\nvoid main() { gl_FragColor = vec4(mix(tint, vec3(1.0), 0.7), thin * (1.0 - at.y) * (1.0 - abs(at.x)));\n#include <colorspace_fragment>\n}',
    });
    share(streaks);
    this.splash = new RainSplash(scene);
    this.drips = new EaveDrips(scene);
    this.fireflies = new Fireflies(scene);
    this.rain = new Mesh(drop, streaks);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
    this.light();
  }

  private fireflies: Fireflies;
  private drips: EaveDrips;

  set(weather: WeatherId): void {
    if (weather === this.weather) return;
    this.weather = weather;
    // A day that begins with rain has been wet since the night.
    if (isWet(weather)) nature.wet.value = Math.max(nature.wet.value, 0.8);
    else nature.wet.value *= 0.15;
    this.rain.visible = isWet(weather);
    this.nextFlash = 4;
    this.light();
  }

  /** Puts sun, haze and sky where they are at this hour. */
  private light(): void {
    const { hour } = this;
    const i = HOURS.findIndex((row) => row.at > hour);
    const [a, b] = [HOURS[i - 1], HOURS[i]];
    const t = (hour - a.at) / (b.at - a.at);
    const mix = (key: 'power' | 'around' | 'fill' | 'glow' | 'stars') => MathUtils.lerp(a[key], b[key], t);
    const mood = MOODS[this.weather];
    const u = this.dome.material.uniforms;
    const along = (hour - RISE) / (SET - RISE);
    const day = along > 0 && along < 1;
    // East to west, a little to the south, as over the delta; low enough at both ends for long shadows.
    const high = Math.sin(Math.PI * along) * 1.22;
    nature.sunWay.value.set(Math.cos(Math.PI * along) * Math.cos(high * 0.9), Math.sin(high), 0.42).normalize();
    this.way.copy(day ? nature.sunWay.value : MOON);
    this.way.y = Math.max(this.way.y, 0.16);
    this.way.normalize();
    this.dark = mix('stars');

    this.sun.color.lerpColors(a.sun, b.sun, t);
    this.sun.intensity = mix('power') * mood.sun;
    this.fill.intensity = mix('fill') * mood.fill;
    // Moonlight is blue, from above and from the ground.
    this.fill.color.lerpColors(DAY.above, NIGHT.above, this.dark);
    this.fill.groundColor.lerpColors(DAY.below, NIGHT.below, this.dark);
    if (isWet(this.weather)) {
      this.fill.color.lerp(WET.above, 0.8 * (1 - this.dark));
      this.fill.groundColor.lerp(WET.below, 0.8 * (1 - this.dark));
    }
    this.scene.environmentIntensity = mix('around') * mood.around;
    const haze = new Color().lerpColors(a.haze, b.haze, t);
    haze.lerp(new Color(mood.haze).multiplyScalar(MathUtils.clamp(mix('around') / 0.75, 0.12, 1)), mood.grey);
    const fog = this.scene.fog as FogExp2;
    fog.color.copy(haze);
    fog.density = mood.thick;
    u.haze.value.copy(haze);
    u.tint.value.lerpColors(a.sky, b.sky, t).multiplyScalar(mood.sky);
    u.sunColor.value.copy(this.sun.color);
    u.stars.value = this.dark;
    u.grey.value = mood.grey;
    const glow = 1 + (mix('glow') - 1) * (1 - mood.grey);
    nature.glow.value.setRGB(glow, 1 + (glow - 1) * 0.35, 1 - (glow - 1) * 0.5);
    nature.clouds.value = mood.clouds;
  }

  update(delta: number, camera: Vector3, hour: number, player: Point, dots: number): void {
    this.fireflies.update(this.dark, nature.wet.value, dots);
    // A soaked roof goes on dripping for a while after the rain.
    this.drips.running = nature.wet.value > 0.55;
    this.splash.update(delta, player, this.weather === 'dong' ? 1 : isWet(this.weather) ? 0.7 : 0);
    if (Math.abs(hour - this.hour) > 0.01) { this.hour = hour; this.light(); }
    this.dome.position.copy(camera);
    this.middle.copy(camera);
    // The breeze itself swells and drops over half a minute.
    const wind = MOODS[this.weather].wind * (0.8 + 0.35 * Math.sin(clock.value * 0.21) * Math.sin(clock.value * 0.083 + 2));
    // The ground is soaked within half a minute and takes two to dry.
    const soaked = isWet(this.weather) ? 1 : 0;
    nature.wet.value = MathUtils.clamp(nature.wet.value + (soaked ? delta / 25 : -delta / 120), 0, 1);
    nature.wind.value += (wind - nature.wind.value) * (1 - Math.exp(-0.8 * delta));
    if (this.weather !== 'dong') return;
    this.nextFlash -= delta;
    if (this.nextFlash < 0) {
      this.nextFlash = 7 + Math.random() * 12;
      // One soft swell of light, never a strobe.
      this.flash = 1;
      this.onThunder(0.6 + Math.random() * 1.6);
    }
    if (!this.flash) return;
    this.flash = Math.max(0, this.flash - delta * 1.6);
    this.light();
    this.fill.intensity = MathUtils.lerp(this.fill.intensity, 2.2, this.flash);
    (this.dome.material.uniforms.tint.value as Color).lerp(new Color(0.75, 0.8, 0.9), this.flash);
  }
}
