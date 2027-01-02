import { BufferAttribute, CanvasTexture, Color, type Group, InstancedMesh, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, SRGBColorSpace } from 'three';
import { share } from '../gfx/look';
import { leaves } from '../gfx/materials';
import { bush, grassTuft } from '../gfx/plants';
import { random } from '../gfx/shapes';
import type { FarmState } from '../rules/farm-state';
import { type Builder, place, type Spot, V } from './builder';
import { blank, hex, shade } from './craft';
import { groundHeight, PLOTS, type Point, smoothstep } from './layout';

/** Every plot has this size, with the same strip of grass to the next one. */
const WIDE = 1.62;
const FURROWS = 4;

/** Earth that has had no water: pale, and split into flakes by fine dark cracks. */
function cracked(material: MeshStandardMaterial): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    share(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
      {
        // The distance to the nearest border between cells that each have one loose point.
        vec2 at = vFogPlace.xz * 5.2 + 0.25 * sin(vFogPlace.zx * 11.0);
        vec2 cell = floor(at);
        float first = 9.0, second = 9.0;
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
          vec2 near_ = cell + vec2(i, j);
          vec2 to = near_ + fract(sin(vec2(dot(near_, vec2(127.1, 311.7)), dot(near_, vec2(269.5, 183.3)))) * 43758.5453) - at;
          float d = dot(to, to);
          if (d < first) { second = first; first = d; } else second = min(second, d);
        }
        float crack = 1.0 - smoothstep(0.02, 0.11, sqrt(second) - sqrt(first));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.4, 0.45, 0.15))) * vec3(1.16, 1.0, 0.78), 0.6);
        diffuseColor.rgb *= 1.0 - 0.72 * crack * (1.0 - smoothstep(7.0, 20.0, vFogDepth));
      }`);
  };
  material.customProgramCacheKey = () => 'cracked';
  return material;
}

/** The ground of the plots: turned earth, land that waits for the hoe, and what is still overgrown, with a sign on it. */
export class Land {
  /** Dry earth, watered earth, and open land nobody has dug yet. */
  private crowds: InstancedMesh[];
  private tilled: boolean[] = PLOTS.map(() => false);
  private overgrown: { plots: number[]; things: Object3D[] }[];

  constructor(private b: Builder) {
    const turned = { vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    const earth = (color: Color, roughness?: number) => b.textures.surface('soil', 1.5, { color, ...(roughness && { roughness }), ...turned });
    const furrowed = patch(0.1);
    this.crowds = ([[furrowed, cracked(earth(new Color(2, 1.84, 1.6)))], [furrowed, earth(new Color(0.62, 0.6, 0.55), 0.78)], [patch(0.012), b.textures.surface('soil', 1.5, { color: new Color(2.5, 2.75, 2.7), ...turned })]] as const).map(([shape, material]) => {
      const crowd = new InstancedMesh(shape, material, PLOTS.length);
      crowd.receiveShadow = true;
      crowd.frustumCulled = false;
      b.scene.add(crowd);
      return crowd;
    });
    const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);
    this.overgrown = [
      { plots: [...range(24, 12), 40, 41], things: [...this.weeds([...range(24, 12), 40, 41], 1), this.sign('ĐẤT HOANG', { x: 1.5, z: PLOTS[24].z + 1.15 })] },
      ...[0, 1, 2].map((bed) => { const plots = range(36 + bed * 2, 2); return { plots, things: [...(bed < 2 ? this.weeds(plots, 0.7) : []), this.sign('ĐẤT XẤU', { x: PLOTS[plots[0]].x - 0.85, z: PLOTS[plots[0]].z + 1.1 })] }; }),
      { plots: range(42, 12), things: [...this.weeds(range(42, 12), 0), this.sign('CHO THUÊ', { x: 1.5, z: PLOTS[42].z - 1.35 }, Math.PI)] },
    ];
  }

  refresh(state: FarmState): void {
    const open = PLOTS.map((_, i) => state.shut(i) === null);
    this.tilled = state.plots.map((plot) => plot.tilled);
    // A ripe crop needs no more water, so its earth does not ask for any.
    const dry = (i: number) => !state.plots[i].watered && !state.isRipe(i);
    const shown = [(i: number) => this.tilled[i] && dry(i), (i: number) => this.tilled[i] && !dry(i), (i: number) => !this.tilled[i] && open[i]];
    this.crowds.forEach((crowd, k) => {
      const plots = PLOTS.filter((_, i) => shown[k](i));
      plots.forEach((p, i) => crowd.setMatrixAt(i, place(p.x, groundHeight(p) + 0.01, p.z)));
      crowd.count = plots.length;
      crowd.visible = plots.length > 0;
      crowd.instanceMatrix.needsUpdate = true;
    });
    for (const { plots, things } of this.overgrown) for (const thing of things) thing.visible = !open[plots[0]] && (state.cleared || plots[0] !== 40);
  }

  /** How high the turned earth is under somebody's feet. */
  heap(p: Point): number {
    return PLOTS.reduce((high, q, i) => (this.tilled[i] ? Math.max(high, 0.075 * smoothstep(0.85, 0.55, Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z)))) : high), 0);
  }

  /** Tall grass, and with `bushes` as many shrubs on each plot. */
  private weeds(plots: number[], bushes: number): Object3D[] {
    const { b } = this;
    const r = random(83 + plots[0]);
    const over = (count: number, size: [number, number]): Spot[] => plots.flatMap((i) => Array.from({ length: count }, () => ({ x: PLOTS[i].x + r(-0.8, 0.8), z: PLOTS[i].z + r(-0.8, 0.8), scale: r(...size) })));
    const shrub = bush(9);
    return [
      ...b.scatter(grassTuft(7, 0.75), leaves(0.09, 0.75, { roughness: 0.8 }), over(b.light ? 7 : 16, bushes ? [0.7, 1.3] : [0.45, 0.85]), false, 0.25),
      ...(bushes ? b.scatter(shrub.leaves, leaves(0.05, 4, { map: b.textures.load('plants/twigs', true), alphaTest: 0.5, color: '#c9cf9a' }), over(1, [0.3 * bushes, 0.55 * bushes])) : []),
    ];
  }

  /** A board on two stakes, painted by hand. It faces the way people come from. */
  private sign(text: string, at: Point, turn = 0): Group {
    const parts = blank();
    for (const s of [-1, 1]) parts.timber.block(V(0.05, 0.85, 0.04), place(s * 0.3, 0.4, -0.02), shade(hex('#8a6440'), 0.8));
    parts.timber.block(V(0.86, 0.3, 0.025), place(0, 0.72, 0), hex('#8a6440'));
    const board = this.b.craft.stand(parts);
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [256, 88];
    const picture = new CanvasTexture(canvas);
    picture.colorSpace = SRGBColorSpace;
    void document.fonts.load('700 44px "Be Vietnam Pro"', text).catch(() => undefined).then(() => {
      const pen = canvas.getContext('2d')!;
      pen.font = '700 44px "Be Vietnam Pro", sans-serif';
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillStyle = '#eadfc4';
      // Painted by hand: no two letters stand quite alike, and the brush ran dry here and there.
      const letters = [...text];
      const widths = letters.map((letter) => pen.measureText(letter).width);
      const tight = Math.min(1, 226 / widths.reduce((sum, w) => sum + w, 0));
      let x = 128 - (widths.reduce((sum, w) => sum + w, 0) * tight) / 2;
      letters.forEach((letter, i) => {
        pen.setTransform(tight, 0.05 * Math.sin(i * 2.7), 0.06 * Math.sin(i * 1.9), 1 + 0.07 * Math.sin(i * 3.3), x + (widths[i] * tight) / 2, 47 + 2.5 * Math.sin(i * 4.1));
        pen.fillText(letter, 0, 0);
        x += widths[i] * tight;
      });
      pen.resetTransform();
      pen.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 150; i++) { pen.globalAlpha = 0.25 + 0.5 * ((i * 0.37) % 1); pen.fillRect((i * 97.3) % 256, (i * 41.7) % 88, 3 + (i % 5) * 3, 1); }
      picture.needsUpdate = true;
    });
    const words = new Mesh(new PlaneGeometry(0.82, 0.28), new MeshStandardMaterial({ map: picture, emissive: '#ffffff', emissiveMap: picture, emissiveIntensity: 0.12, transparent: true, roughness: 0.9 }));
    words.position.set(0, 0.72, 0.016);
    board.add(words);
    board.position.set(at.x, groundHeight(at), at.z);
    board.rotation.y = turn;
    this.b.scene.add(board);
    return board;
  }
}

/** A square of bare earth with straight sides and soft corners; `high` is the height of its furrows, which run from front to back. */
function patch(high: number): PlaneGeometry {
  const shape = new PlaneGeometry(WIDE, WIDE, FURROWS * 8, 20).rotateX(-Math.PI / 2);
  const r = random(9);
  const at = shape.attributes.position;
  const uv = shape.attributes.uv;
  const color = new Float32Array(at.count * 4);
  for (let i = 0; i < at.count; i++) {
    const [x, z] = [at.getX(i), at.getZ(i)];
    const out = ((Math.abs(x) * 2 / WIDE) ** 10 + (Math.abs(z) * 2 / WIDE) ** 10) ** 0.1;
    const ridge = -Math.cos((x / WIDE + 0.5) * Math.PI * 2 * FURROWS);
    at.setY(i, smoothstep(1, 0.82, out) * high * (1 + 0.5 * ridge + r(-0.07, 0.07)) + 0.006);
    // Little light reaches the bottom of a furrow.
    color.fill(high > 0.05 ? 0.84 + 0.22 * ridge : 1, i * 4, i * 4 + 3);
    // Crumbs thin out into the grass.
    color[i * 4 + 3] = smoothstep(1, 0.9, out);
    uv.setXY(i, x, z);
  }
  shape.computeVertexNormals();
  shape.setAttribute('color', new BufferAttribute(color, 4));
  return shape;
}
