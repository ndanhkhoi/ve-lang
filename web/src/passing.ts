import { CanvasTexture, Color, DoubleSide, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, type Scene, Sprite, SpriteMaterial, Vector3, type BufferGeometry, type Material } from 'three';
import { clock } from './clock';
import { HOUSE, WATER_LEVEL } from './layout';
import { random, Shape } from './shapes';
import { ring } from './touch';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const hex = (color: string) => new Color(color);
const ROUTE = { z: -20.2, x: 46 };

/** Life that passes by: a boat on the big canal now and then, and smoke from the kitchen at mealtimes. */
export class Passing {
  private boat = new Group();
  private at = 1;
  private wait = 12;
  private way = 1;
  private puffs: { sprite: Sprite; age: number; side: number }[] = [];
  private trail = 0;

  constructor(scene: Scene, hull: BufferGeometry, wood: Material) {
    const body = new Mesh(hull, wood);
    body.scale.set(1.25, 1.2, 1.35);
    const rider = new Shape();
    // Somebody steering at the stern: sitting, in a brown shirt and a nón lá.
    rider.tube([V(0, 0.3, -2.3), V(0, 0.62, -2.28), V(0, 0.92, -2.2)], (t) => 0.17 - 0.06 * t, () => hex('#6f4a35'), 10);
    for (const x of [-0.1, 0.1]) rider.tube([V(x, 0.38, -2.25), V(x * 1.5, 0.5, -1.9), V(x * 1.4, 0.1, -1.7)], () => 0.07, () => hex('#1d1b1d'), 7);
    rider.tube([V(0.15, 0.85, -2.2), V(0.27, 0.62, -2.35), V(0.16, 0.6, -2.65)], () => 0.045, () => hex('#6f4a35'), 7);
    rider.tube([V(-0.15, 0.85, -2.2), V(-0.24, 0.6, -2.05), V(-0.16, 0.52, -1.9)], () => 0.045, () => hex('#6f4a35'), 7);
    rider.fruit(V(0, 1.06, -2.17), V(0.09, 0.115, 0.1), () => hex('#8a5b3e'), undefined, 12, 9);
    rider.tube([V(0, 1.08, -2.17), V(0, 1.27, -2.17)], (t) => 0.25 * (1 - t) + 0.003, () => hex('#d9c48c'), 18);
    rider.tube([V(0.12, 0.62, -2.7), V(0.05, 0.3, -3.6), V(0, -0.25, -4.5)], () => 0.022, () => hex('#4a4a48'), 6);
    rider.block(V(0.24, 0.24, 0.3), new Matrix4().setPosition(0.06, 0.62, -2.85), hex('#8f2f22'));
    const r = random(91);
    for (let i = 0; i < 34; i++) rider.fruit(V(r(-0.45, 0.45), r(0.18, 0.5), r(-1.1, 1.9)), V(0.14, 0.13, 0.14), () => hex(i % 3 ? '#4d7a35' : '#a9b04a').multiplyScalar(r(0.8, 1.1)), undefined, 10, 7);
    const load = new Mesh(rider.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: DoubleSide }));
    this.boat.add(body, load);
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
      this.boat.position.set(this.at, WATER_LEVEL - 0.13 + 0.02 * Math.sin(t * 1.7), ROUTE.z + 0.35 * Math.sin(this.at * 0.12));
      this.boat.rotation.set(-0.035, (this.way * Math.PI) / 2, 0.025 * Math.sin(t * 1.3));
      this.trail += delta;
      if (this.trail > 0.85) {
        this.trail = 0;
        ring(this.at - this.way * 2.6, this.boat.position.z, 1.6);
      }
      if (Math.abs(this.at) > ROUTE.x + 1) { this.boat.visible = false; this.wait = 55 + Math.random() * 70; }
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
