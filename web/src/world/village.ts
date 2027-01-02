import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, DoubleSide, InstancedMesh, type Material, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight, type Scene, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3,
} from 'three';
import { ALTARS, FENCES, groundHeight, HOUSE, LANE, laneTop, LOG_BRIDGE, logHeight, NEIGHBOURS, POLES, PORCH, PORCH_FLOOR } from './layout';
import { share } from '../gfx/look';
import { neighbourPanes } from './neighbour-houses';
import type { Textures } from '../gfx/materials';
import { random, Shape } from '../gfx/shapes';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const at = (x: number, y: number, z: number, turn = 0) => new Matrix4().makeRotationY(turn).setPosition(x, y, z);
const hex = (color: string) => new Color(color);

/** The neighbours: their houses, the lane, and the things that stand around a hamlet in the delta. */
export class Village {
  private lamps: PointLight[] = [];
  private panes = new MeshStandardMaterial({ color: '#241a10', emissive: '#ffb45a', emissiveIntensity: 0, roughness: 0.4 });
  private curtains = new MeshStandardMaterial({ color: '#120d08', emissive: '#ffffff', emissiveIntensity: 0, emissiveMap: curtained(), roughness: 0.6 });
  private plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: DoubleSide });
  private wood: MeshStandardMaterial;

  /** `home` are the finished surfaces of our own house; the family across the river arm built the same way. */
  constructor(private scene: Scene, private textures: Textures, home: Mesh[], private small: boolean) {
    this.wood = textures.surface('planks', 1.6, { vertexColors: true });
    // Lamplight behind the bars is strongest low down, where the lamp stands, and fades towards the frame.
    this.panes.onBeforeCompile = (shader) => {
      share(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        // A room, not a sheet of light: the lamp on its shelf, the wall behind it, and what stands in front.
        vec2 pane = vec2(mod(vFogPlace.x - ${((HOUSE.x0 + HOUSE.x1) / 2).toFixed(2)}, 4.0) - 2.0, vFogPlace.y - ${(PORCH_FLOOR + 1.385).toFixed(2)});
        float lamp = exp(-dot(pane - vec2(0.16, 0.06), pane - vec2(0.16, 0.06)) * 7.0);
        float things = smoothstep(0.015, 0.0, pane.y + 0.24) + smoothstep(0.015, 0.0, length((pane - vec2(-0.24, -0.13)) * vec2(1.25, 1.0)) - 0.12) + smoothstep(0.01, 0.0, max(abs(pane.x + 0.24) - 0.035, abs(pane.y - 0.02) - 0.07));
        float cloth = smoothstep(0.3, 0.42, abs(pane.x)) * (0.6 + 0.4 * sin(pane.x * 70.0));
        totalEmissiveRadiance *= (0.2 + 1.35 * lamp) * (1.0 - 0.8 * min(things, 1.0)) * (1.0 - 0.45 * cloth);`);
    };
    this.buildLane();
    this.buildLogBridge();
    this.buildThatch(home);
    this.buildTin();
    this.buildPoles();
    this.buildFences();
    this.buildWindows();
    this.hangCurtains();
    this.lightAltars();
  }

  /** Lamps and windows come on as it gets dark. */
  light(dark: number): void {
    const on = Math.min(1, Math.max(0, (dark - 0.15) * 2));
    this.panes.emissiveIntensity = on * 1.6;
    this.curtains.emissiveIntensity = on * 1.15;
    this.evening.visible = on > 0;
    for (const light of this.altarLights) { light.visible = on > 0; light.material.opacity = on; }
    for (const lamp of this.lamps) lamp.intensity = on * 24;
  }

  private add(geometry: BufferGeometry, material: Material, cast = true): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  private buildLane(): void {
    // Poured in slabs, each settled a little differently into the soft ground.
    const shape = new Shape();
    const r = random(21);
    const middle = (LANE.z0 + LANE.z1) / 2;
    for (let x = LANE.x0; x < LANE.x1 + 20; x += 2.02) {
      const tone = 0.82 + r(0, 0.16);
      const slab = at(x + 1, laneTop(x + 1) - 0.045 + r(-0.002, 0.002), middle + r(-0.02, 0.02), r(-0.006, 0.006)).multiply(new Matrix4().makeRotationZ(r(-0.002, 0.002)));
      // Only the top: the earth hides the rest, and sides would show as black bars.
      const wide = (LANE.z1 - LANE.z0) / 2;
      const corners = [[-1.004, wide], [1.004, wide], [1.004, -wide], [-1.004, -wide]].map(([a, b]) => V(a, 0.045, b).applyMatrix4(slab));
      shape.quad(corners, corners.map((p) => [p.x, p.z] as [number, number]), new Color(tone, tone, tone * 0.97));
    }
    this.add(shape.build(), concrete(this.textures), false);
  }

  private buildLogBridge(): void {
    const shape = new Shape();
    const { x0, x1, z } = LOG_BRIDGE;
    const bark = hex('#8d7452');
    const points = Array.from({ length: 15 }, (_, i) => x0 + ((x1 - x0) * i) / 14);
    shape.tube(points.map((x) => V(x, logHeight(x) - 0.1, z)), () => 0.1, () => bark, 9, 8);
    shape.tube(points.map((x, i) => V(x, logHeight(x) + 0.92 + 0.02 * Math.sin(i * 2), z + 0.34)), () => 0.032, () => hex('#a58d63'), 6, 8);
    // Crossed bamboo legs driven into the mud.
    for (const x of [x0 + 1.4, x0 + 3.7, x1 - 3.7, x1 - 1.4]) {
      const y = logHeight(x);
      shape.tube([V(x - 0.08, -1.5, z - 0.55), V(x, y - 0.16, z - 0.02), V(x + 0.05, y + 1.02, z + 0.4)], () => 0.042, () => hex('#9a845a'), 7, 3);
      shape.tube([V(x + 0.1, -1.5, z + 0.6), V(x, y - 0.12, z - 0.04), V(x - 0.02, y + 0.16, z - 0.22)], () => 0.042, () => hex('#87724c'), 7, 3);
    }
    this.add(shape.build(), this.wood);
  }

  /** Tí's house is ours turned half round, so its porch faces the lane. */
  private buildThatch(home: Mesh[]): void {
    const { x, z } = NEIGHBOURS.thatch;
    const turn = at(x, 0, z, Math.PI).multiply(new Matrix4().makeTranslation(-(HOUSE.x0 + HOUSE.x1) / 2, 0, -(HOUSE.z0 + PORCH.z1) / 2));
    for (const part of home) {
      const copy = this.add(part.geometry, part.material as Material);
      part.updateMatrix();
      copy.applyMatrix4(turn.clone().multiply(part.matrix));
    }
    this.lamp(x, 2.2, z - 3.1);
    this.lamp((HOUSE.x0 + HOUSE.x1) / 2, 2.2, PORCH.z1 + 0.5);
  }

  /** Every lamp costs every surface a little, so a phone only gets the one on our own porch. */
  private lamp(x: number, y: number, z: number): void {
    if (this.small && Math.abs(x) > 10) return;
    const lamp = new PointLight('#ffb765', 0, 17, 1.1);
    lamp.position.set(x, y, z);
    this.scene.add(lamp);
    this.lamps.push(lamp);
  }

  /** A lamp on the porch of the house by the lane. */
  private buildTin(): void { this.lamp(NEIGHBOURS.tin.x, 2.3, NEIGHBOURS.tin.z - 3.7); }

  /** Lit panes for the two thatched houses, just inside their window bars. */
  private buildWindows(): void {
    const high = PORCH_FLOOR + 1.385;
    const middle = (HOUSE.x0 + HOUSE.x1) / 2;
    const { x, z } = NEIGHBOURS.thatch;
    for (const dx of [-2, 2]) {
      this.add(new Shape().block(V(1.08, 1.04, 0.02), at(middle + dx, high, HOUSE.z1 - 0.06)).build(), this.panes, false);
      this.add(new Shape().block(V(1.08, 1.04, 0.02), at(x + dx, high, z - (HOUSE.z1 - (HOUSE.z0 + PORCH.z1) / 2) + 0.06)).build(), this.panes, false);
    }
  }

  /** The neighbours' windows light up behind their curtains. */
  private evening = new InstancedMesh(new PlaneGeometry(1, 1), this.curtains, 8);
  private hangCurtains(): void {
    const panes = neighbourPanes();
    this.evening.count = panes.length;
    panes.forEach((pane, i) => this.evening.setMatrixAt(i, pane));
    this.evening.frustumCulled = false;
    this.evening.visible = false;
    this.scene.add(this.evening);
  }

  /** A small red electric lamp burns all night on every altar to heaven. */
  private altarLights: Sprite[] = [];
  private lightAltars(): void {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const pen = canvas.getContext('2d')!;
    const glow = pen.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, '#ffd9b0');
    glow.addColorStop(0.16, '#ff4a2a');
    glow.addColorStop(0.4, 'rgb(190 30 16 / .35)');
    glow.addColorStop(1, 'rgb(150 20 10 / 0)');
    pen.fillStyle = glow;
    pen.fillRect(0, 0, 32, 32);
    const material = new SpriteMaterial({ map: new CanvasTexture(canvas), blending: AdditiveBlending, depthWrite: false, transparent: true });
    for (const p of ALTARS) {
      const light = new Sprite(material);
      light.position.set(p.x, groundHeight(p) + 1.34, p.z + 0.12);
      light.scale.setScalar(0.5);
      light.visible = false;
      this.scene.add(light);
      this.altarLights.push(light);
    }
  }

  private buildPoles(): void {
    const shape = new Shape();
    const wire = new Shape();
    const grey = hex('#8f8a78');
    const heads = POLES.map((p) => {
      const y = groundHeight(p);
      // Cột bê tông ly tâm: a round post that tapers, darker where the rain splashes it, with two hoops.
      shape.tube([0, 0.25, 0.7, 2, 4.5, 6.8].map((h) => V(p.x, y - 0.2 + h, p.z)), (t) => 0.15 - 0.06 * t, (t) => grey.clone().lerp(hex('#5f6b3f'), 0.6 * Math.max(0, 1 - t * 9)).multiplyScalar(0.62 + 0.3 * Math.min(1, t * 5) + 0.1 * Math.sin(t * 41 + p.x)), 14);
      // Its number, and the sign that keeps children from climbing it.
      for (const s of [-1, 1]) shape.block(V(0.13, 0.17, 0.012), at(p.x, y + 1.72, p.z + s * 0.137), hex('#d9b02e')).block(V(0.05, 0.1, 0.014), at(p.x, y + 1.72, p.z + s * 0.139), hex('#9c2a20'));
      shape.tube([V(p.x, y + 2.3, p.z), V(p.x, y + 2.35, p.z)], () => 0.142, () => hex('#5d5f5e'), 12);
      for (const h of [5.5, 6.25]) shape.tube([V(p.x, y + h, p.z), V(p.x, y + h + 0.05, p.z)], () => 0.112, () => hex('#4d4f50'), 12);
      shape.block(V(0.08, 0.1, 1.1), at(p.x, y + 6.4, p.z), hex('#6d6a63'));
      return V(p.x, y + 6.5, p.z);
    });
    for (let i = -1; i < heads.length; i++) {
      const from = heads[i] ?? heads[0].clone().setX(heads[0].x - 14);
      const to = heads[i + 1] ?? heads[heads.length - 1].clone().setX(heads[heads.length - 1].x + 14);
      for (const dz of [-0.45, 0.45]) {
        wire.tube(Array.from({ length: 9 }, (_, k) => from.clone().lerp(to, k / 8).add(V(0, -0.55 * Math.sin((Math.PI * k) / 8), dz))), () => 0.011, () => hex('#1b1b1b'), 4);
      }
    }
    this.add(shape.build(), this.plain);
    this.add(wire.build(), this.plain, false);
  }

  private buildFences(): void {
    const shape = new Shape();
    const r = random(44);
    const cane = () => hex('#a8945f').lerp(hex('#8a8262'), r()).multiplyScalar(r(0.75, 1.05));
    for (const [a, b] of FENCES) {
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const along = (d: number) => ({ x: a.x + ((b.x - a.x) * d) / length, z: a.z + ((b.z - a.z) * d) / length });
      for (let d = 0; d <= length; d += 1.9) {
        const p = along(d);
        const y = groundHeight(p);
        shape.tube([V(p.x, y - 0.3, p.z), V(p.x + r(-0.04, 0.04), y + 1.25, p.z + r(-0.04, 0.04))], () => 0.038, cane, 6);
      }
      for (const high of [0.42, 0.98]) {
        const points = Array.from({ length: Math.ceil(length / 1.9) + 1 }, (_, i) => along(Math.min(i * 1.9, length)));
        shape.tube(points.map((p) => V(p.x, groundHeight(p) + high + r(-0.03, 0.03), p.z)), () => 0.024, cane, 5);
      }
      for (let d = 0.2; d < length; d += 0.27) {
        const p = along(d);
        const y = groundHeight(p);
        shape.tube([V(p.x, y - 0.05, p.z), V(p.x + r(-0.05, 0.05), y + r(0.95, 1.22), p.z + r(-0.05, 0.05))], () => 0.013, cane, 4);
      }
    }
    this.add(shape.build(), this.plain);
  }

}

/** A lit room behind half drawn curtains, with the shadow of a kettle on the sill. */
function curtained(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext('2d')!;
  const glow = pen.createRadialGradient(34, 26, 2, 34, 26, 44);
  glow.addColorStop(0, '#ffdf9c');
  glow.addColorStop(0.45, '#e59a45');
  glow.addColorStop(1, '#6e3a16');
  pen.fillStyle = glow;
  pen.fillRect(0, 0, 64, 64);
  for (const [from, to] of [[0, 17], [47, 64]]) for (let x = from; x < to; x++) { pen.fillStyle = `rgb(120 42 30 / ${0.5 + 0.22 * Math.sin(x * 1.5)})`; pen.fillRect(x, 0, 1, 64); }
  pen.fillStyle = 'rgb(38 18 8 / .85)';
  pen.fillRect(0, 54, 64, 10);
  pen.beginPath(); pen.ellipse(31, 48, 7, 6, 0, 0, 7); pen.fill();
  pen.fillRect(29, 38, 4, 5);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Old poured concrete: the relief of the yard scan, stained by rain and moss, without its colour. */
function concrete(textures: Textures): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, color: '#a09888', roughness: 0.95, normalMap: textures.load('yard_normal'), normalScale: new Vector2(0.45, 0.45), map: textures.load('yard_color', true) });
  material.onBeforeCompile = (shader) => {
    share(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
      float grain = dot(texture2D(map, vMapUv * 0.9).rgb, vec3(0.5, 0.4, 0.1));
      float stain = dot(texture2D(map, vMapUv * 0.13).rgb, vec3(0.5, 0.4, 0.1));
      diffuseColor.rgb *= (0.72 + 0.75 * grain) * mix(vec3(1.0), vec3(0.72, 0.78, 0.62), smoothstep(0.28, 0.5, stain));
      // Years of bicycles and rain: the edges have crumbled, soil and moss creep in from both sides.
      float rim = ${((LANE.z1 - LANE.z0) / 2).toFixed(2)} - abs(vFogPlace.z - ${((LANE.z0 + LANE.z1) / 2).toFixed(2)});
      float gnaw = 0.5 * sin(vFogPlace.x * 2.3 + 1.7 * sin(vFogPlace.x * 0.9)) + 0.5 * sin(vFogPlace.x * 7.1 + vFogPlace.z) + 1.4 * grain;
      if (rim < max(0.012, 0.055 * gnaw)) discard;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.075) * (0.6 + 1.2 * grain), (1.0 - smoothstep(0.02, 0.34, rim + 0.09 * gnaw - 0.05)) * 0.8);
      // Roots and bicycles have cracked some of the slabs.
      float slab = fract(sin(floor(vFogPlace.x / 2.02) * 41.7) * 913.1);
      float run = vFogPlace.x * 0.49 + (slab - 0.5) * 0.9 * vFogPlace.z + 0.09 * abs(fract(vFogPlace.z * 1.3 + slab) - 0.5) + 0.05 * abs(fract(vFogPlace.z * 3.7 + slab * 5.0) - 0.5) + 0.05 * grain;
      diffuseColor.rgb *= 1.0 - 0.5 * step(0.5, slab) * smoothstep(0.006, 0.001, abs(fract(run) - 0.5));
      // Rain turns it dark and lets puddles stand where it has sunk.
      float pool = wet * smoothstep(0.34, 0.22, stain);
      diffuseColor.rgb *= 1.0 - 0.42 * wet - 0.12 * pool;
      // Between two slabs runs a gap of its own width, filled with earth and moss.
      float seam = abs(fract(vFogPlace.x / 2.02 - ${(LANE.x0 / 2.02 % 1).toFixed(4)}) - 0.5);
      float gapped = smoothstep(0.5 - 0.016 - 0.012 * grain, 0.5 - 0.006, seam + 0.004 * sin(vFogPlace.z * 17.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.1, 0.045) * (0.6 + 1.2 * grain), 0.85 * gapped);
      // Wet leaves and old repairs have left it unevenly grey.
      diffuseColor.rgb *= 0.9 + 0.55 * (dot(texture2D(map, vMapUv * 0.37 + 0.31).rgb, vec3(0.5, 0.4, 0.1)) - 0.12);
      // A dull track down the middle where everybody walks.
      diffuseColor.rgb *= 0.9 + 0.14 * smoothstep(0.1, 0.5, abs(rim - 0.45));`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, mix(0.5, 0.08, pool), wet);`);
  };
  return material;
}
