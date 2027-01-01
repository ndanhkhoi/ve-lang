// Packs the finished models in art/models/done for the game: WebP pictures, meshopt geometry. Usage: node tools/prepare-models.mjs
import { readdirSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const FROM = new URL('../../art/models/done/', import.meta.url).pathname;
const TO = new URL('../public/models/', import.meta.url).pathname;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const file of readdirSync(FROM).filter((name) => name.endsWith('.glb'))) {
  const model = await io.read(FROM + file);
  await model.transform(dedup(), weld(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 84 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(TO + file, model);
  console.log(file);
}
