import {
  Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, type LoadingManager, type Material,
  Matrix4, Mesh, MeshStandardMaterial, MeshBasicMaterial, Object3D, PlaneGeometry, Quaternion, RepeatWrapping, Scene, Sphere, Vector3,
} from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FarmState, WILD_FROM } from '../rules/farm-state';
import { type CropId, CROPS, type GoodId } from '../rules/goods';
import { forageOn, stillThere } from '../rules/wild';
import {
  ALTARS, BASINS, BICYCLES, CLOTHES, COOP, DECOR_SPOTS, FOREST, FOREST_MOUTH, FORAGE_PLACES, GOODS_BOAT, MARKET_BOATS, STALLS, BRIDGE, HAMMOCK, PORCH_FLOOR, LANE, lilyBeside, LOG_BRIDGE, NEIGHBOURS, ORCHARD, PADDY_LEVEL, WALLS, BRIDGE_SPANS, DOCK, DRYING, DRYING_HIGH, floorHeight, groundHeight, HALF_WIDTH, HAYSTACK, HEDGE, HOUSE, ISLETS, CROCK_PLACES, JARS, KITCHEN, paddy, PALMS, placed, PLOTS, type Point, PORCH, shore, smoothstep, TARPS, TEA, TRAPS, TRELLIS, water, WATER_LEVEL, CANAL_WEST, inside
} from './layout';
import { clock } from '../core/clock';
import type { Lawn } from '../gfx/detail';
import { bankMap, giveSway, inMetres, landMaterial, leaves, Textures, thinNear, waterMaterial, weathered } from '../gfx/materials';
import { bananaPlant, bush, coconuts, coconutPalm, pestGeometry, sesbania, cropGeometry, fruitTree, grassTuft, nipaPalm } from '../gfx/plants';
import { Fields, onWall } from './fields';
import type { DecorId } from '../rules/hamlet';
import { buildHouse } from './house';
import { nature } from '../gfx/look';
import { CROCKS } from '../rules/homestead';
import { Nest } from './nest';
import { TIED, TRUNKS, WILD_PLACES } from './waterways';
import { Passing } from './passing';
import { cropPicture, type TreeId, treePicture } from '../gfx/pictures';
import { Repairs } from './repairs';
import { random, Shape } from '../gfx/shapes';
import { ring, touch } from '../gfx/touch';
import { anotherTrap } from '../people/tools';
import { RiverLife } from './river-life';
import { Village } from './village';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const UP = V(0, 1, 0);
type Spot = Point & { scale?: number; turn?: number; y?: number };

const place = (x: number, y: number, z: number, turn = 0) => new Matrix4().makeRotationY(turn).setPosition(x, y, z);

function nearPath(p: Point): number {
  // Trodden ground: the yard, and a path along the bridges.
  const yard = 1 - smoothstep(4, 7.2, Math.hypot((p.x - 1) * 0.62, p.z - 9.6));
  const path = p.z < 6 && p.z > -15 ? 1 - smoothstep(0.45, 1.15, Math.abs(p.x - BRIDGE.x + 0.25 * Math.sin(p.z))) : 0;
  // The edges of the lane, the yards of both neighbours, and the track from the log bridge down to the lane.
  const lane = 1 - smoothstep(0.1, 0.7, Math.abs(p.z - (LANE.z0 + LANE.z1) / 2) - 0.75);
  const gate = Math.abs(p.z - 16) < 2.6 ? 1 - smoothstep(0.7, 1.5, Math.abs(p.x)) : 0;
  const yards = [NEIGHBOURS.tin, NEIGHBOURS.thatch].map(({ x, z, w, d }) => 1 - smoothstep(0.6, 1.25, Math.hypot((p.x - x) / (w * 0.62), (p.z - (z - d / 2 - 0.9)) / 3)));
  const track = p.x > 16 && p.z > 6 && p.z < 18 ? 1 - smoothstep(0.35, 1, (p.z < 8.2 ? Math.min(Math.abs(p.z - LOG_BRIDGE.z), Math.hypot(p.x - 20.6, p.z - 7.2)) : Math.abs(p.x - 20.6 - 0.3 * Math.sin(p.z)))) : 0;
  // Every morning half the hamlet stands about between the stalls.
  const market = p.x < -34 && p.x > -66 ? (1 - smoothstep(2.2, 3.6, Math.abs(p.z - 20))) * (1 - smoothstep(13, 16, Math.abs(p.x + 50))) * 0.85 : 0;
  return Math.max(yard, path, lane, gate, track, market, onWall(p) * 0.75, ...yards);
}
const plotGap = (p: Point) => Math.min(...PLOTS.map((q) => Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z))));

export class World {
  private textures: Textures;
  private soil: Mesh[] = [];
  private crops: Mesh[] = [];
  private tall: boolean[] = [];
  private pests: Mesh[] = [];
  private finds: Partial<Record<GoodId, Object3D>>[] = [];
  private fedMarks: Mesh[] = [];
  private dry: MeshStandardMaterial;
  private wet: MeshStandardMaterial;
  private marker: Mesh;
  private boats: Group[] = [];
  /** What rises and falls with the tide. */
  private floats: Object3D[] = [];
  /** What the water's mirror leaves out. */
  readonly unmirrored: Object3D[] = [];
  private gear: Record<'cau_cam' | 'luoi', Mesh>[] = [];
  private village: Village;
  passing!: Passing;
  /** Bushes and ferns somebody can push through. */
  private brush: Point[] = [];
  private crop = leaves(0.035, 0.8);
  private ripe: MeshStandardMaterial;
  private ripeShapes = new Map<CropId, BufferGeometry>();

  constructor(private scene: Scene, manager: LoadingManager, private models: GLTFLoader, private light: boolean) {
    this.textures = new Textures(manager, light);
    this.repairs = new Repairs(scene, (file, into) => void this.model(file, into));
    this.nest = new Nest(scene);
    this.river = new RiverLife(scene, (file, into, y) => this.model(file, into, y));
    this.dry = this.textures.surface('soil', 1.5, { color: '#e8c09a', vertexColors: true });
    this.wet = this.textures.surface('soil', 1.5, { color: '#9a7556', roughness: 0.62, vertexColors: true });
    this.ripe = leaves(0.05, 0.8, { map: this.textures.load('../plants/crops', true), alphaTest: 0.45, roughness: 0.85, color: '#d2d2cc' });
    this.marker = this.buildMarker();
    this.buildLand();
    this.buildWater();
    this.buildPlots();
    this.buildBridgesAndDock();
    this.village = new Village(scene, this.textures, buildHouse(scene, this.textures, light).shell, light);
    this.buildBoat();
    this.buildTrees();
    this.buildGrass();
    this.buildProps();
    this.buildFinds();
    this.buildWild();
    this.buildTraps();
  }

  highlight(index: number | null): void {
    this.marker.visible = index !== null;
    if (index === null) return;
    const { x, z } = PLOTS[index];
    this.marker.position.set(x, groundHeight(PLOTS[index]) + 0.13, z);
  }

  refresh(state: FarmState): void {
    for (const { thing, day } of this.set) if (day !== state.day) thing.removeFromParent();
    this.set = this.set.filter(({ day }) => day === state.day);
    for (const id of state.decor) {
      if (this.decorated.has(id)) continue;
      this.decorated.add(id);
      const { x, z, r, turn } = DECOR_SPOTS[id];
      placed.push({ x, z, r });
      const stand = new Group();
      stand.position.set(x, groundHeight({ x, z }), z);
      stand.rotation.y = turn;
      this.scene.add(stand);
      this.model(id, stand);
    }
    this.repairs.show(state.repairs);
    this.river.refresh(state);
    this.nest.show(state.eggs);
    this.moreCrocks.forEach((crock, i) => { crock.visible = state.crocks.length > CROCKS + i; });
    for (const thing of this.wild) thing.visible = !state.cleared;
    state.plots.forEach((plot, i) => {
      this.soil[i].visible = plot.tilled;
      this.soil[i].material = plot.watered ? this.wet : this.dry;
      this.crops[i].visible = plot.crop !== null;
      this.tall[i] = plot.growth > 1;
      if (plot.crop) {
        const ripe = plot.growth >= CROPS[plot.crop].days;
        if (ripe && !this.ripeShapes.has(plot.crop)) this.ripeShapes.set(plot.crop, cropPicture(plot.crop));
        this.crops[i].geometry = ripe ? this.ripeShapes.get(plot.crop)! : cropGeometry(plot.crop, plot.growth);
        this.crops[i].material = ripe ? this.ripe : this.crop;
      }
      this.pests[i].visible = plot.pest !== null;
      if (plot.pest) this.pests[i].geometry = pestGeometry(plot.pest);
      this.fedMarks[i].visible = plot.fed !== null;
    });
    state.traps.forEach((trap, i) => {
      for (const [kind, mesh] of Object.entries(this.gear[i])) mesh.visible = trap?.kind === kind;
    });
    const today = forageOn(state.day);
    this.finds.forEach((kinds, i) => {
      const id = today[i];
      if ((id === 'bong_sung' || id === 'cua' || id === 'nam_rom') && !kinds[id]) this.showFieldFind(i, id);
      for (const [id, mesh] of Object.entries(kinds)) mesh.visible = today[i] === id && stillThere(id as GoodId, state.hour) && !state.foraged.includes(i);
    });
  }

  /** A trap stays beside the plant it was set for until the next morning. */
  leaveTrap(index: number, day: number): void {
    const { x, z } = PLOTS[index];
    const thing = anotherTrap();
    thing.position.set(x + 0.12, groundHeight({ x, z }) + 0.07, z + 0.2);
    thing.rotation.set(0, 0.5, 0);
    thing.scale.setScalar(1);
    thing.visible = true;
    this.scene.add(thing);
    this.set.push({ thing, day });
  }
  private set: { thing: Object3D; day: number }[] = [];

  /** How high the turned earth is under somebody's feet. */
  heap(p: Point): number {
    return PLOTS.reduce((high, q, i) => (this.soil[i].visible ? Math.max(high, 0.075 * smoothstep(0.85, 0.55, Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z)))) : high), 0);
  }

  /** True where leaves brush against a person: in a bush, or between grown crops. */
  rustles(p: Point): boolean {
    return this.brush.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 0.55)
      || PLOTS.some((q, i) => this.crops[i].visible && this.tall[i] && Math.abs(q.x - p.x) < 0.85 && Math.abs(q.z - p.z) < 0.85);
  }

  /** Where bác Ba stands on the deck of his boat, which rocks and rises with the tide. */
  deck(into: Vector3): Vector3 {
    const [goods] = this.boats;
    goods.updateMatrixWorld();
    return goods.localToWorld(into.set(-0.1, 0.45, -0.3));
  }

  /** Moves what floats. */
  update(delta: number, hour: number, dark: number, lamps: number): void {
    for (const thing of this.floats) {
      thing.position.y = water.level - (thing instanceof InstancedMesh ? WATER_LEVEL : 0);
      // Water hyacinth drifts a little to and fro with the current.
      if (thing instanceof InstancedMesh) thing.position.z = 0.3 * Math.sin(clock.value * 0.11);
    }
    this.passing.update(delta, hour, dark, nature.wind.value);
    this.repairs.light(lamps);
    this.river.update(hour);
    // Water lilies close before noon.
    for (const { bong_sung } of this.finds) if (bong_sung?.visible && !stillThere('bong_sung', hour)) bong_sung.visible = false;
    if (this.lantern) this.lantern.emissiveIntensity = Math.min(1, Math.max(0, (lamps - 0.15) * 2)) * 2.4;
    this.village.light(lamps);
    const t = clock.value;
    this.boats.forEach((boat, i) => {
      // Small waves lap away from the hulls.
      if (Math.random() < delta * 0.35 && Math.hypot(boat.position.x - touch.body.value.x, boat.position.z - touch.body.value.y) < 14) ring(boat.position.x + (Math.random() - 0.5) * 2.4, boat.position.z + (Math.random() - 0.5) * 4, 0.7);
      boat.position.y = water.level - 0.1 + 0.018 * Math.sin(t * 1.1 + i * 2) + 0.009 * Math.sin(t * 1.9 + i);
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

  private scatter(geometry: BufferGeometry, material: Material, spots: Spot[], cast = true, lean = 0): InstancedMesh[] {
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

  private buildMarker(): Mesh {
    const edge = new Shape();
    for (let i = 0; i < 4; i++) {
      const turn = new Matrix4().makeRotationY((i * Math.PI) / 2);
      for (const side of [-1, 1]) edge.block(V(0.26, 0.01, 0.03), new Matrix4().makeTranslation(side * 0.66, 0, 0.775).premultiply(turn));
    }
    const mesh = new Mesh(edge.build(), new MeshBasicMaterial({ color: '#ffdf95', transparent: true, opacity: 0.8 }));
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }

  private buildLand(): void {
    // Fine squares where the player walks, coarse ones in the distance.
    const lines = (lo: number, hi: number, end0: number, end1: number) => {
      const out: number[] = [];
      for (let v = end0; v < lo; v += Math.abs(v - lo) < 46 ? 0.72 : 1.6) out.push(v);
      for (let v = lo; v < hi; v += this.light ? 0.56 : 0.3) out.push(v);
      for (let v = hi; v <= end1; v += Math.abs(v - hi) < 46 ? 0.72 : 1.6) out.push(v);
      return out;
    };
    const xs = lines(-30, 30, -100, 118);
    const zs = lines(-17, 27, -80, 60);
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
      ground.push(Math.max(nearPath(p), plot), Math.max(smoothstep(-0.3, 0.12, gap), smoothstep(-0.2, 0.15, paddy(p))));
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
    // Cut into squares that share the same points, so only what is in view gets drawn.
    const material = landMaterial(this.textures);
    const squares = new Map<string, number[]>();
    for (let i = 0; i < index.length; i += 6) {
      const k = index[i + 1];
      const key = `${Math.floor(position[k * 3] / 32)},${Math.floor(position[k * 3 + 2] / 32)}`;
      if (!squares.has(key)) squares.set(key, []);
      squares.get(key)!.push(...index.slice(i, i + 6));
    }
    for (const own of squares.values()) {
      const part = new BufferGeometry();
      for (const [name, values] of Object.entries(geometry.attributes)) part.setAttribute(name, values);
      part.setIndex(own);
      const box = new Box3();
      for (const k of own) box.expandByPoint(V(position[k * 3], position[k * 3 + 1], position[k * 3 + 2]));
      part.boundingBox = box;
      part.boundingSphere = box.getBoundingSphere(new Sphere());
      this.add(part, material, { cast: false }).renderOrder = 1;
    }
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
    const water = waterMaterial(ripples, bankMap(-160, -80, 200, 125));
    const surface = this.add(new PlaneGeometry(200, 125).rotateX(-Math.PI / 2), water, { cast: false });
    surface.position.set(-60, WATER_LEVEL, -17.5);
    new Fields(this.scene, this.textures, water, this.light);
    this.floats.push(surface);
    this.scene.traverse((node) => { if (node instanceof Mesh && node.material === water) this.unmirrored.push(node); });
  }

  private buildPlots(): void {
    // A low heap of turned earth with three furrows.
    const heap = new PlaneGeometry(1.56, 1.56, 30, 30).rotateX(-Math.PI / 2);
    const r = random(9);
    const at = heap.attributes.position;
    const shade = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i);
      const z = at.getZ(i);
      // The hoe never leaves a ruler's edge: rounded corners, and a rim that runs in and out.
      const out = (Math.abs(x) ** 5 + Math.abs(z) ** 5) ** 0.2 + 0.035 * Math.sin(x * 9 + z * 3) + 0.03 * Math.sin(z * 13 - x * 5) + 0.02 * Math.sin((x - z) * 23);
      const rim = smoothstep(0.79, 0.6, out);
      const ridge = Math.cos((x / 1.5) * Math.PI * 6 + 0.35 * Math.sin(z * 4));
      at.setXYZ(i, x, rim * (0.085 + 0.05 * ridge + r(-0.014, 0.014)) - 0.02, z);
      // Little light reaches the bottom of a furrow.
      shade.fill(0.84 + 0.24 * ridge, i * 3, i * 3 + 3);
    }
    heap.computeVertexNormals();
    heap.setAttribute('color', new BufferAttribute(shade, 3));
    const uv = heap.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, at.getX(i), at.getZ(i));
    // Grains of fertiliser left on top of the earth.
    const grains = new Shape();
    for (let i = 0; i < 70; i++) grains.fruit(V(r(-0.66, 0.66), 0.115, r(-0.66, 0.66)), V(0.011, 0.009, 0.011), () => new Color('#e4dcc6'), undefined, 5, 4);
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

  private buildBoat(): void {
    const moor = (x: number, z: number, turn: number) => {
      const boat = new Group();
      boat.position.set(x, WATER_LEVEL - 0.1, z);
      boat.rotation.order = 'YXZ';
      boat.rotation.y = turn;
      this.scene.add(boat);
      return boat;
    };
    // The plain ones are the neighbours'.
    const goods = moor(GOODS_BOAT.x, GOODS_BOAT.z, GOODS_BOAT.turn);
    this.model('ghe-bac-ba', goods, -0.42);
    const tied = TIED.map(({ x, z, turn }) => moor(x, z, turn - Math.PI / 2));
    for (const boat of tied) this.model('xuong-ba-la', boat, -0.26);
    this.boats = [goods, ...tied, ...MARKET_BOATS.map(({ x, z, turn, file }) => {
      const boat = moor(x, z, turn);
      this.model(file, boat, file === 'ghe-cho' ? -0.42 : -0.3);
      return boat;
    })];
    this.passing = new Passing(this.scene, (into) => this.model('melon-boat', into));
  }

  readonly river: RiverLife;
  private nest: Nest;
  private moreCrocks: Group[] = [];
  private repairs: Repairs;
  private decorated = new Set<DecorId>();
  private lantern: MeshStandardMaterial | null = null;
  private made = new Map<string, Promise<Group>>();

  /** Puts one of the models made after the designer's pictures into the world; it appears when it has arrived. Copies share one picture. */
  private model(file: string, into: Object3D, y = 0): Promise<unknown> {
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

  private buildTrees(): void {
    const bark = thinNear(this.textures.surface('palmbark', 1, { vertexColors: true }));
    const wood = thinNear(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    const palmLeaf = leaves(0.16, 6);
    const lowLeaf = leaves(0.12, 3.4);
    const bananaLeaf = leaves(0.12, 3.4, { map: this.textures.load('../plants/banana-leaf', true), alphaTest: 0.5 }, false);
    const cards = leaves(0.05, 4, { map: this.textures.load('../plants/twigs', true), alphaTest: 0.5, color: '#d2d3a6' });
    const flower = leaves(0.03, 1, { roughness: 0.7 });
    const r = random(77);

    for (let kind = 0; kind < 3; kind++) {
      const palm = coconutPalm(kind + 1, false, this.light);
      const spots = PALMS.filter((_, i) => i % 3 === kind).map((p) => ({ ...p, scale: 1, turn: p.x + p.z }));
      this.scatter(palm.trunk, bark, spots);
      this.scatter(palm.crown, palmLeaf, spots);
    }
    // Trees stay out of the hamlet and off the house across the river.
    const wild = ({ x, z }: Point) => shore({ x, z }) < 0.3 && !(x > 15 && z > 1.5 && z < 27.5) && !(x > 29.5) && !(x < -27 && z > 13.5 && z < 27.5) && !(x < -33 && z < 27.5) && !(x < -15 && x > -30 && z > 13.5 && z < 27.5) && !(x < -13 && x > -25 && z > -4.6 && z < 5.4);
    // The far banks: nipa at the waterline, bananas and coconuts behind, leafy trees to close the view.
    const few = (count: number) => Math.round(count * (this.light ? 0.5 : 1));
    const bank = (count: number, from: number, to: number, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, (_, i) => {
      const deep = r(from, to);
      const p = i % 3 === 0 ? { x: -17 - deep, z: r(-22, 30) } : i % 3 === 1 ? { x: 17 + deep, z: r(-22, 30) } : { x: r(-30, 30), z: -23 - deep };
      return { ...p, scale: r(...scale) };
    }).filter((p) => wild(p));
    const behind = (count: number, from: number, to: number, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, () => ({ x: r(-34, 34), z: r(from, to), scale: r(...scale) })).filter((p) => Math.abs(p.x - NEIGHBOURS.tin.x) > NEIGHBOURS.tin.w / 2 + 1.2 || p.z > 32);
    // Everything across the water comes from the designer's pictures: cheaper than modelled leaves, and truer.
    const painted = leaves(0.1, 6, { map: this.textures.load('../plants/trees', true), alphaTest: 0.4, roughness: 0.9, color: '#d8d8d2' });
    // Under a closed canopy less light comes down.
    const shaded = leaves(0.1, 6, { map: this.textures.load('../plants/trees', true), alphaTest: 0.4, roughness: 0.9, color: '#b5b8a8' });
    const afloat = (p: Point) => p.x > FOREST.x0 - 3 && p.x < FOREST.x1 + 3 && p.z < FOREST.z1 + 3 && shore(p) > 0;
    const grove = (tree: TreeId, high: number, spots: Spot[]) => void this.scatter(treePicture(tree, high), tree === 'tram' ? shaded : painted, tree === 'tram' ? spots : spots.filter((p) => !afloat(p)));
    grove('nipa', 3.6, bank(130, -0.6, 1.4, [0.75, 1.2]));
    grove('bank', 2.1, bank(60, -0.4, 0.8, [0.7, 1.2]));
    this.scatter(nipaPalm(4, false, this.light), lowLeaf, [
      { x: 10.3, z: 2, scale: 0.7 }, { x: 10.2, z: -4, scale: 0.75 }, { x: 10.1, z: -10, scale: 0.7 }, { x: -10.3, z: -4.2, scale: 0.7 }, { x: -10.2, z: -12, scale: 0.75 },
      { x: 2.5, z: -15.8, scale: 0.75 }, { x: -3.5, z: -15.9, scale: 0.7 }, { x: 10.4, z: 9.5, scale: 0.75 },
    ]);
    grove('banana', 3.9, [...bank(70, 1.5, 7, [0.85, 1.3]), ...behind(36, 27.4, 31, [0.85, 1.3])]);
    const clumps: Spot[] = [
      { x: -27.3, z: 20.9, scale: 1.1 }, { x: -11.2, z: 25.6, scale: 1.2 }, { x: 13.4, z: 25.9, scale: 1.15 }, { x: 30.6, z: 21.8, scale: 1.1 }, { x: 29.8, z: 9.4, scale: 1.2 }, { x: 18.9, z: 5, scale: 1 }, { x: 9.1, z: 3.1, scale: 0.95 }, { x: 1.9, z: 4, scale: 0.9 }, { x: 6.8, z: 4.1, scale: 0.85 },
    ];
    const clump = bananaPlant(6);
    this.scatter(clump.trunk, wood, clumps);
    this.scatter(clump.crown, bananaLeaf, clumps);
    grove('coconut', 8.2, [...bank(80, 2, 20, [0.85, 1.35]), ...behind(38, 28, 40, [0.85, 1.3])]);
    grove('areca', 8, [...bank(36, 2, 12, [0.8, 1.15]), ...behind(18, 28, 34, [0.8, 1.15])]);
    // Lines of trees on the horizon: around the rice fields, and on the far side of the big river.
    const line = (count: number, make: (t: number) => Point, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, (_, i) => ({ ...make((i + r(0, 1)) / few(count)), scale: r(...scale) }));
    const horizon = (t: number, deep: number): Point => (t < 0.3 ? { x: 34 + (t / 0.3) * 78, z: -37 - r(0, deep) } : t < 0.7 ? { x: 107 + r(0, deep), z: -38 + ((t - 0.3) / 0.4) * 86 } : { x: 112 - ((t - 0.7) / 0.3) * 78, z: 51 + r(0, deep) });
    const across = (t: number, deep: number): Point => (t < 0.72 ? { x: -98 + (t / 0.72) * 66, z: -24.5 - r(0, deep) } : { x: -93 - r(0, deep), z: -24 + ((t - 0.72) / 0.28) * 42 });
    const south = (t: number, deep: number): Point => ({ x: -96 + t * 66, z: 28.5 + r(0, deep) });
    grove('coconut', 8.2, [...line(70, (t) => horizon(t, 9), [1.1, 1.7]), ...line(40, (t) => across(t, 10), [1, 1.5]), ...line(34, (t) => south(t, 9), [0.9, 1.4])]);
    grove('banana', 3.9, [...line(60, (t) => horizon(t, 4), [1.3, 2.1]), ...line(40, (t) => across(t, 5), [1, 1.6]), ...line(44, (t) => south(t, 5), [0.9, 1.4])]);
    // The lane runs on into the trees behind the last fence.
    const west = (count: number, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, () => ({ x: r(-92, -76), z: r(14, 30), scale: r(...scale) })).filter((p) => Math.abs(p.z - 17.7) > 1.6);
    grove('banana', 3.9, west(16, [0.9, 1.4]));
    grove('coconut', 8.2, west(14, [0.9, 1.3]));
    grove('areca', 8, [...line(24, (t) => horizon(t, 7), [1.1, 1.5]), ...line(20, (t) => south(t, 7), [0.9, 1.2])]);
    grove('nipa', 3.6, line(64, (t) => across(t, 1.2), [0.9, 1.4]));
    // Rừng tràm: slender paperbarks standing in the water.
    grove('tram', 8.4, TRUNKS.map((p) => ({ ...p, y: groundHeight(p) + 0.35, scale: r(0.62, 1.3) })));
    // The forest goes on behind its edges, with thickets at its feet, so that no bare sky shows between the trunks.
    const edge = (count: number, deep: number, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, (_, i) => {
      const t = (i + r(0, 1)) / few(count);
      const d = r(0, deep);
      const p = t < 0.5 ? { x: FOREST.x0 - 8 + t * 2 * (FOREST.x1 - FOREST.x0 + 16), z: FOREST.z0 - 0.8 - d } : t < 0.78 ? { x: FOREST.x0 - 0.8 - d, z: FOREST.z0 + ((t - 0.5) / 0.28) * (FOREST.z1 - FOREST.z0) } : { x: FOREST.x1 + 0.8 + d, z: FOREST.z0 + ((t - 0.78) / 0.22) * (FOREST.z1 - FOREST.z0 - 6) };
      return { ...p, scale: r(...scale) };
    });
    grove('tram', 8.4, edge(200, 15, [0.8, 1.35]));
    grove('bank', 2.1, edge(190, 5, [0.9, 1.7]));
    grove('nipa', 3.6, edge(110, 7, [0.6, 1.1]));
    grove('tram', 8.4, ISLETS.flatMap((i) => Array.from({ length: 5 }, (_, k) => ({ x: i.x + Math.cos(k * 1.3) * i.r * 0.5, z: i.z + Math.sin(k * 1.3) * i.r * 0.5, scale: r(0.9, 1.3) }))));
    // One beside every place where bees may hang their comb.
    grove('tram', 8.4, WILD_PLACES.map((p, i) => { const islet = ISLETS[i >> 1]; const d = Math.hypot(p.x - islet.x, p.z - islet.z); return { x: p.x + ((islet.x - p.x) / d) * 0.34, z: p.z + ((islet.z - p.z) / d) * 0.34, scale: 1.1 }; }));
    grove('bank', 2.1, ISLETS.flatMap((i) => Array.from({ length: 9 }, (_, k) => ({ x: i.x + Math.cos(k * 0.7) * i.r * 0.95, z: i.z + Math.sin(k * 0.7) * i.r * 0.95, scale: r(0.5, 0.9) }))));
    // Wide crowns would hang over the canal and the way into the forest, and boats pass there.
    const offCanal = (p: Point) => !inside(CANAL_WEST, p, -2.6) && !inside(FOREST_MOUTH, p, -2.4);
    const tree = fruitTree(12);
    const treeSpots: Spot[] = [...bank(150, 4, 22, [1.1, 2.1]), ...behind(44, 29, 42, [1.1, 1.9]), ...ORCHARD.map((p, i) => ({ ...p, scale: 0.78 + (i % 3) * 0.08 }))].filter(offCanal);
    this.scatter(tree.trunk, thinNear(this.textures.surface('palmbark', 1, { vertexColors: true, color: '#c9b9a0' })), treeSpots);
    this.scatter(tree.crown, cards, treeSpots);
    const shrub = bush(3);
    const hedge: Spot[] = HEDGE.map((p) => ({ ...p, scale: r(0.5, 0.62), turn: r(0, 6.3) }));
    this.scatter(shrub.leaves, cards, [
      ...bank(170, 1.5, 16, [0.9, 1.9]).filter(offCanal),
      ...behind(60, 27.6, 36, [0.8, 1.6]), ...line(90, (t) => horizon(t, 5), [1.8, 3]), ...line(60, (t) => across(t, 6), [1.3, 2.4]).filter(offCanal), ...line(70, (t) => south(t, 6), [1, 1.9]),
      ...hedge,
    ]);
    this.brush.push(...HEDGE);
    this.scatter(shrub.flowers, flower, hedge, false);

    const floating: Spot[] = [];
    for (let tries = 0; tries < 9000 && floating.length < few(44); tries++) {
      // Drifts of hyacinth gather in clumps near the banks.
      const center = random(Math.floor(tries / 9) + 500);
      const p = { x: center(-15, 15) + r(-1.6, 1.6), z: center(-20, 14) + r(-1.2, 1.2) };
      if (shore(p) > 0.45 && shore(p) < 1.6 && !(Math.abs(p.x - BRIDGE.x) < 1) && !(p.x < -9 && p.z > 3.2 && p.z < 10.5)) {
        floating.push({ ...p, y: WATER_LEVEL - 0.1, scale: r(0.45, 0.95), turn: r(0, 6.3) });
      }
    }
    // In the forest they lie in the still water between the trunks.
    const still: Spot[] = [];
    for (let tries = 0; still.length < few(84); tries++) {
      const center = random(Math.floor(tries / 4) + 900);
      const p = { x: center(FOREST.x0, FOREST.x1) + r(-1.5, 1.5), z: center(FOREST.z0, FOREST.z1 + 4) + r(-1.2, 1.2) };
      if (shore(p) > 0.5) still.push({ ...p, y: WATER_LEVEL - 0.1, scale: r(0.6, 1.1), turn: r(0, 6.3) });
    }
    this.models.load('models/luc-binh.glb', ({ scene }) => {
      this.floats.push(...this.instances(scene, floating));
      // In four squares, so that only those in view are drawn.
      const middle = { x: (FOREST.x0 + FOREST.x1) / 2, z: (FOREST.z0 + FOREST.z1) / 2 };
      for (const k of [0, 1, 2, 3]) this.floats.push(...this.instances(scene, still.filter((p) => (p.x > middle.x ? 1 : 0) + (p.z > middle.z ? 2 : 0) === k)));
    });
  }

  /** The grass in squares, for `Detail`. */
  readonly lawns: Lawn[] = [];
  private buildGrass(): void {
    const r = random(31);
    const near: Spot[] = [];
    const tall: Spot[] = [];
    for (let i = 0; i < 64000; i++) {
      const p = { x: r(-30, 30), z: r(-15.3, 27.5) };
      if (Math.abs(p.x) > HALF_WIDTH && p.z < (p.x > 0 ? 3 : 15)) continue;
      const gap = shore(p);
      if (gap > 0.12 || r() < nearPath(p) * 1.4) continue;
      if (p.z < 2 && plotGap(p) < 0.84) continue;
      if (WALLS.some((b) => p.x > b.x0 - 0.1 && p.x < b.x1 + 0.1 && p.z > b.z0 - 0.1 && p.z < b.z1 + 0.1)) continue;
      if (p.x > PORCH.x0 - 0.1 && p.x < PORCH.x1 + 0.1 && p.z > HOUSE.z0 && p.z < PORCH.z1 + 0.1) continue;
      if (gap > -0.45 && r() < (this.light ? 0.16 : 0.5)) tall.push({ ...p, scale: r(0.7, 1.3) });
      else if (near.length < (this.light ? 6200 : 21000)) near.push({ ...p, scale: r(0.6, 1.3) });
    }
    // The verge along the lane to the market, trodden bare in front of the stalls.
    for (let i = 0; i < (this.light ? 3600 : 15000); i++) {
      const p = { x: r(-66, -30), z: r(14.8, 27) };
      const gap = shore(p);
      if (gap > 0.1 || r() < nearPath(p) * 1.4 || STALLS.some((s) => Math.abs(s.x - p.x) < 1.5 && p.z > s.z - 1.5 && p.z < s.z + 1.4) || (p.z > 18.4 && p.z < 20 && r() < 0.7)) continue;
      (gap > -0.45 && r() < 0.5 ? tall : near).push({ ...p, scale: r(0.6, 1.3) });
    }
    const blades = leaves(0.05, 0.3, { roughness: 0.8 });
    // In squares, so only the grass in view is drawn.
    const squares = new Map<string, { near: Spot[]; tall: Spot[] }>();
    for (const [kind, spots] of [['near', near], ['tall', tall]] as const) {
      for (const p of spots) {
        const key = `${Math.floor(p.x / 14)},${Math.floor(p.z / 14)}`;
        if (!squares.has(key)) squares.set(key, { near: [], tall: [] });
        squares.get(key)![kind].push(p);
      }
    }
    const low = { full: grassTuft(1, 0.19), plain: grassTuft(1, 0.19, true) };
    const high = { full: grassTuft(2, 0.5), plain: grassTuft(2, 0.5, true) };
    for (const { near, tall } of squares.values()) {
      for (const [shape, spots, lean] of [[low, near, 0.15], [high, tall, 0.2]] as const) {
        if (!spots.length) continue;
        const middle = { x: spots.reduce((sum, p) => sum + p.x, 0) / spots.length, z: spots.reduce((sum, p) => sum + p.z, 0) / spots.length };
        for (const mesh of this.scatter(shape.full, blades, spots, false, lean)) {
          this.unmirrored.push(mesh);
          mesh.renderOrder = 1.5;
          this.lawns.push({ mesh, ...middle, ...shape });
        }
      }
    }
  }

  /** The third bed, grown over until somebody clears it. */
  private wild: Object3D[] = [];
  private buildWild(): void {
    const r = random(83);
    const over = (count: number, size: [number, number]): Spot[] => PLOTS.slice(WILD_FROM).flatMap((p) => Array.from({ length: count }, () => ({ x: p.x + r(-0.8, 0.8), z: p.z + r(-0.8, 0.8), scale: r(...size) })));
    const shrub = bush(9);
    this.wild = [
      ...this.scatter(grassTuft(7, 0.75), leaves(0.09, 0.75, { roughness: 0.8 }), over(this.light ? 7 : 16, [0.7, 1.3]), false, 0.25),
      ...this.scatter(shrub.leaves, leaves(0.05, 4, { map: this.textures.load('../plants/twigs', true), alphaTest: 0.5, color: '#c9cf9a' }), over(1, [0.3, 0.55])),
    ];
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

  /** What can be found out in the fields; each is only fetched on a day that has it. */
  private showFieldFind(i: number, id: 'bong_sung' | 'cua' | 'nam_rom'): void {
    const stand = new Group();
    let p = FORAGE_PLACES[i];
    let high = groundHeight(p) + 0.01;
    if (id === 'bong_sung') {
      p = lilyBeside(p);
      high = PADDY_LEVEL + 0.01;
    }
    stand.position.set(p.x, high, p.z);
    stand.rotation.y = i * 1.9;
    this.scene.add(stand);
    this.model({ bong_sung: 'bong-sung', cua: 'cua', nam_rom: 'nam-rom' }[id], stand);
    this.finds[i][id] = stand;
  }

  /** Hook lines on bent canes, and a net on two poles with its row of floats. */
  private buildTraps(): void {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide });
    const canes = new Shape();
    for (const [x, z, turn] of [[-0.5, 0.15, 0.3], [0, -0.2, -0.2], [0.55, 0.1, 0.1]]) {
      canes.tube([V(x, -0.9, z), V(x, 0.1, z), V(x + 0.1 * turn, 0.5, z), V(x + 0.5 * turn, 0.62, z + 0.2)], (t) => 0.014 - 0.008 * t, () => new Color('#b79a5c'), 6, 2);
      canes.tube([V(x + 0.5 * turn, 0.62, z + 0.2), V(x + 0.5 * turn, -0.05, z + 0.22)], () => 0.003, () => new Color('#dcd8c8'), 4);
    }
    const net = new Shape();
    const width = 1.5;
    for (const x of [-width / 2, width / 2]) net.tube([V(x, -1, 0), V(x + 0.03, 0.55, 0)], () => 0.022, () => new Color('#8d774d'), 7, 2);
    const thread = () => new Color('#8fa39a');
    for (let i = 0; i <= 22; i++) for (const way of [-1, 1]) net.tube([V(-width / 2 + (i / 22) * width, 0.02, 0.02 * Math.sin(i)), V(Math.min(width / 2, Math.max(-width / 2, -width / 2 + (i / 22) * width + way * 0.35)), -0.45, 0.03)], () => 0.0028, thread, 3);
    net.tube(Array.from({ length: 9 }, (_, i) => V(-width / 2 + (i / 8) * width, 0.03 - 0.03 * Math.sin((Math.PI * i) / 8), 0)), () => 0.006, thread, 5);
    for (let i = 1; i < 8; i++) net.fruit(V(-width / 2 + (i / 8) * width, 0.03, 0), V(0.035, 0.025, 0.025), () => new Color('#d8d2c0'), undefined, 8, 6);
    const [line, mesh] = [canes.build(), net.build()];
    this.gear = TRAPS.map((p) => {
      const put = (geometry: BufferGeometry) => {
        const made = this.add(geometry, material);
        made.position.set(p.x, WATER_LEVEL, p.z);
        // Across the ditch.
        made.rotation.y = Math.PI / 2;
        made.visible = false;
        return made;
      };
      return { cau_cam: put(line), luoi: put(mesh) };
    });
  }

  private buildProps(): void {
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
    this.add(net.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }));

    // Dry leaves the broom has missed, thicker under the palms and along the fence than in the middle of the yard.
    const fallen = random(31);
    const leaf = new PlaneGeometry(0.05, 0.13, 2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < leaf.attributes.position.count; i++) leaf.attributes.position.setY(i, 0.012 * (Math.abs(leaf.attributes.position.getX(i)) * 40 + Math.abs(leaf.attributes.position.getZ(i)) * 9));
    leaf.computeVertexNormals();
    const litter = new InstancedMesh(leaf, new MeshStandardMaterial({ side: DoubleSide, roughness: 0.9 }), this.light ? 90 : 260);
    for (let i = 0; i < litter.count;) {
      const p = { x: fallen(-9, 9), z: fallen(4, 16.5) };
      if (shore(p) > -0.3 || p.x > 1 && p.x < 8.6 && p.z < 10.8 || Math.abs(p.x) < 5 && p.z > 8 && fallen(0, 1) < 0.6) continue;
      litter.setMatrixAt(i, new Matrix4().compose(V(p.x, groundHeight(p) + 0.006, p.z), new Quaternion().setFromAxisAngle(UP, fallen(0, 6.3)), V(1, 1, 1).multiplyScalar(fallen(0.6, 1.5))));
      litter.setColorAt(i++, new Color(['#74491f', '#5c3b1c', '#86622e', '#6a6430'][Math.floor(fallen(0, 4))]));
    }
    litter.receiveShadow = true;
    this.scene.add(litter);
    this.unmirrored.push(litter);

    const put = (file: string, spots: Spot[], prepare?: (o: Object3D) => void, plant = false) => {
      if (plant) this.brush.push(...spots);
      this.models.load(`models/${file}.glb`, (gltf) => {
        prepare?.(gltf.scene);
        if (!plant) gltf.scene.traverse((node) => { if (node instanceof Mesh) weathered(node.material as MeshStandardMaterial, this.textures.load('yard_color', true)); });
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
    if (!this.light) put('wicker_basket_01', [{ x: 2.3, z: 8.75, y: floorHeight({ x: 2.3, z: 8.75 }), scale: 1 }, { x: -9.1, z: 8.4, y: 0.1, scale: 1 }, { x: -10.7, z: 9.5, y: 0.1, scale: 1 }]);
    put('wooden_bucket_02', [{ x: 1.5, z: 7.3, scale: 1 }, { x: -9.9, z: 8.5, y: 0.1, scale: 1 }]);
    // Lu nước catch the rain from every roof, and each yard has its altar to heaven.
    put('jar', [...JARS.map((p, i) => ({ ...p, scale: 1 - 0.08 * (i % 3), turn: i * 2.1 })), ...CROCK_PLACES.slice(0, CROCKS).map((p, i) => ({ ...p, scale: 0.62, turn: i * 1.7 }))]);
    // The others stand there once they have been bought.
    this.moreCrocks = CROCK_PLACES.slice(CROCKS).map(({ x, z }, i) => {
      const crock = new Group();
      crock.position.set(x, groundHeight({ x, z }), z);
      crock.scale.setScalar(0.62);
      crock.rotation.y = 2 + i;
      crock.visible = false;
      this.scene.add(crock);
      void this.model('jar', crock);
      return crock;
    });
    put('altar', ALTARS.map((p) => ({ ...p, turn: 0 })));
    put('stall', STALLS.map((p, i) => ({ ...p, turn: (i - 1) * 0.06 })));
    put('tin-house', [{ x: NEIGHBOURS.tin.x, z: NEIGHBOURS.tin.z, y: 0, turn: Math.PI / 2 }]);
    put('pots', [{ x: NEIGHBOURS.thatch.x - 2.5, z: NEIGHBOURS.thatch.z - 3.2, turn: Math.PI / 2 }, { x: 8.55, z: 10.35, turn: 0.3 }]);
    // Nhà sàn: its front posts stand in the river.
    put('stilt-house', [{ x: NEIGHBOURS.river.x, z: NEIGHBOURS.river.z, y: WATER_LEVEL - 0.92, turn: 0 }]);
    put('d-bong-giay', [{ x: NEIGHBOURS.tin.x + 2.9, z: NEIGHBOURS.tin.z - 4, scale: 0.8, turn: 1 }, { x: NEIGHBOURS.tin.x + 3.1, z: NEIGHBOURS.tin.z - 2.5, scale: 0.62, turn: 3 }]);
    put('sap-bat', TARPS);
    put('xe-dap', BICYCLES);
    put('thau-ca', [{ ...BASINS, turn: 0.1 }]);
    for (const kind of ['garlic', 'corn'] as const) put(kind, DRYING.filter((d) => d.kind === kind).map((d) => ({ ...d, y: DRYING_HIGH, scale: 0.85 })));
    put('coop', [{ ...COOP, turn: 0 }]);
    put('phoi-do', [{ ...CLOTHES, turn: Math.PI / 2 }]);
    put('gian-muop', [{ ...TRELLIS, turn: 0 }]);
    put('haystack', [{ ...HAYSTACK, turn: 0.6 }]);
    put('shrine', [{ x: (HOUSE.x0 + HOUSE.x1) / 2, z: HOUSE.z1 - 1.4, y: PORCH_FLOOR, turn: 0 }]);
    put('stove-bench', [{ x: KITCHEN.x0 + 1.15, z: KITCHEN.z0 + 0.5, turn: Math.PI, scale: 0.84 }]);
    put('bed', [{ x: HOUSE.x0 + 1.18, z: PORCH.z0 + 0.59, y: PORCH_FLOOR, turn: 0 }]);
    put('teaset', [{ ...TEA, y: PORCH_FLOOR, turn: 0 }]);
    put('bananas', [{ x: 2.3, z: 8.95, y: PORCH_FLOOR + 0.45, scale: 1 }]);
  }

  /** Puts copies of a loaded model on the ground, one draw call per surface. */
  private instances(model: Group | Object3D, spots: Spot[], plant = false): InstancedMesh[] {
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
