import { Color, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, type Scene, Vector3 } from 'three';

const COUNT = 320;
const LOOK = { soil: { color: new Color('#5b3a24'), size: 0.02 }, water: { color: new Color('#e8f4f8'), size: 0.0075 }, seed: { color: new Color('#f0cf74'), size: 0.009 }, chaff: { color: new Color('#d8b85a'), size: 0.012 } };
const UP = new Vector3(0, 1, 0);
export type Splash = keyof typeof LOOK;

/** Bits of earth, drops of water and grains that fly up and fall. */
export class Splashes {
  private mesh = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshStandardMaterial({ roughness: 0.6 }), COUNT);
  private bits = Array.from({ length: COUNT }, () => ({ at: new Vector3(), speed: new Vector3(), size: 0, floor: 0 }));
  private next = 0;
  private place = new Matrix4();
  private turn = new Quaternion();
  private way = new Vector3();
  private stretch = new Vector3();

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
      // What flies fast is seen as a streak.
      const pace = bit.speed.length();
      this.turn.setFromUnitVectors(UP, this.way.copy(bit.speed).divideScalar(pace || 1));
      this.mesh.setMatrixAt(i, this.place.compose(bit.at, this.turn, this.stretch.set(bit.size, bit.size * (1 + Math.min(4, pace * 1.3)), bit.size)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
