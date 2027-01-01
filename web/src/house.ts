import { CanvasTexture, Color, DoubleSide, LatheGeometry, type Material, Matrix4, Mesh, MeshStandardMaterial, type Scene, SRGBColorSpace, Vector2, Vector3 } from 'three';
import { groundHeight, HOUSE, KITCHEN, PORCH, PORCH_FLOOR, STEPS, TEA } from './layout';
import { share } from './look';
import type { Textures } from './materials';
import { random, Shape } from './shapes';

/**
 * Nhà ba gian of an old farming family, after the picture in art/house/front.png: nipa thatch on round dark posts,
 * worn turquoise boards, a brick floor with red tiles, the altar seen through the open doors, and a lean-to kitchen.
 */
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const at = (x: number, y: number, z: number, turn = 0) => new Matrix4().makeRotationY(turn).setPosition(x, y, z);
const hex = (color: string) => new Color(color);
const POST = hex('#6b5140');
const BAMBOO = hex('#a68f5e');

/** Boards painted long ago: the paint keeps its own colour, and the wood shows where it has worn off. */
function painted(textures: Textures): MeshStandardMaterial {
  const material = textures.surface('planks', 1.5, { vertexColors: true, roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    share(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
      vec3 timber = texture2D(map, vMapUv).rgb;
      float grain = dot(timber, vec3(0.4, 0.4, 0.2)) * 16.5;
      float wear = texture2D(map, vMapUv * vec2(0.53, 0.21) + 0.37).r * 13.0 + 0.62 * (1.0 - smoothstep(0.35, 1.05, vFogPlace.y));
      float bare = 0.9 * smoothstep(1.12, 1.55, wear * (1.5 - 0.5 * grain));`)
      .replace('#include <color_fragment>', /* glsl */ `
      diffuseColor.rgb = mix(vColor.rgb * (0.45 + 0.55 * grain), timber * vec3(3.1, 3.3, 3.5), bare);`);
  };
  return material;
}

/** One bundle of dry nipa leaf: long flat blades hanging side by side, frayed at the lower end. */
function leafPicture(size: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d')!;
  pen.scale(size / 512, size / 512);
  const r = random(23);
  for (let i = 0; i < 150; i++) {
    const x = r(6, 506);
    const length = r(330, 512);
    const width = r(9, 20);
    const sway = r(-26, 26);
    const light = r(0, 1);
    pen.fillStyle = `rgb(${Math.round(78 + 72 * light)} ${Math.round(65 + 62 * light)} ${Math.round(48 + 46 * light)})`;
    pen.beginPath();
    pen.moveTo(x - width / 2, 0);
    pen.lineTo(x + width / 2, 0);
    pen.quadraticCurveTo(x + width / 2 + sway * 0.4, length * 0.6, x + sway, length);
    pen.quadraticCurveTo(x - width / 2 + sway * 0.4, length * 0.6, x - width / 2, 0);
    pen.fill();
    pen.strokeStyle = `rgb(40 31 22 / ${r(0.25, 0.6)})`;
    pen.lineWidth = 1.6;
    pen.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Everything made here; `shell` is what a neighbour's house shares. */
export function buildHouse(scene: Scene, textures: Textures, small: boolean): { shell: Mesh[] } {
  // Tints above white cancel the scan's own average colour, so the colours given below are what is seen.
  const wood = textures.surface('planks', 1.4, { vertexColors: true, color: new Color(12.5, 17.5, 24) });
  const nipa = textures.surface('thatch', 1.1, { vertexColors: true, side: DoubleSide, color: new Color(1.15, 1.28, 1.6) });
  const fringe = new MeshStandardMaterial({ vertexColors: true, map: leafPicture(small ? 256 : 512), alphaTest: 0.45, side: DoubleSide, roughness: 0.95 });
  const plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide });
  const glaze = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, side: DoubleSide });
  const [frame, boards, leaf, roof, brick, room, goods, shine, cards, fires] = Array.from({ length: 10 }, () => new Shape());
  const { x0, x1, z0, z1 } = HOUSE;
  const middle = (x0 + x1) / 2;
  const floor = PORCH_FLOOR;
  const top = 2.78;
  const r = random(17);

  // A raised floor: brick edge, red tiles, two steps.
  const course = (ax: number, az: number, bx: number, bz: number, low: number, rows: number) => {
    const length = Math.hypot(bx - ax, bz - az);
    const turn = Math.atan2(-(bz - az), bx - ax);
    for (let row = 0; row < rows; row++) {
      const n = Math.round(length / 0.22);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5 + (row % 2 ? 0.25 : -0.25) * 0.9) / n;
        if (t < 0.01 || t > 0.99) continue;
        brick.block(V(0.208, 0.064, 0.1), at(ax + (bx - ax) * t, low + 0.035 + row * 0.074, az + (bz - az) * t, turn), hex('#7d4f3d').lerp(hex('#5f4336'), r()).multiplyScalar(r(0.8, 1.1)));
      }
    }
  };
  const tiles = (ax: number, bx: number, az: number, bz: number, y: number) => {
    const size = 0.3;
    const [nx, nz] = [Math.round((bx - ax) / size), Math.round((bz - az) / size)];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const [w, d] = [(bx - ax) / nx, (bz - az) / nz];
        brick.block(V(w - 0.01, 0.03, d - 0.01), at(ax + (i + 0.5) * w, y - 0.015 + r(-0.002, 0.002), az + (j + 0.5) * d), hex('#a3603f').lerp(hex('#74452f'), r(0, 1)).lerp(hex('#6b5a48'), r(0, 0.35)).multiplyScalar(r(0.88, 1.08)));
      }
    }
  };
  const [px0, px1, pz1] = [PORCH.x0 - 0.12, PORCH.x1 + 0.12, PORCH.z1];
  brick.block(V(px1 - px0 - 0.1, floor + 0.3, pz1 - z0 - 0.02), at(middle, (floor - 0.3) / 2 - 0.03, (pz1 + z0) / 2 - 0.02), hex('#5e4b3e'));
  course(px0, pz1, px1, pz1, -0.06, 5);
  for (const x of [px0, px1]) course(x, z0, x, pz1, -0.06, 5);
  tiles(px0 - 0.02, px1 + 0.02, z1 - 0.1, pz1 + 0.05, floor);
  for (const [i, step] of STEPS.entries()) {
    course(step.x0, step.z1, step.x1, step.z1, -0.06, i ? 2 : 3);
    for (const x of [step.x0, step.x1]) course(x, step.z0, x, step.z1, -0.06, i ? 2 : 3);
    tiles(step.x0 - 0.04, step.x1 + 0.04, step.z0, step.z1 + 0.05, step.y);
  }

  // Round posts on stone feet, and the beams they carry.
  const post = (x: number, z: number, low: number) => {
    frame.tube([V(x, low, z), V(x + r(-0.01, 0.01), (low + top) / 2, z + r(-0.01, 0.01)), V(x, top, z)], (t) => 0.088 - 0.012 * t, () => POST.clone().multiplyScalar(r(0.85, 1.15)), 12, 2.4);
    shine.fruit(V(x, low + 0.03, z), V(0.118, 0.085, 0.118), () => hex('#75736e').multiplyScalar(r(0.8, 1)), undefined, 14, 8);
  };
  const bays = [x0 + 0.05, x0 + 2.15, x1 - 2.15, x1 - 0.05];
  for (const x of bays) { post(x, pz1 - 0.16, floor + 0.03); post(x, z1, floor); post(x, z0, floor); }
  const beam = (a: Vector3, b: Vector3, thick = 0.07) => frame.tube([a, b], () => thick, () => POST.clone().multiplyScalar(1.05), 10, a.distanceTo(b) / 1.4);
  beam(V(x0 - 0.35, top - 0.1, pz1 - 0.16), V(x1 + 0.35, top - 0.1, pz1 - 0.16));
  for (const x of bays) beam(V(x, top - 0.02, z0), V(x, top - 0.02, pz1 + 0.12), 0.055);

  // The front: upright boards in old turquoise, tall louvred doors, windows with bars.
  const paint = () => hex('#6c908d').lerp(hex('#567c79'), r()).multiplyScalar(r(0.82, 1.08));
  const door = [middle - 0.72, middle + 0.72];
  const windows = [[x0 + 0.62, x0 + 1.72], [x1 - 1.72, x1 - 0.62]];
  const [sill, head] = [floor + 0.85, floor + 1.92];
  for (let x = x0 + 0.09; x < x1; x += 0.178) {
    const put = (low: number, high: number) => boards.block(V(0.172, high - low, 0.045), at(x, (low + high) / 2, z1 + r(-0.004, 0.004)), paint());
    if (x > door[0] && x < door[1]) put(floor + 2.14, top);
    else if (windows.some(([a, b]) => x > a && x < b)) { put(floor, sill); put(head, top); } else put(floor, top);
  }
  const shutter = (x: number, low: number, high: number, width: number, turn: number, side: number, solid = 0) => {
    // A frame full of slanting slats, hinged at `x`.
    const hang = (size: Vector3, dx: number, y: number, tilt = 0) => boards.block(size, at(x, 0, z1 + 0.05, turn).multiply(new Matrix4().makeRotationX(tilt).setPosition(side * dx, y, 0)), paint().multiplyScalar(0.94));
    for (const dx of [0.035, width - 0.035]) hang(V(0.07, high - low, 0.035), dx, (low + high) / 2);
    for (const y of [low + 0.04, high - 0.04, low + (high - low) * 0.42]) hang(V(width, 0.08, 0.035), width / 2, y);
    if (solid) for (let dx = 0.13; dx < width - 0.08; dx += 0.11) hang(V(0.106, solid, 0.016), dx, low + solid / 2 + 0.04);
    for (let y = low + 0.11 + solid; y < high - 0.09; y += 0.052) hang(V(width - 0.12, 0.045, 0.01), width / 2, y, 0.6);
  };
  for (const [a, b] of windows) {
    shutter(a, sill, head, 0.5, 0.32, -1);
    shutter(b, sill, head, 0.5, -0.32, 1);
    for (let x = a + 0.12; x < b; x += 0.155) frame.block(V(0.026, head - sill, 0.026), at(x, (sill + head) / 2, z1), POST);
    for (const y of [sill + 0.36, head - 0.36]) frame.block(V(b - a, 0.03, 0.03), at((a + b) / 2, y, z1), POST);
    for (const y of [sill, head]) frame.block(V(b - a + 0.16, 0.07, 0.13), at((a + b) / 2, y, z1 + 0.01), POST);
    for (const x of [a, b]) frame.block(V(0.06, head - sill, 0.1), at(x, (sill + head) / 2, z1 + 0.01), POST);
  }
  shutter(door[0], floor + 0.05, floor + 2.1, 0.68, 1.32, -1, 0.88);
  shutter(door[1], floor + 0.05, floor + 2.1, 0.68, -1.32, 1, 0.88);
  frame.block(V(door[1] - door[0] + 0.24, 0.1, 0.15), at(middle, floor + 2.14, z1), POST);
  for (const x of door) frame.block(V(0.09, 2.14, 0.13), at(x, floor + 1.07, z1), POST);

  // Side and back walls: nipa leaf pressed between strips of split bamboo.
  const wall = (ax: number, az: number, bx: number, bz: number, high = top) => {
    const length = Math.hypot(bx - ax, bz - az);
    const n = Math.round(length / 0.3);
    const out = V(-(bz - az) / length, 0, (bx - ax) / length);
    for (let i = 0; i < n; i++) {
      const [p, q] = [i / n, (i + 1.05) / n].map((t) => V(ax + (bx - ax) * t, 0, az + (bz - az) * t));
      const bulge = out.clone().multiplyScalar(r(0, 0.018));
      leaf.quad([p.clone().setY(floor - 0.1).add(bulge), q.clone().setY(floor - 0.1).add(bulge), q.clone().setY(high).add(bulge), p.clone().setY(high).add(bulge)], [[i * 0.3, 0], [i * 0.3 + 0.3, 0], [i * 0.3 + 0.3, 2.3], [i * 0.3, 2.3]], new Color().setScalar(r(1.5, 2.1)));
    }
    for (const y of [floor + 0.05, 0.95, 1.55, 2.15, high - 0.08]) {
      for (const side of [-0.03, 0.03]) frame.tube([V(ax, y, az).addScaledVector(out, side), V(bx, y + r(-0.02, 0.02), bz).addScaledVector(out, side)], () => 0.017, () => BAMBOO.clone().multiplyScalar(r(0.8, 1.05)), 6, 3);
    }
  };
  wall(x0, z1, x0, z0);
  wall(x1, z0, x1, z1);
  wall(x1, z0, x0, z0);

  // Inside, dim: a back wall, the altar with its red cloth and the lamp that is always lit.
  const dim = (color: string) => hex(color).multiplyScalar(0.95);
  const back = z1 - 1.75;
  room.quad([V(x1 - 0.1, floor, back), V(x0 + 0.1, floor, back), V(x0 + 0.1, top, back), V(x1 - 0.1, top, back)], [[0, 0], [1, 0], [1, 1], [0, 1]], dim('#4b3626'));
  room.quad([V(x0 + 0.1, top - 0.02, back), V(x0 + 0.1, top - 0.02, z1), V(x1 - 0.1, top - 0.02, z1), V(x1 - 0.1, top - 0.02, back)], [[0, 0], [1, 0], [1, 1], [0, 1]], dim('#2c2018'));
  room.quad([V(x0 + 0.1, floor + 0.01, z1), V(x0 + 0.1, floor + 0.01, back), V(x1 - 0.1, floor + 0.01, back), V(x1 - 0.1, floor + 0.01, z1)], [[0, 0], [1, 0], [1, 1], [0, 1]], dim('#7a4632'));
  for (const x of [x0 + 0.1, x1 - 0.1]) room.block(V(0.02, top - floor, 1.75), at(x, (top + floor) / 2, back + 0.87), dim('#4b3626'));
  const altar = back + 0.3;
  room.block(V(1.25, 1, 0.5), at(middle, floor + 0.5, altar), dim('#7d4427'));
  for (const x of [-0.4, 0, 0.4]) room.block(V(0.34, 0.62, 0.02), at(middle + x, floor + 0.48, altar + 0.26), dim('#96552f'));
  room.block(V(1.36, 0.06, 0.58), at(middle, floor + 1.03, altar), dim('#8b4d2a'));
  room.block(V(0.62, 0.5, 0.012), at(middle, floor + 0.84, altar + 0.275), dim('#b0241c').multiplyScalar(1.3));
  room.block(V(0.5, 0.62, 0.03), at(middle, floor + 1.72, back + 0.05), dim('#b98a3a').multiplyScalar(1.3));
  room.block(V(0.42, 0.54, 0.035), at(middle, floor + 1.72, back + 0.055), dim('#8c2c22'));
  for (const x of [-0.42, 0.42]) room.tube([V(middle + x, floor + 1.06, altar), V(middle + x, floor + 1.3, altar)], (t) => 0.035 + 0.02 * Math.sin(t * 9), () => dim('#c99a3e').multiplyScalar(1.5), 10);
  // Two small lamps that are never put out.
  for (const x of [-0.42, 0.42]) fires.fruit(V(middle + x, floor + 1.345, altar), V(0.016, 0.034, 0.016), () => new Color(7, 3.6, 1), undefined, 8, 6);
  room.fruit(V(middle, floor + 1.13, altar + 0.06), V(0.09, 0.07, 0.09), () => dim('#d9d4c4').multiplyScalar(1.3), undefined, 12, 8);

  // The roof: courses of nipa leaf, each hanging ragged over the one below.
  const ridge = 5.05;
  const ends = [V(x0 + 1.55, ridge, (z0 + z1) / 2 + 0.45), V(x1 - 1.55, ridge, (z0 + z1) / 2 + 0.45)];
  const eave = 2.52;
  const corner = [V(x0 - 0.8, eave, z0 - 0.75), V(x1 + 0.8, eave, z0 - 0.75), V(x1 + 0.8, eave - 0.2, PORCH.z1 + 0.62), V(x0 - 0.8, eave - 0.2, PORCH.z1 + 0.62)];
  const slope = (shape: Shape, a: Vector3, b: Vector3, topB: Vector3, topA: Vector3, courses: number, thick: number) => {
    const along = b.clone().sub(a).normalize();
    const out = new Vector3().crossVectors(along, topA.clone().sub(a)).normalize();
    const point = (s: number, t: number, lift: number) => a.clone().lerp(b, s).lerp(topA.clone().lerp(topB, s), t).addScaledVector(out, lift);
    const width = a.distanceTo(b);
    const length = a.distanceTo(topA);
    const down = a.clone().sub(topA).normalize();
    // One smooth, slightly sagging bed underneath, so no light comes through and no steps show.
    const [across, up] = [14, 7];
    const bed = (i: number, j: number) => point(i / across, j / up, thick * (1 - 0.35 * (j / up)) - 0.05 * Math.sin((Math.PI * j) / up) - 0.03);
    for (let i = 0; i < across; i++) for (let j = 0; j < up; j++) shape.quad([bed(i, j), bed(i + 1, j), bed(i + 1, j + 1), bed(i, j + 1)], [[i, j * 0.6], [i + 1, j * 0.6], [i + 1, j * 0.6 + 0.6], [i, j * 0.6 + 0.6]], new Color().setScalar(0.5));
    // Bundles of leaf laid like scales, each a little crooked, hanging free at the lower end.
    for (let i = 0; i < courses; i++) {
      const t = i / courses;
      const here = width * (1 - t) + topA.distanceTo(topB) * t;
      for (const layer of i ? [0] : [0, 1, 2]) {
        const n = Math.ceil((here / 0.42) * (small ? 0.8 : 1.15));
        for (let k = 0; k < n; k++) {
          // Bundles near a hip are cut to it; a rolled bundle covers the seam.
          const half = Math.min(r(0.26, 0.4), here * 0.3);
          const s = Math.min(Math.max((k + 0.5 + r(-0.3, 0.3)) / n, half / here), 1 - half / here);
          const reach = (length / courses) * r(1.35, 1.8) + 0.16;
          // Both ends are measured along the slope itself, so the bundles narrow with it and never stick out past a hip.
          const [sl, sr] = [Math.max(0, s - half / here), Math.min(1, s + half / here)];
          const drop = down.clone().multiplyScalar(0.13 - layer * 0.05).add(V(0, i ? 0 : -0.05 - layer * 0.03, 0));
          const [base, tip] = [t + r(-0.02, 0.02), thick + r(0.01, 0.055) - layer * 0.09];
          const end = Math.min(1, base + reach / length);
          const tone = r(0.62, 1.12) * (layer ? 0.55 : 1);
          cards.quad([point(sl, base, tip).add(drop), point(sr, base, tip).add(drop), point(sr, end, tip - 0.05), point(sl, end, tip - 0.05)],
            [[0, 0], [1, 0], [1, 1], [0, 1]], new Color(tone, tone * r(0.95, 1), tone * r(0.86, 1)));
        }
      }
    }
    // Split bamboo tied across to hold the leaves down.
    for (const t of [0.17, 0.42, 0.66, 0.86]) frame.tube([0.015, 0.25, 0.5, 0.75, 0.985].map((s) => point(s, t, thick + 0.045 + r(0, 0.012))), () => 0.016, () => BAMBOO, 5, 6);
  };
  slope(roof, corner[3], corner[2], ends[1], ends[0], 15, 0.16);
  slope(roof, corner[1], corner[0], ends[0], ends[1], 15, 0.16);
  slope(roof, corner[2], corner[1], ends[1], ends[1], 14, 0.16);
  slope(roof, corner[0], corner[3], ends[0], ends[0], 14, 0.16);
  for (const [low, high] of [[corner[3], ends[0]], [corner[0], ends[0]], [corner[2], ends[1]], [corner[1], ends[1]]]) {
    const line = [0, 0.3, 0.65, 1].map((t) => low.clone().lerp(high, t).add(V(0, 0.15 - 0.03 * Math.sin(Math.PI * t), 0)));
    roof.tube(line, (t) => 0.15 - 0.05 * t, () => new Color(0.72, 0.68, 0.6), 9, 6);
    const way = low.clone().sub(high).normalize();
    const side = V(way.z, 0, -way.x).normalize();
    for (let t = 0; t < 0.97; t += 0.055) {
      const end = low.clone().lerp(high, t).add(V(0, 0.27, 0)).addScaledVector(way, 0.16);
      const top = end.clone().addScaledVector(way, -0.62).add(V(0, -0.03, 0));
      const tone = r(0.7, 1.05);
      cards.quad([end.clone().addScaledVector(side, -0.24).add(V(0, -0.14, 0)), end, top, top.clone().addScaledVector(side, -0.24).add(V(0, -0.14, 0))], [[0, 0], [0.5, 0], [0.5, 1], [0, 1]], new Color(tone, tone, tone));
      cards.quad([end, end.clone().addScaledVector(side, 0.24).add(V(0, -0.14, 0)), top.clone().addScaledVector(side, 0.24).add(V(0, -0.14, 0)), top], [[0.5, 0], [1, 0], [1, 1], [0.5, 1]], new Color(tone, tone, tone));
    }
  }
  // A plaited bamboo cap along the ridge, tied every hand's width.
  const cap = [ends[0].clone().add(V(-0.3, 0.06, 0)), ends[1].clone().add(V(0.3, 0.06, 0))];
  roof.tube(cap, () => 0.095, () => new Color(0.95, 0.88, 0.75), 10, 3);
  for (let x = cap[0].x + 0.06; x < cap[1].x; x += 0.17) frame.tube(Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI * 1.1 - 0.15; return V(x, ridge + 0.05 + Math.sin(a) * 0.105, cap[0].z + Math.cos(a) * 0.105); }), () => 0.011, () => BAMBOO, 4);

  const add = (shape: Shape, material: Material, cast = true): Mesh => {
    const mesh = new Mesh(shape.build(), material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const shell = [add(frame, wood), add(boards, painted(textures)), add(leaf, nipa), add(roof, nipa), add(cards, fringe), add(brick, plain), add(room, plain, false)];

  // ---- What only our own house has: the kitchen and everything lying about.
  const [kitchen, cover] = [new Shape(), new Shape()];
  const k = KITCHEN;
  for (const [x, z, high] of [[k.x0 + 0.1, k.z1 - 0.1, 2], [k.x0 + 0.1, k.z0 + 0.1, 2], [k.x0 + 0.1, (k.z0 + k.z1) / 2, 2]]) kitchen.tube([V(x, groundHeight({ x, z }) - 0.2, z), V(x, high, z)], () => 0.05, () => BAMBOO.clone().multiplyScalar(r(0.85, 1)), 9, 3);
  slope(cover, V(k.x0 - 0.35, 1.86, k.z0 - 0.3), V(k.x0 - 0.35, 1.86, k.z1 + 0.35), V(k.x1 + 0.1, 2.5, k.z1 + 0.35), V(k.x1 + 0.1, 2.5, k.z0 - 0.3), 4, 0.08);
  // A fence of split bamboo on the weather side and at the back.
  for (let z = k.z0 + 0.05; z < k.z1; z += 0.085) kitchen.block(V(0.016, 1.55, 0.062), at(k.x0 + 0.06, 0.82, z, r(-0.05, 0.05)), BAMBOO.clone().lerp(hex('#6e5d3f'), r()));
  for (let x = k.x0 + 0.05; x < k.x1; x += 0.085) kitchen.block(V(0.062, 1.55, 0.016), at(x, 0.82, k.z0 + 0.06, r(-0.05, 0.05)), BAMBOO.clone().lerp(hex('#4a3d2c'), r()));
  // The clay stove (cà ràng) on a brick bench, a pan, and firewood below.
  const [sx, sz] = [k.x0 + 1.15, k.z0 + 0.45];
  for (const dx of [-0.48, 0.48]) kitchen.block(V(0.12, 0.62, 0.55), at(sx + dx, 0.3, sz), hex('#7b6a58'));
  kitchen.block(V(1.15, 0.09, 0.62), at(sx, 0.65, sz), hex('#8a7a68'));
  shine.tube([V(sx - 0.15, 0.7, sz), V(sx - 0.15, 0.86, sz)], (t) => 0.15 + 0.03 * t, () => hex('#9a5a3a'), 16);
  shine.tube([V(sx - 0.15, 0.87, sz), V(sx - 0.15, 0.93, sz)], (t) => 0.1 + 0.12 * t, () => hex('#1c1a19'), 18);
  shine.fruit(V(sx + 0.3, 0.82, sz), V(0.13, 0.12, 0.13), () => hex('#26211e'), undefined, 14, 9);
  fires.fruit(V(sx - 0.15, 0.78, sz + 0.13), V(0.07, 0.04, 0.03), () => new Color(6, 2, 0.4), undefined, 8, 6);
  for (let i = 0; i < 15; i++) { const [x, y] = [sx - 0.34 + (i % 5) * 0.165, 0.08 + Math.floor(i / 5) * 0.14]; kitchen.tube([V(x, y, sz - 0.28), V(x + r(-0.02, 0.02), y, sz + r(0.24, 0.34))], () => r(0.05, 0.066), () => hex('#7a6248').multiplyScalar(r(0.7, 1.1)), 7); }
  for (const [x, y] of [[k.x0 + 0.5, 1.28], [k.x0 + 0.95, 1.2], [k.x0 + 1.45, 1.3]]) shine.fruit(V(x, y, k.z0 + 0.1), V(0.15, 0.15, 0.03), () => hex('#a5874f').multiplyScalar(r(0.7, 1)), undefined, 16, 8);

  // Bộ ván ngựa: the broad plank bed on the porch where everybody sits.
  const bed = { x0: x0 + 0.35, x1: x0 + 2, z0: z1 + 0.2, z1: z1 + 0.98 };
  for (let i = 0; i < 3; i++) { const d = (bed.z1 - bed.z0) / 3; kitchen.block(V(bed.x1 - bed.x0, 0.06, d - 0.008), at((bed.x0 + bed.x1) / 2, floor + 0.42, bed.z0 + (i + 0.5) * d), hex('#6b4a32').multiplyScalar(r(0.9, 1.1))); }
  for (const x of [bed.x0 + 0.18, bed.x1 - 0.18]) { kitchen.block(V(0.09, 0.36, 0.09), at(x, floor + 0.2, bed.z0 + 0.1), POST); kitchen.block(V(0.09, 0.36, 0.09), at(x, floor + 0.2, bed.z1 - 0.1), POST); kitchen.block(V(0.07, 0.08, bed.z1 - bed.z0), at(x, floor + 0.35, (bed.z0 + bed.z1) / 2), POST); }

  // The tea table, its stools, pot and cups.
  const { x: tx, z: tz } = TEA;
  const stool = (x: number, z: number) => { kitchen.block(V(0.34, 0.045, 0.28), at(x, floor + 0.36, z), hex('#6b4a32')); for (const dx of [-0.12, 0.12]) for (const dz of [-0.09, 0.09]) kitchen.block(V(0.04, 0.34, 0.04), at(x + dx, floor + 0.17, z + dz), POST); };
  kitchen.block(V(0.72, 0.045, 0.5), at(tx, floor + 0.52, tz), hex('#70503a'));
  for (const dx of [-0.3, 0.3]) for (const dz of [-0.19, 0.19]) kitchen.block(V(0.05, 0.5, 0.05), at(tx + dx, floor + 0.25, tz + dz), POST);
  stool(tx + 0.68, tz + 0.04);
  stool(tx - 0.66, tz + 0.1);
  shine.fruit(V(tx - 0.08, floor + 0.62, tz - 0.05), V(0.085, 0.078, 0.085), () => hex('#b9b5a8'), undefined, 16, 10);
  shine.tube([V(tx, floor + 0.61, tz - 0.05), V(tx + 0.09, floor + 0.63, tz - 0.04), V(tx + 0.13, floor + 0.7, tz - 0.03)], () => 0.013, () => hex('#b9b5a8'), 7);
  shine.fruit(V(tx - 0.08, floor + 0.705, tz - 0.05), V(0.018, 0.018, 0.018), () => hex('#4d6f9a'), undefined, 8, 6);
  for (const [dx, dz] of [[0.2, 0.1], [0.1, 0.16], [-0.22, 0.14]]) shine.tube([V(tx + dx, floor + 0.545, tz + dz), V(tx + dx, floor + 0.595, tz + dz)], (t) => 0.02 + 0.014 * t, () => hex('#bdbab0'), 12);

  // Garlic and maize drying under the eave, hats on the posts, this year's calendar.
  const hang = (x: number, kind: 'garlic' | 'corn') => {
    const z = pz1 - 0.16;
    goods.tube([V(x, top - 0.15, z), V(x, top - 0.42, z)], () => 0.005, () => hex('#8d7a4e'), 4);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const p = V(x + Math.sin(a) * 0.055, top - 0.42 - i * 0.022, z + Math.cos(a) * 0.055);
      if (kind === 'garlic') goods.fruit(p, V(0.032, 0.036, 0.032), () => hex('#a99c8a'), undefined, 8, 6);
      else if (i < 5) goods.fruit(p.add(V(0, -0.06, 0)), V(0.027, 0.1, 0.027), (u, v) => hex('#c98a1e').multiplyScalar(0.8 + 0.3 * Math.abs(Math.sin(u * 30) * Math.sin(v * 30))), undefined, 10, 10);
    }
  };
  for (const x of [x0 + 0.75, x0 + 1.02]) hang(x, 'garlic');
  for (const x of [x1 - 0.55, x1 - 0.85, x1 - 1.15]) hang(x, 'corn');
  for (const x of [bays[0], bays[3]]) goods.tube([V(x, 1.72, pz1 - 0.06), V(x, 1.75, pz1 + 0.1)], (t) => 0.21 * (1 - t) + 0.003, () => hex('#a8935f'), 20);
  goods.block(V(0.26, 0.17, 0.008), at(door[1] + 0.2, floor + 1.58, z1 + 0.035), hex('#a8231d'));
  goods.block(V(0.24, 0.2, 0.008), at(door[1] + 0.2, floor + 1.4, z1 + 0.035), hex('#e0dccd'));
  goods.block(V(0.09, 0.1, 0.002), at(door[1] + 0.2, floor + 1.41, z1 + 0.041), hex('#a8231d'));

  // Flower pots beside the steps.
  const pot = (x: number, z: number, size: number, color: string, leaves: string, tip: string) => {
    const y = groundHeight({ x, z });
    shine.tube([V(x, y, z), V(x, y + 0.3 * size, z), V(x, y + 0.34 * size, z)], (t) => (0.13 + 0.07 * t) * size, () => hex(color), 18);
    goods.fruit(V(x, y + 0.3 * size, z), V(0.17 * size, 0.02, 0.17 * size), () => hex('#3a2a1e'), undefined, 12, 6);
    for (let i = 0; i < 26; i++) goods.blade({ at: V(x + r(-0.05, 0.05), y + 0.3 * size, z + r(-0.05, 0.05)), yaw: i * 2.4, pitch: r(0.55, 1.4), length: r(0.3, 0.55) * size, width: 0.07 * size, droop: 1, segments: 3, color: hex(leaves), tip: hex(tip), fold: 0.3 });
  };
  pot(x0 + 0.75, pz1 + 0.42, 1, '#4f6a66', '#5c2a22', '#b5502e');
  pot(x0 + 1.35, pz1 + 0.4, 0.72, '#8a5a40', '#3f6a2a', '#7fa544');
  pot(x1 - 0.25, pz1 + 0.42, 1.05, '#8a4632', '#2f5a26', '#5f8d3a');
  pot(x1 - 0.85, pz1 + 0.36, 0.7, '#5a6b72', '#4a7030', '#d6b02e');

  // A split bamboo gutter along the lower eave of the lean-to, dripping into the jars by the corner.
  kitchen.tube([V(k.x0 - 0.38, 1.84, k.z0 - 0.2), V(k.x0 - 0.38, 1.76, k.z1 + 0.5)], () => 0.05, () => BAMBOO, 8, 4);

  const hearth = new MeshStandardMaterial({ vertexColors: true, emissive: '#ff7a1e', emissiveIntensity: 1.2 });
  add(kitchen, wood); add(cover, nipa); add(goods, plain); add(shine, glaze); add(fires, hearth, false);
  return { shell };
}

/** Lu nước with a wooden lid. */
export function jarShape(): LatheGeometry {
  const outline = [[0, 0], [0.24, 0], [0.33, 0.1], [0.43, 0.34], [0.445, 0.52], [0.39, 0.72], [0.31, 0.83], [0.325, 0.87], [0.31, 0.9], [0.34, 0.905], [0.34, 0.945], [0.05, 0.95], [0.05, 0.99], [0, 0.99]];
  return new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 30);
}
