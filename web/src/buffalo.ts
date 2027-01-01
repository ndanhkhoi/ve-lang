import { Mesh, MeshStandardMaterial, type Scene, Vector4 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clock } from './clock';
import { BUFFALO, groundHeight, type Point } from './layout';
import { share } from './look';
import { halvePictures, inMetres } from './materials';

/** The neighbour's buffalo by the rice field: it chews, flicks its tail and looks up at whoever comes near. */
export class Buffalo {
  /** How far the head turns, how low it hangs. */
  private pose = { value: new Vector4(0, 0.6) };
  private there = false;
  private next = 4;

  constructor(scene: Scene, models: GLTFLoader, light: boolean) {
    models.load('models/buffalo.glb', ({ scene: model }) => {
      if (light) halvePictures(model);
      model.traverse((node) => {
        if (!(node instanceof Mesh) || this.there) return;
        this.there = true;
        const material = node.material as MeshStandardMaterial;
        material.onBeforeCompile = (shader) => {
          share(shader);
          shader.uniforms.pose = this.pose;
          // The head swings and sinks from the shoulders, the tail swishes from its root in bursts, the flanks breathe.
          shader.vertexShader = `uniform vec4 pose;\n${shader.vertexShader}`.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
            float neck = smoothstep(0.35, 0.95, position.x) * smoothstep(0.55, 0.85, position.y);
            transformed.z += neck * pose.x * (position.x - 0.35);
            transformed.y -= neck * pose.y * (position.x - 0.35) * 0.5;
            transformed.y += smoothstep(1.05, 1.25, position.x) * neck * 0.008 * sin(worldTime * 4.2);
            float tail = smoothstep(-0.98, -1.2, position.x) * smoothstep(1.2, 0.5, position.y);
            transformed.z += tail * 0.24 * sin(worldTime * 3.4) * smoothstep(-0.2, 0.6, sin(worldTime * 0.7));
            float flank = (1.0 - smoothstep(0.3, 0.6, abs(position.x))) * smoothstep(0.5, 0.8, position.y);
            transformed.z += flank * sign(position.z) * 0.008 * sin(worldTime * 1.6);`);
        };
        const body = new Mesh(inMetres(node), material);
        body.castShadow = body.receiveShadow = true;
        body.position.set(BUFFALO.x, groundHeight(BUFFALO) - 0.02, BUFFALO.z);
        body.rotation.y = BUFFALO.turn;
        scene.add(body);
      });
    });
  }

  /** True when it lows. */
  update(delta: number, player: Point): boolean {
    const [dx, dz] = [player.x - BUFFALO.x, player.z - BUFFALO.z];
    // The model looks along +x before it is turned.
    const side = Math.atan2(-dz, dx) - BUFFALO.turn;
    const look = Math.atan2(Math.sin(side), Math.cos(side));
    const curious = Math.hypot(dx, dz) < 7 && Math.abs(look) < 2;
    const { value: pose } = this.pose;
    const ease = 1 - Math.exp(-2 * delta);
    pose.x += ((curious ? -Math.max(-0.6, Math.min(0.6, look * 0.5)) : 0.14 * Math.sin(clock.value * 0.3)) - pose.x) * ease;
    const calls = Math.hypot(dx, dz) < 13 && (this.next -= delta) < 0;
    if (calls) this.next = 18 + Math.random() * 22;
    pose.y += ((curious ? 0 : 0.55 + 0.25 * Math.sin(clock.value * 0.21)) - pose.y) * ease;
    return calls;
  }
}
