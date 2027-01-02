import { BufferGeometry, Group, InstancedMesh, type LoadingManager, type Material, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, type Scene, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { giveSway, inMetres, Textures, weathered } from '../gfx/materials';
import { random } from '../gfx/shapes';
import { Craft } from './craft';
import { groundHeight, type Point } from './layout';

export const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const UP = V(0, 1, 0);
export type Spot = Point & { scale?: number; turn?: number; y?: number };

export const place = (x: number, y: number, z: number, turn = 0) => new Matrix4().makeRotationY(turn).setPosition(x, y, z);

/** What every part of the world is built with: things put into the scene one by one or in crowds, and lists of those that float, hide from the mirror or give way. */
export class Builder {
  readonly textures: Textures;
  readonly craft: Craft;
  /** What rises and falls with the tide. */
  readonly floats: Object3D[] = [];
  /** What the water's mirror leaves out. */
  readonly unmirrored: Object3D[] = [];
  /** Bushes and ferns somebody can push through. */
  readonly brush: Point[] = [];
  /** The paper lanterns in the yard, once they have arrived. */
  lantern: MeshStandardMaterial | null = null;
  private made = new Map<string, Promise<Group>>();

  constructor(readonly scene: Scene, manager: LoadingManager, readonly models: GLTFLoader, readonly light: boolean) { 
    this.textures = new Textures(manager, light);
    this.craft = new Craft(this.textures, light);
  }

  add(geometry: BufferGeometry, material: Material, options: { cast?: boolean; receive?: boolean } = {}): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = options.cast ?? true;
    mesh.receiveShadow = options.receive ?? true;
    this.scene.add(mesh);
    return mesh;
  }

  scatter(geometry: BufferGeometry, material: Material, spots: Spot[], cast = true, lean = 0): InstancedMesh[] {
    // In squares, so what lies behind the camera is never drawn: small ones for what is heavy, large ones where one more call costs more than the leaves.
    const nearby = (p: Point) => p.x > -30 && p.x < 31 && p.z > -18 && p.z < 27;
    const size = (geometry.index?.count ?? geometry.attributes.position.count) > 2400 ? 24 : 60;
    const squares = new Map<string, Spot[]>();
    for (const p of spots) {
      const key = `${nearby(p)},${Math.floor(p.x / size)},${Math.floor(p.z / size)}`;
      if (!squares.has(key)) squares.set(key, []);
      squares.get(key)!.push(p);
    }
    if (squares.size > 1) return [...squares.values()].flatMap((some) => this.scatter(geometry, material, some, cast, lean));
    // Trees across the water are too far away for anybody to notice their shadows.
    if (!spots.length) return [];
    cast &&= spots.some(nearby);
    const mesh = new InstancedMesh(geometry, material, spots.length);
    const r = random(spots.length);
    spots.forEach((p, i) => {
      const turn = new Quaternion().setFromAxisAngle(UP, p.turn ?? r(0, 6.3));
      if (lean) turn.multiply(new Quaternion().setFromAxisAngle(V(1, 0, 0), r(-lean, lean)));
      mesh.setMatrixAt(i, new Matrix4().compose(V(p.x, p.y ?? groundHeight(p), p.z), turn, V(1, 1, 1).multiplyScalar(p.scale ?? r(0.85, 1.15))));
    });
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    // Solid things first, then leaves: what a wall hides is never coloured in.
    mesh.renderOrder = material.alphaTest ? 2 : 0;
    this.scene.add(mesh);
    return [mesh];
  }

  /** Puts one of the models made after the designer's pictures into the world; it appears when it has arrived. Copies share one picture. */
  model(file: string, into: Object3D, y = 0): Promise<unknown> {
    let loading = this.made.get(file);
    if (!loading) {
      loading = this.models.loadAsync(`models/${file}.glb`).then(({ scene }) => {
        scene.traverse((node) => {
          node.castShadow = node.receiveShadow = node instanceof Mesh;
          if (node instanceof Mesh) weathered(node.material as MeshStandardMaterial, this.textures.load('yard_color', true));
          // Carved from a very warm picture; cooler here, to sit with the house.
          if (file === 'cong-la' && node instanceof Mesh) (node.material as MeshStandardMaterial).color.setRGB(0.8, 0.88, 0.98);
          // Paper lanterns shine with their own colours after dark.
          if (file === 'd-long-den' && node instanceof Mesh) {
            const paper = node.material as MeshStandardMaterial;
            paper.emissive.set('#ffe2b0');
            paper.emissiveMap = paper.map;
            paper.emissiveIntensity = 0;
            this.lantern = paper;
          }
        });
        return scene;
      });
      this.made.set(file, loading);
    }
    return loading.then((scene) => {
      const copy = scene.clone();
      copy.position.y = y;
      into.add(copy);
    });
  }

  /** Puts copies of a loaded model on the ground, one draw call per surface. */
  instances(model: Group | Object3D, spots: Spot[], plant = false): InstancedMesh[] {
    const made: InstancedMesh[] = [];
    model.updateMatrixWorld(true);
    model.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      // Packed models carry their real size in the node, so keep it under each copy's own place.
      const own = plant ? new Matrix4() : node.matrixWorld;
      const mesh = new InstancedMesh(plant ? inMetres(node) : node.geometry, node.material, spots.length);
      if (plant) giveSway(node.material as Material, 0.05, mesh.geometry.boundingBox!.max.y);
      spots.forEach((p, i) => {
        const turn = new Quaternion().setFromAxisAngle(UP, p.turn ?? i * 2.4);
        mesh.setMatrixAt(i, new Matrix4().compose(V(p.x, p.y ?? groundHeight(p), p.z), turn, V(1, 1, 1).multiplyScalar(p.scale ?? 1)).multiply(own));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      this.scene.add(mesh);
      made.push(mesh);
    });
    return made;
  }
}
