import { BufferAttribute, BufferGeometry, Color, type DirectionalLight, type FogExp2, type HemisphereLight, LineBasicMaterial, LineSegments, MathUtils, type Scene, type Vector3 } from 'three';
import { isWet, type WeatherId } from './farm-state';

type Mood = { sun: number; sunColor: string; sky: number; around: number; fill: number; fog: string; thick: number };
const MOODS: Record<WeatherId, Mood> = {
  nang: { sun: 3.3, sunColor: '#ffe9c4', sky: 1, around: 1.05, fill: 0.75, fog: '#c9d6d6', thick: 0.014 },
  gat: { sun: 4.1, sunColor: '#ffdca0', sky: 1.15, around: 1.05, fill: 0.7, fog: '#e6dcbf', thick: 0.012 },
  mua: { sun: 0.75, sunColor: '#cfd8e2', sky: 0.42, around: 0.85, fill: 0.9, fog: '#8f9c9f', thick: 0.026 },
  dong: { sun: 0.35, sunColor: '#aebccc', sky: 0.22, around: 0.62, fill: 0.75, fog: '#5f6b70', thick: 0.033 },
};
const DROPS = 1400;
const BOX = { x: 22, y: 11, z: 22 };

/** Sunshine, heat, rain and storm: light, fog and falling water that follow the day's weather. */
export class Sky {
  private rain: LineSegments;
  private fallen = 0;
  private flash = 0;
  private nextFlash = 6;
  private weather: WeatherId = 'nang';

  constructor(private scene: Scene, private sun: DirectionalLight, private fill: HemisphereLight, private onThunder: (delay: number) => void) {
    const at = new Float32Array(DROPS * 6);
    for (let i = 0; i < DROPS; i++) {
      const [x, y, z] = [Math.random() * BOX.x, Math.random() * BOX.y, Math.random() * BOX.z];
      at.set([x, y, z, x + 0.03, y + 0.34, z + 0.01], i * 6);
    }
    const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(at, 3));
    const material = new LineBasicMaterial({ color: '#dfe9ee', transparent: true, opacity: 0.34, depthWrite: false });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.fallen = { get value() { return rainClock.value; } };
      shader.uniforms.middle = { value: this.middle };
      // Each drop wraps around inside a box that travels with the camera, so the rain never runs out.
      shader.vertexShader = `uniform float fallen;\nuniform vec3 middle;\n${shader.vertexShader}`.replace('#include <begin_vertex>', /* glsl */ `
        vec3 box = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)});
        vec3 tail = gl_VertexID % 2 == 1 ? vec3(0.03, 0.34, 0.01) : vec3(0.0);
        vec3 drop = position - tail;
        drop.y -= fallen;
        vec3 corner = middle - box * 0.5;
        vec3 transformed = mod(drop - corner, box) + corner + tail;`);
    };
    this.rain = new LineSegments(geometry, material);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
  }

  private middle = { x: 0, y: 0, z: 0 } as Vector3;

  set(weather: WeatherId): void {
    this.weather = weather;
    const mood = MOODS[weather];
    this.sun.intensity = mood.sun;
    this.sun.color.set(mood.sunColor);
    this.scene.backgroundIntensity = mood.sky;
    this.scene.environmentIntensity = mood.around;
    this.fill.intensity = mood.fill;
    const fog = this.scene.fog as FogExp2;
    fog.color = new Color(mood.fog);
    fog.density = mood.thick;
    this.rain.visible = isWet(weather);
    this.nextFlash = 4;
  }

  update(delta: number, camera: Vector3): void {
    if (!this.rain.visible) return;
    this.fallen += delta * 11;
    rainClock.value = this.fallen;
    Object.assign(this.middle, { x: camera.x, y: camera.y, z: camera.z });
    if (this.weather !== 'dong') return;
    this.nextFlash -= delta;
    if (this.nextFlash < 0) {
      this.nextFlash = 7 + Math.random() * 12;
      // One soft swell of light, never a strobe.
      this.flash = 1;
      this.onThunder(0.6 + Math.random() * 1.6);
    }
    this.flash = Math.max(0, this.flash - delta * 1.6);
    this.scene.backgroundIntensity = MathUtils.lerp(MOODS.dong.sky, 0.75, this.flash);
    this.fill.intensity = MathUtils.lerp(MOODS.dong.fill, 1.9, this.flash);
  }
}
const rainClock = { value: 0 };
