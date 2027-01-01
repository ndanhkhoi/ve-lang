import {
  DoubleSide, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, ShaderChunk, TextureLoader, Vector2, type LoadingManager,
  type MeshStandardMaterialParameters, type Texture,
} from 'three';

/** Seconds since the start, shared by everything that sways or flows. */
export const clock = { value: 0 };

const WIND = /* glsl */ `
#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
  vec3 root = modelMatrix[3].xyz;
#endif
float bend = swing * pow(max(position.y, 0.0) / swingHeight, 1.6);
float gust = 0.6 + 0.4 * sin(time * 0.37 + root.x * 0.11);
transformed.x += bend * gust * sin(time * 1.3 + root.x * 0.6 + root.z * 0.4 + position.x * 0.7);
transformed.z += bend * gust * 0.7 * cos(time * 1.05 + root.z * 0.7 + position.z * 0.9);
`;

/** Painted leaves that sway: `swing` metres at `height` metres above the ground. */
export function leaves(swing: number, height: number, options: MeshStandardMaterialParameters = {}): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.62, ...options });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { time: clock, swing: { value: swing }, swingHeight: { value: height } });
    shader.vertexShader = `uniform float time, swing, swingHeight;\n${shader.vertexShader}`.replace('#include <begin_vertex>', WIND);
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

export class Textures {
  private loader: TextureLoader;

  constructor(manager: LoadingManager) {
    this.loader = new TextureLoader(manager);
  }

  load(file: string, color = false): Texture {
    const texture = this.loader.load(`textures/${file}.webp`);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = 8;
    if (color) texture.colorSpace = SRGBColorSpace;
    return texture;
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
    Object.assign(shader.uniforms, extra);
    shader.vertexShader = `attribute vec2 ground;\nvarying vec2 vGround;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = ground;');
    shader.fragmentShader = `uniform sampler2D yardMap, yardNormal, mudMap, mudNormal;\nvarying vec2 vGround;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 far = texture2D(map, vMapUv * 0.17).rgb;
        vec3 grass = texture2D(map, vMapUv).rgb * vec3(0.66, 0.92, 0.5) * (0.6 + 1.5 * far.g);
        vec3 yard = texture2D(yardMap, vMapUv * 1.1).rgb * vec3(1.0, 1.04, 1.05) * (0.8 + 0.9 * far.r);
        vec3 mud = texture2D(mudMap, vMapUv * 1.2).rgb * 0.62;
        float patchy = (far.r - 0.3) * 0.9;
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
    shader.uniforms.time = clock;
    // Three readings at sizes that never line up hide the repeats; far away the ripples flatten out.
    shader.fragmentShader = `uniform float time;\n${shader.fragmentShader}`.replace('#include <normal_fragment_maps>',
      ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv ).xyz',
        `mix((texture2D(normalMap, vNormalMapUv + time * vec2(0.008, 0.013)).xyz + texture2D(normalMap, vNormalMapUv.yx * 0.43 - time * vec2(0.006, -0.009)).xyz
          + texture2D(normalMap, mat2(0.8, 0.6, -0.6, 0.8) * vNormalMapUv * 0.19 + time * 0.003).xyz) / 3.0, vec3(0.5, 0.5, 1.0), smoothstep(8.0, 45.0, length(vViewPosition)) * 0.75)`));
  };
  return material;
}
