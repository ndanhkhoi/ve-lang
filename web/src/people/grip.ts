import { BufferAttribute, type SkinnedMesh, Vector3 } from 'three';

const KNUCKLES = 0.5;
const CURL = 2.7;

/**
 * Teaches a hand to close. The characters' fingers have no bones of their own, so a closed hand is worked out from the open one:
 * everything past the knuckles is rolled up towards the palm. Shape 0 closes the right hand, shape 1 the left.
 */
export function teachGrip(mesh: SkinnedMesh): void {
  const { geometry, skeleton } = mesh;
  const { position, normal, skinIndex, skinWeight } = geometry.attributes;
  const shapes: BufferAttribute[] = [];
  const turned: BufferAttribute[] = [];
  for (const side of ['Right', 'Left']) {
    const bone = (name: string) => skeleton.bones.findIndex((b) => b.name.replace(':', '') === `mixamorig${side}${name}`);
    const hand = bone('Hand');
    const rest = (k: number) => new Vector3().setFromMatrixPosition(skeleton.boneInverses[k].clone().invert());
    const moved = new Float32Array(position.count * 3);
    const facing = new Float32Array(position.count * 3);
    shapes.push(new BufferAttribute(moved, 3));
    turned.push(new BufferAttribute(facing, 3));
    if (hand < 0) continue;
    const wrist = rest(hand);
    const along = wrist.clone().sub(rest(bone('ForeArm'))).normalize();
    const mine: number[] = [];
    for (let i = 0; i < position.count; i++) {
      let held = 0;
      for (let k = 0; k < 4; k++) if (skinIndex.getComponent(i, k) === hand) held += skinWeight.getComponent(i, k);
      if (held > 0.5) mine.push(i);
    }
    const p = new Vector3();
    const reach = Math.max(...mine.map((i) => p.fromBufferAttribute(position, i).sub(wrist).dot(along)));
    // The hands hang beside the thighs with the palms turned in.
    const palm = new Vector3(side === 'Right' ? 1 : -1, 0, 0);
    palm.addScaledVector(along, -palm.dot(along)).normalize();
    const middle = mine.reduce((sum, i) => sum + p.fromBufferAttribute(position, i).sub(wrist).dot(palm), 0) / mine.length;
    const from = reach * KNUCKLES;
    const radius = (reach - from) / CURL;
    const n = new Vector3();
    for (const i of mine) {
      p.fromBufferAttribute(position, i).sub(wrist);
      const s = p.dot(along) - from;
      if (s <= 0) continue;
      const depth = p.dot(palm) - middle;
      const angle = s / radius;
      const inner = Math.max(radius - depth, radius * 0.25);
      const [ahead, in_] = [Math.sin(angle) * inner - s, radius - Math.cos(angle) * inner - depth];
      n.copy(along).multiplyScalar(ahead).addScaledVector(palm, in_).toArray(moved, i * 3);
      n.fromBufferAttribute(normal, i);
      const [na, np] = [n.dot(along), n.dot(palm)];
      n.set(0, 0, 0).addScaledVector(along, na * Math.cos(angle) + -np * Math.sin(angle) - na).addScaledVector(palm, na * Math.sin(angle) + np * Math.cos(angle) - np).toArray(facing, i * 3);
    }
  }
  geometry.morphAttributes = { position: shapes, normal: turned };
  geometry.morphTargetsRelative = true;
  mesh.updateMorphTargets();
}
