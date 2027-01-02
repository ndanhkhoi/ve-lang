import { CanvasTexture, CatmullRomCurve3, Group, MathUtils, type Scene, Sprite, SpriteMaterial, Vector3 } from 'three';
import { clock } from '../core/clock';
import type { Hull } from './hulls';
import { HOUSE, type Point, water } from './layout';
import { ring } from '../gfx/touch';

/** In from the big river, up the canal behind our garden, round where it widens, and out again. */
export const ROUTE = new CatmullRomCurve3([[-100, -19], [-80, -19.4], [-73, -19.9], [-66, -20.3], [-58, -20.1], [-50, -19.2], [-40, -19], [-34, -18.8], [-28, -18.8], [-20, -18.7], [-8, -19.2], [3, -19.7], [9, -19.9], [12.3, -18.3], [9.5, -16.9], [3, -17.6], [-8, -18.4], [-20, -18.6], [-28, -18.7], [-34, -18.7], [-40, -18.9], [-50, -19], [-58, -20], [-66, -20.2], [-73, -19.8], [-80, -19], [-100, -18.6]].map(([x, z]) => new Vector3(x, 0, z)), false, 'catmullrom', 0.5);
const LONG_WAY = ROUTE.getLength();
/** Half the length and the width of the boat, and how far aside it goes for somebody in the way. */
export const PASSING = { long: 2.9, wide: 0.85, aside: 0.45 };

/** Life that passes by: a boat on the big canal now and then, and smoke from the kitchen at mealtimes. */
export class Passing {
  private boat = new Group();
  /** Metres along the way, and to the side of it. */
  private at = 0;
  private aside = 0;
  private pace = 2.7;
  private wait = 12;
  /** The player's own boat, which has the right of way. */
  avoid: Point | null = null;
  private puffs: { sprite: Sprite; age: number; side: number }[] = [];
  private trail = 0;

  constructor(scene: Scene, model: (into: Group) => void) {
    // Somebody steering a boat full of melons, with a long-tailed engine; its bow points along +x until it is turned.
    const body = new Group();
    body.rotation.y = -Math.PI / 2;
    body.scale.setScalar(1.45);
    model(body);
    this.boat.add(body);
    this.boat.visible = false;
    this.boat.rotation.order = 'YXZ';
    scene.add(this.boat);

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const pen = canvas.getContext('2d')!;
    const soft = pen.createRadialGradient(32, 32, 2, 32, 32, 31);
    soft.addColorStop(0, 'rgb(255 255 255 / .55)');
    soft.addColorStop(1, 'rgb(255 255 255 / 0)');
    pen.fillStyle = soft;
    pen.fillRect(0, 0, 64, 64);
    const picture = new CanvasTexture(canvas);
    for (let i = 0; i < 14; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: picture, color: '#c9ccd0', transparent: true, depthWrite: false, opacity: 0 }));
      scene.add(sprite);
      this.puffs.push({ sprite, age: i / 14, side: Math.random() - 0.5 });
    }
  }

  /** How near the boat is, from 0 to 1, for the sound of its engine. */
  get engine(): number { return this.boat.visible ? 1 - MathUtils.smoothstep(Math.abs(this.boat.position.x), 6, 60) * 0.9 : 0; }

  /** The boat as something to run into; null while it is away. */
  get hull(): Hull | null { const { visible, position, rotation } = this.boat; return visible ? { x: position.x, z: position.z, turn: rotation.y, ...PASSING } : null; }

  update(delta: number, hour: number, dark: number, wind: number): void {
    const t = clock.value;
    if (!this.boat.visible) {
      // Nobody is out on the water late at night.
      if ((this.wait -= delta) < 0 && dark < 0.6) {
        this.boat.visible = true;
        this.at = 0;
      }
    } else {
      const here = ROUTE.getPointAt(this.at / LONG_WAY);
      const way = ROUTE.getTangentAt(this.at / LONG_WAY);
      // Somebody ahead: slower, and over to the other side.
      const [dx, dz] = this.avoid ? [this.avoid.x - here.x, this.avoid.z - here.z] : [99, 99];
      const [ahead, side] = [dx * way.x + dz * way.z, dx * way.z - dz * way.x];
      const near = ahead > -3 && ahead < 13 && Math.abs(side) < 3;
      const wish = near ? -Math.sign(side || 1) * PASSING.aside : 0;
      this.aside += (wish - this.aside) * (1 - Math.exp(-0.9 * delta));
      this.pace += ((near && ahead > 0 && ahead < 6.5 && Math.abs(side - this.aside) < 1.8 ? 0.25 : near ? 1.5 : 2.7) - this.pace) * (1 - Math.exp(-1.6 * delta));
      this.at += this.pace * delta;
      this.boat.position.set(here.x + way.z * this.aside, water.level - 0.36 + 0.02 * Math.sin(t * 1.7), here.z - way.x * this.aside);
      this.boat.rotation.set(-0.035, Math.atan2(way.x, way.z), 0.025 * Math.sin(t * 1.3));
      this.trail += delta;
      if (this.trail > 0.85) {
        this.trail = 0;
        ring(this.boat.position.x - way.x * 2.6, this.boat.position.z - way.z * 2.6, 1.6);
      }
      if (this.at > LONG_WAY - 0.5) { this.boat.visible = false; this.wait = 30 + Math.random() * 45; }
    }
    // Rice is cooked before sunrise work and again towards evening.
    const cooking = Math.max(0, 1 - Math.abs(hour - 6.4) / 1.1, 1 - Math.abs(hour - 17.2) / 1.3);
    for (const puff of this.puffs) {
      puff.age += delta / 7;
      if (puff.age > 1) Object.assign(puff, { age: puff.age % 1, side: Math.random() - 0.5 });
      const { age, sprite } = puff;
      sprite.visible = cooking > 0.02;
      sprite.position.set(HOUSE.x1 - 1.2 + age * age * wind * 3.4 + puff.side * age, 4.3 + age * 3.6, HOUSE.z0 + 0.3 + age * wind * 1.6);
      sprite.scale.setScalar(0.35 + age * 2.1);
      sprite.material.opacity = cooking * 0.5 * Math.min(1, age * 6) * (1 - age) * (1 - dark * 0.7);
      sprite.material.rotation = puff.side * 4 + age;
    }
  }
}
