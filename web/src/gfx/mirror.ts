import { HalfFloatType, Matrix4, type Object3D, PerspectiveCamera, Plane, type Scene, Vector3, Vector4, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { water } from '../world/layout';
import { nature } from './look';

/** What the water sees: the world from below its surface, drawn small once a frame before the picture itself. */
export class Mirror {
  private camera = new PerspectiveCamera();
  private target: WebGLRenderTarget;
  private turn = 0;
  /** Shared with the water's material. */
  static readonly uniforms = { mirrorMap: { value: null as unknown }, mirrorMatrix: { value: new Matrix4() }, mirrorOn: { value: 0 } };

  /** `hidden` is what would cost much and show little: the water itself, grass, fallen leaves. `every` skips frames on a phone. */
  constructor(private hidden: Object3D[], wide: number, private every: number) {
    this.target = new WebGLRenderTarget(wide, Math.round(wide * 0.56), { type: HalfFloatType });
    Mirror.uniforms.mirrorMap.value = this.target.texture;
    Mirror.uniforms.mirrorOn.value = 1;
  }

  render(renderer: WebGLRenderer, scene: Scene, eye: PerspectiveCamera, far = false): void {
    // Away from the water the picture in it may lag behind.
    if (this.turn++ % (far ? this.every * 2 : this.every)) return;
    const { camera } = this;
    eye.updateMatrixWorld();
    // The eye, mirrored at the surface, looking up through it.
    const flip = new Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * water.level, 0, 0, 1, 0, 0, 0, 0, 1);
    const at = new Vector3().setFromMatrixPosition(eye.matrixWorld).applyMatrix4(flip);
    const ahead = new Vector3(0, 0, -1).transformDirection(eye.matrixWorld);
    const up = new Vector3(0, 1, 0).transformDirection(eye.matrixWorld);
    camera.position.copy(at);
    camera.up.set(up.x, -up.y, up.z);
    camera.lookAt(at.x + ahead.x, at.y - ahead.y, at.z + ahead.z);
    camera.updateMatrixWorld();
    camera.projectionMatrix.copy(eye.projectionMatrix);
    Mirror.uniforms.mirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);

    // The near plane is laid into the surface, so nothing under water shows (Lengyel, "Oblique View Frustum Depth Projection and Clipping").
    const plane = new Plane(new Vector3(0, 1, 0), -water.level + 0.02).applyMatrix4(camera.matrixWorldInverse);
    const cut = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = camera.projectionMatrix.elements;
    const q = new Vector4((Math.sign(cut.x) + p[8]) / p[0], (Math.sign(cut.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    cut.multiplyScalar(2 / cut.dot(q));
    [p[2], p[6], p[10], p[14]] = [cut.x, cut.y, cut.z + 1, cut.w];

    const seen = this.hidden.filter((thing) => thing.visible);
    for (const thing of seen) thing.visible = false;
    const wide = nature.sight.value.w;
    nature.sight.value.w = 0;
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = shadows;
    nature.sight.value.w = wide;
    for (const thing of seen) thing.visible = true;
  }
}
