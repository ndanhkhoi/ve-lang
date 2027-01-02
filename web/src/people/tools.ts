import { Box3, Color, Group, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Shape } from '../gfx/shapes';
import type { Job } from '../play/jobs';
import type { ToolId } from '../rules/goods';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
// Tools are held at their origin and point along +z; the watering can hangs below the hand.
const [hoe, can, sickle, sprayer, trap, basket] = Array.from({ length: 6 }, () => new Group());

/** Puts the tools made after the designer's pictures into the hands: where each is gripped (on the model), its turn and its size. */
export async function forgeTools(models: GLTFLoader): Promise<void> {
  const fit = [
    { tool: hoe, file: 'cuoc', grip: V(0.34, 0.217, 0), turn: Math.PI / 2, size: V(1.6, 0.78, 0.76) },
    { tool: can, file: 'binh-tuoi', grip: V(-0.045, 0.405, 0), turn: -Math.PI / 2, size: V(0.9, 0.9, 0.9) },
    { tool: sickle, file: 'liem', grip: V(-0.085, 0.025, 0.16), turn: Math.PI + 0.42, size: V(1, 1, 1) },
    { tool: sprayer, file: 'binh-xit', grip: V(0, 0.27, 0), turn: -Math.PI / 2, size: V(1, 1, 1) },
    { tool: trap, file: 'bay-chuot', grip: V(0, 0, 0), turn: 0, size: V(1, 1, 1) },
    { tool: basket, file: 'thung-phan', grip: V(0, 0, 0), turn: 0, size: V(1, 1, 1) },
  ];
  await Promise.all(fit.map(async ({ tool, file, grip, turn, size }) => {
    const { scene } = await models.loadAsync(`models/${file}.glb`);
    scene.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.castShadow = true;
      // Part of whoever holds it: it never thins out to clear the view of them.
      node.material.defines = { ...node.material.defines, PERSON: '' };
    });
    const held = new Group();
    scene.position.sub(grip).multiply(size);
    scene.scale.multiply(size);
    held.rotation.y = turn;
    tool.add(held.add(scene));
  }));
}

// Cần câu trúc: a thin bamboo pole, held near the thick end.
const rod = new Mesh(new Shape().tube([V(0, 0, -0.35), V(0, 0, 0.6), V(0, -0.01, 1.6), V(0, -0.07, 2.55)], (t) => 0.014 - 0.011 * t, () => new Color('#c9ab68'), 7, 4).build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
rod.castShadow = true;
/** Mái dầm: a short paddle; its top is at the origin and the blade points along +z. */
const paddle = new Mesh(new Shape()
  .tube([V(0, 0, -0.04), V(0, 0, 0.95)], () => 0.016, () => new Color('#a8753f'), 7, 3)
  .tube([V(-0.05, 0, -0.03), V(0.05, 0, -0.03)], () => 0.014, () => new Color('#a8753f'), 6)
  .block(V(0.15, 0.022, 0.42), new Matrix4().makeTranslation(0, 0, 1.12), new Color('#9a6a38')).build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
paddle.castShadow = true;
export const ROD_TIP = V(0, -0.07, 2.55);

/** What the right hand works with, or both hands. */
export const TOOLS: Record<Job, Object3D | null> = { till: hoe, dig: hoe, sow: null, press: null, strew: null, water: can, reap: sickle, pick: null, catch: null, spray: sprayer, trap, angle: rod, row: paddle };
/** Jobs that take from the basket or fill it. */
export const BASKETS: Partial<Record<Job, Object3D>> = { sow: basket, strew: basket, pick: basket };
/** A trap to leave behind in the field. */
export const anotherTrap = (): Object3D => trap.clone();
/** How a tool is carried between jobs: which one, how far its front points up, and how far behind the hand it reaches. Beyond a quarter turn it lies over the shoulder. */
export const CARRIED: Record<ToolId, { tool: Object3D; pitch: number; behind: number }> = {
  hoe: { tool: hoe, pitch: 2.25, behind: 0 }, can: { tool: can, pitch: 0, behind: 0 }, sickle: { tool: sickle, pitch: -0.5, behind: 0 }, can_cau: { tool: rod, pitch: 0.75, behind: 0.1 },
};
const reaches = new Map<Object3D, number>();
/** From the grip to the far end of a tool, in metres. */
export function reachOf(tool: Object3D): number {
  let far = reaches.get(tool);
  if (far === undefined) {
    const bare = tool.clone();
    bare.position.set(0, 0, 0);
    bare.rotation.set(0, 0, 0);
    reaches.set(tool, far = new Box3().setFromObject(bare).max.z);
  }
  return far;
}
/** Where water leaves the can, in the can's own space. */
export const SPOUT = V(0, -0.1, 0.3);
/** Where the mist leaves the sprayer. */
export const NOZZLE = V(0, 0.03, 0.17);
