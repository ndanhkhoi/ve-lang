import { Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, type LoadingManager, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, RepeatWrapping, Scene, Sphere, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clock } from '../core/clock';
import type { Lawn } from '../gfx/detail';
import { nature } from '../gfx/look';
import { bankMap, landMaterial, leaves, standingMap, waterMaterial } from '../gfx/materials';
import { cropPicture } from '../gfx/pictures';
import { bush, coconuts, cropGeometry, grassTuft, pestGeometry, sesbania } from '../gfx/plants';
import { random, Shape } from '../gfx/shapes';
import { ring, touch } from '../gfx/touch';
import { anotherTrap } from '../people/tools';
import { FarmState, WILD_FROM } from '../rules/farm-state';
import { type CropId, CROPS, type GoodId } from '../rules/goods';
import type { DecorId } from '../rules/hamlet';
import { CROCKS } from '../rules/homestead';
import { isWet } from '../rules/weather';
import { forageOn, stillThere } from '../rules/wild';
import { Boatyard, DECK_PLACE, type Fleet } from './boats';
import { Builder, place, type Spot, V } from './builder';
import { Fields } from './fields';
import { nearPath, plantTrees, plotGap, sowGrass } from './greenery';
import { buildHouse } from './house';
import { BRIDGE, BRIDGE_SPANS, DECOR_SPOTS, DOCK, FORAGE_PLACES, GOODS_BOAT, groundHeight, lilyBeside, MARKET_BOATS, paddy, PADDY_LEVEL, placed, PLOTS, type Point, shore, smoothstep, TRAPS, water, WATER_LEVEL } from './layout';
import { Nest } from './nest';
import { Passing } from './passing';
import { furnish } from './props';
import { Repairs } from './repairs';
import { RiverLife } from './river-life';
import { AFLOAT, noodleBoat, sampan } from './small-boats';
import { buildTrades } from './trades';
import { Village } from './village';
import { FLOAT_BOATS, STANDING, TIED } from './waterways';

export class World {
  private b: Builder;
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
  private fleets: Fleet[] = [];
  private yard: Boatyard;
  /** What the water's mirror leaves out. */
  get unmirrored(): Object3D[] { return this.b.unmirrored; }
  private gear: Record<'cau_cam' | 'luoi', Mesh>[] = [];
  private village: Village;
  passing!: Passing;
  private crop = leaves(0.035, 0.8);
  private ripe: MeshStandardMaterial;
  private ripeShapes = new Map<CropId, BufferGeometry>();

  constructor(private scene: Scene, manager: LoadingManager, private models: GLTFLoader, light: boolean) {
    this.b = new Builder(scene, manager, models, light);
    this.repairs = new Repairs(scene, (file, into) => void this.b.model(file, into));
    this.nest = new Nest(scene);
    this.yard = new Boatyard(scene, this.b.craft, light);
    this.river = new RiverLife(scene, this.yard, this.b.craft, (file, into, y) => this.b.model(file, into, y));
    this.dry = this.b.textures.surface('soil', 1.5, { color: '#d8b99c', vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.wet = this.b.textures.surface('soil', 1.5, { color: '#b0917a', roughness: 0.8, vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.ripe = leaves(0.05, 0.8, { map: this.b.textures.load('../plants/crops', true), alphaTest: 0.45, roughness: 0.85, color: '#d2d2cc' });
    this.marker = this.buildMarker();
    this.buildLand();
    this.buildWater();
    this.buildPlots();
    this.buildBridgesAndDock();
    this.village = new Village(scene, this.b.textures, buildHouse(scene, this.b.textures, light).shell, light);
    this.buildBoat();
    plantTrees(this.b);
    this.lawns = sowGrass(this.b);
    this.moreCrocks = furnish(this.b);
    this.washing = buildTrades(scene, this.b.craft);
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
      this.b.model(id, stand);
    }
    this.repairs.show(state.repairs);
    this.river.refresh(state);
    this.nest.show(state.eggs);
    this.washing.visible = !isWet(state.weather);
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
    return this.b.brush.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 0.55)
      || PLOTS.some((q, i) => this.crops[i].visible && this.tall[i] && Math.abs(q.x - p.x) < 0.85 && Math.abs(q.z - p.z) < 0.85);
  }

  /** Where bác Ba stands on the deck of his boat, which rocks and rises with the tide. */
  deck(into: Vector3): Vector3 {
    const [goods] = this.boats;
    goods.updateMatrixWorld();
    return goods.localToWorld(into.copy(DECK_PLACE));
  }

  /** Moves what floats. */
  update(delta: number, hour: number, dark: number, lamps: number): void {
    for (const thing of this.b.floats) {
      thing.position.y = water.level - (thing instanceof InstancedMesh ? WATER_LEVEL : 0);
      // Water hyacinth drifts a little to and fro with the current.
      if (thing instanceof InstancedMesh) thing.position.z = 0.3 * Math.sin(clock.value * 0.11);
    }
    this.passing.update(delta, hour, dark, nature.wind.value);
    this.repairs.light(lamps);
    this.river.update(hour);
    // Water lilies close before noon.
    for (const { bong_sung } of this.finds) if (bong_sung?.visible && !stillThere('bong_sung', hour)) bong_sung.visible = false;
    if (this.b.lantern) this.b.lantern.emissiveIntensity = Math.min(1, Math.max(0, (lamps - 0.15) * 2)) * 2.4;
    this.village.light(lamps);
    const t = clock.value;
    this.boats.forEach((boat, i) => {
      // Small waves lap away from the hulls.
      if (Math.random() < delta * 0.35 && Math.hypot(boat.position.x - touch.body.value.x, boat.position.z - touch.body.value.y) < 14) ring(boat.position.x + (Math.random() - 0.5) * 2.4, boat.position.z + (Math.random() - 0.5) * 4, 0.7);
      boat.position.y = water.level - 0.1 + 0.018 * Math.sin(t * 1.1 + i * 2) + 0.009 * Math.sin(t * 1.9 + i);
      boat.rotation.x = 0.012 * Math.sin(t * 0.9 + i * 1.3);
      boat.rotation.z = 0.03 * Math.sin(t * 1.3 + i * 2.1);
    });
    for (const fleet of this.fleets) fleet.follow();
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
      for (let v = lo; v < hi; v += this.b.light ? 0.56 : 0.3) out.push(v);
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
    const material = landMaterial(this.b.textures);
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
      this.b.add(part, material, { cast: false }).renderOrder = 1;
    }
  }

  private buildWater(): void {
    const size = this.b.light ? 256 : 512;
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
    const water = waterMaterial(ripples, bankMap(-160, -80, 200, 125), standingMap(-94, -76, 112, 104, STANDING, FLOAT_BOATS.map((b) => ({ ...b, wide: 0.8, long: 3.7 }))));
    const surface = this.b.add(new PlaneGeometry(200, 125).rotateX(-Math.PI / 2), water, { cast: false });
    surface.position.set(-60, WATER_LEVEL, -17.5);
    new Fields(this.scene, this.b.textures, water, this.b.light);
    this.b.floats.push(surface);
    this.scene.traverse((node) => { if (node instanceof Mesh && node.material === water) this.b.unmirrored.push(node); });
  }

  private buildPlots(): void {
    // A low heap of turned earth with three furrows.
    const heap = new PlaneGeometry(1.9, 1.62, 36, 30).rotateX(-Math.PI / 2);
    const r = random(9);
    const at = heap.attributes.position;
    const shade = new Float32Array(at.count * 4);
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i);
      const z = at.getZ(i);
      // The hoe never leaves a ruler's edge: rounded corners, and a rim that runs in and out.
      const out = (Math.abs(x * 0.84) ** 5 + Math.abs(z) ** 5) ** 0.2 + 0.035 * Math.sin(x * 9 + z * 3) + 0.03 * Math.sin(z * 13 - x * 5);
      const rim = smoothstep(0.8, 0.56, out);
      const ridge = Math.cos((x / 1.5) * Math.PI * 6 + 0.35 * Math.sin(z * 4));
      at.setXYZ(i, x, rim * (0.085 + 0.05 * ridge + r(-0.014, 0.014)) + 0.004, z);
      // Little light reaches the bottom of a furrow.
      shade.fill(0.84 + 0.24 * ridge, i * 4, i * 4 + 3);
      // Crumbs thin out into the grass.
      shade[i * 4 + 3] = smoothstep(0.84, 0.7, out);
    }
    heap.computeVertexNormals();
    heap.setAttribute('color', new BufferAttribute(shade, 4));
    const uv = heap.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, at.getX(i), at.getZ(i));
    // Grains of fertiliser left on top of the earth.
    const grains = new Shape();
    for (let i = 0; i < 70; i++) grains.fruit(V(r(-0.66, 0.66), 0.115, r(-0.66, 0.66)), V(0.011, 0.009, 0.011), () => new Color('#e4dcc6'), undefined, 5, 4);
    const grain = grains.build();
    const plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: DoubleSide });
    PLOTS.forEach((p, i) => {
      const y = groundHeight(p);
      const soil = this.b.add(heap, this.dry, { cast: false });
      soil.position.set(p.x, y + 0.01, p.z);
      const plant = this.b.add(heap, this.crop, { cast: !this.b.light });
      plant.position.set(p.x, y + 0.07, p.z);
      plant.rotation.y = (i % 4) * (Math.PI / 2);
      this.soil.push(soil);
      this.crops.push(plant);
      for (const list of [this.pests, this.fedMarks]) {
        const extra = this.b.add(grain, plain);
        extra.position.set(p.x, y + (list === this.pests ? 0.07 : 0), p.z);
        extra.visible = false;
        list.push(extra);
      }
    });
  }

  private buildBridgesAndDock(): void {
    const wood = this.b.textures.surface('planks', 1.6, { vertexColors: true });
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
    this.b.add(shape.build(), wood);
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
    const tied = TIED.map(({ x, z, turn }) => moor(x, z, turn - Math.PI / 2));
    for (const mesh of this.b.craft.crowd(sampan(), tied.map((boat) => { boat.updateMatrixWorld(); return boat.matrixWorld.clone().multiply(new Matrix4().makeTranslation(0, AFLOAT, 0)); }))) this.scene.add(mesh);
    const market = MARKET_BOATS.map(({ x, z, turn }) => moor(x, z, turn));
    market.forEach((boat, i) => { if (MARKET_BOATS[i].file === 'xuong-hu-tieu') boat.add(this.b.craft.stand(noodleBoat()).translateY(AFLOAT)); });
    const of = (file: string) => market.filter((_, i) => MARKET_BOATS[i].file === file);
    this.fleets = [this.yard.fleet('thatched', [goods]), this.yard.fleet('thatched', of('ghe-cho')), this.yard.fleet('blue', of('ghe-khom'))];
    this.boats = [goods, ...tied, ...market];
    this.passing = new Passing(this.scene, (into) => this.b.model('melon-boat', into));
  }

  readonly river: RiverLife;
  private nest: Nest;
  private moreCrocks: Group[] = [];
  /** Clothes out on the line; somebody takes them in before the rain. */
  private washing: Group;
  private repairs: Repairs;
  private decorated = new Set<DecorId>();

  /** The grass in squares, for `Detail`. */
  readonly lawns: Lawn[];

  /** The third bed, grown over until somebody clears it. */
  private wild: Object3D[] = [];
  private buildWild(): void {
    const r = random(83);
    const over = (count: number, size: [number, number]): Spot[] => PLOTS.slice(WILD_FROM).flatMap((p) => Array.from({ length: count }, () => ({ x: p.x + r(-0.8, 0.8), z: p.z + r(-0.8, 0.8), scale: r(...size) })));
    const shrub = bush(9);
    this.wild = [
      ...this.b.scatter(grassTuft(7, 0.75), leaves(0.09, 0.75, { roughness: 0.8 }), over(this.b.light ? 7 : 16, [0.7, 1.3]), false, 0.25),
      ...this.b.scatter(shrub.leaves, leaves(0.05, 4, { map: this.b.textures.load('../plants/twigs', true), alphaTest: 0.5, color: '#c9cf9a' }), over(1, [0.3, 0.55])),
    ];
  }

  private buildFinds(): void {
    const fruit = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide });
    const nuts = coconuts();
    const flowers = sesbania();
    this.finds = FORAGE_PLACES.map((p, i) => {
      const put = (geometry: BufferGeometry, material: Material) => {
        const mesh = this.b.add(geometry, material);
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
    this.b.model({ bong_sung: 'bong-sung', cua: 'cua', nam_rom: 'nam-rom' }[id], stand);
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
        const made = this.b.add(geometry, material);
        made.position.set(p.x, WATER_LEVEL, p.z);
        // Across the ditch.
        made.rotation.y = Math.PI / 2;
        made.visible = false;
        return made;
      };
      return { cau_cam: put(line), luoi: put(mesh) };
    });
  }

}
