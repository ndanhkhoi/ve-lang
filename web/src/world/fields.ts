import { DoubleSide, type Material, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, type Scene, Vector3, Color } from 'three';
import { FIELDS, FORAGE_PLACES, groundHeight, LANE, lilyBeside, paddy, PADDY_LEVEL, type Point, season } from './layout';
import { Herd } from './herd';
import { leaves, type Textures } from '../gfx/materials';
import { riceClump } from '../gfx/pictures';
import { random, Shape } from '../gfx/shapes';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** One patch of rice, drawn at once. */
const TILE = 13;

/** Ruộng lúa: flooded squares in every stage of the season, as far as the haze lets anybody see. */
export class Fields {
  /** The rice, for whoever hands out what is in view. */
  readonly herds: Herd[];

  constructor(private scene: Scene, textures: Textures, water: Material, small: boolean) {
    const surface = new Mesh(new PlaneGeometry(FIELDS.x1 - FIELDS.x0 + 60, 120).rotateX(-Math.PI / 2), water);
    surface.position.set((FIELDS.x0 + FIELDS.x1) / 2 + 30, PADDY_LEVEL, 6);
    surface.receiveShadow = true;
    scene.add(surface);

    const picture = textures.load('plants/crops', true);
    const look = (color: string) => leaves(0.13, 0.8, { map: picture, alphaTest: 0.42, roughness: 0.9, color });
    // The same drawn rice, tinted for its age.
    const kinds = [look('#5d8c33'), look('#789a3c'), look('#c2b184')];
    const shapes = [riceClump(0.3, 1), riceClump(0.62, 2), riceClump(0.85, 2)];
    const r = random(71);
    const gap = small ? 0.62 : 0.44;
    // Open water where the lilies come up.
    const lilies = FORAGE_PLACES.filter((p) => p.x > FIELDS.x0).map(lilyBeside);
    const tiles = shapes.map(() => new Map<string, Matrix4[]>());
    for (let x = FIELDS.x0; x < FIELDS.x1 + 24; x += gap) {
      for (let z = FIELDS.z0 - 22; z < FIELDS.z1 + 22; z += gap) {
        const p = { x: x + r(-0.1, 0.1), z: z + r(-0.1, 0.1) };
        // Nobody walks beyond the edge, so out there half as much does.
        const far = p.x > FIELDS.x1 || p.z < FIELDS.z0 || p.z > FIELDS.z1;
        if (paddy(p) < 0.22 || lilies.some((l) => Math.hypot(l.x - p.x, l.z - p.z) < 0.55) || (far && r() < 0.5)) continue;
        const age = season(p);
        const key = `${Math.floor(p.x / TILE)},${Math.floor(p.z / TILE)}`;
        if (!tiles[age].has(key)) tiles[age].set(key, []);
        const size = r(0.85, 1.12) * (far ? 1.25 : 1);
        tiles[age].get(key)!.push(new Matrix4().compose(V(p.x, groundHeight(p), p.z), new Quaternion().setFromAxisAngle(V(0, 1, 0), r(0, 6.3)), V(size, size, size)));
      }
    }
    this.herds = shapes.flatMap((shape, age) => (tiles[age].size ? [new Herd(shape, kinds[age], [...tiles[age].values()])] : []));
    for (const { meshes } of this.herds) for (const mesh of meshes) { mesh.receiveShadow = true; scene.add(mesh); }
    for (const [x, z, turn] of [[44.5, 6, 0.4], [58, 11.5, -0.6], [52, 23.5, 2.2]]) this.scarecrow({ x, z }, turn);
  }

  /** Bù nhìn: an old shirt and a nón lá on two canes. */
  private scarecrow({ x, z }: Point, turn: number): void {
    const shape = new Shape();
    const cane = () => new Color('#9a8355');
    shape.tube([V(0, -0.3, 0), V(0, 1.75, 0)], () => 0.022, cane, 6, 3);
    shape.tube([V(-0.72, 1.32, 0), V(0.72, 1.36, 0)], () => 0.018, cane, 6, 2);
    const cloth = new Color('#7d6a5c');
    shape.tube([V(0, 0.72, 0), V(0, 1.1, 0), V(0, 1.38, 0)], (t) => 0.27 - 0.13 * t, () => cloth, 12);
    for (const s of [-1, 1]) shape.tube([V(s * 0.1, 1.34, 0), V(s * 0.42, 1.3, 0), V(s * 0.66, 1.24, 0.02)], (t) => 0.1 - 0.015 * t, () => cloth, 9);
    shape.fruit(V(0, 1.52, 0), V(0.1, 0.13, 0.1), () => new Color('#b39a63'), undefined, 12, 9);
    shape.tube([V(0, 1.55, 0), V(0, 1.77, 0)], (t) => 0.25 * (1 - t) + 0.003, () => new Color('#b8a06a'), 20);
    const mesh = new Mesh(shape.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: DoubleSide }));
    mesh.position.set(x, groundHeight({ x, z }), z);
    mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
  }
}

/** Trodden tops of the walls between the squares. */
export const onWall = (p: Point): number => (p.x < FIELDS.x0 - 1 || (p.z > LANE.z0 - 1 && p.z < LANE.z1 + 1) ? 0 : Math.max(0, Math.min(1, 1 - Math.abs(paddy(p) + 0.42) * 2.6)));
