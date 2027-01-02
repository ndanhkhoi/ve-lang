import { Color, Group, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Job } from './farm-moves';
import type { ToolId } from './farm-state';
import { Shape } from './shapes';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
// Tools are held at their origin and point along +z; the watering can hangs below the hand.
const [hoe, can, sickle] = [new Group(), new Group(), new Group()];

/** Puts the tools made after the designer's pictures into the hands: where each is gripped (on the model), its turn and its size. */
export async function forgeTools(models: GLTFLoader): Promise<void> {
  const fit = [
    { tool: hoe, file: 'cuoc', grip: V(0.34, 0.217, 0), turn: Math.PI / 2, size: V(1.6, 0.95, 0.95) },
    { tool: can, file: 'binh-tuoi', grip: V(-0.045, 0.405, 0), turn: -Math.PI / 2, size: V(0.9, 0.9, 0.9) },
    { tool: sickle, file: 'liem', grip: V(-0.085, 0.025, 0.16), turn: Math.PI + 0.42, size: V(1, 1, 1) },
  ];
  await Promise.all(fit.map(async ({ tool, file, grip, turn, size }) => {
    const { scene } = await models.loadAsync(`models/${file}.glb`);
    scene.traverse((node) => { if (node instanceof Mesh) node.castShadow = true; });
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
export const ROD_TIP = V(0, -0.07, 2.55);

export const TOOLS: Record<Job, Object3D | null> = { till: hoe, plant: null, feed: null, water: can, harvest: sickle, catch: null, cure: null, angle: rod };
/** How a tool is carried between jobs: which one, how far its front points up, and how far behind the hand it reaches. */
export const CARRIED: Record<ToolId, { tool: Object3D; pitch: number; behind: number }> = {
  hoe: { tool: hoe, pitch: 0.22, behind: 0.5 }, can: { tool: can, pitch: 0, behind: 0 }, sickle: { tool: sickle, pitch: -0.5, behind: 0 }, can_cau: { tool: rod, pitch: 0.75, behind: 0.1 },
};
/** Where water leaves the can, in the can's own space. */
export const SPOUT = V(0, -0.1, 0.3);
