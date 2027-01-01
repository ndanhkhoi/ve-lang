import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, LatheGeometry, type LoadingManager, type Material,
  Matrix4, Mesh, MeshStandardMaterial, MeshBasicMaterial, Object3D, PlaneGeometry, Quaternion, RepeatWrapping, Scene, SRGBColorSpace, Vector2, Vector3,
} from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type FarmState, forageOn, type GoodId } from './farm-state';
import {
  FORAGE_PLACES, BRIDGE, BRIDGE_SPANS, DOCK, floorHeight, groundHeight, HALF_WIDTH, HOUSE, JARS, PALMS, PLOTS, type Point, PORCH, shore, smoothstep, SPOTS, WATER_LEVEL,
} from './layout';
import { clock } from './clock';
import { giveSway, halvePictures, landMaterial, leaves, Textures, waterMaterial } from './materials';
import { bananaPlant, bush, coconuts, coconutPalm, pestGeometry, sesbania, cropGeometry, foliagePicture, fruitTree, grassTuft, nipaPalm, waterHyacinth } from './plants';
import { random, Shape } from './shapes';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const UP = V(0, 1, 0);
const WHITE = new Color(1, 1, 1);
type Spot = Point & { scale?: number; turn?: number; y?: number };

const place = (x: number, y: number, z: number, turn = 0) => new Matrix4().makeRotationY(turn).setPosition(x, y, z);

function nearPath(p: Point): number {
  // Trodden ground: the yard, and a path along the bridges.
  const yard = 1 - smoothstep(4, 7.2, Math.hypot((p.x - 1) * 0.62, p.z - 9.6));
  const path = p.z < 6 && p.z > -15 ? 1 - smoothstep(0.45, 1.15, Math.abs(p.x - BRIDGE.x + 0.25 * Math.sin(p.z))) : 0;
  return Math.max(yard, path);
}
const plotGap = (p: Point) => Math.min(...PLOTS.map((q) => Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z))));

/** A packed model's shape, unpacked to metres so its own height can be read while drawing. */
function inMetres(node: Mesh): BufferGeometry {
  const geometry = node.geometry.clone() as BufferGeometry;
  for (const name of ['position', 'normal', 'tangent']) {
    const packed = geometry.attributes[name];
    if (!packed) continue;
    const plain = new Float32Array(packed.count * packed.itemSize);
    for (let i = 0; i < packed.count; i++) for (let k = 0; k < packed.itemSize; k++) plain[i * packed.itemSize + k] = packed.getComponent(i, k);
    geometry.setAttribute(name, new BufferAttribute(plain, packed.itemSize));
  }
  geometry.applyMatrix4(node.matrixWorld);
  geometry.computeBoundingBox();
  return geometry;
}

export class World {
  private textures: Textures;
  private soil: Mesh[] = [];
  private crops: Mesh[] = [];
  private tall: boolean[] = [];
  private pests: Mesh[] = [];
  private finds: Partial<Record<GoodId, Mesh | InstancedMesh>>[] = [];
  private fedMarks: Mesh[] = [];
  private dry: MeshStandardMaterial;
  private wet: MeshStandardMaterial;
  private marker: Mesh;
  private boats: Group[] = [];
  /** Bushes and ferns somebody can push through. */
  private brush: Point[] = [];
  private crop = leaves(0.035, 0.8);

  constructor(private scene: Scene, manager: LoadingManager, private models: GLTFLoader, private light: boolean) {
    this.textures = new Textures(manager, light);
    this.dry = this.textures.surface('soil', 1.5, { color: '#d9b795' });
    this.wet = this.textures.surface('soil', 1.5, { color: '#77583f', roughness: 0.62 });
    this.marker = this.buildMarker();
    this.buildLand();
    this.buildWater();
    this.buildPlots();
    this.buildBridgesAndDock();
    this.buildHouse();
    this.buildBoat();
    this.buildTrees();
    this.buildGrass();
    this.buildProps();
    this.buildFinds();
  }

  highlight(index: number | null): void {
    this.marker.visible = index !== null;
    if (index === null) return;
    const { x, z } = PLOTS[index];
    this.marker.position.set(x, groundHeight(PLOTS[index]) + 0.13, z);
  }

  refresh(state: FarmState): void {
    state.plots.forEach((plot, i) => {
      this.soil[i].visible = plot.tilled;
      this.soil[i].material = plot.watered ? this.wet : this.dry;
      this.crops[i].visible = plot.crop !== null;
      this.tall[i] = plot.growth > 1;
      if (plot.crop) this.crops[i].geometry = cropGeometry(plot.crop, plot.growth);
      this.pests[i].visible = plot.pest !== null;
      if (plot.pest) this.pests[i].geometry = pestGeometry(plot.pest);
      this.fedMarks[i].visible = plot.fed !== null;
    });
    const today = forageOn(state.day);
    this.finds.forEach((kinds, i) => {
      for (const [id, mesh] of Object.entries(kinds)) mesh.visible = today[i] === id && !state.foraged.includes(i);
    });
  }

  /** True where leaves brush against a person: in a bush, or between grown crops. */
  rustles(p: Point): boolean {
    return this.brush.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 0.55)
      || PLOTS.some((q, i) => this.crops[i].visible && this.tall[i] && Math.abs(q.x - p.x) < 0.85 && Math.abs(q.z - p.z) < 0.85);
  }

  /** Moves what floats. */
  update(): void {
    const t = clock.value;
    this.boats.forEach((boat, i) => {
      boat.position.y = WATER_LEVEL - 0.1 + 0.018 * Math.sin(t * 1.1 + i * 2) + 0.009 * Math.sin(t * 1.9 + i);
      boat.rotation.x = 0.012 * Math.sin(t * 0.9 + i * 1.3);
      boat.rotation.z = 0.03 * Math.sin(t * 1.3 + i * 2.1);
    });
  }

  private add(geometry: BufferGeometry, material: Material, options: { cast?: boolean; receive?: boolean } = {}): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = options.cast ?? true;
    mesh.receiveShadow = options.receive ?? true;
    this.scene.add(mesh);
    return mesh;
  }

  private scatter(geometry: BufferGeometry, material: Material, spots: Spot[], cast = true, lean = 0): void {
    const near = spots.filter((p) => Math.abs(p.x) < 15 && p.z > -18 && p.z < 20);
    const far = spots.filter((p) => !near.includes(p));
    // Trees across the water are too far away for anybody to notice their shadows.
    if (cast && near.length && far.length) {
      this.scatter(geometry, material, far, false, lean);
      return this.scatter(geometry, material, near, cast, lean);
    }
    const mesh = new InstancedMesh(geometry, material, spots.length);
    const r = random(spots.length);
    spots.forEach((p, i) => {
      const turn = new Quaternion().setFromAxisAngle(UP, p.turn ?? r(0, 6.3));
      if (lean) turn.multiply(new Quaternion().setFromAxisAngle(V(1, 0, 0), r(-lean, lean)));
      mesh.setMatrixAt(i, new Matrix4().compose(V(p.x, p.y ?? groundHeight(p), p.z), turn, V(1, 1, 1).multiplyScalar(p.scale ?? r(0.85, 1.15))));
    });
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private buildMarker(): Mesh {
    const edge = new Shape();
    for (let i = 0; i < 4; i++) {
      const turn = new Matrix4().makeRotationY((i * Math.PI) / 2);
      for (const side of [-1, 1]) edge.block(V(0.42, 0.012, 0.045), new Matrix4().makeTranslation(side * 0.58, 0, 0.77).premultiply(turn));
    }
    const mesh = new Mesh(edge.build(), new MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.9 }));
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }

  private buildLand(): void {
    // Fine squares where the player walks, coarse ones in the distance.
    const lines = (lo: number, hi: number, end0: number, end1: number) => {
      const out: number[] = [];
      for (let v = end0; v < lo; v += 1.1) out.push(v);
      for (let v = lo; v < hi; v += this.light ? 0.4 : 0.27) out.push(v);
      for (let v = hi; v <= end1; v += 1.1) out.push(v);
      return out;
    };
    const xs = lines(-12, 12, -70, 70);
    const zs = lines(-17, 15, -80, 45);
    const position: number[] = [];
    const uv: number[] = [];
    const ground: number[] = [];
    const index: number[] = [];
    zs.forEach((z, row) => xs.forEach((x, column) => {
      const p = { x, z };
      const gap = shore(p);
      position.push(x, groundHeight(p), z);
      uv.push(x, -z);
      // Plots still to be tilled show as thinner, browner grass.
      const plot = z < 2 && Math.abs(x) < 7 ? 0.52 * (1 - smoothstep(0.62, 0.86, plotGap(p))) : 0;
      ground.push(Math.max(nearPath(p), plot), smoothstep(-0.3, 0.12, gap));
      if (row && column) {
        const k = row * xs.length + column;
        index.push(k - xs.length - 1, k - 1, k - xs.length, k - xs.length, k - 1, k);
      }
    }));
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    geometry.setAttribute('ground', new BufferAttribute(new Float32Array(ground), 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    this.add(geometry, landMaterial(this.textures), { cast: false });
  }

  private buildWater(): void {
    const size = this.light ? 256 : 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(size, size);
    const r = random(5);
    // Whole waves per tile in every direction, so the picture repeats without a seam.
    const waves = Array.from({ length: 40 }, () => ({ x: Math.round(r(-15, 15)), y: Math.round(r(-15, 15)), phase: r(0, 6.3) }));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let dx = 0;
        let dy = 0;
        for (const w of waves) {
          const slope = Math.cos(((w.x * x + w.y * y) / size) * Math.PI * 2 + w.phase) / waves.length;
          dx += slope * w.x * 0.26;
          dy += slope * w.y * 0.26;
        }
        image.data.set([128 + dx * 127, 128 + dy * 127, 255, 255], (y * size + x) * 4);
      }
    }
    context.putImageData(image, 0, 0);
    const ripples = new CanvasTexture(canvas);
    ripples.wrapS = ripples.wrapT = RepeatWrapping;
    ripples.repeat.set(20, 18);
    ripples.anisotropy = 8;
    const water = this.add(new PlaneGeometry(140, 125).rotateX(-Math.PI / 2), waterMaterial(ripples), { cast: false });
    water.position.set(0, WATER_LEVEL, -17.5);
  }

  private buildPlots(): void {
    // A low heap of turned earth with three furrows.
    const heap = new PlaneGeometry(1.56, 1.56, 30, 30).rotateX(-Math.PI / 2);
    const r = random(9);
    const at = heap.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i);
      const z = at.getZ(i);
      const rim = smoothstep(0.78, 0.6, Math.max(Math.abs(x), Math.abs(z)));
      at.setXYZ(i, x, rim * (0.085 + 0.035 * Math.cos((x / 1.5) * Math.PI * 6) + r(-0.012, 0.012)) - 0.02, z);
    }
    heap.computeVertexNormals();
    const uv = heap.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, at.getX(i), at.getZ(i));
    // Grains of fertiliser left on top of the earth.
    const grains = new Shape();
    for (let i = 0; i < 70; i++) grains.fruit(V(r(-0.66, 0.66), 0.095, r(-0.66, 0.66)), V(0.011, 0.009, 0.011), () => new Color('#e4dcc6'), undefined, 5, 4);
    const grain = grains.build();
    const plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: DoubleSide });
    PLOTS.forEach((p, i) => {
      const y = groundHeight(p);
      const soil = this.add(heap, this.dry, { cast: false });
      soil.position.set(p.x, y + 0.01, p.z);
      const plant = this.add(heap, this.crop, { cast: !this.light });
      plant.position.set(p.x, y + 0.07, p.z);
      plant.rotation.y = (i % 4) * (Math.PI / 2);
      this.soil.push(soil);
      this.crops.push(plant);
      for (const list of [this.pests, this.fedMarks]) {
        const extra = this.add(grain, plain);
        extra.position.set(p.x, y + (list === this.pests ? 0.07 : 0), p.z);
        extra.visible = false;
        list.push(extra);
      }
    });
  }

  private buildBridgesAndDock(): void {
    const wood = this.textures.surface('planks', 1.6, { vertexColors: true });
    const shape = new Shape();
    const r = random(3);
    const shade = () => new Color().setScalar(r(0.72, 1.05));
    const boards = (x0: number, x1: number, z0: number, z1: number, y: number) => {
      for (let z = z0 + 0.11; z < z1; z += 0.225) {
        shape.block(V(x1 - x0 + r(-0.1, 0.1), 0.045, 0.2), place((x0 + x1) / 2 + r(-0.04, 0.04), y + r(-0.008, 0.008), z, r(-0.025, 0.025)), shade());
      }
      for (const x of [x0 + 0.2, x1 - 0.2]) {
        shape.block(V(0.1, 0.12, z1 - z0), place(x, y - 0.08, (z0 + z1) / 2), shade());
        for (const z of [z0 + 0.4, z1 - 0.4]) shape.block(V(0.12, 1.4, 0.12), place(x, y - 0.72, z), shade());
      }
    };
    for (const span of BRIDGE_SPANS) {
      boards(BRIDGE.x - BRIDGE.width / 2, BRIDGE.x + BRIDGE.width / 2, span.z0, span.z1, 0.07);
      // One handrail, as on a cầu ván at home.
      const x = BRIDGE.x - BRIDGE.width / 2 + 0.04;
      for (const z of [span.z0 + 0.1, span.z1 - 0.1]) shape.block(V(0.06, 1, 0.06), place(x, 0.5, z), shade());
      shape.block(V(0.05, 0.05, span.z1 - span.z0), place(x, 0.95, (span.z0 + span.z1) / 2), shade());
    }
    boards(DOCK.x0, DOCK.x1, DOCK.z0, DOCK.z1, 0.07);
    for (const z of [DOCK.z0, DOCK.z1]) shape.block(V(0.13, 2.2, 0.13), place(DOCK.x0 + 0.1, -0.25, z), shade());
    this.add(shape.build(), wood);
  }

  private buildHouse(): void {
    const wood = this.textures.surface('planks', 1.6, { vertexColors: true });
    const bamboo = this.textures.surface('bamboo', 1.3, { vertexColors: true, color: '#e6cfa4' });
    const thatch = this.textures.surface('thatch', 1.7, { vertexColors: true, side: DoubleSide, color: '#cdb792' });
    const frame = new Shape();
    const walls = new Shape();
    const roof = new Shape();
    const dark = new Color('#7a5a41');
    const teal = new Color('#5f9f96');
    const { x0, x1, z0, z1 } = HOUSE;
    const floor = 0.2;
    const top = 2.75;
    const middle = (x0 + x1) / 2;

    frame.block(V(x1 - x0 + 0.1, 0.34, z1 - z0 + 0.1), place(middle, floor - 0.15, (z0 + z1) / 2), dark);
    for (let z = PORCH.z0 + 0.1; z < PORCH.z1; z += 0.205) frame.block(V(PORCH.x1 - PORCH.x0, 0.06, 0.19), place(middle, floor - 0.02, z), new Color('#c9ab86'));
    frame.block(V(PORCH.x1 - PORCH.x0, 0.16, 0.08), place(middle, floor - 0.09, PORCH.z1), dark);
    for (const x of [x0, x0 + 2.1, x1 - 2.1, x1]) {
      frame.block(V(0.15, top - 0.15, 0.15), place(x, (top + floor) / 2 - 0.1, PORCH.z1 - 0.1), dark);
      for (const z of [z0, z1]) frame.block(V(0.14, top - floor + 0.1, 0.14), place(x, (top + floor) / 2, z), dark);
    }
    frame.block(V(x1 - x0 + 0.5, 0.14, 0.12), place(middle, top - 0.2, PORCH.z1 - 0.1), dark);

    // Front wall, with a door in the middle and a window on each side.
    const front = (from: number, to: number, low: number, high: number) =>
      walls.block(V(to - from, high - low, 0.07), place((from + to) / 2, (low + high) / 2, z1));
    const door = [middle - 0.6, middle + 0.6];
    const windows = [[x0 + 0.65, x0 + 1.75], [x1 - 1.75, x1 - 0.65]];
    front(x0, windows[0][0], floor, top); front(windows[0][1], door[0], floor, top); front(door[1], windows[1][0], floor, top); front(windows[1][1], x1, floor, top);
    front(door[0], door[1], 2.3, top);
    for (const [a, b] of windows) {
      front(a, b, floor, 1.05); front(a, b, 2.1, top);
      for (const [x, turn] of [[a - 0.24, 0.5], [b + 0.24, -0.5]]) {
        frame.block(V(0.54, 1.05, 0.04), place(x, 1.57, z1 + 0.15, turn), teal);
      }
      for (let x = a + 0.16; x < b; x += 0.2) frame.block(V(0.035, 1.05, 0.035), place(x, 1.57, z1), dark);
      for (const y of [1.05, 2.1]) frame.block(V(b - a + 0.14, 0.08, 0.14), place((a + b) / 2, y, z1), dark);
    }
    for (const [x, turn] of [[door[0] - 0.02, 1.15], [door[1] + 0.02, -1.15]]) {
      const leaf = new Matrix4().makeTranslation(Math.sign(turn) * 0.3, 0, 0).premultiply(place(x, 1.25, z1 + 0.02, -turn));
      frame.block(V(0.6, 2.1, 0.05), leaf, teal);
    }
    frame.block(V(1.36, 0.1, 0.14), place(middle, 2.33, z1), dark);
    walls.block(V(x1 - x0, top - floor, 0.07), place(middle, (top + floor) / 2, z0));
    for (const x of [x0, x1]) walls.block(V(0.07, top - floor, z1 - z0), place(x, (top + floor) / 2, (z0 + z1) / 2));
    // What can be seen of the dark room through the door.
    this.add(new BoxGeometry(x1 - x0 - 0.3, top - floor, z1 - z0 - 0.6), new MeshStandardMaterial({ color: '#17110c', roughness: 1 })).position.set(middle, (top + floor) / 2, (z0 + z1) / 2 - 0.2);

    // Hipped thatch roof, in overlapping courses; the front slope runs on over the porch.
    const ridge = 5;
    const ends = [V(x0 + 1.5, ridge, (z0 + z1) / 2 + 0.4), V(x1 - 1.5, ridge, (z0 + z1) / 2 + 0.4)];
    const eave = 2.45;
    const corner = [V(x0 - 0.75, eave, z0 - 0.7), V(x1 + 0.75, eave, z0 - 0.7), V(x1 + 0.75, eave - 0.18, PORCH.z1 + 0.55), V(x0 - 0.75, eave - 0.18, PORCH.z1 + 0.55)];
    const slope = (a: Vector3, b: Vector3, topB: Vector3, topA: Vector3, seed: number) => {
      const r = random(seed);
      const courses = 9;
      const out = new Vector3().crossVectors(b.clone().sub(a), topA.clone().sub(a)).normalize();
      for (let i = 0; i < courses; i++) {
        const columns = 26;
        const at = (s: number, t: number) => a.clone().lerp(b, s).lerp(topA.clone().lerp(topB, s), t);
        const shade = new Color().setScalar(0.72 + 0.28 * r());
        for (let j = 0; j < columns; j++) {
          const [s0, s1] = [j / columns, (j + 1) / columns];
          const low = i / courses - 0.018;
          const ragged = [r(0, 0.02), r(0, 0.02)];
          const high = Math.min((i + 1.15) / courses, 1);
          const width = a.distanceTo(b);
          roof.quad(
            [at(s0, low - ragged[0]).addScaledVector(out, 0.13), at(s1, low - ragged[1]).addScaledVector(out, 0.13), at(s1, high).addScaledVector(out, 0.03), at(s0, high).addScaledVector(out, 0.03)],
            [[s0 * width, i * 0.6], [s1 * width, i * 0.6], [s1 * width, i * 0.6 + 0.7], [s0 * width, i * 0.6 + 0.7]], shade);
        }
      }
    };
    slope(corner[3], corner[2], ends[1], ends[0], 1);
    slope(corner[1], corner[0], ends[0], ends[1], 2);
    slope(corner[2], corner[1], ends[1], ends[1], 3);
    slope(corner[0], corner[3], ends[0], ends[0], 4);
    roof.tube([ends[0].clone().add(V(-0.25, 0.04, 0)), ends[1].clone().add(V(0.25, 0.04, 0))], () => 0.17, () => new Color(0.75, 0.7, 0.6), 8, 3);
    this.add(frame.build(), wood);
    this.add(walls.build(), bamboo);
    this.add(roof.build(), thatch);
  }

  private buildBoat(): void {
    // A xuồng ba lá: flat floor, low flared sides, both ends rising.
    const hull = new Shape();
    const inner = new Shape();
    const rows = 24;
    const length = 5.2;
    const section = (i: number, inset: number) => {
      const t = (i / rows) * 2 - 1;
      const body = (1 - Math.abs(t) ** 2.6);
      const lift = 0.42 * Math.abs(t) ** 3;
      const half = 0.56 * body + 0.06 - inset;
      const z = (t * length) / 2;
      return [V(-half, 0.34 + lift, z), V(-half * 0.68, 0 + lift + inset, z), V(half * 0.68, 0 + lift + inset, z), V(half, 0.34 + lift, z)];
    };
    for (let i = 0; i < rows; i++) {
      for (const [shape, inset] of [[hull, 0], [inner, 0.035]] as const) {
        const a = section(i, inset);
        const b = section(i + 1, inset);
        for (let j = 0; j < 3; j++) {
          const u = [j * 0.4, j * 0.4 + 0.36];
          const v = [(i / rows) * length, ((i + 1) / rows) * length];
          shape.quad([a[j], a[j + 1], b[j + 1], b[j]], [[u[0], v[0]], [u[1], v[0]], [u[1], v[1]], [u[0], v[1]]], WHITE);
        }
      }
    }
    for (const z of [-1.3, 0.1, 1.5]) inner.block(V(1.02, 0.035, 0.26), place(0, 0.27, z), new Color(0.9, 0.85, 0.8));
    const wood = this.textures.surface('planks', 1.4, { vertexColors: true, side: DoubleSide, color: '#a98667' });
    const geometry = mergeGeometries([hull.build(), inner.build()]);
    this.boats = [[-11.5, 6.1, 0.12], [13.2, -3.5, -0.25], [-13.6, -9, 0.05]].map(([x, z, turn]) => {
      const boat = new Group();
      boat.add(this.add(geometry, wood));
      boat.position.set(x, WATER_LEVEL - 0.1, z);
      boat.rotation.order = 'YXZ';
      boat.rotation.y = turn;
      this.scene.add(boat);
      return boat;
    });
    // Bác Ba's melons, loaded and waiting.
    const load = new Mesh(cropGeometry('dua', 3), this.crop);
    load.castShadow = true;
    for (const dz of [-0.75, -0.2, 0.8]) {
      const melons = load.clone();
      melons.position.set(0, 0.02, dz);
      melons.rotation.y = dz * 5;
      melons.scale.setScalar(0.95);
      this.boats[0].add(melons);
    }
  }

  private buildTrees(): void {
    const bark = this.textures.surface('palmbark', 1, { vertexColors: true });
    const wood = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const palmLeaf = leaves(0.16, 6);
    const lowLeaf = leaves(0.12, 3.4);
    const picture = new CanvasTexture(foliagePicture(this.light ? 256 : 512));
    picture.colorSpace = SRGBColorSpace;
    const cards = leaves(0.05, 4, { map: picture, alphaTest: 0.5 });
    const r = random(77);

    for (let kind = 0; kind < 3; kind++) {
      const palm = coconutPalm(kind + 1);
      const spots = PALMS.filter((_, i) => i % 3 === kind).map((p) => ({ ...p, scale: 1, turn: p.x + p.z }));
      this.scatter(palm.trunk, bark, spots);
      this.scatter(palm.crown, palmLeaf, spots);
    }
    // The far banks: nipa at the waterline, bananas and coconuts behind, leafy trees to close the view.
    const few = (count: number) => Math.round(count * (this.light ? 0.5 : 1));
    const bank = (count: number, from: number, to: number, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, (_, i) => {
      const deep = r(from, to);
      const p = i % 3 === 0 ? { x: -17 - deep, z: r(-22, 30) } : i % 3 === 1 ? { x: 17 + deep, z: r(-22, 30) } : { x: r(-30, 30), z: -23 - deep };
      return { ...p, scale: r(...scale) };
    });
    this.scatter(nipaPalm(5, true), lowLeaf, bank(96, -0.6, 0.8, [0.75, 1.15]));
    this.scatter(nipaPalm(4), lowLeaf, [
      { x: 10.3, z: 2, scale: 0.7 }, { x: 10.2, z: -4, scale: 0.75 }, { x: 10.1, z: -10, scale: 0.7 }, { x: -10.3, z: -4.2, scale: 0.7 }, { x: -10.2, z: -12, scale: 0.75 },
      { x: 2.5, z: -15.8, scale: 0.75 }, { x: -3.5, z: -15.9, scale: 0.7 }, { x: 10.4, z: 9.5, scale: 0.75 },
    ]);
    this.scatter(bananaPlant(6), lowLeaf, [
      ...bank(40, 1.5, 6, [0.9, 1.4]), { x: -6.5, z: 20, scale: 1.2 }, { x: -4.9, z: 20.8, scale: 1 }, { x: 5.6, z: 20.4, scale: 1.15 }, { x: 11.5, z: 21, scale: 1.25 }, { x: 0.6, z: 21.4, scale: 1.05 }, { x: 9, z: 6.3, scale: 0.95 }, { x: 8.9, z: 8, scale: 0.85 }, { x: 1.9, z: 4, scale: 0.9 }, { x: 6.8, z: 4.1, scale: 0.85 },
    ]);
    const far = coconutPalm(8, true);
    const behind = (count: number, from: number, to: number, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, () => ({ x: r(-18, 18), z: r(from, to), scale: r(...scale) }));
    const farSpots = [...bank(75, 2, 20, [0.95, 1.5]), ...behind(16, 20, 32, [0.95, 1.4])];
    this.scatter(far.trunk, bark, farSpots);
    this.scatter(far.crown, palmLeaf, farSpots);
    const tree = fruitTree(12);
    const treeSpots: Spot[] = [...bank(150, 4, 22, [1.1, 2.1]), { x: -7, z: 27, scale: 1.3 }, { x: 7, z: 28, scale: 1.4 }, { x: 0, z: 30, scale: 1.5 }, { x: -12, z: 25, scale: 1.4 }, { x: 12, z: 25, scale: 1.4 }];
    this.scatter(tree.trunk, wood, treeSpots);
    this.scatter(tree.crown, cards, treeSpots);
    this.scatter(bush(3), cards, [
      ...bank(170, 1.5, 16, [0.9, 1.9]),
      ...Array.from({ length: 34 }, () => ({ x: r(-9, 9), z: r(22, 36), scale: r(0.7, 1.6) })),
    ]);

    const floating: Spot[] = [];
    for (let tries = 0; tries < 6000 && floating.length < few(170); tries++) {
      // Drifts of hyacinth gather in clumps near the banks.
      const center = random(Math.floor(tries / 24) + 500);
      const p = { x: center(-15, 15) + r(-0.9, 0.9), z: center(-20, 14) + r(-0.45, 0.45) };
      if (shore(p) > 0.45 && shore(p) < 1.6 && !(Math.abs(p.x - BRIDGE.x) < 1) && !(p.x < -9 && p.z > 3.2 && p.z < 10.5)) {
        floating.push({ ...p, y: WATER_LEVEL - 0.02, scale: r(0.8, 1.5) });
      }
    }
    this.scatter(waterHyacinth(2), leaves(0.01, 0.3), floating, false);
  }

  private buildGrass(): void {
    const r = random(31);
    const near: Spot[] = [];
    const tall: Spot[] = [];
    for (let i = 0; i < 26000; i++) {
      const p = { x: r(-HALF_WIDTH, HALF_WIDTH), z: r(-15.3, 20) };
      const gap = shore(p);
      if (gap > 0.12 || r() < nearPath(p) * 1.4) continue;
      if (p.z < 2 && plotGap(p) < 0.84) continue;
      if (p.x > HOUSE.x0 - 0.1 && p.x < HOUSE.x1 + 0.1 && p.z > HOUSE.z0 - 0.1 && p.z < PORCH.z1 + 0.1) continue;
      if (gap > -0.45 && r() < (this.light ? 0.16 : 0.5)) tall.push({ ...p, scale: r(0.7, 1.3) });
      else if (near.length < (this.light ? 2600 : 9500)) near.push({ ...p, scale: r(0.6, 1.3) });
    }
    const blades = leaves(0.05, 0.3, { roughness: 0.8 });
    this.scatter(grassTuft(1, 0.19), blades, near, false, 0.15);
    this.scatter(grassTuft(2, 0.5), blades, tall, false, 0.2);
  }

  private buildFinds(): void {
    const fruit = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide });
    const nuts = coconuts();
    const flowers = sesbania();
    this.finds = FORAGE_PLACES.map((p, i) => {
      const put = (geometry: BufferGeometry, material: Material) => {
        const mesh = this.add(geometry, material);
        mesh.position.set(p.x, groundHeight(p), p.z);
        mesh.rotation.y = i * 1.7;
        mesh.visible = false;
        return mesh;
      };
      return { dua_xiem: put(nuts, fruit), dien_dien: put(flowers, this.crop) } as Partial<Record<GoodId, Mesh>>;
    });
    this.models.load('models/bananas.glb', (gltf) => {
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        this.finds.forEach((kinds, i) => {
          const bunch = new InstancedMesh(node.geometry, node.material, 1);
          bunch.setMatrixAt(0, place(FORAGE_PLACES[i].x, groundHeight(FORAGE_PLACES[i]) + 0.02, FORAGE_PLACES[i].z, i * 1.3).scale(V(1.5, 1.5, 1.5)).multiply(node.matrixWorld));
          bunch.castShadow = bunch.receiveShadow = true;
          bunch.visible = false;
          kinds.chuoi = bunch;
          this.scene.add(bunch);
        });
      });
    });
  }

  private buildProps(): void {
    // Lu nước: glazed jars that catch rain from the roof.
    const outline = [[0, 0], [0.24, 0], [0.33, 0.12], [0.42, 0.36], [0.43, 0.55], [0.36, 0.76], [0.27, 0.86], [0.3, 0.92], [0.27, 0.94], [0.24, 0.86], [0.24, 0.8], [0, 0.8]];
    const jar = new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 28);
    const glaze = new MeshStandardMaterial({ color: '#5b3420', roughness: 0.3, side: DoubleSide });
    for (const p of JARS) this.add(jar, glaze).position.set(p.x, groundHeight(p), p.z);
    // A hammock on the porch.
    const net = new Shape();
    for (let i = 0; i < 20; i++) {
      const at = (k: number, s: number) => {
        const t = k / 20;
        return V(PORCH.x0 + 0.15 + t * 1.95, 1.5 - 0.85 * Math.sin(Math.PI * t) ** 0.8, PORCH.z1 - 0.1 + s * 0.3 * Math.sin(Math.PI * t) ** 0.6);
      };
      net.quad([at(i, -1), at(i, 1), at(i + 1, 1), at(i + 1, -1)], [[0, 0], [1, 0], [1, 1], [0, 1]], new Color(i % 2 ? '#9c4a3c' : '#c9a777'));
    }
    this.add(net.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }));

    const put = (file: string, spots: Spot[], prepare?: (o: Object3D) => void, plant = false) => {
      if (plant) this.brush.push(...spots);
      this.models.load(`models/${file}.glb`, (gltf) => {
        prepare?.(gltf.scene);
        if (this.light) halvePictures(gltf.scene);
        this.instances(gltf.scene, spots, plant);
      });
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
    put('fern_02', edge(this.light ? 4 : 10), undefined, true);
    put('weed_plant_02', edge(this.light ? 8 : 26), (o) => o.children.slice(1).forEach((extra) => extra.removeFromParent()), true);
    put('shrub_03', [...edge(8), { x: 1.1, z: 5.2 }, { x: 8.5, z: 9.9 }], undefined, true);
    put('calathea_orbifolia_01', [{ x: 1.25, z: 8.8, scale: 1.2 }, { x: 1.2, z: 9.7, scale: 1 }, { x: 8.35, z: 9.2, scale: 1.2 }], undefined, true);
    if (!this.light) put('wicker_basket_01', [{ x: 2.3, z: 8.75, y: floorHeight({ x: 2.3, z: 8.75 }), scale: 1 }, { x: SPOTS['bac-ba'].x + 0.1, z: 8.4, y: 0.1, scale: 1 }, { x: -10.7, z: 9.5, y: 0.1, scale: 1 }]);
    put('wooden_bucket_02', [{ x: 1.5, z: 7.3, scale: 1 }, { x: -9.9, z: 8.5, y: 0.1, scale: 1 }]);
    put('bananas', [{ x: 7.2, z: 9, y: 0.22, scale: 1 }]);
  }

  /** Puts copies of a loaded model on the ground, one draw call per surface. */
  private instances(model: Group | Object3D, spots: Spot[], plant = false): void {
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
    });
  }
}
