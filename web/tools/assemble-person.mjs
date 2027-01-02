// Writes one skinned person: the made body on the bones of an OpenGame skeleton, stretched to this body's own joints.
// Usage: node assemble-person.mjs FOLDER SKELETON.glb OUT.glb   (called by tools/model3d/person.py)
import { existsSync, readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { Matrix4, Quaternion, Vector3 } from 'three';

const [,, folder, skeleton, out] = process.argv;
const person = JSON.parse(readFileSync(`${folder}/person.json`, 'utf8'));
const read = (name, Kind) => { const b = readFileSync(`${folder}/${name}.bin`); return new Kind(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const document = await io.read(skeleton);
const root = document.getRoot();
for (const a of root.listAnimations()) { for (const part of [...a.listChannels(), ...a.listSamplers()]) part.dispose(); a.dispose(); }
const nodes = new Map(root.listNodes().filter((n) => n.getName().startsWith('mixamorig')).map((n) => [n.getName().replace(/^mixamorig:?/, ''), n]));
for (const n of root.listNodes()) if (n.getMesh()) n.dispose();
for (const m of root.listMeshes()) m.dispose();
for (const s of root.listSkins()) s.dispose();

const V = (a) => new Vector3(...a);
const turnOf = (n) => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(new Matrix4().fromArray(n.getWorldMatrix())));
const at = (name) => V(person.joints[name]);
const rest = new Map([...nodes].map(([name, n]) => [name, { turn: turnOf(n), at: V(n.getWorldTranslation()) }]));
const hips = nodes.get('Hips');
// The movements lift the hips in the skeleton's own size, so this body is measured in that size and the whole person scaled back.
const size = at('Hips').y / (rest.get('Hips').at.y / new Vector3().setFromMatrixScale(new Matrix4().fromArray(hips.getParentNode().getWorldMatrix())).y);

// Each bone keeps its own way of turning; limbs are swung to point where this body's limbs point. Neck and head are not: everybody is
// drawn upright, and a neck swung towards a joint guessed from the picture would throw the head back in every movement.
const NEXT = {};
for (const s of ['Left', 'Right']) Object.assign(NEXT, { [`${s}Shoulder`]: `${s}Arm`, [`${s}Arm`]: `${s}ForeArm`, [`${s}ForeArm`]: `${s}Hand`, [`${s}UpLeg`]: `${s}Leg`, [`${s}Leg`]: `${s}Foot`, [`${s}Foot`]: `${s}ToeBase` });
const bind = new Map();
// Parents first.
const deep = (n) => (n ? 1 + deep(n.getParentNode()) : 0);
for (const [name, { turn, at: was }] of [...rest].sort(([a], [b]) => deep(nodes.get(a)) - deep(nodes.get(b)))) {
  if (!person.joints[name]) continue;
  const next = NEXT[name];
  const swing = new Quaternion();
  if (next && rest.has(next)) {
    const from = rest.get(next).at.clone().sub(was).normalize();
    const to = at(next).sub(at(name)).normalize();
    // How deep a joint lies is only guessed from the picture. Legs therefore spread as drawn, but stand as straight from the side as the skeleton does.
    if (/Leg$|Foot$/.test(name)) { const keep = Math.sqrt(Math.max(1 - to.x ** 2, 0)) / Math.hypot(from.y, from.z); to.set(to.x, from.y * keep, from.z * keep); }
    swing.setFromUnitVectors(from, to);
  }
  if (/Hand$/.test(name)) swing.copy(bind.get(name.replace('Hand', 'ForeArm')).swing);
  bind.set(name, { turn: swing.clone().multiply(turn), swing, at: at(name) });
}
const armature = hips.getParentNode();
armature.setScale([size, size, size]).setTranslation([0, 0, 0]);
const upright = armature.getRotation();
for (const [name, b] of bind) {
  const node = nodes.get(name);
  const parentName = node.getParentNode().getName().replace(/^mixamorig:?/, '');
  const parent = bind.get(parentName) ?? { turn: new Quaternion(...upright), at: new Vector3() };
  node.setTranslation(b.at.clone().sub(parent.at).applyQuaternion(parent.turn.clone().invert()).divideScalar(size).toArray());
  node.setRotation(parent.turn.clone().invert().multiply(b.turn).toArray()).setScale([1, 1, 1]);
}
const buffer = root.listBuffers()[0];
const accessor = (array, type) => document.createAccessor().setArray(array).setType(type).setBuffer(buffer);
const skin = document.createSkin(person.name).setSkeleton(hips);
const inverse = [];
for (const name of person.bones) {
  skin.addJoint(nodes.get(name));
  const b = bind.get(name);
  inverse.push(...new Matrix4().compose(b.at, b.turn, new Vector3(size, size, size)).invert().elements);
}
skin.setInverseBindMatrices(accessor(new Float32Array(inverse), 'MAT4'));
const picture = document.createTexture('skin').setImage(readFileSync(`${folder}/skin.png`)).setMimeType('image/png');
const material = document.createMaterial('person').setBaseColorTexture(picture).setMetallicFactor(0).setRoughnessFactor(0.92);
const uv = read('uvs', Float32Array);
const primitive = document.createPrimitive().setMaterial(material).setIndices(accessor(read('faces', Uint32Array), 'SCALAR'))
  .setAttribute('POSITION', accessor(read('points', Float32Array), 'VEC3')).setAttribute('NORMAL', accessor(read('normals', Float32Array), 'VEC3')).setAttribute('TEXCOORD_0', accessor(uv, 'VEC2'))
  .setAttribute('JOINTS_0', accessor(read('joints', Uint16Array), 'VEC4')).setAttribute('WEIGHTS_0', accessor(read('weights', Float32Array), 'VEC4'));
// Closed eyes and a speaking mouth travel in the slot for glowing parts, which stays dark; web/src/people/actor.ts takes them from there.
if (existsSync(`${folder}/face.png`)) {
  material.setEmissiveTexture(document.createTexture('face').setImage(readFileSync(`${folder}/face.png`)).setMimeType('image/png'));
  primitive.setAttribute('_FACE', accessor(read('face', Float32Array), 'VEC3'));
}
const body = document.createNode(person.name).setMesh(document.createMesh(person.name).addPrimitive(primitive)).setSkin(skin);
root.listScenes()[0].addChild(body);
await document.transform(prune({ keepLeaves: true }));
await io.write(out, document);
console.log('ASSEMBLED', out, 'size', size.toFixed(3));
