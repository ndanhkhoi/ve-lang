import { CylinderGeometry, DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import type { Job } from './farm-moves';
import { Shape } from './shapes';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const wood = new MeshStandardMaterial({ color: '#8a6440', roughness: 0.75 });
const iron = new MeshStandardMaterial({ color: '#77736d', roughness: 0.5, metalness: 0.6, side: DoubleSide });
const tin = new MeshStandardMaterial({ color: '#8fa8a2', roughness: 0.42, metalness: 0.45, side: DoubleSide });
const white = () => wood.color.clone().setScalar(1);

function build(...parts: [ConstructorParameters<typeof Mesh>[0], MeshStandardMaterial][]): Object3D {
  const group = new Group();
  for (const [geometry, material] of parts) {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}

// Tools are held at their origin and point along +z.
const hoe = build(
  [new CylinderGeometry(0.016, 0.019, 1.35, 8).rotateX(Math.PI / 2).translate(0, 0, 0.58), wood],
  [new Shape().block(V(0.19, 0.27, 0.01), new Matrix4().makeRotationX(0.22).setPosition(0, -0.1, 1.22)).build(), iron],
  [new CylinderGeometry(0.03, 0.03, 0.06, 10).rotateX(Math.PI / 2).translate(0, 0, 1.23), iron],
);

// The watering can hangs below the hand.
const arc = (from: number, to: number, size: number, y: number, z: number) =>
  Array.from({ length: 11 }, (_, i) => {
    const a = from + ((to - from) * i) / 10;
    return V(0, y + Math.sin(a) * size, z + Math.cos(a) * size);
  });
const can = build(
  [new CylinderGeometry(0.115, 0.13, 0.25, 24).translate(0, -0.25, 0.02), tin],
  [new Shape().tube([V(0, -0.32, 0.12), V(0, -0.22, 0.28), V(0, -0.1, 0.42)], (t) => 0.022 - 0.006 * t, white).build(), tin],
  [new CylinderGeometry(0.05, 0.02, 0.06, 16).rotateX(Math.PI / 2 - 0.7).translate(0, -0.08, 0.44), tin],
  [new Shape().tube(arc(0, Math.PI, 0.115, -0.125, 0.02), () => 0.01, white, 6).build(), tin],
);

const sickle = build(
  [new CylinderGeometry(0.014, 0.016, 0.17, 8).rotateX(Math.PI / 2).translate(0, 0, 0.02), wood],
  [new Shape().tube(Array.from({ length: 12 }, (_, i) => V(0.14 * (1 - Math.cos(i * 0.27)), 0, 0.1 + 0.15 * Math.sin(i * 0.27))), (t) => 0.014 * (1 - t * 0.85), white, 4).build(), iron],
);

// Cần câu trúc: a thin bamboo pole, held near the thick end.
const rod = build([new Shape().tube([V(0, 0, -0.35), V(0, 0, 0.6), V(0, -0.01, 1.6), V(0, -0.07, 2.55)], (t) => 0.014 - 0.011 * t, () => wood.color.clone().set('#c9ab68'), 7, 4).build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })]);
export const ROD_TIP = V(0, -0.07, 2.55);

export const TOOLS: Record<Job, Object3D | null> = { till: hoe, plant: null, feed: null, water: can, harvest: sickle, catch: null, cure: null, angle: rod };
/** Where water leaves the can, in the can's own space. */
export const SPOUT = V(0, -0.06, 0.46);
