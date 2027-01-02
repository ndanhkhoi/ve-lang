import { CanvasTexture, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, type Scene, Vector3 } from 'three';
import { floorHeight, type Point } from '../world/layout';

/** How many people can be in sight at once. */
const MOST = 20;

/** The soft dark patch where something touches the ground; without it things seem to hover. */
export class Contacts {
  private mesh: InstancedMesh;
  private fixed: number;

  constructor(scene: Scene, things: (Point & { r: number })[], private people: () => { root: { position: Vector3; visible: boolean } }[]) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const pen = canvas.getContext('2d')!;
    const soft = pen.createRadialGradient(32, 32, 4, 32, 32, 32);
    soft.addColorStop(0, 'rgb(0 0 0 / .8)');
    soft.addColorStop(0.45, 'rgb(0 0 0 / .5)');
    soft.addColorStop(1, 'rgb(0 0 0 / 0)');
    pen.fillStyle = soft;
    pen.fillRect(0, 0, 64, 64);
    const material = new MeshBasicMaterial({ map: new CanvasTexture(canvas), color: '#150e07', transparent: true, depthWrite: false, opacity: 0.72, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.fixed = things.length;
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material, things.length + MOST);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    things.forEach((t, i) => this.put(i, t, t.r * 2));
    scene.add(this.mesh);
  }

  private put(i: number, p: Point, size: number): void {
    this.mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(p.x, floorHeight(p) + 0.012, p.z), new Quaternion(), new Vector3(size, 1, size)));
  }

  update(): void {
    const seen = this.people().filter(({ root }) => root.visible).slice(0, MOST);
    seen.forEach(({ root }, i) => this.put(this.fixed + i, root.position, 0.66));
    this.mesh.count = this.fixed + seen.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
