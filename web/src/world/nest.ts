import { Color, Group, Mesh, MeshStandardMaterial, type Scene, Vector3 } from 'three';
import { random, Shape } from '../gfx/shapes';
import { EGGS } from '../rules/homestead';
import { groundHeight, NEST } from './layout';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Ổ gà: a ring of straw in the yard, with an egg in it for each one the hens have laid. */
export class Nest {
  private eggs: Mesh[];

  constructor(scene: Scene) {
    const r = random(77);
    const straw = new Shape();
    const gold = new Color('#c9a75c');
    const shade = new Color('#8d6c33');
    for (let i = 0; i < 260; i++) {
      // Each stalk lies along the ring, a little askew, higher towards the rim.
      const a = r(0, Math.PI * 2);
      const out = 0.14 + 0.16 * Math.sqrt(r());
      const high = 0.02 + Math.max(0, 1 - Math.abs(out - 0.24) / 0.12) * r(0.02, 0.11);
      const [x, z] = [Math.cos(a) * out, Math.sin(a) * out];
      const long = r(0.06, 0.14);
      const way = a + Math.PI / 2 + r(-0.5, 0.5);
      straw.tube([V(x - Math.cos(way) * long, high + r(-0.02, 0.02), z - Math.sin(way) * long), V(x, high + 0.012, z), V(x + Math.cos(way) * long, high + r(-0.02, 0.03), z + Math.sin(way) * long)], () => 0.0038, () => gold.clone().lerp(shade, r(0, 0.8)), 3);
    }
    const nest = new Group();
    const bed = new Mesh(straw.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    bed.receiveShadow = bed.castShadow = true;
    nest.add(bed);
    const egg = new Shape().fruit(V(0, 0, 0), V(0.03, 0.026, 0.026), (_, v) => new Color('#e9c9a6').lerp(new Color('#d9ae86'), v), undefined, 12, 9).build();
    const shell = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42 });
    this.eggs = Array.from({ length: EGGS.most }, (_, i) => {
      const mesh = new Mesh(egg, shell);
      const a = i * 1.15 + 0.3;
      mesh.position.set(Math.cos(a) * (i ? 0.065 : 0), 0.05 + (i === 5 ? 0.03 : 0), Math.sin(a) * (i ? 0.065 : 0));
      mesh.rotation.set(r(-0.3, 0.3), r(0, 6), 0.2);
      mesh.castShadow = true;
      mesh.visible = false;
      nest.add(mesh);
      return mesh;
    });
    nest.position.set(NEST.x, groundHeight(NEST) + 0.005, NEST.z);
    scene.add(nest);
  }

  show(count: number): void { this.eggs.forEach((egg, i) => { egg.visible = i < count; }); }
}
