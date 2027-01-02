import { CanvasTexture, Group, MathUtils, type Scene, Sprite, SpriteMaterial } from 'three';
import { clock } from '../core/clock';
import { HOUSE, water } from './layout';
import { ring } from '../gfx/touch';

const ROUTE = { z: -20.2, x: 46 };

/** Life that passes by: a boat on the big canal now and then, and smoke from the kitchen at mealtimes. */
export class Passing {
  private boat = new Group();
  private at = 1;
  private wait = 12;
  private way = 1;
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
  get engine(): number { return this.boat.visible ? 1 - MathUtils.smoothstep(Math.abs(this.boat.position.x), 6, ROUTE.x) * 0.9 : 0; }

  update(delta: number, hour: number, dark: number, wind: number): void {
    const t = clock.value;
    if (!this.boat.visible) {
      // Nobody is out on the water late at night.
      if ((this.wait -= delta) < 0 && dark < 0.6) {
        this.boat.visible = true;
        this.way = -this.way;
        this.at = -this.way * ROUTE.x;
      }
    } else {
      this.at += this.way * delta * 2.7;
      this.boat.position.set(this.at, water.level - 0.36 + 0.02 * Math.sin(t * 1.7), ROUTE.z + 0.35 * Math.sin(this.at * 0.12));
      this.boat.rotation.set(-0.035, (this.way * Math.PI) / 2, 0.025 * Math.sin(t * 1.3));
      this.trail += delta;
      if (this.trail > 0.85) {
        this.trail = 0;
        ring(this.at - this.way * 2.6, this.boat.position.z, 1.6);
      }
      if (Math.abs(this.at) > ROUTE.x + 1) { this.boat.visible = false; this.wait = 30 + Math.random() * 45; }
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
