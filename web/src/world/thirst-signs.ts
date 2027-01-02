import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Points, PointsMaterial, type Scene, SRGBColorSpace } from 'three';
import { clock } from '../core/clock';
import type { FarmState } from '../rules/farm-state';
import { groundHeight, PLOTS } from './layout';

/** A drop of water over every plot that still waits for it, shown only while the watering can is in the hand. */
export class ThirstSigns {
  private drops: Points<BufferGeometry, PointsMaterial>;

  constructor(scene: Scene) {
    this.drops = new Points(new BufferGeometry(), new PointsMaterial({ map: drop(), size: 26, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 3;
    this.drops.visible = false;
    scene.add(this.drops);
  }

  refresh(state: FarmState): void {
    const thirsty = PLOTS.filter((_, i) => state.thirsty(i));
    this.drops.geometry.dispose();
    this.drops.geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(thirsty.flatMap((p) => [p.x, groundHeight(p) + 0.5, p.z]), 3));
  }

  update(shown: boolean): void {
    this.drops.visible = shown && this.drops.geometry.attributes.position.count > 0;
    this.drops.position.y = 0.05 * Math.sin(clock.value * 2.4);
  }
}

function drop(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const pen = canvas.getContext('2d')!;
  pen.beginPath();
  pen.moveTo(48, 6);
  pen.bezierCurveTo(56, 26, 78, 42, 78, 60);
  pen.arc(48, 60, 30, 0, Math.PI);
  pen.bezierCurveTo(18, 42, 40, 26, 48, 6);
  const shade = pen.createLinearGradient(24, 20, 70, 90);
  shade.addColorStop(0, '#8fdcff');
  shade.addColorStop(1, '#1d86d6');
  pen.fillStyle = shade;
  pen.strokeStyle = '#ffffff';
  pen.lineWidth = 7;
  pen.lineJoin = 'round';
  pen.fill();
  pen.stroke();
  pen.fillStyle = 'rgb(255 255 255 / .8)';
  pen.beginPath();
  pen.ellipse(38, 58, 6, 11, 0.5, 0, Math.PI * 2);
  pen.fill();
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}
