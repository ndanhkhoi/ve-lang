import { BufferAttribute, BufferGeometry, Color, Line, LineBasicMaterial, Mesh, MeshStandardMaterial, type Object3D, type Scene, Vector3 } from 'three';
import { clock } from '../core/clock';
import type { Point } from '../world/layout';
import { water } from '../world/layout';
import { Shape } from '../gfx/shapes';
import { ROD_TIP, TOOLS } from '../people/tools';
import { ring } from '../gfx/touch';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const LINE = 12;

export type Strike = 'early' | 'late' | 'caught';
type Phase = 'cast' | 'wait' | 'bite' | 'strike';

/** Câu cá: cast, watch the float, and lift when it goes under. */
export class Angler {
  private float: Mesh;
  private line: Line;
  private phase: Phase | null = null;
  private time = 0;
  private until = 0;
  private nibble = 0;
  private spot = V(0, 0, 0);
  private result: Strike | null = null;

  constructor(scene: Scene, private on: { ready(): void; splash(): void; nibble(): void; bite(): void; done(result: Strike): void }) {
    const shape = new Shape();
    shape.fruit(V(0, 0.02, 0), V(0.022, 0.05, 0.022), (_, v) => new Color(v < 0.5 ? '#d8321f' : '#efe9dc'), undefined, 12, 10);
    shape.tube([V(0, 0.05, 0), V(0, 0.13, 0)], () => 0.004, () => new Color('#d8321f'), 5);
    this.float = new Mesh(shape.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }));
    this.line = new Line(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(LINE * 3), 3)), new LineBasicMaterial({ color: '#dfe6ea', transparent: true, opacity: 0.7 }));
    this.line.frustumCulled = false;
    this.float.visible = this.line.visible = false;
    scene.add(this.float, this.line);
  }

  get busy(): boolean { return this.phase !== null; }

  /** `patience` is how long until a fish comes, in seconds. */
  start(from: Point, facing: number, patience: number): void {
    const far = 3.3;
    this.spot.set(from.x + Math.sin(facing) * far, 0, from.z + Math.cos(facing) * far);
    this.phase = 'cast';
    this.time = 0;
    this.until = patience;
    this.nibble = patience * 0.45;
    this.result = null;
  }

  /** The player lifts the rod. */
  lift(): void {
    if (this.phase !== 'wait' && this.phase !== 'bite') return;
    this.result = this.phase === 'bite' ? 'caught' : 'early';
    this.go('strike');
  }

  /** Walks away: everything comes out of the water at once. */
  stop(): void {
    this.phase = null;
    this.float.visible = this.line.visible = false;
  }

  private go(phase: Phase): void { this.phase = phase; this.time = 0; }

  /** Returns the moment of the pose, from 0 (rod down) to 1 (rod straight up), or null when nobody fishes. */
  update(delta: number): number | null {
    if (!this.phase) return null;
    this.time += delta;
    const t = this.time;
    let lifted = 0.42;
    let depth = 0;
    if (this.phase === 'cast') {
      // Back over the shoulder, then out.
      lifted = t < 0.55 ? 0.42 + 0.5 * Math.sin((t / 0.55) * Math.PI * 0.5) : Math.max(0.36, 0.92 - (t - 0.55) * 3.2);
      if (t > 1.05) { this.go('wait'); this.on.splash(); ring(this.spot.x, this.spot.z, 1.1); this.on.ready(); }
    } else if (this.phase === 'wait') {
      if (this.nibble > 0 && t > this.nibble) { this.nibble = 0; ring(this.spot.x, this.spot.z, 0.35); this.on.nibble(); }
      const since = t - this.nibble;
      if (!this.nibble && since < 0.5) depth = 0.02 * Math.sin(since * 30);
      if (t > this.until) { this.go('bite'); ring(this.spot.x, this.spot.z, 0.9); this.on.bite(); }
    } else if (this.phase === 'bite') {
      depth = 0.1 + 0.035 * Math.sin(t * 24);
      lifted = 0.37 + 0.015 * Math.sin(t * 20);
      if (t > 1.5) { this.result = 'late'; this.go('strike'); }
    } else {
      lifted = Math.min(0.85, 0.42 + t * 2.4) - Math.max(0, t - 0.45) * 0.6;
      if (t > 0.9) { const result = this.result!; this.stop(); this.on.done(result); return null; }
    }
    this.draw(depth);
    return lifted;
  }

  private draw(depth: number): void {
    const rod = TOOLS.angle as Object3D;
    rod.updateWorldMatrix(true, false);
    const tip = rod.localToWorld(ROD_TIP.clone());
    const out = this.phase === 'cast' ? Math.max(0, (this.time - 0.62) / 0.43) : 1;
    const back = this.phase === 'strike' ? Math.min(1, this.time / 0.5) : 0;
    const surface = water.level + 0.012 * Math.sin(clock.value * 2.1) - depth;
    const end = tip.clone().add(V(0, -0.9, 0)).lerp(V(this.spot.x, surface, this.spot.z), Math.min(1, out) * (1 - back));
    if (out < 1) end.y += Math.sin(Math.min(1, out) * Math.PI) * 1.1;
    this.float.position.copy(end);
    this.float.rotation.z = this.phase === 'wait' ? 0.12 * Math.sin(clock.value * 1.4) : depth * 3;
    const at = this.line.geometry.attributes.position as BufferAttribute;
    const slack = this.phase === 'wait' ? 0.5 : 0.08;
    for (let i = 0; i < LINE; i++) {
      const k = i / (LINE - 1);
      const p = tip.clone().lerp(end, k);
      at.setXYZ(i, p.x, p.y - slack * Math.sin(Math.PI * k), p.z);
    }
    at.needsUpdate = true;
    this.float.visible = this.line.visible = true;
  }
}
