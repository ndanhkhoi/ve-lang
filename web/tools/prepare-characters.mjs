// Packs the people made from the designer's pictures (tools/model3d/person.py) and the clips the game plays for the web.
// Results go to web/public/characters, which only enters the repository locked (tools/lock-characters.sh).
// Run: node tools/prepare-characters.mjs
import { existsSync, readdirSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, resample, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const SOURCE = new URL('../../art/characters/source/', import.meta.url).pathname;
const TARGET = new URL('../public/characters/', import.meta.url).pathname;
const CLIPS = [
  'breathing_idle', 'neutral_idle', 'standing_idle', 'happy_idle', 'bored_idle', 'standard_walk', 'slow_run', 'waving', 'cheering', 'thankful', 'head_nod_yes',
];

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder,
});

function triangles(document) {
  return document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives())
    .reduce((sum, primitive) => sum + (primitive.getIndices()?.getCount() ?? 0) / 3, 0);
}

const MADE = new URL('../../art/characters/made/', import.meta.url).pathname;
for (const file of existsSync(MADE) ? readdirSync(MADE).filter((name) => name.endsWith('.glb')) : []) {
  const document = await io.read(MADE + file);
  await document.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 88 }), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(TARGET + file, document);
  console.log(file, triangles(document));
}

const moves = await io.read(`${SOURCE}animations.glb`);
for (const clip of moves.getRoot().listAnimations()) {
  if (CLIPS.includes(clip.getName())) continue;
  for (const part of [...clip.listChannels(), ...clip.listSamplers()]) part.dispose();
  clip.dispose();
}
await moves.transform(resample(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(`${TARGET}moves.glb`, moves);
