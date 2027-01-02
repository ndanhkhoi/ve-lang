import { AdditiveBlending, CanvasTexture, Color, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, type Scene, Sprite, SpriteMaterial, Vector3 } from 'three';
import { clock } from '../core/clock';
import { touch } from '../gfx/touch';

const BEES = 9;
/** Beyond this nobody could make out a bee. */
const SEEN = 26;

/** What gives a find in the forest away: bees round a comb, and a glint on whatever can be taken. */
export class Signs {
  private bees: InstancedMesh;
  private glints: Sprite[];

  constructor(scene: Scene, private places: Vector3[]) {
    this.bees = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshStandardMaterial({ color: new Color('#3a2408'), roughness: 0.6 }), places.length * BEES);
    this.bees.instanceMatrix.setUsage(DynamicDrawUsage);
    this.bees.frustumCulled = false;
    scene.add(this.bees);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const pen = canvas.getContext('2d')!;
    for (const [w, h] of [[30, 2.2], [2.2, 30], [9, 9]]) {
      const light = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
      light.addColorStop(0, 'rgb(255 244 205 / .95)');
      light.addColorStop(1, 'rgb(255 225 140 / 0)');
      pen.setTransform(w, 0, 0, h, 32, 32);
      pen.fillStyle = light;
      pen.fillRect(-1, -1, 2, 2);
    }
    const star = new CanvasTexture(canvas);
    this.glints = places.map((place) => {
      const glint = new Sprite(new SpriteMaterial({ map: star, blending: AdditiveBlending, depthWrite: false, transparent: true }));
      glint.position.copy(place).y += 0.3;
      glint.visible = false;
      scene.add(glint);
      return glint;
    });
  }

  /** `finds` says what is at each place now. */
  update(finds: ('mat_ong' | 'guong_sen' | null)[]): void {
    const t = clock.value;
    const { x, y: z } = touch.boat.value;
    let n = 0;
    this.places.forEach((place, i) => {
      const near = Math.hypot(place.x - x, place.z - z) < SEEN;
      const glint = this.glints[i];
      glint.visible = near && finds[i] !== null;
      // A slow wink, each at its own time.
      glint.scale.setScalar(0.15 + 0.6 * Math.max(0, Math.sin(t * 1.7 + i * 2.1)) ** 3);
      if (!near || finds[i] !== 'mat_ong') return;
      for (let k = 0; k < BEES; k++) {
        const a = t * (1.6 + 0.3 * (k % 4)) * (k % 2 ? 1 : -1) + k * 2.4;
        const out = 0.32 + 0.2 * Math.sin(t * 0.9 + k * 1.9);
        AT.set(place.x + Math.cos(a) * out, place.y + 0.3 * Math.sin(t * 1.3 + k * 2.7), place.z + Math.sin(a) * out);
        this.bees.setMatrixAt(n++, WORLD.compose(AT, STILL, SIZE));
      }
    });
    this.bees.count = n;
    this.bees.visible = n > 0;
    this.bees.instanceMatrix.needsUpdate = true;
  }
}
const AT = new Vector3();
const STILL = new Quaternion();
const SIZE = new Vector3(0.016, 0.012, 0.016);
const WORLD = new Matrix4();
