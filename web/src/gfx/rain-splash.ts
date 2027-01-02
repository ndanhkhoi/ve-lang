import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Scene, ShaderMaterial } from 'three';
import { clock } from '../core/clock';
import { inside, floorHeight, HOUSE, type Point, PORCH, shore, water } from '../world/layout';
import { share } from './look';

const COUNT = 220;
/** How long one lasts, and how far from the player they fall. */
const LIFE = 0.26;
const REACH = 7.5;

/** The little crowns that rain throws up from earth, concrete and water round the player. */
export class RainSplash {
  private mesh: Mesh;
  private drops = new InstancedBufferAttribute(new Float32Array(COUNT * 4).fill(-99), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
  private next = 0;
  private owed = 0;

  constructor(scene: Scene) {
    const crown = new InstancedBufferGeometry();
    crown.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    crown.setIndex([0, 1, 2, 0, 2, 3]);
    crown.setAttribute('drop', this.drops);
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 drop; uniform float worldTime; varying vec2 at; varying float age;
        void main() {
          age = (worldTime - drop.w) / ${LIFE.toFixed(2)};
          at = position.xy;
          vec4 eye = viewMatrix * vec4(drop.xyz, 1.0);
          eye.xy += position.xy * vec2(0.085, 0.085) * (0.5 + 0.7 * age);
          gl_Position = age > 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * eye;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 at; varying float age;
        void main() {
          float d = length(vec2(at.x, at.y * 1.15));
          float rim = smoothstep(0.2, 0.0, abs(d - 0.25 - 0.6 * age)) * (0.55 + 0.45 * sin(atan(at.y, at.x) * 9.0));
          gl_FragColor = vec4(vec3(0.86, 0.92, 0.95), rim * (1.0 - age) * 0.9);
        }`,
    });
    share(material);
    this.mesh = new Mesh(crown, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** `hard` is how hard it rains, from 0 to 1. */
  update(delta: number, { x, z }: Point, hard: number): void {
    this.mesh.visible = hard > 0;
    if (!hard) return;
    this.owed = Math.min(this.owed + delta * (COUNT / LIFE) * 0.9 * hard, 40);
    for (; this.owed >= 1; this.owed--) {
      const a = Math.random() * 6.283;
      const d = Math.sqrt(Math.random()) * REACH;
      const p = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d };
      if (inside({ ...HOUSE, z1: PORCH.z1 }, p, -0.6)) continue;
      this.drops.setXYZW(this.next, p.x, shore(p) > 0.05 ? water.level : floorHeight(p) + 0.01, p.z, clock.value - Math.random() * 0.03);
      this.next = (this.next + 1) % COUNT;
    }
    this.drops.needsUpdate = true;
  }
}
