import { type BufferGeometry, CanvasTexture, Color, InstancedMesh, Matrix4, MeshBasicMaterial, type PerspectiveCamera, type Scene, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';
import { clock } from '../core/clock';
import { type FarmState, PEST_NIGHTS } from '../rules/farm-state';
import type { PestId } from '../rules/goods';
import { Shape } from '../gfx/shapes';
import { place, V } from './builder';
import { groundHeight, PLOTS } from './layout';

/** From so many nights on there is no time to lose. */
const URGENT = PEST_NIGHTS - 2;
const SIZE = 128;

/** What shows from afar that something is eating the crop: a red frame round the plot and a badge with the culprit above it. */
export class PestSigns {
  private badges: { sprite: Sprite; urgent: boolean }[] = [];
  private frames: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  private looks = new Map<string, SpriteMaterial>();

  constructor(private scene: Scene) {
    const edge = new Shape();
    for (let i = 0; i < 4; i++) edge.block(V(1.71, 0.012, 0.05), new Matrix4().makeTranslation(0, 0, 0.83).premultiply(new Matrix4().makeRotationY((i * Math.PI) / 2)), new Color('#ffffff'));
    this.frames = new InstancedMesh(edge.build(), new MeshBasicMaterial({ color: '#e0301e', transparent: true, depthWrite: false }), PLOTS.length);
    this.frames.frustumCulled = false;
    this.frames.visible = false;
    scene.add(this.frames);
  }

  refresh({ plots }: FarmState): void {
    for (const { sprite } of this.badges) sprite.removeFromParent();
    this.badges = plots.flatMap(({ pest, pestNights }, i) => {
      if (!pest) return [];
      const p = PLOTS[i];
      const urgent = pestNights >= URGENT;
      const sprite = new Sprite(this.look(pest, urgent));
      sprite.position.set(p.x, groundHeight(p) + 1.45, p.z);
      sprite.renderOrder = 3;
      this.scene.add(sprite);
      return [{ sprite, urgent }];
    });
    const sick = plots.flatMap((plot, i) => (plot.pest ? [PLOTS[i]] : []));
    sick.forEach((p, k) => this.frames.setMatrixAt(k, place(p.x, groundHeight(p) + 0.1, p.z)));
    this.frames.count = sick.length;
    this.frames.visible = sick.length > 0;
    this.frames.instanceMatrix.needsUpdate = true;
  }

  /** The badges beat softly, faster when time is short, and keep their size on the screen when far away. */
  update(camera: PerspectiveCamera): void {
    if (!this.badges.length) return;
    const t = clock.value;
    this.frames.material.opacity = 0.62 + 0.28 * Math.sin(t * 3.2);
    for (const { sprite, urgent } of this.badges) {
      const beat = urgent ? 1 + 0.13 * Math.max(0, Math.sin(t * 7)) : 1 + 0.05 * Math.sin(t * 2.6);
      sprite.scale.setScalar(Math.min(1.5, Math.max(0.46, camera.position.distanceTo(sprite.position) * 0.066)) * beat);
    }
  }

  /** One picture for each pest, and a red one for when it has nearly eaten everything. */
  private look(pest: PestId, urgent: boolean): SpriteMaterial {
    const key = `${pest} ${urgent}`;
    let look = this.looks.get(key);
    if (look) return look;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const pen = canvas.getContext('2d')!;
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    const picture = new Image();
    picture.onload = () => {
      // A drop that points down at the plot.
      pen.fillStyle = urgent ? '#d5281a' : '#fff4da';
      pen.strokeStyle = urgent ? '#fff4da' : '#d5281a';
      pen.lineWidth = 8;
      pen.beginPath();
      pen.arc(SIZE / 2, 55, 47, Math.PI * 0.68, Math.PI * 0.32);
      pen.lineTo(SIZE / 2, 122);
      pen.closePath();
      pen.fill();
      pen.stroke();
      // On red the culprit needs something light behind it.
      pen.fillStyle = '#fff4da';
      pen.beginPath();
      pen.arc(SIZE / 2, 55, 35, 0, Math.PI * 2);
      pen.fill();
      pen.drawImage(picture, 30, 21, 68, 68);
      map.needsUpdate = true;
    };
    picture.src = `items/${pest}.webp`;
    look = new SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false });
    this.looks.set(key, look);
    return look;
  }
}
