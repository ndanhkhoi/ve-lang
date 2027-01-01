import {
  BackSide, BufferAttribute, BufferGeometry, Color, type DirectionalLight, type FogExp2, type HemisphereLight, LineBasicMaterial, LineSegments, MathUtils, Mesh, type Scene,
  ShaderMaterial, SphereGeometry, type Texture, Vector3,
} from 'three';
import { isWet, type WeatherId } from './farm-state';
import { nature, share } from './look';
import { clock } from './clock';

/** What the weather does to the light of the hour. */
type Mood = { sun: number; sky: number; around: number; fill: number; haze: string; grey: number; thick: number; wind: number; clouds: number };
const MOODS: Record<WeatherId, Mood> = {
  nang: { sun: 1, sky: 1, around: 1, fill: 1, haze: '#c9d6d6', grey: 0, thick: 0.014, wind: 0.75, clouds: 0.5 },
  gat: { sun: 1.18, sky: 1.08, around: 1.1, fill: 1.1, haze: '#e6dcbf', grey: 0.35, thick: 0.012, wind: 0.35, clouds: 0.12 },
  mua: { sun: 0.17, sky: 0.45, around: 1.1, fill: 1.5, haze: '#8f9c9f', grey: 0.85, thick: 0.026, wind: 1.3, clouds: 0 },
  dong: { sun: 0.08, sky: 0.24, around: 0.8, fill: 1.2, haze: '#5f6b70', grey: 0.95, thick: 0.033, wind: 2.3, clouds: 0 },
};

/** The light through the day, by the hour. Between two rows everything blends. */
const HOURS = [
  { at: 0, sun: '#8fb2e6', power: 1.7, around: 0.24, fill: 0.5, haze: '#141d30', sky: '#0b1226', glow: 1, stars: 1 },
  { at: 4.8, sun: '#8fb2e6', power: 1.5, around: 0.25, fill: 0.5, haze: '#1a2439', sky: '#101a33', glow: 1, stars: 1 },
  { at: 5.5, sun: '#ff9d6b', power: 0.3, around: 0.5, fill: 0.8, haze: '#7c7a8c', sky: '#4a5478', glow: 1.5, stars: 0.15 },
  { at: 6.2, sun: '#ffb677', power: 4.6, around: 0.82, fill: 0.95, haze: '#d9b995', sky: '#b9a6a0', glow: 1.45, stars: 0 },
  { at: 7.5, sun: '#ffd8a2', power: 4.9, around: 0.8, fill: 0.65, haze: '#e2d8b6', sky: '#f3ead8', glow: 1.2, stars: 0 },
  { at: 10, sun: '#fff0d6', power: 4.7, around: 0.82, fill: 0.6, haze: '#d6dfd8', sky: '#ffffff', glow: 1.08, stars: 0 },
  { at: 14, sun: '#fff1da', power: 4.7, around: 0.82, fill: 0.6, haze: '#d6dfd8', sky: '#ffffff', glow: 1.08, stars: 0 },
  { at: 16.5, sun: '#ffd596', power: 4.9, around: 0.8, fill: 0.65, haze: '#e6d3a6', sky: '#f6e6cc', glow: 1.25, stars: 0 },
  { at: 17.7, sun: '#ffab68', power: 4.6, around: 0.78, fill: 0.9, haze: '#dba473', sky: '#c99b86', glow: 1.6, stars: 0 },
  { at: 18.3, sun: '#ff8a5c', power: 0.3, around: 0.5, fill: 0.8, haze: '#6d6480', sky: '#4b4a72', glow: 1.5, stars: 0.2 },
  { at: 19.2, sun: '#8fb2e6', power: 1.6, around: 0.25, fill: 0.5, haze: '#18213a', sky: '#0e1730', glow: 1, stars: 1 },
  { at: 24, sun: '#8fb2e6', power: 1.7, around: 0.24, fill: 0.5, haze: '#141d30', sky: '#0b1226', glow: 1, stars: 1 },
].map((row) => ({ ...row, sun: new Color(row.sun), haze: new Color(row.haze), sky: new Color(row.sky) }));

const DROPS = 1400;
const BOX = { x: 22, y: 11, z: 22 };
const MOON = new Vector3(-0.45, 0.72, -0.53).normalize();
/** Hours the sun comes up and goes down. */
const [RISE, SET] = [5.6, 18.2];

/** The sky and its light: hour by hour, in sunshine, heat, rain and storm. */
export class Sky {
  private rain: LineSegments;
  private dome: Mesh<SphereGeometry, ShaderMaterial>;
  private flash = 0;
  private nextFlash = 6;
  private weather: WeatherId = 'nang';
  private hour = 7;
  private middle = new Vector3();
  /** From 0 in daylight to 1 in the dark. */
  dark = 0;
  /** Where the shadows come from. */
  readonly way = new Vector3();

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
          float s = max(dot(d, sunWay), 0.0);
          float clear = 1.0 - grey;
          c += sunColor * (pow(s, 1500.0) * 9.0 + pow(s, 40.0) * 0.22 + pow(s, 6.0) * 0.1) * clear * (1.0 - stars);
          if (stars > 0.01) {
            vec3 cell = floor(d * 90.0);
            float chance = fract(sin(dot(cell, vec3(12.99, 78.23, 37.72))) * 43758.5);
            float point = (1.0 - smoothstep(0.0, 0.32, length(fract(d * 90.0) - 0.5)));
            c += vec3(0.9, 0.95, 1.0) * step(0.985, chance) * point * stars * clear * (0.7 + 0.3 * sin(worldTime * 2.0 + chance * 900.0)) * smoothstep(0.02, 0.3, d.y);
            float m = dot(d, moonWay);
            c += vec3(1.0, 0.97, 0.86) * (smoothstep(0.99962, 0.99972, m) * 1.3 + pow(max(m, 0.0), 260.0) * 0.16) * stars * clear;
          }
          c = mix(c, haze * mix(vec3(1.0), glow, pow(s, 3.0)), exp(-max(d.y - 0.02, 0.0) * 6.5) * 0.92);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    share(this.dome.material);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1;
    scene.add(this.dome);

    const at = new Float32Array(DROPS * 6);
    for (let i = 0; i < DROPS; i++) {
      const [x, y, z] = [Math.random() * BOX.x, Math.random() * BOX.y, Math.random() * BOX.z];
      at.set([x, y, z, x, y, z], i * 6);
    }
    const material = new LineBasicMaterial({ color: '#dfe9ee', transparent: true, opacity: 0.34, depthWrite: false });
    material.onBeforeCompile = (shader) => {
      share(shader);
      shader.uniforms.middle = { value: this.middle };
      // Each drop wraps around inside a box that travels with the camera, so the rain never runs out. Wind slants it.
      shader.vertexShader = `uniform vec3 middle;\n${shader.vertexShader}`.replace('#include <begin_vertex>', /* glsl */ `
        vec3 box = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)});
        vec3 fall = vec3(-0.11 * wind, 1.0, -0.06 * wind);
        vec3 drop = position - fall * worldTime * 11.0;
        vec3 corner = middle - box * 0.5;
        vec3 transformed = mod(drop - corner, box) + corner + (gl_VertexID % 2 == 1 ? fall * 0.34 : vec3(0.0));`);
    };
    this.rain = new LineSegments(new BufferGeometry().setAttribute('position', new BufferAttribute(at, 3)), material);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
    this.light();
  }

  set(weather: WeatherId): void {
    if (weather === this.weather) return;
    this.weather = weather;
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

  update(delta: number, camera: Vector3, hour: number): void {
    if (Math.abs(hour - this.hour) > 0.01) { this.hour = hour; this.light(); }
    this.dome.position.copy(camera);
    this.middle.copy(camera);
    // The breeze itself swells and drops over half a minute.
    const wind = MOODS[this.weather].wind * (0.8 + 0.35 * Math.sin(clock.value * 0.21) * Math.sin(clock.value * 0.083 + 2));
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
