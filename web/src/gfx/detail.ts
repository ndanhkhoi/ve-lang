import type { BufferGeometry, Camera, InstancedMesh } from 'three';

/** From this many metres on a tuft of grass is drawn with fewer, broader blades; nobody can count them from there. */
const PLAIN_FROM = 11;
export type Lawn = { mesh: InstancedMesh; x: number; z: number; full: BufferGeometry; plain: BufferGeometry };

/** Everything is always drawn; what stands far away only takes a simpler shape. */
export class Detail {
  private turn = 0;

  constructor(private lawns: readonly Lawn[]) {}

  update({ position }: Camera): void {
    if (this.turn++ % 10) return;
    for (const { mesh, x, z, full, plain } of this.lawns) mesh.geometry = Math.hypot(x - position.x, z - position.z) < PLAIN_FROM ? full : plain;
  }
}
