import { Mesh, MeshStandardMaterial, type Scene, Vector4 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clock } from '../core/clock';
import { floorHeight, type Point, wading, walk } from '../world/layout';
import { share } from '../gfx/look';
import { touch } from '../gfx/touch';
import { inMetres } from '../gfx/materials';

const HOME: Point = { x: 3.3, z: 11.5 };
/** And where he keeps dry, and sleeps. */
const MAT: Point = { x: 3.95, z: 9.72 };
/** The yard he keeps: he sees the player off at its edge and waits there. */
const YARD = { x0: -8.5, x1: 9, z0: 4, z1: 17.4 };
const inYard = (p: Point) => p.x > YARD.x0 && p.x < YARD.x1 && p.z > YARD.z0 && p.z < YARD.z1;

/** The yellow dog of the house. He wags his tail at the player, trots along in the yard and goes back to the steps. */
export class Dog {
  private mesh: Mesh | null = null;
  private at = { ...HOME };
  private yaw = 0.3;
  private speed = 0;
  private stride = 0;
  /** Step, how much he walks, how hard he wags, how far he turns his head. */
  private pose = { value: new Vector4() };

  /** Seconds since he last had company. */
  private alone = 30;

  /** What stands on the ground, once it has loaded. */
  get body(): { root: Mesh }[] { return this.mesh ? [{ root: this.mesh }] : []; }

  constructor(scene: Scene, models: GLTFLoader, private onBark: () => void) {
    models.load('models/dog.glb', ({ scene: model }) => {
      model.traverse((node) => {
        if (!(node instanceof Mesh) || this.mesh) return;
        const material = node.material as MeshStandardMaterial;
        material.onBeforeCompile = (shader) => {
          share(shader);
          shader.uniforms.pose = this.pose;
          // Legs swing in crossed pairs, the tail wags from its root, the head turns to whoever he looks at.
          shader.vertexShader = `uniform vec4 pose;\n${shader.vertexShader}`.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
            float leg = 1.0 - smoothstep(0.1, 0.27, position.y);
            float beat = pose.x + (position.x * position.z > 0.0 ? 0.0 : 3.14159);
            transformed.z += leg * pose.y * 0.11 * sin(beat) * (1.0 - position.y / 0.3);
            transformed.y += leg * pose.y * 0.035 * max(0.0, cos(beat)) + pose.y * 0.012 * sin(pose.x * 2.0) * (1.0 - leg);
            float tail = smoothstep(-0.19, -0.29, position.z) * smoothstep(0.3, 0.42, position.y);
            transformed.x += tail * pose.z * 0.07 * sin(worldTime * 15.0);
            float neck = smoothstep(0.1, 0.24, position.z) * smoothstep(0.28, 0.38, position.y);
            transformed.x += neck * pose.w * (position.z - 0.1);
            transformed.y += (1.0 - leg) * 0.004 * sin(worldTime * 3.1);`);
        };
        this.mesh = new Mesh(inMetres(node), material);
        this.mesh.castShadow = this.mesh.receiveShadow = true;
        scene.add(this.mesh);
      });
    });
  }

  update(delta: number, player: Point, asleep: boolean): void {
    const { mesh, at } = this;
    if (!mesh) return;
    const away = Math.hypot(player.x - at.x, player.z - at.z);
    const indoors = asleep || touch.raining.value > 0;
    const follows = !indoors && inYard(player) && away < 9;
    // He greets whoever comes home after a while.
    if (follows && this.alone > 25) this.onBark();
    this.alone = follows ? 0 : this.alone + delta;
    const goal = follows ? player : indoors ? MAT : HOME;
    const [dx, dz] = [goal.x - at.x, goal.z - at.z];
    const far = Math.hypot(dx, dz);
    const near = follows ? 1.35 : 0.25;
    const pace = far > near + (this.speed > 0.1 ? 0 : 0.7) ? Math.min(3.4, 0.9 + (far - near) * 1.3) : 0;
    this.speed += (pace - this.speed) * (1 - Math.exp(-6 * delta));
    const face = Math.atan2(player.x - at.x, player.z - at.z);
    const wanted = this.speed > 0.15 ? Math.atan2(dx, dz) : follows ? face : 0.3;
    const gap = Math.atan2(Math.sin(wanted - this.yaw), Math.cos(wanted - this.yaw));
    this.yaw += gap * (1 - Math.exp(-(this.speed > 0.15 ? 7 : 1.2) * delta));
    if (this.speed > 0.05) {
      const next = walk(at, Math.sin(this.yaw) * this.speed * delta, Math.cos(this.yaw) * this.speed * delta);
      // He does not like to get wet.
      if (wading(next) < 0.12) Object.assign(at, next); else this.speed = 0;
    }
    this.stride += this.speed * delta;
    const look = Math.atan2(Math.sin(face - this.yaw), Math.cos(face - this.yaw));
    const { value: pose } = this.pose;
    pose.set(this.stride * 11, Math.min(1, this.speed / 0.8), pose.z + ((follows && away < 3.5 ? 1 : 0.12) - pose.z) * (1 - Math.exp(-4 * delta)), pose.w + ((away < 5 && Math.abs(look) < 1.5 ? look * 0.55 : 0.25 * Math.sin(clock.value * 0.5)) - pose.w) * (1 - Math.exp(-5 * delta)));
    mesh.position.set(at.x, mesh.position.y + (floorHeight(at) - mesh.position.y) * (1 - Math.exp(-14 * delta)), at.z);
    mesh.rotation.y = this.yaw;
  }
}
