import { Color, DoubleSide, Group, Mesh, MeshStandardMaterial, type Object3D, type Scene, Vector3 } from 'three';
import { clock } from '../core/clock';
import { Shape } from '../gfx/shapes';
import { touch } from '../gfx/touch';
import { FarmState } from '../rules/farm-state';
import { floatOpen, wildOn } from '../rules/river';
import { type BoatKind, type Boatyard, DECK_PLACE, type Fleet } from './boats';
import { Craft } from './craft';
import { groundHeight, water } from './layout';
import { Signs } from './signs';
import { AFLOAT, melonBoat, noodleBoat, sampan } from './small-boats';
import { BERTH, FLOAT_BOATS, WILD_PLACES } from './waterways';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Which of the trading boats are built by hand, and as what. */
const BUILT: Partial<Record<string, BoatKind>> = { 'ghe-bac-ba': 'thatched', 'ghe-cho': 'green', 'ghe-khom': 'blue' };

/** What lies and grows out on the river: the player's boat, the floating market, and what the forest has to give. */
const shifted = (thing: Group, y: number) => { thing.position.y = y; return thing; };

export class RiverLife {
  /** The player's own boat; `Rower` moves it. */
  readonly hull = new Group();
  private traders: Group[] = [];
  private fleets: Fleet[];
  private signs: Signs;
  /** What is at each place now. */
  private left: ('mat_ong' | 'guong_sen' | null)[] = [];
  private finds: Record<'mat_ong' | 'guong_sen', Object3D>[];
  private patched: boolean | null = null;
  private wood: MeshStandardMaterial[] = [];

  constructor(scene: Scene, yard: Boatyard, craft: Craft, model: (file: string, into: Object3D, y?: number) => Promise<unknown>) {
    this.hull.rotation.order = 'YXZ';
    this.hull.position.set(BERTH.x, water.level - 0.2, BERTH.z);
    this.hull.rotation.y = BERTH.turn - Math.PI / 2;
    // The player's own hull is measured from 0.2 under the surface.
    this.hull.add(shifted(craft.stand(sampan()), AFLOAT + 0.1));
    this.hull.traverse((node) => {
      // Its own colour, so that it can look old until it is mended.
      if (!(node instanceof Mesh)) return;
      const shared = node.material as MeshStandardMaterial;
      const own = shared.clone();
      own.onBeforeCompile = shared.onBeforeCompile;
      own.customProgramCacheKey = shared.customProgramCacheKey;
      this.wood.push(node.material = own);
    });
    scene.add(this.hull);
    const berths: Record<BoatKind, Group[]> = { thatched: [], green: [], blue: [] };
    for (const { x, z, turn, file } of FLOAT_BOATS) {
      const boat = new Group();
      boat.position.set(x, water.level - 0.1, z);
      boat.rotation.order = 'YXZ';
      const built = BUILT[file];
      // The small boats lie along x, the big ones along z.
      boat.rotation.y = turn - (built ? 0 : Math.PI / 2);
      if (built) berths[built].push(boat); else boat.add(shifted(craft.stand(file === 'melon-boat' ? melonBoat(craft.light) : noodleBoat()), AFLOAT));
      scene.add(boat);
      this.traders.push(boat);
    }
    this.fleets = [yard.fleet('thatched', berths.thatched), yard.fleet('green', berths.green), yard.fleet('blue', berths.blue)];
    const comb = new Shape().fruit(V(0, 1.75, 0), V(0.2, 0.3, 0.13), (_, v) => new Color('#e0a030').lerp(new Color('#7a4a14'), v), undefined, 14, 10)
      .tube([V(-0.34, 2.08, 0), V(0.34, 2.02, 0)], () => 0.035, () => new Color('#b9a98c'), 7).build();
    const amber = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: DoubleSide });
    this.finds = WILD_PLACES.map(({ x, z }, i) => {
      const honey = new Mesh(comb, amber);
      const lotus = new Group();
      void model('bong-sung', lotus, 0);
      lotus.scale.setScalar(1.7);
      for (const thing of [honey, lotus]) {
        thing.position.set(x, 0, z);
        thing.rotation.y = i * 1.7;
        thing.visible = false;
        scene.add(thing);
      }
      honey.position.y = groundHeight({ x, z }) + 0.3;
      return { mat_ong: honey, guong_sen: lotus };
    });
    this.signs = new Signs(scene, WILD_PLACES.map(({ x, z }) => V(x, groundHeight({ x, z }) + 2, z)));
  }

  /** The deck of one of the trading boats, which rocks with the water. */
  deck(index: number, into: Vector3, place: Vector3 = DECK_PLACE): Vector3 {
    const boat = this.traders[index];
    boat.updateMatrixWorld();
    return boat.localToWorld(into.copy(place));
  }

  refresh(state: FarmState): void {
    if (this.patched !== state.boat) this.mend(state.boat);
    const today = wildOn(state.day);
    this.left = today.map((id, i) => (state.gathered.includes(i) ? null : id));
    this.finds.forEach((kinds, i) => { for (const [id, thing] of Object.entries(kinds)) thing.visible = today[i] === id && !state.gathered.includes(i); });
  }

  private mend(done: boolean): void {
    this.patched = done;
    for (const wood of this.wood) wood.color.set(done ? '#ffffff' : '#98907e');
  }

  /** The traders ride at anchor while the market lasts, then are gone until the next morning. */
  update(hour: number): void {
    const open = floatOpen(hour);
    touch.trading.value = open ? 1 : 0;
    this.traders.forEach((boat, i) => {
      boat.visible = open;
      boat.position.y = water.level - 0.1 + 0.02 * Math.sin(clock.value * 1.05 + i * 1.7);
      boat.rotation.z = 0.022 * Math.sin(clock.value * 1.2 + i * 2.3);
    });
    for (const fleet of this.fleets) fleet.follow();
    this.signs.update(this.left);
    for (const { guong_sen } of this.finds) guong_sen.position.y = water.level + 0.01;
  }
}
