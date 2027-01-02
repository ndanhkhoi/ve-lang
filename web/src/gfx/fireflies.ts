import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, type Scene, ShaderMaterial } from 'three';
import { groundHeight, HEDGE, type Point, shore } from '../world/layout';
import { share } from './look';
import { random } from './shapes';

const COUNT = 90;

/** Đom đóm: on dry nights they drift over the hedge and along the banks, each with its own slow blink. */
export class Fireflies {
  private points: Points<BufferGeometry, ShaderMaterial>;

  constructor(scene: Scene) {
    const r = random(401);
    const homes: Point[] = HEDGE.filter((_, i) => i % 3 === 0);
    while (homes.length < COUNT) { const p = { x: r(-16, 17), z: r(-14, 27) }; if (Math.abs(shore(p)) < 1.3) homes.push(p); }
    const place = new Float32Array(homes.flatMap((p) => [p.x + r(-0.6, 0.6), Math.max(groundHeight(p), -0.3) + r(0.5, 1.9), p.z + r(-0.6, 0.6)]));
    const shape = new BufferGeometry();
    shape.setAttribute('position', new BufferAttribute(place, 3));
    shape.setAttribute('seed', new BufferAttribute(new Float32Array(homes.map(() => r(0, 100))), 1));
    const look = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { shown: { value: 0 }, dots: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float worldTime, shown, dots; varying float glow;
        void main() {
          float t = worldTime * 0.35 + seed;
          vec3 p = position + vec3(sin(t * 1.3) + 0.4 * sin(t * 3.1), 0.35 * sin(t * 1.9 + 1.0), cos(t) + 0.4 * cos(t * 2.7)) * 0.55;
          float beat = sin(worldTime * (0.9 + fract(seed) * 0.7) + seed);
          glow = shown * smoothstep(-0.2, 0.7, beat);
          vec4 eye = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * eye;
          gl_PointSize = dots * clamp(170.0 / -eye.z, 6.0, 36.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float glow;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(mix(vec3(0.55, 0.95, 0.2), vec3(1.0, 1.0, 0.75), smoothstep(0.3, 0.0, d)), glow * (0.3 * pow(max(1.0 - d, 0.0), 2.0) + smoothstep(0.26, 0.1, d)));
        }`,
    });
    share(look);
    this.points = new Points(shape, look);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  /** `dark` and `wet` from 0 to 1; `dots` is how many dots the screen draws for each of its points. */
  update(dark: number, wet: number, dots: number): void {
    const shown = Math.max(0, dark * 1.6 - 0.6) * (1 - wet);
    this.points.visible = shown > 0.01;
    Object.assign(this.points.material.uniforms.shown, { value: shown });
    Object.assign(this.points.material.uniforms.dots, { value: dots });
  }
}
