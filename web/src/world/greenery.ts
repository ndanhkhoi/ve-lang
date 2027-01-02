import { Color, DoubleSide, MeshStandardMaterial, Vector2 } from 'three';
import { leaves, rooted, thinNear } from '../gfx/materials';
import { type TreeId, treePicture } from '../gfx/pictures';
import { bananaPlant, bush, coconutPalm, fruitTree, daisies, grassTuft, hyacinth, nipaPalm, paperbark } from '../gfx/plants';
import { random } from '../gfx/shapes';
import { Builder, type Spot } from './builder';
import { onWall } from './fields';
import { BRIDGE, CAFE, CANAL_WEST, FOREST, FOREST_MOUTH, HALF_WIDTH, HEDGE, HOUSE, inside, ISLETS, LANE, LOG_BRIDGE, NEIGHBOURS, ORCHARD, PALMS, PLOTS, type Point, PORCH, shore, SLIP, smoothstep, STALLS, WALLS, WATER_LEVEL } from './layout';
import { TRUNKS, WILD_PLACES } from './waterways';

/** Trodden ground, from 0 to 1. */
export function nearPath(p: Point): number {
  // Trodden ground: the yard, and a path along the bridges.
  const yard = 1 - smoothstep(4, 7.2, Math.hypot((p.x - 1) * 0.62, p.z - 9.6));
  const path = p.z < 6 && p.z > -15 ? 1 - smoothstep(0.45, 1.15, Math.abs(p.x - BRIDGE.x + 0.25 * Math.sin(p.z))) : 0;
  // The edges of the lane, the yards of both neighbours, and the track from the log bridge down to the lane.
  const lane = 1 - smoothstep(0.1, 0.7, Math.abs(p.z - (LANE.z0 + LANE.z1) / 2) - 0.75);
  const gate = Math.abs(p.z - 16) < 2.6 ? 1 - smoothstep(0.7, 1.5, Math.abs(p.x)) : 0;
  const yards = [NEIGHBOURS.tin, NEIGHBOURS.thatch].map(({ x, z, w, d }) => 1 - smoothstep(0.6, 1.25, Math.hypot((p.x - x) / (w * 0.62), (p.z - (z - d / 2 - 0.9)) / 3)));
  const track = p.x > 16 && p.z > 6 && p.z < 18 ? 1 - smoothstep(0.35, 1, (p.z < 8.2 ? Math.min(Math.abs(p.z - LOG_BRIDGE.z), Math.hypot(p.x - 20.6, p.z - 7.2)) : Math.abs(p.x - 20.6 - 0.3 * Math.sin(p.z)))) : 0;
  // Every morning half the hamlet stands about between the stalls.
  const market = p.x < -34 && p.x > -66 ? (1 - smoothstep(2.2, 3.6, Math.abs(p.z - 20))) * (1 - smoothstep(13, 16, Math.abs(p.x + 50))) * 0.85 : 0;
  // Chairs, feet and a trestle keep the grass down.
  const trade = Math.max(1 - smoothstep(0.7, 1.15, Math.hypot((p.x - CAFE.x) / 3.1, (p.z - CAFE.z + 0.7) / 2.9)), 0.8 * (1 - smoothstep(0.6, 1.2, Math.hypot((p.x - SLIP.x) / 2, (p.z - SLIP.z) / 1.1))));
  return Math.max(yard, trade, path, lane, gate, track, market, onWall(p) * 0.75, ...yards);
}
/** How far the nearest plot is, in metres. */
export const plotGap = (p: Point) => Math.min(...PLOTS.map((q) => Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z))));

export function plantTrees(b: Builder): void {
  const bark = thinNear(b.textures.surface('palmbark', 1, { vertexColors: true }));
  const wood = thinNear(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  const palmLeaf = leaves(0.16, 6);
  const lowLeaf = leaves(0.12, 3.4);
  const bananaLeaf = leaves(0.12, 3.4, { map: b.textures.load('plants/banana-leaf', true), alphaTest: 0.5 }, false);
  const cards = leaves(0.05, 4, { map: b.textures.load('plants/twigs', true), alphaTest: 0.5, color: '#d2d3a6' });
  const flower = leaves(0.03, 1, { roughness: 0.7 });
  const r = random(77);

  for (let kind = 0; kind < 3; kind++) {
    const palm = coconutPalm(kind + 1, false, b.light);
    const spots = PALMS.filter((_, i) => i % 3 === kind).map((p) => ({ ...p, scale: 1, turn: p.x + p.z }));
    b.scatter(palm.trunk, bark, spots);
    b.scatter(palm.crown, palmLeaf, spots);
  }
  // Trees stay out of the hamlet and off the house across the river.
  const wild = ({ x, z }: Point) => shore({ x, z }) < 0.3 && !(x > 15 && z > 1.5 && z < 27.5) && !(x > 29.5) && !(x < -27 && z > 13.5 && z < 27.5) && !(x < -33 && z < 27.5) && !(x < -15 && x > -30 && z > 13.5 && z < 27.5) && !(x < -13 && x > -25 && z > -4.6 && z < 5.4);
  // The far banks: nipa at the waterline, bananas and coconuts behind, leafy trees to close the view.
  const few = (count: number) => Math.round(count * (b.light ? 0.5 : 1));
  const bank = (count: number, from: number, to: number, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, (_, i) => {
    const deep = r(from, to);
    const p = i % 3 === 0 ? { x: -17 - deep, z: r(-22, 30) } : i % 3 === 1 ? { x: 17 + deep, z: r(-22, 30) } : { x: r(-30, 30), z: -23 - deep };
    return { ...p, scale: r(...scale) };
  }).filter((p) => wild(p));
  const behind = (count: number, from: number, to: number, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, () => ({ x: r(-34, 34), z: r(from, to), scale: r(...scale) })).filter((p) => Math.abs(p.x - NEIGHBOURS.tin.x) > NEIGHBOURS.tin.w / 2 + 1.2 || p.z > 32);
  // Everything across the water comes from the designer's pictures: cheaper than modelled leaves, and truer.
  const painted = leaves(0.1, 6, { map: b.textures.load('plants/trees', true), alphaTest: 0.4, roughness: 0.9, color: '#d8d8d2' });
  // Under a closed canopy less light comes down.
  const shaded = rooted(leaves(0.1, 6, { map: b.textures.load('plants/trees', true), alphaTest: 0.4, roughness: 0.9, color: '#b5b8a8' }));
  const afloat = (p: Point) => p.x > FOREST.x0 - 3 && p.x < FOREST.x1 + 3 && p.z < FOREST.z1 + 3 && shore(p) > 0;
  // Every kind is gathered first and planted in one go, so that each costs a single draw call.
  const groves = new Map<TreeId, { high: number; spots: Spot[] }>();
  const grove = (tree: TreeId, high: number, spots: Spot[]) => {
    const grown = groves.get(tree) ?? { high, spots: [] };
    grown.spots.push(...(tree === 'tram' ? spots : spots.filter((p) => !afloat(p))));
    groves.set(tree, grown);
  };
  grove('nipa', 3.6, bank(130, -0.6, 1.4, [0.75, 1.2]));
  grove('bank', 2.1, bank(60, -0.4, 0.8, [0.7, 1.2]));
  b.scatter(nipaPalm(4, false, b.light), lowLeaf, [
    { x: 10.3, z: 2, scale: 0.7 }, { x: 10.2, z: -4, scale: 0.75 }, { x: 10.1, z: -10, scale: 0.7 }, { x: -10.3, z: -4.2, scale: 0.7 }, { x: -10.2, z: -12, scale: 0.75 },
    { x: 2.5, z: -15.8, scale: 0.75 }, { x: -3.5, z: -15.9, scale: 0.7 }, { x: 10.4, z: 9.5, scale: 0.75 },
  ]);
  grove('banana', 3.9, [...bank(70, 1.5, 7, [0.85, 1.3]), ...behind(36, 27.4, 31, [0.85, 1.3])]);
  const clumps: Spot[] = [
    { x: -27.3, z: 20.9, scale: 1.1 }, { x: -11.2, z: 25.6, scale: 1.2 }, { x: 13.4, z: 25.9, scale: 1.15 }, { x: 30.6, z: 21.8, scale: 1.1 }, { x: 29.8, z: 9.4, scale: 1.2 }, { x: 18.9, z: 5, scale: 1 }, { x: 9.1, z: 3.1, scale: 0.95 }, { x: 1.9, z: 4, scale: 0.9 }, { x: 6.8, z: 4.1, scale: 0.85 },
  ];
  const clump = bananaPlant(6);
  b.scatter(clump.trunk, wood, clumps);
  b.scatter(clump.crown, bananaLeaf, clumps);
  grove('coconut', 8.2, [...bank(80, 2, 20, [0.85, 1.35]), ...behind(38, 28, 40, [0.85, 1.3])]);
  grove('areca', 8, [...bank(36, 2, 12, [0.8, 1.15]), ...behind(18, 28, 34, [0.8, 1.15])]);
  // Lines of trees on the horizon: around the rice fields, and on the far side of the big river.
  const line = (count: number, make: (t: number) => Point, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, (_, i) => ({ ...make((i + r(0, 1)) / few(count)), scale: r(...scale) }));
  const horizon = (t: number, deep: number): Point => (t < 0.3 ? { x: 34 + (t / 0.3) * 78, z: -37 - r(0, deep) } : t < 0.7 ? { x: 107 + r(0, deep), z: -38 + ((t - 0.3) / 0.4) * 86 } : { x: 112 - ((t - 0.7) / 0.3) * 78, z: 51 + r(0, deep) });
  const across = (t: number, deep: number): Point => (t < 0.72 ? { x: -98 + (t / 0.72) * 66, z: -24.5 - r(0, deep) } : { x: -93 - r(0, deep), z: -24 + ((t - 0.72) / 0.28) * 42 });
  const south = (t: number, deep: number): Point => ({ x: -96 + t * 66, z: 28.5 + r(0, deep) });
  grove('coconut', 8.2, [...line(70, (t) => horizon(t, 9), [1.1, 1.7]), ...line(40, (t) => across(t, 10), [1, 1.5]), ...line(34, (t) => south(t, 9), [0.9, 1.4])]);
  grove('banana', 3.9, [...line(60, (t) => horizon(t, 4), [1.3, 2.1]), ...line(40, (t) => across(t, 5), [1, 1.6]), ...line(44, (t) => south(t, 5), [0.9, 1.4])]);
  // And far behind the river bank another row, hardly more than a shade in the haze.
  grove('coconut', 8.2, Array.from({ length: few(36) }, (_, i) => ({ x: -128 - r(0, 10), z: -50 + (i / few(36)) * 92 + r(-2, 2), y: 0, scale: r(1.4, 1.9) })));
  grove('coconut', 8.2, Array.from({ length: few(40) }, (_, i) => ({ x: -100 + (i / few(40)) * 130, z: 62 + r(0, 12), y: 0, scale: r(1.2, 1.7) })));
  // The lane runs on into the trees behind the last fence.
  const west = (count: number, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, () => ({ x: r(-92, -76), z: r(14, 30), scale: r(...scale) })).filter((p) => Math.abs(p.z - 17.7) > 1.6);
  grove('banana', 3.9, west(16, [0.9, 1.4]));
  grove('coconut', 8.2, west(14, [0.9, 1.3]));
  // Low thickets close the last gaps behind the rice.
  grove('bank', 2.1, [...line(70, (t) => horizon(t, 3), [2, 3.2])]);
  grove('areca', 8, [...line(24, (t) => horizon(t, 7), [1.1, 1.5]), ...line(20, (t) => south(t, 7), [0.9, 1.2])]);
  grove('nipa', 3.6, line(64, (t) => across(t, 1.2), [0.9, 1.4]));
  // Rừng tràm: slender paperbarks standing in the water.
  const barks = rooted(thinNear(b.textures.surface('palmbark', 1, { vertexColors: true, normalScale: new Vector2(0.45, 0.45), color: new Color(1.75, 1.7, 1.62) })));
  const kinds = [3, 8, 21].map((seed) => paperbark(seed, b.light));
  const standing: Spot[] = [];
  const paperbarks = (spots: Spot[]) => void standing.push(...spots);
  paperbarks(TRUNKS.map((p) => ({ ...p, y: WATER_LEVEL, turn: r(0, 6.3), scale: r(0.75, 1.2) })));
  // The forest goes on behind its edges, with thickets at its feet, so that no bare sky shows between the trunks.
  const edge = (count: number, deep: number, scale: [number, number]): Spot[] => Array.from({ length: few(count) }, (_, i) => {
    const t = (i + r(0, 1)) / few(count);
    const d = r(0, deep);
    const p = t < 0.5 ? { x: FOREST.x0 - 8 + t * 2 * (FOREST.x1 - FOREST.x0 + 16), z: FOREST.z0 - 0.8 - d } : t < 0.78 ? { x: FOREST.x0 - 0.8 - d, z: FOREST.z0 + ((t - 0.5) / 0.28) * (FOREST.z1 - FOREST.z0) } : { x: FOREST.x1 + 0.8 + d, z: FOREST.z0 + ((t - 0.78) / 0.22) * (FOREST.z1 - FOREST.z0 - 6) };
    return { ...p, scale: r(...scale) };
  });
  grove('tram', 8.4, edge(200, 15, [0.8, 1.35]));
  grove('bank', 2.1, edge(190, 5, [0.9, 1.7]));
  grove('nipa', 3.6, edge(110, 7, [0.6, 1.1]));
  // Behind all that a tall dark wall of leaves, for whoever looks straight through.
  grove('nipa', 3.6, edge(90, 3, [1.3, 1.9]).map((p) => ({ ...p, x: p.x + Math.sign(p.x - (FOREST.x0 + FOREST.x1) / 2) * 9, z: p.z < FOREST.z0 ? p.z - 13 : p.z })));
  grove('bank', 2.1, edge(80, 3, [2, 2.8]).map((p) => ({ ...p, z: p.z < FOREST.z0 ? p.z - 7 : p.z })));
  paperbarks(ISLETS.flatMap((i) => Array.from({ length: 5 }, (_, k) => ({ x: i.x + Math.cos(k * 1.3) * i.r * 0.5, z: i.z + Math.sin(k * 1.3) * i.r * 0.5, turn: r(0, 6.3), scale: r(0.8, 1.1) }))));
  // One beside every place where bees may hang their comb.
  paperbarks(WILD_PLACES.map((p, i) => { const islet = ISLETS[i >> 1]; const d = Math.hypot(p.x - islet.x, p.z - islet.z); return { x: p.x + ((islet.x - p.x) / d) * 0.34, z: p.z + ((islet.z - p.z) / d) * 0.34, turn: i, scale: 1 }; }));
  grove('bank', 2.1, ISLETS.flatMap((i) => Array.from({ length: 9 }, (_, k) => ({ x: i.x + Math.cos(k * 0.7) * i.r * 0.95, z: i.z + Math.sin(k * 0.7) * i.r * 0.95, scale: r(0.5, 0.9) }))));
  for (const [tree, { high, spots }] of groves) b.scatter(treePicture(tree, high), tree === 'tram' ? shaded : painted, spots);
  kinds.forEach(({ trunk, crown }, k) => {
    const mine = standing.filter((_, i) => i % kinds.length === k);
    b.scatter(trunk, barks, mine, true, 0.1);
    b.scatter(crown, cards, mine, true, 0.1);
  });
  // Wide crowns would hang over the canal and the way into the forest, and boats pass there.
  const offCanal = (p: Point) => !inside(CANAL_WEST, p, -2.6) && !inside(FOREST_MOUTH, p, -2.4);
  const tree = fruitTree(12);
  const treeSpots: Spot[] = [...bank(150, 4, 22, [1.1, 2.1]), ...behind(44, 29, 42, [1.1, 1.9]), ...ORCHARD.map((p, i) => ({ ...p, scale: 0.78 + (i % 3) * 0.08 }))].filter(offCanal);
  b.scatter(tree.trunk, thinNear(b.textures.surface('palmbark', 1, { vertexColors: true, color: '#c9b9a0' })), treeSpots);
  b.scatter(tree.crown, cards, treeSpots);
  const shrub = bush(3);
  // Clipped by nobody: every bush has its own size and its own place in the row, and some have no flowers today.
  const hedge: Spot[] = HEDGE.map((p) => ({ x: p.x + r(-0.12, 0.12), z: p.z + r(-0.14, 0.14), scale: r(0.42, 0.68), turn: r(0, 6.3) }));
  b.scatter(shrub.leaves, cards, [
    ...bank(170, 1.5, 16, [0.9, 1.9]).filter(offCanal),
    ...behind(60, 27.6, 36, [0.8, 1.6]), ...line(90, (t) => horizon(t, 5), [1.8, 3]), ...line(60, (t) => across(t, 6), [1.3, 2.4]).filter(offCanal), ...line(70, (t) => south(t, 6), [1, 1.9]),
    ...hedge,
  ]);
  b.brush.push(...HEDGE);
  b.scatter(shrub.flowers, flower, hedge.filter((_, i) => (i * 7) % 10 < 6), false);

  const floating: Spot[] = [];
  for (let tries = 0; tries < 9000 && floating.length < few(44); tries++) {
    // Drifts of hyacinth gather in clumps near the banks.
    const center = random(Math.floor(tries / 9) + 500);
    const p = { x: center(-15, 15) + r(-1.6, 1.6), z: center(-20, 14) + r(-1.2, 1.2) };
    if (shore(p) > 0.45 && shore(p) < 1.6 && !(Math.abs(p.x - BRIDGE.x) < 1) && !(p.x < -9 && p.z > 3.2 && p.z < 10.5)) {
      floating.push({ ...p, y: WATER_LEVEL - 0.1, scale: r(0.45, 0.95), turn: r(0, 6.3) });
    }
  }
  // In the forest they lie in the still water between the trunks.
  const still: Spot[] = [];
  for (let tries = 0; still.length < few(84); tries++) {
    const center = random(Math.floor(tries / 4) + 900);
    const p = { x: center(FOREST.x0, FOREST.x1) + r(-1.5, 1.5), z: center(FOREST.z0, FOREST.z1 + 4) + r(-1.2, 1.2) };
    if (shore(p) > 0.5) still.push({ ...p, y: WATER_LEVEL - 0.1, scale: r(0.6, 1.1), turn: r(0, 6.3) });
  }
  const raft = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: DoubleSide });
  raft.defines = { ...raft.defines, AFLOAT: '' };
  for (const some of [floating, still]) b.floats.push(...b.scatter(hyacinth(b.light), raft, some.map((p) => ({ ...p, y: p.y! + 0.1, scale: p.scale! * 1.25 })), false));
}

export function sowGrass(b: Builder): void {
  const r = random(31);
  const near: Spot[] = [];
  const tall: Spot[] = [];
  for (let i = 0; i < 64000; i++) {
    const p = { x: r(-30, 30), z: r(-15.3, 27.5) };
    if (Math.abs(p.x) > HALF_WIDTH && p.z < (p.x > 0 ? 3 : 15)) continue;
    const gap = shore(p);
    if (gap > 0.12 || r() < nearPath(p) * 1.4) continue;
    // Up to the edge of a bed the grass is kept short, and hangs over it a little.
    const plot = p.z < 2 ? plotGap(p) : 9;
    if (plot < 0.73) continue;
    if (plot < 0.9) { if (near.length < (b.light ? 6200 : 21000)) near.push({ ...p, scale: r(0.3, 0.55) }); continue; }
    if (WALLS.some((b) => p.x > b.x0 - 0.1 && p.x < b.x1 + 0.1 && p.z > b.z0 - 0.1 && p.z < b.z1 + 0.1)) continue;
    if (p.x > PORCH.x0 - 0.1 && p.x < PORCH.x1 + 0.1 && p.z > HOUSE.z0 && p.z < PORCH.z1 + 0.1) continue;
    if (gap > -0.45 && r() < (b.light ? 0.16 : 0.5)) tall.push({ ...p, scale: r(0.7, 1.3) });
    else if (near.length < (b.light ? 6200 : 21000)) near.push({ ...p, scale: r(0.6, 1.3) });
  }
  // The verge along the lane to the market, trodden bare in front of the stalls.
  for (let i = 0; i < (b.light ? 3600 : 15000); i++) {
    const p = { x: r(-66, -30), z: r(14.8, 27) };
    const gap = shore(p);
    if (gap > 0.1 || r() < nearPath(p) * 1.4 || STALLS.some((s) => Math.abs(s.x - p.x) < 1.5 && p.z > s.z - 1.5 && p.z < s.z + 1.4) || (p.z > 18.4 && p.z < 20 && r() < 0.7)) continue;
    (gap > -0.45 && r() < 0.5 ? tall : near).push({ ...p, scale: r(0.6, 1.3) });
  }
  const blades = leaves(0.05, 0.3, { roughness: 0.8 });
  for (const [spots, seed, high, lean] of [[near, 1, 0.19, 0.15], [tall, 2, 0.5, 0.2]] as const) {
    for (const mesh of b.scatter(grassTuft(seed, high), blades, spots, false, lean, grassTuft(seed, high, true))) {
      b.unmirrored.push(mesh);
      mesh.renderOrder = 1.5;
    }
  }
  // Daisies along the banks, the hedge and the fences, where the sickle seldom comes.
  const wild = near.filter((p, i) => i % 7 === 0 && (shore(p) > -1.3 || HEDGE.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < 1.3))).slice(0, b.light ? 130 : 320);
  b.unmirrored.push(...b.scatter(daisies(5), blades, wild.map((p) => ({ ...p, scale: 1 + ((p.x * 7.3) % 1) * 0.3 })), false));
}
