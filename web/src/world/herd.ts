import { type BufferGeometry, DynamicDrawUsage, Frustum, InstancedMesh, type Material, Matrix4, type PerspectiveCamera, Sphere, type Vector3 } from 'three';
import { water } from './layout';

type Square = { id: number; matrices: Float32Array; around: Sphere };
/** Things this near to where the camera looks may throw a shadow into the picture from outside it. */
const SHADOWS = 24;

/** From this many metres on, what has a plain shape takes it; nobody can count blades of grass from there. */
const PLAIN_FROM = 17;

/** One shape, drawn as often as it is in view. */
class Crowd {
  readonly mesh: InstancedMesh;
  private shown = '';

  constructor(geometry: BufferGeometry, material: Material, count: number) {
    this.mesh = new InstancedMesh(geometry, material, count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
  }

  show(squares: Square[]): void {
    const key = squares.map(({ id }) => id).join();
    if (key === this.shown) return;
    this.shown = key;
    const { instanceMatrix } = this.mesh;
    let at = 0;
    for (const { matrices } of squares) { instanceMatrix.array.set(matrices, at); at += matrices.length; }
    this.mesh.count = at / 16;
    instanceMatrix.clearUpdateRanges();
    instanceMatrix.addUpdateRange(0, at);
    instanceMatrix.needsUpdate = true;
  }
}

/**
 * Many of one kind, in squares of land, drawn with a single call: every frame only the squares in view are handed to the graphics chip.
 * Nothing in view is ever left out; with a `plain` shape, what is far away is drawn with that.
 */
export class Herd {
  private near: Crowd;
  private far: Crowd | null;
  private squares: Square[];

  constructor(geometry: BufferGeometry, material: Material, squares: Matrix4[][], plain?: BufferGeometry) {
    geometry.computeBoundingSphere();
    const count = squares.reduce((sum, some) => sum + some.length, 0);
    this.near = new Crowd(geometry, material, count);
    this.far = plain ? new Crowd(plain, material, count) : null;
    this.squares = squares.map((some, id) => {
      const around = new Sphere().makeEmpty();
      for (const matrix of some) around.union(geometry.boundingSphere!.clone().applyMatrix4(matrix));
      // Leaves swing in the wind.
      around.radius += 0.5;
      return { id, matrices: new Float32Array(some.flatMap((matrix) => matrix.elements)), around };
    });
    this.near.show(this.squares);
    this.far?.show([]);
  }

  get meshes(): InstancedMesh[] { return this.far ? [this.near.mesh, this.far.mesh] : [this.near.mesh]; }

  /** `view` is what the camera at `eye` takes in, `focus` where it looks. */
  update(view: Frustum, eye: Vector3, focus: Vector3): void {
    const seen = this.squares.filter(({ around }) => {
      if (view.intersectsSphere(around) || (this.near.mesh.castShadow && around.center.distanceTo(focus) < SHADOWS + around.radius)) return true;
      // What only shows in the water counts as well.
      mirrored.copy(around).center.y = 2 * water.level - around.center.y;
      return view.intersectsSphere(mirrored);
    });
    if (!this.far) return this.near.show(seen);
    const close = ({ around }: Square) => around.center.distanceTo(eye) < PLAIN_FROM;
    this.near.show(seen.filter(close));
    this.far.show(seen.filter((square) => !close(square)));
  }
}
const mirrored = new Sphere();

/** Everything `camera` can see now. */
export const viewOf = (camera: PerspectiveCamera): Frustum => {
  camera.updateMatrixWorld();
  return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
};
