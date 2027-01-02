import { type Color, Vector3 } from 'three';
import { random, type Shape } from '../gfx/shapes';
import { V } from './builder';
import { bamboo, blank, hex, type Parts, type Random, ROPE, shade } from './craft';

/** Half the distance between the posts, and how high the roof of poles lies. */
const [HALF_X, HALF_Z, HIGH] = [1, 0.6, 2.05];
const TURN = Math.PI * 2;
const [DEEP, FRESH] = [hex('#3c6e2a'), hex('#86ae48')];

/** A luffa leaf: five blunt lobes around the stalk, hanging a little over its rim. `yaw` turns the tip, `tilt` lowers it. */
function leaf(plain: Shape, at: Vector3, size: number, yaw: number, tilt: number, color: Color): void {
  const rim = 16;
  const point = (share: number, k: number) => {
    const a = (k / rim - 0.5) * TURN;
    const lobes = 0.8 + 0.2 * Math.cos(a * 5);
    // Cut in where the stalk begins, longest at the tip.
    const out = size * share * lobes * (0.62 + 0.38 * Math.cos(a / 2));
    const local = V(Math.sin(a) * out, -share * share * size * 0.16, Math.cos(a) * out);
    return local.applyAxisAngle(V(1, 0, 0), tilt).applyAxisAngle(V(0, 1, 0), yaw).add(at);
  };
  const shares = [0, 0.55, 1];
  plain.sheet(shares.map((share) => Array.from({ length: rim + 1 }, (_, k) => point(share, k))), (i, j) => [j / rim, i / 2], (i, j) => shade(color, [0.8, 1, 1.12][i] * (j % 3 ? 1 : 0.93)));
}

/** Five broad yellow petals, open towards `yaw`. */
function flower(plain: Shape, at: Vector3, yaw: number): void {
  leaf(plain, at, 0.075, yaw, 1, hex('#ffd21f'));
  plain.fruit(at, V(0.011, 0.011, 0.011), () => hex('#d99a12'), undefined, 6, 4);
}

/** A hanging luffa with its dark ribs and the withered flower at its end. */
function luffa(plain: Shape, top: Vector3, long: number, r: Random): void {
  const stalk = r(0.05, 0.14);
  const thick = r(0.034, 0.042);
  plain.tube([top, top.clone().add(V(0, -stalk - 0.02, 0))], () => 0.006, () => hex('#6c8a3a'), 5);
  const middle = top.clone().add(V(0, -stalk - long / 2, 0));
  plain.fruit(middle, V(thick, long / 2, thick), (u, v) => shade(hex('#6f9a3e').lerp(hex('#3a6426'), Math.max(0, Math.cos(u * TURN * 9)) ** 3), 0.82 + 0.25 * v), (_, v) => 1 + 0.18 * (1 - v), 18, 12);
  plain.fruit(middle.clone().add(V(0, -long / 2, 0)), V(0.012, 0.014, 0.012), () => hex('#9a7a3a'), undefined, 6, 4);
}

/** Giàn mướp: four bamboo posts and a roof of poles, a luffa grown up each post and all over the top. */
export function luffaTrellis(light: boolean): Parts {
  const parts = blank();
  const { plain } = parts;
  const r = random(97);
  const corners = [-1, 1].flatMap((x) => [-1, 1].map((z) => V(x * HALF_X, 0, z * HALF_Z)));
  for (const foot of corners) {
    bamboo(parts, foot.clone().setY(-0.15), foot.clone().setY(HIGH + 0.06), 0.045, r(0.9, 1.05));
    for (let k = 0; k < 3; k++) plain.tube(Array.from({ length: 11 }, (_, i) => foot.clone().add(V(Math.cos((i / 10) * TURN) * 0.056, HIGH - 0.05 + k * 0.022, Math.sin((i / 10) * TURN) * 0.056))), () => 0.01, () => shade(ROPE, 0.85), 5);
    // The stem winds up the post, with a leaf at every half turn.
    const turns = r(2.2, 3);
    const from = r(0, TURN);
    const climb = (t: number, out = 0.055) => foot.clone().add(V(Math.cos(from + t * turns * TURN) * out, t * HIGH, Math.sin(from + t * turns * TURN) * out));
    plain.tube(Array.from({ length: 25 }, (_, i) => climb(i / 24)), (t) => 0.013 - 0.005 * t, () => hex('#6d8a42'), 5);
    for (let k = 1; k < 13; k++) {
      const t = k / 13 + r(-0.02, 0.02);
      leaf(plain, climb(t, 0.09), r(0.09, 0.13) * (0.8 + 0.4 * t), Math.PI / 2 - (from + t * turns * TURN) + r(-0.4, 0.4), r(0.5, 1), DEEP.clone().lerp(FRESH, r(0.1, 0.8)));
    }
  }
  for (const z of [-1, 1]) bamboo(parts, V(-HALF_X - 0.22, HIGH, z * HALF_Z), V(HALF_X + 0.22, HIGH, z * HALF_Z), 0.036);
  for (let k = 0; k < 6; k++) { const x = -HALF_X + (k / 5) * HALF_X * 2; bamboo(parts, V(x, HIGH + 0.06, -HALF_Z - 0.2), V(x + r(-0.03, 0.03), HIGH + 0.06, HALF_Z + 0.2), 0.022, r(0.85, 1.05)); }
  for (let k = 0; k < 3; k++) { const z = (k - 1) * 0.36; bamboo(parts, V(-HALF_X - 0.15, HIGH + 0.1, z), V(HALF_X + 0.15, HIGH + 0.1, z + r(-0.03, 0.03)), 0.016, 0.95); }
  // The top: old leaves below, fresh ones over them, spilling over the edge.
  const leaves = light ? 190 : 280;
  for (let k = 0; k < leaves; k++) {
    const [u, w] = [r(-1, 1), r(-1, 1)];
    const edge = Math.max(Math.abs(u), Math.abs(w));
    const at = V(u * (HALF_X + 0.28), HIGH + 0.11 + r(0, 0.2) * (1.15 - edge) + (edge > 0.85 ? -r(0, 0.2) : 0), w * (HALF_Z + 0.28));
    const high = (at.y - HIGH) / 0.28;
    leaf(plain, at, r(0.12, 0.19), Math.atan2(u * 0.6, w) + r(-1.1, 1.1), 0.12 + edge * 0.75 * r(0.5, 1.1), DEEP.clone().lerp(FRESH, Math.min(1, Math.max(0, high * 0.75 + r(0, 0.35)))));
  }
  // Flowers open along the rim, where the light is and where they are seen.
  for (let k = 0; k < 16; k++) {
    const along = r(-1, 1);
    const side = k % 2 ? 1 : -1;
    if (k % 4 < 2) flower(plain, V(along * HALF_X, HIGH + 0.17, side * (HALF_Z + 0.27)), side > 0 ? 0 : Math.PI);
    else flower(plain, V(side * (HALF_X + 0.25), HIGH + 0.15, along * HALF_Z), side * Math.PI / 2);
  }
  for (let k = 0; k < 9; k++) luffa(plain, V(-0.82 + (k / 8) * 1.64 + r(-0.05, 0.05), HIGH + 0.02, r(-0.5, 0.5)), r(0.26, 0.46), r);
  return parts;
}
