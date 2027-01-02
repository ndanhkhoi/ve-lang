import { type Camera, InstancedMesh, Matrix4, Mesh, type Object3D, type Scene, Sphere, Vector3 } from 'three';

/** Beyond this many metres the short grass has shrunk into the ground (see `sway` in materials.ts). */
export const GRASS_ENDS = 15;

/**
 * Leaves out whatever would only be a few dots on a phone's screen. Things are moved to a layer no camera looks at,
 * so showing and hiding them for other reasons goes on as before.
 */
export class Far {
  private things: Mesh[] = [];
  private turn = 0;
  private sphere = new Sphere();
  private size = new Vector3();
  private first = new Matrix4();
  /** The smallest size that is still drawn, as height over distance. */
  limit = 0.02;

  constructor(private scene: Scene) {}

  update(camera: Camera): void {
    // New things keep arriving while the game loads, so the list is made anew every few seconds.
    if (this.turn % 240 === 0) this.gather();
    if (this.turn++ % 12) return;
    const eye = camera.position;
    for (const mesh of this.things) {
      let near: number;
      let radius = mesh.geometry.boundingSphere!.radius;
      if (mesh instanceof InstancedMesh) {
        // A square full of plants counts from its nearest edge, and each plant by its own size.
        if (!mesh.boundingSphere) mesh.computeBoundingSphere();
        mesh.getMatrixAt(0, this.first);
        radius *= this.size.setFromMatrixColumn(this.first, 1).length();
        near = this.sphere.copy(mesh.boundingSphere!).applyMatrix4(mesh.matrixWorld).center.distanceTo(eye) - this.sphere.radius;
      } else {
        this.sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
        radius = this.sphere.radius;
        near = this.sphere.center.distanceTo(eye) - radius;
      }
      if (near < 6 || radius / near > this.limit) mesh.layers.enable(0);
      else mesh.layers.disable(0);
    }
  }

  private gather(): void {
    this.things = [];
    this.scene.traverse((node: Object3D) => {
      // People decide for themselves; they move, and their shape says nothing about where they are.
      if (!(node instanceof Mesh) || 'isSkinnedMesh' in node || !node.frustumCulled) return;
      if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
      if (Number.isFinite(node.geometry.boundingSphere?.radius)) this.things.push(node);
    });
  }
}
