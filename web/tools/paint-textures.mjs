// Turns scanned surfaces into ones that look painted: specks go, broad shapes and colour stay. They then sit beside softly drawn people.
// Reads the scans from art/textures-quet, writes public/textures. Run before prepare-light.mjs: node tools/paint-textures.mjs
import { readdirSync } from 'node:fs';
import sharp from 'sharp';

const [from, to] = ['../../art/textures-quet/', '../public/textures/'].map((path) => new URL(path, import.meta.url).pathname);
/** How wide the brush is, and how much of the scan still shows through it. */
const BRUSH = { grass: [7, 0.25], yard: [9, 0.2], mud: [9, 0.3], soil: [9, 0.3], thatch: [5, 0.45], planks: [5, 0.4], palmbark: [5, 0.4], bamboo: [5, 0.4] };
const EDGE = 24;

for (const file of readdirSync(from).filter((name) => name.endsWith('.webp'))) {
  const [, name, kind] = /^(\w+?)_(\w+)\.webp$/.exec(file);
  const [brush, left] = BRUSH[name] ?? [5, 0.4];
  const { width, height } = await sharp(from + file).metadata();
  // The picture repeats, so the brush has to run on over its edges.
  const wide = await sharp(from + file).removeAlpha().extend({ top: EDGE, bottom: EDGE, left: EDGE, right: EDGE, extendWith: 'repeat' }).png().toBuffer();
  const cut = { left: EDGE, top: EDGE, width, height };
  const raw = (image) => image.extract(cut).raw().toBuffer();
  const plain = await raw(sharp(wide));
  const strokes = await sharp(wide).median(brush).png().toBuffer();
  const painted = await raw(kind === 'color' ? sharp(await sharp(strokes).median(brush).png().toBuffer()) : sharp(strokes).blur(1.2));
  const keep = kind === 'color' ? left : left * 0.6;
  for (let i = 0; i < painted.length; i++) painted[i] = painted[i] * (1 - keep) + plain[i] * keep;
  await sharp(painted, { raw: { width, height, channels: 3 } }).webp({ quality: 88 }).toFile(to + file);
}
