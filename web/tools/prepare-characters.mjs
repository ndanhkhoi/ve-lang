// Shrinks the dressed characters for the web: fewer triangles, smaller pictures, only the clips the game plays.
// They come from tools/tailor.py and tools/paint-outfits.py (art/characters/painted); results go to web/public/characters. Neither is ever published as it is.
// Run: node tools/prepare-characters.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const SOURCE = new URL('../../art/characters/source/', import.meta.url).pathname;
const PAINTED = new URL('../../art/characters/painted/', import.meta.url).pathname;
const TARGET = new URL('../public/characters/', import.meta.url).pathname;
const CAST = ['player', 'bac-ba', 'ti', 'ma', 'ba'];
const CLIPS = [
  'breathing_idle', 'neutral_idle', 'standing_idle', 'happy_idle', 'bored_idle', 'standard_walk', 'slow_run', 'waving', 'cheering', 'thankful', 'head_nod_yes',
];

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder,
});

function triangles(document) {
  return document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives())
    .reduce((sum, primitive) => sum + (primitive.getIndices()?.getCount() ?? 0) / 3, 0);
}

await Promise.all(CAST.map(async (role) => {
  const document = await io.read(`${PAINTED}${role}.glb`);
  const before = triangles(document);
  await document.transform(
    dedup(), weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 24000 / before, error: 0.0015 }),
    // A phone pays for the decoded size of every picture. The old bump map hardly shows under the painted face.
    (doc) => doc.getRoot().listMaterials().forEach((m) => m.setNormalTexture(null)),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 84 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [256, 256], pattern: /hair|ponytail|khan|ribbon/ }),
    prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  await io.write(`${TARGET}${role}.glb`, document);
  console.log(role, before, '->', triangles(document));
}));

const moves = await io.read(`${SOURCE}animations.glb`);
for (const clip of moves.getRoot().listAnimations()) {
  if (CLIPS.includes(clip.getName())) continue;
  for (const part of [...clip.listChannels(), ...clip.listSamplers()]) part.dispose();
  clip.dispose();
}
await moves.transform(resample(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(`${TARGET}moves.glb`, moves);
