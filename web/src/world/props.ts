import { later } from '../core/later';
import { LATE_MODELS } from '../core/first-load';
import { Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion } from 'three';
import { weathered } from '../gfx/materials';
import { random, Shape } from '../gfx/shapes';
import { CROCKS } from '../rules/homestead';
import { Builder, type Spot, UP, V } from './builder';
import { nearPath, plotGap } from './greenery';
import { ALTARS, BASINS, BICYCLES, COOP, CROCK_PLACES, DRYING, DRYING_HIGH, floorHeight, groundHeight, HAMMOCK, HAYSTACK, HOUSE, JARS, KITCHEN, NEIGHBOURS, PORCH, PORCH_FLOOR, shore, TARPS, TEA } from './layout';

/** Everything that stands about in yards, on the lane and at the market. Returns the crocks that appear once they are bought. */
export function furnish(b: Builder): Group[] {
  // A hammock slung between the two eastern posts of the porch.
  const net = new Shape();
  const [from, to] = [V(PORCH.x1 - 0.05, 1.62, HAMMOCK.z), V(HAMMOCK.x, 1.62, HAMMOCK.z)];
  const across = to.clone().sub(from).setY(0).normalize().cross(UP);
  for (let i = 0; i < 24; i++) {
    const at = (k: number, s: number) => {
      const t = k / 24;
      return from.clone().lerp(to, t).addScaledVector(across, s * 0.3 * Math.sin(Math.PI * t) ** 0.6).add(V(0, -0.9 * Math.sin(Math.PI * t) ** 0.8 + Math.abs(s) * 0.06, 0));
    };
    for (const [s0, s1] of [[-1, 0], [0, 1]]) net.quad([at(i, s0), at(i, s1), at(i + 1, s1), at(i + 1, s0)], [[0, 0], [1, 0], [1, 1], [0, 1]], new Color(i % 2 ? '#a3926f' : '#8d7c5c'));
  }
  b.add(net.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }));

  // Dry leaves the broom has missed, thicker under the palms and along the fence than in the middle of the yard.
  const fallen = random(31);
  const leaf = new PlaneGeometry(0.05, 0.13, 2, 2).rotateX(-Math.PI / 2);
  for (let i = 0; i < leaf.attributes.position.count; i++) leaf.attributes.position.setY(i, 0.012 * (Math.abs(leaf.attributes.position.getX(i)) * 40 + Math.abs(leaf.attributes.position.getZ(i)) * 9));
  leaf.computeVertexNormals();
  const litter = new InstancedMesh(leaf, new MeshStandardMaterial({ side: DoubleSide, roughness: 0.9 }), b.light ? 90 : 260);
  for (let i = 0; i < litter.count;) {
    const p = { x: fallen(-9, 9), z: fallen(4, 16.5) };
    if (shore(p) > -0.3 || p.x > 1 && p.x < 8.6 && p.z < 10.8 || Math.abs(p.x) < 5 && p.z > 8 && fallen(0, 1) < 0.6) continue;
    litter.setMatrixAt(i, new Matrix4().compose(V(p.x, groundHeight(p) + 0.006, p.z), new Quaternion().setFromAxisAngle(UP, fallen(0, 6.3)), V(1, 1, 1).multiplyScalar(fallen(0.6, 1.5))));
    litter.setColorAt(i++, new Color(['#74491f', '#5c3b1c', '#86622e', '#6a6430'][Math.floor(fallen(0, 4))]));
  }
  litter.receiveShadow = true;
  b.scene.add(litter);
  b.unmirrored.push(litter);

  const put = (file: string, spots: Spot[], prepare?: (o: Object3D) => void, plant = false) => {
    if (plant) b.brush.push(...spots);
    const load = () => b.models.load(`models/${file}.glb`, (gltf) => {
      prepare?.(gltf.scene);
      if (!plant) gltf.scene.traverse((node) => { if (node instanceof Mesh) weathered(node.material as MeshStandardMaterial, b.textures.load('yard_color', true)); });
      b.instances(gltf.scene, spots, plant);
    });
    if (LATE_MODELS.includes(file)) void later.then(load); else load();
  };
  const shade = random(13);
  const edge = (count: number): Spot[] => {
    const spots: Spot[] = [];
    while (spots.length < count) {
      const p = { x: shade(-9.3, 9.3), z: shade(-15, 14.8) };
      const house = p.x > 1 && p.x < 8.6 && p.z > 4.2 && p.z < 10.8;
      if (shore(p) < -0.1 && !house && nearPath(p) < 0.25 && plotGap(p) > 1 && (p.z > 3 || Math.abs(p.x) > 7.4)) spots.push({ ...p, scale: shade(0.7, 1.2) });
    }
    return spots;
  };
  put('fern_02', edge(b.light ? 4 : 10), undefined, true);
  put('weed_plant_02', edge(b.light ? 8 : 26), (o) => o.children.slice(1).forEach((extra) => extra.removeFromParent()), true);
  put('shrub_03', [...edge(8), { x: 1.1, z: 5.2 }, { x: 8.5, z: 9.9 }], undefined, true);
  put('calathea_orbifolia_01', [{ x: 8.35, z: 9.2, scale: 1.2 }], undefined, true);
  if (!b.light) put('wicker_basket_01', [{ x: 2.3, z: 8.75, y: floorHeight({ x: 2.3, z: 8.75 }), scale: 1 }, { x: -9.1, z: 8.4, y: 0.1, scale: 1 }, { x: -10.7, z: 9.5, y: 0.1, scale: 1 }]);
  put('wooden_bucket_02', [{ x: 1.5, z: 7.3, scale: 1 }, { x: -9.9, z: 8.5, y: 0.1, scale: 1 }]);
  // Lu nước catch the rain from every roof, and each yard has its altar to heaven.
  const jarShine = (o: Object3D) => o.traverse((node) => { if (node instanceof Mesh) (node.material as MeshStandardMaterial).roughness = 1.5; });
  put('jar', [...JARS.map((p, i) => ({ ...p, scale: 1 - 0.08 * (i % 3), turn: i * 2.1 })), ...CROCK_PLACES.slice(0, CROCKS).map((p, i) => ({ ...p, scale: 0.62, turn: i * 1.7 }))], jarShine);
  // The others stand there once they have been bought.
  const moreCrocks = CROCK_PLACES.slice(CROCKS).map(({ x, z }, i) => {
    const crock = new Group();
    crock.position.set(x, groundHeight({ x, z }), z);
    crock.scale.setScalar(0.62);
    crock.rotation.y = 2 + i;
    crock.visible = false;
    b.scene.add(crock);
    void b.model('jar', crock);
    return crock;
  });
  put('altar', ALTARS.map((p) => ({ ...p, turn: 0 })));
  put('pots', [{ x: NEIGHBOURS.thatch.x - 2.5, z: NEIGHBOURS.thatch.z - 3.2, turn: Math.PI / 2 }, { x: 8.55, z: 10.35, turn: 0.3 }]);
  put('d-bong-giay', [{ x: NEIGHBOURS.tin.x + 2.9, z: NEIGHBOURS.tin.z - 4, scale: 0.8, turn: 1 }, { x: NEIGHBOURS.tin.x + 3.1, z: NEIGHBOURS.tin.z - 2.5, scale: 0.62, turn: 3 }]);
  // A tarpaulin stretched at head height would otherwise fill the whole view of somebody behind it.
  put('sap-bat', TARPS, (o) => o.traverse((node) => { if (node instanceof Mesh) { const skin = node.material as MeshStandardMaterial; skin.defines = { ...skin.defines, VEIL: '0.35' }; } }));
  put('xe-dap', BICYCLES);
  put('thau-ca', [{ ...BASINS, turn: 0.1 }]);
  for (const kind of ['garlic', 'corn'] as const) put(kind, DRYING.filter((d) => d.kind === kind).map((d) => ({ ...d, y: DRYING_HIGH, scale: 0.85 })));
  put('coop', [{ ...COOP, turn: 0 }]);
  put('haystack', [{ ...HAYSTACK, turn: 0.6 }]);
  put('shrine', [{ x: (HOUSE.x0 + HOUSE.x1) / 2, z: HOUSE.z1 - 1.4, y: PORCH_FLOOR, turn: 0 }]);
  put('stove-bench', [{ x: KITCHEN.x0 + 1.15, z: KITCHEN.z0 + 0.5, turn: Math.PI, scale: 0.84 }]);
  put('bed', [{ x: HOUSE.x0 + 1.18, z: PORCH.z0 + 0.59, y: PORCH_FLOOR, turn: 0 }]);
  put('teaset', [{ ...TEA, y: PORCH_FLOOR, turn: 0 }]);
  put('bananas', [{ x: 2.3, z: 8.95, y: PORCH_FLOOR + 0.45, scale: 1 }]);
  return moreCrocks;
}
