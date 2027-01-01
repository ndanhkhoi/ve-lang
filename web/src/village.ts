import {
  BufferGeometry, Color, DoubleSide, InstancedMesh, LatheGeometry, type Material, Matrix4, Mesh, MeshStandardMaterial, PointLight, type Scene, Vector2, Vector3,
} from 'three';
import { ALTAR, COOP, FENCES, groundHeight, HAYSTACK, HOUSE, LANE, LOG_BRIDGE, logHeight, NEIGHBOURS, type Point, POLES, PORCH, PORCH_FLOOR } from './layout';
import { share } from './look';
import type { Textures } from './materials';
import { random, Shape } from './shapes';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const at = (x: number, y: number, z: number, turn = 0) => new Matrix4().makeRotationY(turn).setPosition(x, y, z);
const hex = (color: string) => new Color(color);

/** The neighbours: their houses, the lane, and the things that stand around a hamlet in the delta. */
export class Village {
  private lamps: PointLight[] = [];
  private panes = new MeshStandardMaterial({ color: '#241a10', emissive: '#ffb45a', emissiveIntensity: 0, roughness: 0.4 });
  private plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: DoubleSide });
  private wood: MeshStandardMaterial;

  /** `home` are the finished surfaces of our own house; the family across the river arm built the same way. */
  constructor(private scene: Scene, private textures: Textures, home: Mesh[], private small: boolean) {
    this.wood = textures.surface('planks', 1.6, { vertexColors: true });
    this.buildLane();
    this.buildLogBridge();
    this.buildThatch(home);
    this.buildTin();
    this.buildPoles();
    this.buildAltar();
    this.buildHaystack();
    this.buildCoop();
    this.buildFences();
    this.buildWindows();
  }

  /** Lamps and windows come on as it gets dark. */
  light(dark: number): void {
    const on = Math.min(1, Math.max(0, (dark - 0.15) * 2));
    this.panes.emissiveIntensity = on * 1.6;
    for (const lamp of this.lamps) lamp.intensity = on * 9;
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
    for (let x = -44; x < 44; x += 2.02) {
      const tone = 0.82 + r(0, 0.16);
      const slab = at(x + 1, groundHeight({ x: x + 1, z: middle }) + 0.012, middle + r(-0.02, 0.02), r(-0.006, 0.006)).multiply(new Matrix4().makeRotationZ(r(-0.006, 0.006)));
      shape.block(V(1.99, 0.09, LANE.z1 - LANE.z0), slab, new Color(tone, tone, tone * 0.97));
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
    this.lamp(x, 2, z - 1.9);
    this.lamp((HOUSE.x0 + HOUSE.x1) / 2, 2.05, PORCH.z1 - 0.7);
  }

  /** Every lamp costs every surface a little, so a phone only gets the one on our own porch. */
  private lamp(x: number, y: number, z: number): void {
    if (this.small && Math.abs(x) > 10) return;
    const lamp = new PointLight('#ffb765', 0, 9, 1.7);
    lamp.position.set(x, y, z);
    this.scene.add(lamp);
    this.lamps.push(lamp);
  }

  /** Nhà tôn: painted boards under corrugated iron, as most houses along the canals are now. */
  private tinHouse(w: number, d: number, paint: string, stilts: number): { boards: BufferGeometry; roof: BufferGeometry; trim: BufferGeometry } {
    const [boards, roof, trim] = [new Shape(), new Shape(), new Shape()];
    const r = random(Math.round(w * 10 + stilts * 7));
    const floor = 0.18 + stilts;
    const eave = floor + 2.55;
    const ridge = eave + 1.15;
    const wall = d / 2 - 1.3;
    const color = () => hex(paint).multiplyScalar(r(0.86, 1.06));
    // Upright boards; the porch is the open strip on the -z side.
    const gapFor = (x: number) => Math.abs(x) < 0.5 || Math.abs(Math.abs(x) - w * 0.3) < 0.45;
    for (let x = -w / 2 + 0.1; x < w / 2; x += 0.2) {
      if (!gapFor(x)) boards.block(V(0.196, eave - floor, 0.05), at(x, (eave + floor) / 2, -wall), color());
      else if (Math.abs(x) >= 0.5) {
        boards.block(V(0.196, 0.9, 0.05), at(x, floor + 0.45, -wall), color());
        boards.block(V(0.196, 0.5, 0.05), at(x, eave - 0.25, -wall), color());
      } else boards.block(V(0.196, 0.4, 0.05), at(x, eave - 0.2, -wall), color());
      boards.block(V(0.196, eave - floor, 0.05), at(x, (eave + floor) / 2, d / 2), color());
    }
    for (let z = -wall + 0.1; z < d / 2; z += 0.2) {
      for (const x of [-w / 2, w / 2]) {
        const rise = (1 - Math.abs(z) / (d / 2 + 0.5)) * (ridge - eave);
        boards.block(V(0.05, eave - floor + rise, 0.196), at(x, (eave + floor + rise) / 2, z), color());
      }
    }
    trim.block(V(w + 0.1, 0.18, d + 0.1), at(0, floor - 0.09, 0), hex('#a39c8c'));
    for (const x of [-w / 2, -w / 6, w / 6, w / 2]) trim.block(V(0.12, eave - floor, 0.12), at(x, (eave + floor) / 2, -d / 2 + 0.08), hex('#d8d3c4'));
    trim.block(V(w, 0.1, 0.1), at(0, eave - 0.05, -d / 2 + 0.08), hex('#d8d3c4'));
    for (const x of [-w * 0.3, w * 0.3]) {
      for (const side of [-1, 1]) trim.block(V(0.44, 1.15, 0.04), at(x + side * 0.68, floor + 1.48, -wall - 0.06, side * 0.25), hex('#3f6f86'));
      for (let k = -2; k <= 2; k++) trim.block(V(0.03, 1.15, 0.03), at(x + k * 0.17, floor + 1.48, -wall), hex('#cfc8b6'));
    }
    if (stilts > 0) for (const x of [-w / 2 + 0.2, 0, w / 2 - 0.2]) for (const z of [-d / 2 + 0.2, 0, d / 2 - 0.2]) trim.block(V(0.18, stilts + 1.8, 0.18), at(x, floor - 0.9 - stilts / 2, z), hex('#8f887a'));
    // Two slopes of corrugated iron: real waves, rusting towards the eaves.
    const waves = Math.round((w + 1) / 0.1);
    for (const side of [-1, 1]) {
      for (let i = 0; i < waves; i++) {
        const [u0, u1] = [i, i + 1].map((k) => -w / 2 - 0.5 + ((w + 1) * k) / waves);
        const [h0, h1] = [i, i + 1].map((k) => (k % 2 ? 0.03 : 0));
        for (let s = 0; s < 3; s++) {
          const [t0, t1] = [s / 3, (s + 1.06) / 3];
          const point = (u: number, h: number, t: number) => V(u, ridge - (ridge - eave + 0.22) * t + h + (1 - s) * 0.008, side * (d / 2 + 0.55) * t);
          const rust = hex('#9aa4a8').lerp(hex('#8a5a3c'), Math.min(0.85, r(0, 0.35) + (s === 2 ? 0.25 : 0) + (Math.floor(i / 9) % 4 === 1 ? 0.3 : 0)));
          const corners = [point(u0, h0, t0), point(u1, h1, t0), point(u1, h1, t1), point(u0, h0, t1)];
          roof.quad(side > 0 ? corners.reverse() : corners, [[0, 0], [1, 0], [1, 1], [0, 1]], rust);
        }
      }
    }
    roof.block(V(w + 1, 0.04, 0.34), at(0, ridge + 0.03, 0), hex('#8f979a'));
    return { boards: boards.build(), roof: roof.build(), trim: trim.build() };
  }

  private buildTin(): void {
    const iron = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35, side: DoubleSide });
    const boards = this.textures.surface('planks', 1.6, { vertexColors: true, color: '#ffffff' });
    const dark = new MeshStandardMaterial({ color: '#15100b', roughness: 1 });
    for (const [spot, paint, stilts, turn] of [[NEIGHBOURS.tin, '#8fc4bd', 0, 0], [NEIGHBOURS.river, '#c9b98e', 0.5, -Math.PI / 2]] as const) {
      const [w, d] = turn ? [spot.d, spot.w] : [spot.w, spot.d];
      const house = this.tinHouse(w, d, paint, stilts);
      const place = at(spot.x, groundHeight(spot), spot.z, turn);
      for (const [geometry, material] of [[house.boards, boards], [house.roof, iron], [house.trim, this.plain]] as const) this.add(geometry, material).applyMatrix4(place);
      const room = new Shape().block(V(w - 0.3, 2.4, d - 1.9), at(0, 1.45 + stilts, 0.5));
      this.add(room.build(), dark, false).applyMatrix4(place);
      for (const x of [-w * 0.3, w * 0.3]) this.add(new Shape().block(V(0.86, 1.1, 0.02), at(x, 1.66 + stilts, -d / 2 + 1.38)).build(), this.panes, false).applyMatrix4(place);
    }
    this.lamp(NEIGHBOURS.tin.x, 2.2, NEIGHBOURS.tin.z - 2);
  }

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

  private buildPoles(): void {
    const shape = new Shape();
    const wire = new Shape();
    const grey = hex('#b3afa4');
    const heads = POLES.map((p) => {
      const y = groundHeight(p);
      shape.tube([V(p.x, y - 0.2, p.z), V(p.x, y + 3.4, p.z), V(p.x, y + 6.8, p.z)], (t) => 0.15 - 0.055 * t, () => grey, 10, 4);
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

  /** Bàn thông thiên: the small altar to heaven that stands in front of houses in the South. */
  private buildAltar(): void {
    const shape = new Shape();
    const y = groundHeight(ALTAR);
    const { x, z } = ALTAR;
    shape.block(V(0.2, 1.25, 0.2), at(x, y + 0.6, z), hex('#a19a88'));
    shape.block(V(0.52, 0.06, 0.52), at(x, y + 1.25, z), hex('#8e4634'));
    for (const [dx, dz, sx, sz] of [[0, 0.24, 0.52, 0.04], [0.24, 0, 0.04, 0.52], [-0.24, 0, 0.04, 0.52]]) shape.block(V(sx, 0.1, sz), at(x + dx, y + 1.32, z + dz), hex('#8e4634'));
    this.add(shape.build(), this.plain);
    const bowl = new LatheGeometry([[0, 0], [0.05, 0], [0.075, 0.05], [0.07, 0.09], [0.055, 0.085], [0, 0.07]].map(([a, b]) => new Vector2(a, b)), 16);
    const china = new MeshStandardMaterial({ color: '#dfe4ea', roughness: 0.25, side: DoubleSide });
    this.add(bowl, china).position.set(x, y + 1.28, z);
    const cups = new InstancedMesh(bowl, china, 3);
    [-0.14, 0, 0.14].forEach((dx, i) => cups.setMatrixAt(i, at(x + dx, y + 1.28, z - 0.15).scale(V(0.42, 0.42, 0.42))));
    this.scene.add(cups);
    const sticks = new Shape();
    for (const dx of [-0.02, 0, 0.02]) sticks.tube([V(x + dx, y + 1.34, z), V(x + dx * 2.2, y + 1.56, z)], () => 0.0035, (t) => hex(t > 0.5 ? '#c98b4a' : '#a32c22'), 4);
    this.add(sticks.build(), this.plain, false);
  }

  private buildHaystack(): void {
    const shape = new Shape();
    const r = random(8);
    const y = groundHeight(HAYSTACK);
    const { x, z } = HAYSTACK;
    shape.fruit(V(x, y + 0.9, z), V(1.55, 1.75, 1.55), () => hex('#b89a55').multiplyScalar(r(0.72, 1.06)), (u, v) => 1 + 0.05 * Math.sin(u * 50) * Math.sin(v * 9) + (v > 0.5 ? 0.06 : 0), 40, 20);
    for (let i = 0; i < 620; i++) {
      // Loose straw hanging down the sides like thatch.
      const a = r(0, 6.28);
      const up = r(0.02, 0.97);
      const out = Math.sqrt(1 - up * up) * 1.6;
      shape.blade({ at: V(x + Math.sin(a) * out, y + 0.9 + up * 1.72, z + Math.cos(a) * out), yaw: a + r(-0.5, 0.5), pitch: r(-1.45, -0.75), length: r(0.35, 0.75), width: 0.035, segments: 1, color: hex('#a98a48'), tip: hex('#d6bd78') });
    }
    shape.tube([V(x, y, z), V(x + 0.05, y + 3.3, z)], () => 0.045, () => hex('#7d6a48'), 6);
    this.add(shape.build(), this.plain);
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

  private buildCoop(): void {
    const shape = new Shape();
    const y = groundHeight(COOP);
    const { x, z } = COOP;
    const post = hex('#8b7350');
    for (const dx of [-0.8, 0.8]) for (const dz of [-0.55, 0.55]) shape.block(V(0.07, 1.25, 0.07), at(x + dx, y + 0.6, z + dz), post);
    shape.block(V(1.7, 0.05, 1.2), at(x, y + 0.42, z), post);
    for (let i = 0; i <= 12; i++) for (const dz of [-0.55, 0.55]) shape.block(V(0.028, 0.7, 0.028), at(x - 0.8 + i * 0.133, y + 0.78, z + dz), hex('#b49a6a'));
    for (let i = 0; i <= 8; i++) for (const dx of [-0.8, 0.8]) shape.block(V(0.028, 0.7, 0.028), at(x + dx, y + 0.78, z - 0.55 + i * 0.137), hex('#b49a6a'));
    for (const side of [-1, 1]) shape.block(V(2, 0.05, 0.86), new Matrix4().makeRotationX(side * 0.42).setPosition(x, y + 1.3, z + side * 0.36), hex('#9a8a63'));
    shape.block(V(0.24, 0.03, 1), new Matrix4().makeRotationX(0.42).setPosition(x + 0.4, y + 0.22, z - 0.98), post);
    this.add(shape.build(), this.wood);
  }
}

/** Old poured concrete: the relief of the yard scan, stained by rain and moss, without its colour. */
function concrete(textures: Textures): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, color: '#a5a195', roughness: 0.95, normalMap: textures.load('yard_normal'), normalScale: new Vector2(0.45, 0.45), map: textures.load('yard_color', true) });
  material.onBeforeCompile = (shader) => {
    share(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
      float grain = dot(texture2D(map, vMapUv * 0.9).rgb, vec3(0.5, 0.4, 0.1));
      float stain = dot(texture2D(map, vMapUv * 0.13).rgb, vec3(0.5, 0.4, 0.1));
      diffuseColor.rgb *= (0.72 + 0.75 * grain) * mix(vec3(1.0), vec3(0.72, 0.78, 0.62), smoothstep(0.28, 0.5, stain));`);
  };
  return material;
}

/** Spots for the hibiscus hedge that lines the lane, with a gap at every gate. */
export const hedge = (): Point[] => {
  const gates = [0, -22, 23.6, -4.6];
  return Array.from({ length: 72 }, (_, i) => ({ x: -29 + i * 0.82, z: 19.9 })).concat(Array.from({ length: 22 }, (_, i) => ({ x: -9.2 + i * 0.86, z: 16.45 })))
    .filter((p) => gates.every((g) => Math.abs(p.x - g) > 1.7));
};
