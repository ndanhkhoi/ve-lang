// Makes the light copies phones load: fewer triangles and smaller pictures of everything in public/models and public/characters.
// Results go to models-nhe and characters-nhe (the latter only enters the repository locked). Run after the other two: node tools/prepare-light.mjs
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const triangles = (model) => model.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives()).reduce((sum, part) => sum + (part.getIndices()?.getCount() ?? 0) / 3, 0);
/** Cut-out leaves lose their shape when simplified as hard as solid things. */
const LEAFY = ['fern_02', 'weed_plant_02', 'shrub_03', 'calathea_orbifolia_01'];
/** Whoever is always in front of the camera keeps more. */
const LEADS = ['player-nu', 'player-nam'];

for (const folder of ['models', 'characters']) {
  const [from, to] = [folder, `${folder}-nhe`].map((name) => new URL(`../public/${name}/`, import.meta.url).pathname);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to);
  for (const file of readdirSync(from).filter((name) => name.endsWith('.glb') && name !== 'moves.glb')) {
    const name = file.slice(0, -4);
    const model = await io.read(from + file);
    const before = triangles(model);
    const wanted = folder === 'characters' ? (LEADS.includes(name) ? 11000 : 6500) : Math.max(700, before * (LEAFY.includes(name) ? 0.55 : name === 'ghe-bac-ba' ? 0.2 : 0.3));
    const picture = folder === 'characters' ? (LEADS.includes(name) ? 1024 : 512) : 512;
    const ratio = Math.min(1, wanted / before);
    // The patches of a person's skin lie close together in the picture: a seam cut short would show the colour of its neighbour.
    await model.transform(dequantize(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: folder === 'characters' ? 0.004 : 0.02, lockBorder: folder === 'characters' }), prune({ keepLeaves: true }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82, resize: [picture, picture] }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await io.write(to + file, model);
    console.log(file, before, '->', triangles(model));
  }
}

// Scanned surfaces and painted leaves at half the size: a quarter of the download and of the graphics memory.
for (const folder of ['textures', 'plants']) {
  const [from, to] = [folder, `${folder}-nhe`].map((name) => new URL(`../public/${name}/`, import.meta.url).pathname);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to);
  for (const file of readdirSync(from).filter((name) => name.endsWith('.webp'))) {
    const picture = sharp(from + file);
    const { width, height } = await picture.metadata();
    await picture.resize(width / 2, height / 2).webp({ quality: file.includes('_normal') ? 78 : 82, alphaQuality: 90 }).toFile(to + file);
  }
}
