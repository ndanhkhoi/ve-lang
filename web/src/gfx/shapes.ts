import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3 } from 'three';

/** Repeatable random numbers, so the village looks the same on every visit. */
export function random(seed: number): (lo?: number, hi?: number) => number {
  let s = seed >>> 0;
  return (lo = 0, hi = 1) => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return lo + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (hi - lo);
  };
}

export type Blade = {
  at: Vector3; yaw: number; pitch: number; length: number; width: number;
  /** How far it bends down over its length, in radians. */
  droop?: number; segments?: number; color: Color; tip?: Color;
  /** Width along the blade, from 0 (base) to 1 (tip). */
  profile?: (t: number) => number;
  /** Depth of the V across the blade, as a share of its width. */
  fold?: number;
  /** Rotation around the blade's own axis. */
  roll?: number;
};

const taper = (t: number) => Math.min(1, t * 6 + 0.35) * (1 - t ** 2.2);

/** Collects coloured triangles for one plant or object. */
export class Shape {
  private points: number[] = [];
  private colors: number[] = [];
  private uvs: number[] = [];
  private index: number[] = [];

  private vertex(p: Vector3, c: Color, u = 0, v = 0): number {
    this.points.push(p.x, p.y, p.z);
    this.colors.push(c.r, c.g, c.b);
    this.uvs.push(u, v);
    return this.points.length / 3 - 1;
  }

  /** A curved leaf. Returns the points along its spine, for hanging things on it. */
  blade(b: Blade): { at: Vector3; pitch: number }[] {
    const { segments = 4, droop = 0, fold = 0, profile = taper, tip = b.color, roll = 0 } = b;
    const flat = new Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
    const side = new Vector3(flat.z, 0, -flat.x);
    const at = b.at.clone();
    const spine: { at: Vector3; pitch: number }[] = [];
    let pitch = b.pitch;
    let last: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const ahead = flat.clone().multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
      const across = side.clone().applyAxisAngle(ahead, roll);
      const up = new Vector3().crossVectors(ahead, across);
      const half = (b.width / 2) * profile(t);
      const color = b.color.clone().lerp(tip, t);
      const row = (fold ? [-1, 0, 1] : [-1, 1]).map((s) =>
        this.vertex(
          at.clone().addScaledVector(across, s * half).addScaledVector(up, s === 0 ? -fold * half : 0),
          color, (s + 1) / 2, t));
      for (let j = 0; i > 0 && j < row.length - 1; j++) {
        this.index.push(last[j], last[j + 1], row[j], last[j + 1], row[j + 1], row[j]);
      }
      last = row;
      spine.push({ at: at.clone(), pitch });
      at.addScaledVector(ahead, b.length / segments);
      pitch -= droop / segments;
    }
    return spine;
  }

  tube(path: Vector3[], radius: (t: number) => number, color: (t: number) => Color, sides = 8, repeat = 1): this {
    let last: number[] = [];
    for (let i = 0; i < path.length; i++) {
      const ahead = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(i - 1, 0)]).normalize();
      const right = new Vector3(0, 0, 1).cross(ahead);
      if (right.lengthSq() < 0.01) right.set(1, 0, 0);
      right.normalize();
      const front = new Vector3().crossVectors(ahead, right);
      const t = i / (path.length - 1);
      const row = Array.from({ length: sides + 1 }, (_, j) => {
        const a = (j / sides) * Math.PI * 2;
        const p = path[i].clone().addScaledVector(right, Math.cos(a) * radius(t)).addScaledVector(front, Math.sin(a) * radius(t));
        return this.vertex(p, color(t), j / sides, t * repeat);
      });
      for (let j = 0; i > 0 && j < sides; j++) {
        this.index.push(last[j], last[j + 1], row[j], last[j + 1], row[j + 1], row[j]);
      }
      last = row;
    }
    return this;
  }

  /** A rounded fruit standing on `at`'s centre; `bump` pushes the surface in or out. */
  fruit(at: Vector3, size: Vector3, color: (u: number, v: number) => Color, bump = (_u: number, _v: number) => 1, across = 20, down = 14): this {
    const first = this.points.length / 3;
    for (let i = 0; i <= down; i++) {
      for (let j = 0; j <= across; j++) {
        const u = j / across;
        const v = i / down;
        const r = bump(u % 1, v) * Math.sin(v * Math.PI);
        const p = new Vector3(Math.cos(u * Math.PI * 2) * r, Math.cos(v * Math.PI) * bump(u % 1, v), Math.sin(u * Math.PI * 2) * r);
        this.vertex(p.multiply(size).add(at), color(u % 1, v), u, v);
        if (i && j) {
          const k = first + i * (across + 1) + j;
          this.index.push(k - across - 2, k - across - 1, k - 1, k - across - 1, k, k - 1);
        }
      }
    }
    return this;
  }

  /** A box whose picture keeps its real size: one repeat per metre. */
  block(size: Vector3, place: Matrix4, color = new Color(1, 1, 1)): this {
    const axes = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
    for (const [a, b, c] of axes) {
      for (const sign of [-1, 1]) {
        // The long side of each face runs along the grain of the wood.
        const [u, v] = size.getComponent(a) >= size.getComponent(b) ? [b, a] : [a, b];
        const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => {
          const p = new Vector3();
          p.setComponent(a, (s * size.getComponent(a)) / 2);
          p.setComponent(b, (t * size.getComponent(b)) / 2);
          p.setComponent(c, (sign * size.getComponent(c)) / 2);
          const uv = [p.getComponent(u) + place.elements[12] * 0.37, p.getComponent(v) + place.elements[14] * 0.53];
          return this.vertex(p.applyMatrix4(place), color, uv[0], uv[1]);
        });
        if (sign > 0) this.index.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
        else this.index.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
      }
    }
    return this;
  }

  quad(corners: Vector3[], uv: [number, number][], color = new Color(1, 1, 1)): this {
    const ids = corners.map((p, i) => this.vertex(p, color, ...uv[i]));
    this.index.push(ids[0], ids[1], ids[2]);
    if (ids.length > 3) this.index.push(ids[0], ids[2], ids[3]);
    return this;
  }

  /** A bent sheet through rows of points, smooth all over. `uv` and `color` are asked for every point. */
  sheet(rows: Vector3[][], uv: (i: number, j: number) => [number, number], color: (i: number, j: number) => Color): this {
    const ids = rows.map((row, i) => row.map((p, j) => this.vertex(p, color(i, j), ...uv(i, j))));
    for (let i = 1; i < ids.length; i++) for (let j = 1; j < ids[i].length; j++) {
      const [a, b, c, d] = [ids[i - 1][j - 1], ids[i - 1][j], ids[i][j], ids[i][j - 1]];
      this.index.push(a, b, d, b, c, d);
    }
    return this;
  }

  /** Pass `normals` to light the shape as something rounder than it is. */
  build(normals?: Vector3[]): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.points), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    geometry.setIndex(this.index);
    if (normals) geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals.flatMap((n) => [n.x, n.y, n.z])), 3));
    else geometry.computeVertexNormals();
    return geometry;
  }
}
