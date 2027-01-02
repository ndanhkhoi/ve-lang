import { Matrix4, Mesh, type Object3D, SkinnedMesh, Vector3 } from 'three';

const RINGS = 24;
/** How far under the straw the hair stays, in metres. */
const GAP = 0.008;

/** How low the straw hangs at every distance from the middle of a hat, in the hat's own space. */
function underside(hat: Object3D): { low: number[]; reach: number } {
  const points: Vector3[] = [];
  hat.updateMatrixWorld(true);
  hat.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const { position } = node.geometry.attributes;
    for (let i = 0; i < position.count; i++) points.push(hat.worldToLocal(node.localToWorld(new Vector3().fromBufferAttribute(position, i))));
  });
  const reach = Math.max(...points.map((p) => Math.hypot(p.x, p.z)));
  const low = new Array<number>(RINGS + 1).fill(Infinity);
  for (const p of points) {
    const ring = Math.round((Math.hypot(p.x, p.z) / reach) * RINGS);
    low[ring] = Math.min(low[ring], p.y);
  }
  // A ring without a point of its own lies between its neighbours; the straw only falls outwards.
  for (let k = RINGS - 1; k >= 0; k--) if (low[k] === Infinity) low[k] = low[k + 1];
  return { low, reach };
}

/** Presses the hair of somebody who never takes the hat off flat under it, so none of it sticks through. Before the first movement. */
export function pressHair(person: Object3D, hat: Object3D): void {
  const { low, reach } = underside(hat);
  const at = new Vector3();
  const back = new Matrix4();
  person.updateMatrixWorld(true);
  person.traverse((node) => {
    if (!(node instanceof SkinnedMesh)) return;
    const { position, skinIndex } = node.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      hat.worldToLocal(node.localToWorld(node.getVertexPosition(i, at)));
      const ring = (Math.hypot(at.x, at.z) / reach) * RINGS;
      if (ring >= RINGS || at.y < low[RINGS]) continue;
      const [inner, outer] = [low[Math.floor(ring)], low[Math.ceil(ring)]];
      const roof = inner + (outer - inner) * (ring % 1) - GAP;
      if (at.y <= roof) continue;
      at.y = roof;
      // Back to how the model was made, before its bones were set straight; up here only the head moves anything.
      const bone = skinIndex.getX(i);
      back.copy(node.bindMatrixInverse).multiply(node.skeleton.bones[bone].matrixWorld).multiply(node.skeleton.boneInverses[bone]).multiply(node.bindMatrix).invert();
      node.worldToLocal(hat.localToWorld(at)).applyMatrix4(back);
      position.setXYZ(i, at.x, at.y, at.z);
    }
    position.needsUpdate = true;
  });
}
