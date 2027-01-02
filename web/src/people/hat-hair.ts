import { Color, DoubleSide, Matrix4, Mesh, MeshStandardMaterial, type Object3D, SkinnedMesh, Vector3, Vector4 } from 'three';
import { thinNear } from '../gfx/materials';
import { Shape } from '../gfx/shapes';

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

/** Where the strap crosses the face, ahead of the middle of the hat, and how wide the cloth is. */
const [STRAP_AT, STRAP_WIDE] = [0.028, 0.012];

/** Quai nón: a ribbon from under the straw down both cheeks and below the chin, laid on this very face. Before the first movement. */
export function tieHat(person: Object3D, hat: Object3D, color: string): void {
  const { low } = underside(hat);
  const face: Vector3[] = [];
  const weights = new Vector4();
  person.updateMatrixWorld(true);
  person.traverse((node) => {
    if (!(node instanceof SkinnedMesh)) return;
    const { position, skinIndex, skinWeight } = node.geometry.attributes;
    const head = node.skeleton.bones.findIndex((bone) => /Head$/.test(bone.name));
    for (let i = 0; i < position.count; i++) {
      weights.fromBufferAttribute(skinWeight, i);
      const share = [0, 1, 2, 3].reduce((sum, k) => sum + (skinIndex.getComponent(i, k) === head ? weights.getComponent(k) : 0), 0);
      if (share < 0.55) continue;
      const at = hat.worldToLocal(node.localToWorld(node.getVertexPosition(i, new Vector3())));
      if (Math.abs(at.z - STRAP_AT) < 0.014 && at.y < low[RINGS]) face.push(at);
    }
  });
  if (face.length < 8) return;
  // The ribbon is pulled tight: it touches only what stands out most.
  const turn = (o: Vector3, a: Vector3, b: Vector3) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const path: Vector3[] = [];
  for (const p of face.sort((a, b) => a.x - b.x || b.y - a.y)) {
    while (path.length > 1 && turn(path[path.length - 2], path[path.length - 1], p) <= 0) path.pop();
    path.push(p);
  }
  const middle = new Vector3(0, low[RINGS], STRAP_AT);
  const line = path.map((p) => p.clone().setZ(STRAP_AT).addScaledVector(p.clone().setZ(STRAP_AT).sub(middle).normalize(), 0.004));
  const roof = low[RINGS] + 0.03;
  line.unshift(line[0].clone().setY(roof));
  line.push(line[line.length - 1].clone().setY(roof));
  const ribbon = new Shape();
  ribbon.sheet(line.map((p) => [-0.5, 0.5].map((side) => p.clone().setZ(p.z + side * STRAP_WIDE))), (i, j) => [i, j], () => new Color(color));
  const strap = new Mesh(ribbon.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide }));
  strap.material.defines = { ...strap.material.defines, PERSON: '' };
  hat.add(strap);
  thinNear(strap.material);
}
