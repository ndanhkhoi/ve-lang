import { Color, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, type Scene, Vector3 } from 'three';

const COUNT = 140;
const LOOK = { soil: { color: new Color('#5b3a24'), size: 0.02 }, water: { color: new Color('#cfe3ea'), size: 0.009 }, seed: { color: new Color('#d9b65f'), size: 0.008 }, chaff: { color: new Color('#d8b85a'), size: 0.012 } };
export type Splash = keyof typeof LOOK;

/** Bits of earth, drops of water and grains that fly up and fall. */
export class Splashes {
  private mesh = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshStandardMaterial({ roughness: 0.6 }), COUNT);
  private bits = Array.from({ length: COUNT }, () => ({ at: new Vector3(), speed: new Vector3(), size: 0, floor: 0 }));
  private next = 0;

  constructor(scene: Scene) {
    this.mesh.frustumCulled = false;
    for (let i = 0; i < COUNT; i++) this.mesh.setColorAt(i, LOOK.soil.color);
    scene.add(this.mesh);
    this.update(0);
  }

  throw(kind: Splash, count: number, from: Vector3, speed: Vector3, spread: number, floor: number): void {
    const any = () => (Math.random() - 0.5) * 2 * spread;
    for (let i = 0; i < count; i++) {
      const bit = this.bits[this.next];
      bit.at.copy(from);
      bit.speed.set(speed.x + any(), speed.y + any(), speed.z + any());
      bit.size = LOOK[kind].size * (0.6 + Math.random() * 0.8);
      bit.floor = floor;
      this.mesh.setColorAt(this.next, LOOK[kind].color);
      this.next = (this.next + 1) % COUNT;
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(delta: number): void {
    this.bits.forEach((bit, i) => {
      if (bit.size) {
        bit.speed.y -= 9.8 * delta;
        bit.at.addScaledVector(bit.speed, delta);
        if (bit.at.y < bit.floor) bit.size = 0;
      }
      this.mesh.setMatrixAt(i, new Matrix4().makeScale(bit.size, bit.size, bit.size).setPosition(bit.at));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
