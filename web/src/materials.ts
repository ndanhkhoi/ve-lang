import {
  BufferAttribute, type BufferGeometry, DoubleSide, type Material, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, ShaderChunk, TextureLoader, Vector2, type LoadingManager,
  type MeshStandardMaterialParameters, type Object3D, Texture, type WebGLProgramParametersWithUniforms,
} from 'three';
import { share } from './look';
import { PUSH, touch, WAVES } from './touch';


const WIND = /* glsl */ `
#include <begin_vertex>
#ifdef USE_INSTANCING
  mat4 stand = modelMatrix * instanceMatrix;
#else
  mat4 stand = modelMatrix;
#endif
vec3 root = stand[3].xyz;
float bend = swing * pow(max(position.y, 0.0) / swingHeight, 1.6);
float gust = gustAt(root.xz);
// Leaning with the gust, and trembling the faster the harder it blows.
vec2 blown = vec2(0.86, 0.5) * gust * gust * 0.75 + gust * vec2(
  sin(worldTime * (1.3 + wind * 0.5) + root.x * 0.6 + root.z * 0.4 + position.x * 0.7),
  0.7 * cos(worldTime * (1.05 + wind * 0.5) + root.z * 0.7 + position.z * 0.9)) * 0.75;
transformed.xz += bend * (blown * mat2(stand[0].xz, stand[2].xz)) / dot(stand[0].xyz, stand[0].xyz);
${PUSH}`;

/** What comes right up to the camera thins out to nothing, so a tree never blocks the view of the player. */
export function clearView(shader: WebGLProgramParametersWithUniforms): void {
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
    float grainy = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (vFogDepth < 2.6 && (vFogDepth - 1.1) / 1.5 < grainy) discard;
    #include <map_fragment>`);
}

/** The same for trunks. */
export function thinNear(material: MeshStandardMaterial): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => { share(shader); clearView(shader); };
  material.customProgramCacheKey = () => 'trunk';
  return material;
}

/** Makes a plant's surface bend in the wind and give way to whoever walks through it. */
function sway(shader: WebGLProgramParametersWithUniforms, swing: number, height: number): void {
  share(shader);
  Object.assign(shader.uniforms, { swing: { value: swing }, swingHeight: { value: height }, walkers: touch.walkers });
  clearView(shader);
  shader.vertexShader = `uniform float swing, swingHeight;\nuniform vec2 walkers[2];\n${shader.vertexShader}`.replace('#include <begin_vertex>', WIND);
}

/** The same for a scanned plant, whose shape has to be in metres and stand at the origin. */
export function giveSway(material: Material, swing: number, height: number): void {
  material.onBeforeCompile = (shader) => sway(shader, swing, height);
  material.customProgramCacheKey = () => 'scanned plant';
}

/** Painted leaves that sway: `swing` metres at `height` metres above the ground. */
export function leaves(swing: number, height: number, options: MeshStandardMaterialParameters = {}): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.62, ...options });
  material.onBeforeCompile = (shader) => {
    sway(shader, swing, height);
    // Sunlight passes through a leaf: its shaded side glows a little.
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(0.9, 1.0, 0.45) * 0.07 * saturate(dot(-normal, directionalLights[0].direction));
      #endif
      // Without this, rough leaves seen edge-on shine white with the sky.
      reflectedLight.indirectSpecular *= 0.25;`);
    // Cards of foliage are lit as one round mass, whichever side of a card is seen.
    if (options.map) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  material.customProgramCacheKey = () => (options.map ? 'foliage' : 'leaves');
  return material;
}

/** Replaces a picture by one of half the width and height, which takes a quarter of the graphics memory. */
function halve(texture: Texture): void {
  const image = texture.image as HTMLImageElement | ImageBitmap;
  const canvas = document.createElement('canvas');
  canvas.width = image.width / 2;
  canvas.height = image.height / 2;
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  if ('close' in image) image.close();
  texture.source.data = canvas as unknown as HTMLImageElement;
  texture.needsUpdate = true;
}

/** Halves every large picture on a loaded model. */
export function halvePictures(model: Object3D): void {
  const done = new Set<string>();
  model.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    for (const material of [node.material].flat()) {
      for (const value of Object.values(material)) {
        if (!(value instanceof Texture) || done.has(value.source.uuid) || (value.image as { width?: number })?.width! < 512) continue;
        done.add(value.source.uuid);
        halve(value);
      }
    }
  });
}

export class Textures {
  private loader: TextureLoader;
  private sources = new Map<string, Texture>();

  /** `small` halves every picture: a phone has room for about a quarter of the graphics memory. */
  constructor(manager: LoadingManager, private small: boolean) {
    this.loader = new TextureLoader(manager);
  }

  /** One picture is decoded and uploaded once, however many surfaces show it at different sizes. */
  load(file: string, color = false): Texture {
    let first = this.sources.get(file);
    if (!first) {
      first = this.loader.load(`textures/${file}.webp`, (texture) => {
        if (!this.small) return;
        halve(texture);
      });
      first.wrapS = first.wrapT = RepeatWrapping;
      first.anisotropy = this.small ? 2 : 8;
      if (color) first.colorSpace = SRGBColorSpace;
      this.sources.set(file, first);
      return first;
    }
    const copy = first.clone();
    // The picture may still be on its way; the source is shared, so it arrives for every copy.
    copy.source = first.source;
    return copy;
  }

  /** A scanned surface; `metres` is the size of one repeat when uvs are in metres. */
  surface(name: string, metres = 1, options: MeshStandardMaterialParameters = {}): MeshStandardMaterial {
    const arm = this.load(`${name}_arm`);
    const material = new MeshStandardMaterial({
      map: this.load(`${name}_color`, true), normalMap: this.load(`${name}_normal`), roughnessMap: arm, aoMap: arm, ...options,
    });
    for (const texture of [material.map!, material.normalMap!, arm]) texture.repeat.setScalar(1 / metres);
    return material;
  }
}

/**
 * The land: grass, trodden yard and wet mud blended by the `ground` attribute (x = yard, y = mud).
 * A second, much larger reading of the grass picture hides the repeats.
 */
export function landMaterial(textures: Textures): MeshStandardMaterial {
  const material = textures.surface('grass', 2.6, { roughness: 1 });
  const extra = {
    yardMap: { value: textures.load('yard_color', true) }, yardNormal: { value: textures.load('yard_normal') },
    mudMap: { value: textures.load('mud_color', true) }, mudNormal: { value: textures.load('mud_normal') },
  };
  material.onBeforeCompile = (shader) => {
    share(shader);
    Object.assign(shader.uniforms, extra);
    shader.vertexShader = `attribute vec2 ground;\nvarying vec2 vGround;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = ground;');
    shader.fragmentShader = `uniform sampler2D yardMap, yardNormal, mudMap, mudNormal;\nvarying vec2 vGround;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 far = texture2D(map, vMapUv * 0.17).rgb;
        vec3 grass = texture2D(map, vMapUv).rgb * vec3(0.66, 0.92, 0.5) * (0.6 + 1.5 * far.g);
        // Delta soil is grey-brown silt; the scan is redder and speckled with weeds, so most of its colour is replaced.
        vec3 scan = texture2D(yardMap, vMapUv * 1.1, 0.8).rgb;
        vec3 yard = mix(scan, dot(scan, vec3(0.45, 0.45, 0.1)) * vec3(1.42, 1.14, 0.8), 0.78) * (0.82 + 0.7 * far.r);
        vec3 mud = texture2D(mudMap, vMapUv * 1.2).rgb * 0.62;
        float patchy = (far.r - 0.3) * 0.45;
        float yardPart = smoothstep(0.3, 0.7, vGround.x + patchy * step(0.01, vGround.x));
        float mudPart = smoothstep(0.25, 0.75, vGround.y);
        diffuseColor.rgb *= mix(mix(grass, yard, yardPart), mud, mudPart);`)
      .replace('#include <normal_fragment_maps>', ShaderChunk.normal_fragment_maps.replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        `vec3 mapN = mix(mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(yardNormal, vNormalMapUv * 1.1).xyz, yardPart),
          texture2D(mudNormal, vNormalMapUv * 1.2).xyz, mudPart) * 2.0 - 1.0;`))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, mudPart * 0.8);');
  };
  return material;
}

/** Brown canal water with two layers of ripples. */
export function waterMaterial(ripples: Texture): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: '#54502c', roughness: 0.09, metalness: 0, normalMap: ripples, normalScale: new Vector2(0.13, 0.13), transparent: true, opacity: 0.93,
    envMapIntensity: 0.8,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { rings: touch.rings, raining: touch.raining, body: touch.body });
    share(shader);
    // Near the horizon the canal mirrors the trees on the far bank, which the sky picture knows nothing about.
    const mirror = /* glsl */ `#include <lights_fragment_end>
      vec3 bounced = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
      reflectedLight.indirectSpecular *= mix(vec3(0.16, 0.21, 0.1), vec3(0.92, 0.96, 0.98), smoothstep(0.1, 0.42, bounced.y));`;
    // Three readings at sizes that never line up hide the repeats; far away the ripples flatten out.
    shader.fragmentShader = `uniform float raining;\nuniform vec4 body;\nuniform vec4 rings[${touch.rings.value.length}];\n${shader.fragmentShader}`.replace('void main() {', `${WAVES}\nvoid main() {`).replace('#include <normal_fragment_maps>',
      ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv ).xyz',
        `mix((texture2D(normalMap, vNormalMapUv + worldTime * vec2(0.008, 0.013)).xyz + texture2D(normalMap, vNormalMapUv.yx * 0.43 - worldTime * vec2(0.006, -0.009)).xyz
          + texture2D(normalMap, mat2(0.8, 0.6, -0.6, 0.8) * vNormalMapUv * 0.19 + worldTime * 0.003).xyz) / 3.0, vec3(0.5, 0.5, 1.0), smoothstep(8.0, 45.0, length(vViewPosition)) * 0.75)`) + /* glsl */ `
      vec2 slope = ringSlope(vFogPlace.xz) * 1.2 + bodySlope(vFogPlace.xz);
      if (raining > 0.0 && vFogDepth < 24.0) slope += dropSlope(vFogPlace.xz) * 1.1 * (1.0 - vFogDepth / 24.0);
      // Gusts ruffle the canal in moving patches; between them it lies smooth and mirrors the bank.
      normal = normalize(mix(nonPerturbedNormal, normal, 0.45 + 0.9 * gustAt(vFogPlace.xz)));
      normal = normalize(normal - mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y));`).replace('#include <lights_fragment_end>', mirror)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float foam = foamAt(vFogPlace.xz);
      diffuseColor = vec4(mix(diffuseColor.rgb, vec3(0.62, 0.6, 0.48), foam * 0.8), min(1.0, diffuseColor.a + foam));`);
  };
  return material;
}

/** A packed model's shape, unpacked to metres so its own height can be read while drawing. */
export function inMetres(node: Mesh): BufferGeometry {
  const geometry = node.geometry.clone() as BufferGeometry;
  for (const name of ['position', 'normal', 'tangent']) {
    const packed = geometry.attributes[name];
    if (!packed) continue;
    const plain = new Float32Array(packed.count * packed.itemSize);
    for (let i = 0; i < packed.count; i++) for (let k = 0; k < packed.itemSize; k++) plain[i * packed.itemSize + k] = packed.getComponent(i, k);
    geometry.setAttribute(name, new BufferAttribute(plain, packed.itemSize));
  }
  geometry.applyMatrix4(node.matrixWorld);
  geometry.computeBoundingBox();
  return geometry;
}
