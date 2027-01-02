import { BufferAttribute, type BufferGeometry, DataTexture, DoubleSide, LinearFilter, type LoadingManager, type Material, Mesh, MeshStandardMaterial, type MeshStandardMaterialParameters, RedFormat, RepeatWrapping, RGFormat, ShaderChunk, SRGBColorSpace, type Texture, TextureLoader, Vector2, Vector4, type WebGLProgramParametersWithUniforms } from 'three';
import { type Point, shore, WATER_LEVEL } from '../world/layout';
import { share } from './look';
import { Mirror } from './mirror';
import { DROPLETS, PUSH, touch, WAVES } from './touch';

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
    #ifdef PERSON
    if (vFogDepth < 2.1 && (vFogDepth - 1.3) / 0.8 < grainy) discard;
    #else
    if (vFogDepth < 2.6 && (vFogDepth - 1.1) / 1.5 < grainy) discard;
    #endif
    #include <map_fragment>`);
}

/** The same for trunks. */
export function thinNear(material: MeshStandardMaterial): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => { share(shader); clearView(shader); };
  material.defines = { ...material.defines, TRUNK: '' };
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
export function leaves(swing: number, height: number, options: MeshStandardMaterialParameters = {}, mass = !!options.map): MeshStandardMaterial {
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
    if (mass) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  material.customProgramCacheKey = () => (mass ? 'foliage' : 'leaves');
  return material;
}

/** Foliage whose feet stand in the river: bark is dark and smooth below the tide mark, green with moss just above it. */
export function rooted(material: MeshStandardMaterial): MeshStandardMaterial {
  const [before, key] = [material.onBeforeCompile, material.customProgramCacheKey()];
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float above = vFogPlace.y - ${WATER_LEVEL.toFixed(2)};
      diffuseColor.rgb *= mix(vec3(0.24, 0.25, 0.17), vec3(1.0), smoothstep(0.1, 0.5, above + 0.1 * sin(vFogPlace.x * 9.0 + vFogPlace.z * 7.0))) * mix(vec3(0.72, 0.86, 0.55), vec3(1.0), smoothstep(0.4, 1.3, above));`);
  };
  material.customProgramCacheKey = () => `rooted ${key}`;
  return material;
}

export class Textures {
  private loader: TextureLoader;
  private sources = new Map<string, Texture>();

  /** On a `small` device the loader swaps in pictures of half the size (tools/prepare-light.mjs). */
  constructor(manager: LoadingManager, private small: boolean) {
    this.loader = new TextureLoader(manager);
  }

  /** One picture is decoded and uploaded once, however many surfaces show it at different sizes. */
  load(file: string, color = false): Texture {
    let first = this.sources.get(file);
    if (!first) {
      first = this.loader.load(`${file.includes('/') ? '' : 'textures/'}${file}.webp`);
      first.wrapS = first.wrapT = RepeatWrapping;
      first.anisotropy = this.small ? 6 : 8;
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
  material.defines = { ...material.defines, OWN_WET: '' };
  const extra = {
    yardMap: { value: textures.load('yard_color', true) }, yardNormal: { value: textures.load('yard_normal') },
    mudMap: { value: textures.load('mud_color', true) }, mudNormal: { value: textures.load('mud_normal') },
  };
  material.onBeforeCompile = (shader) => {
    share(shader);
    Object.assign(shader.uniforms, extra);
    shader.vertexShader = `attribute vec2 ground;\nvarying vec2 vGround;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = ground;');
    Object.assign(shader.uniforms, Mirror.uniforms, { raining: touch.raining });
    shader.fragmentShader = `uniform sampler2D yardMap, yardNormal, mudMap, mudNormal, mirrorMap;\nuniform mat4 mirrorMatrix;\nuniform float mirrorOn, raining;\nvarying vec2 vGround;\n${shader.fragmentShader}`.replace('void main() {', `${DROPLETS}\nvoid main() {`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 far = texture2D(map, vMapUv * 0.17).rgb;
        vec3 grass = texture2D(map, vMapUv).rgb * vec3(0.43, 0.76, 0.38) * (0.6 + 1.5 * far.g);
        // Delta soil is grey-brown silt; the scan is redder and speckled with weeds, so most of its colour is replaced.
        vec3 scan = texture2D(yardMap, vMapUv * 1.1, 0.8).rgb;
        vec3 yard = mix(scan, dot(scan, vec3(0.45, 0.45, 0.1)) * vec3(1.62, 1.24, 0.8), 0.78) * (0.82 + 0.7 * far.r);
        vec3 mud = texture2D(mudMap, vMapUv * 1.2).rgb * 0.62;
        float patchy = (far.r - 0.3) * 0.45;
        float yardPart = smoothstep(0.3, 0.7, vGround.x + patchy * step(0.01, vGround.x));
        float mudPart = smoothstep(0.25, 0.75, vGround.y);
        diffuseColor.rgb *= mix(mix(grass, yard, yardPart), mud, mudPart);
        // Rain darkens bare earth and stands in the low spots.
        vec2 at = vFogPlace.xz;
        float hollow = sin(at.x * 1.1 + 1.3 * sin(at.y * 0.9)) * sin(at.y * 1.3 + 1.1 * sin(at.x * 0.7)) + 0.16 * sin(at.x * 5.1 + at.y * 3.3) + (scan.g - 0.3) * 0.5;
        float puddle = smoothstep(0.3, 1.0, wet) * yardPart * smoothstep(0.3, 0.54, hollow + 0.1 * (far.g - 0.3) + 0.05 * sin(at.x * 13.0 + 2.0 * sin(at.y * 9.0)));
        // The earth round the standing water is soaked as well.
        float soaked = smoothstep(0.3, 1.0, wet) * yardPart * smoothstep(-0.25, 0.4, hollow);
        diffuseColor.rgb *= 1.0 - wet * (0.24 + 0.2 * yardPart) - 0.3 * soaked - 0.1 * puddle;`)
      .replace('#include <normal_fragment_maps>', ShaderChunk.normal_fragment_maps.replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        `vec3 mapN = mix(mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(yardNormal, vNormalMapUv * 1.1).xyz, yardPart),
          texture2D(mudNormal, vNormalMapUv * 1.2).xyz, mudPart) * 2.0 - 1.0;
          // Standing water lies flat, but for the rings of falling drops.
          mapN = mix(mapN, vec3(0.0, 0.0, 1.0), puddle * 0.94);`))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, mudPart * 0.8);\nroughnessFactor = mix(roughnessFactor, mix(0.74, 0.08, puddle), wet * yardPart);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // Every puddle mirrors what stands behind it, more the flatter one looks at it; drops break the picture up.
        if (puddle > 0.0) {
          vec3 image = fogColor * 0.9;
          if (mirrorOn > 0.0) {
            vec4 seen = mirrorMatrix * vec4(vFogPlace, 1.0);
            vec2 shake = raining > 0.0 && vFogDepth < 16.0 ? dropSlope(vFogPlace.xz) * 0.07 : vec2(0.0);
            image = texture2D(mirrorMap, clamp(seen.xy / seen.w + shake, 0.002, 0.998)).rgb;
          }
          // A lamp on the porch would set the rim of the water on fire.
          reflectedLight.directSpecular *= 1.0 - 0.92 * smoothstep(0.0, 0.25, puddle);
          // Under a closed sky nothing blue is left to shine in it.
          float shine = dot(reflectedLight.indirectSpecular, vec3(0.3, 0.55, 0.15));
          reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, shine * vec3(1.02, 1.0, 0.95), puddle * (0.35 + 0.6 * raining));
          reflectedLight.indirectSpecular += image * vec3(0.9, 0.84, 0.74) * puddle * (0.42 + 0.6 * pow(1.0 - saturate(dot(geometryViewDir, normal)), 2.5));
        }`);
  };
  return material;
}

/** Where the banks are, as seen from the water: distance to the nearest bank in metres, -1 to 3, over the whole sheet of water. */
export function bankMap(x0: number, z0: number, wide: number, deep: number): { texture: DataTexture; area: Vector4 } {
  const [columns, rows] = [Math.round(wide * 2.5), Math.round(deep * 2.5)];
  const data = new Uint8Array(columns * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) data[j * columns + i] = Math.min(Math.max((shore({ x: x0 + ((i + 0.5) / columns) * wide, z: z0 + ((j + 0.5) / rows) * deep }) + 1) / 4, 0), 1) * 255;
  const texture = new DataTexture(data, columns, rows, RedFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, area: new Vector4(x0, z0, wide, deep) };
}

/** Something that stands or floats in the water: a round post, or a hull `long` and `wide` from its middle that lies along `turn`. */
export type Standing = Point & { wide: number; long?: number; turn?: number };
/** How near the water is to whatever stands in it, 0 to 2 metres: `always` in the red part, `trading` boats in the green one. */
export function standingMap(x0: number, z0: number, wide: number, deep: number, always: Standing[], trading: Standing[]): { texture: DataTexture; area: Vector4 } {
  const fine = 5;
  const [columns, rows] = [wide * fine, deep * fine];
  const data = new Uint8Array(columns * rows * 2).fill(255);
  [always, trading].forEach((things, part) => things.forEach(({ x, z, wide: w, long = w, turn = 0 }) => {
    const reach = (Math.max(w, long) + 2) * fine;
    const [ci, cj] = [(x - x0) * fine, (z - z0) * fine];
    for (let j = Math.max(0, Math.ceil(cj - reach)); j < Math.min(rows, cj + reach); j++) for (let i = Math.max(0, Math.ceil(ci - reach)); i < Math.min(columns, ci + reach); i++) {
      const [dx, dz] = [(i + 0.5 - ci) / fine, (j + 0.5 - cj) / fine];
      const along = Math.abs(dx * Math.sin(turn) + dz * Math.cos(turn));
      // A hull draws in towards both ends.
      const half = long > w ? w * (1 - 0.8 * Math.min(along / long, 1) ** 2.6) : 0;
      const gap = long > w ? Math.hypot(Math.max(0, along - long), Math.max(0, Math.abs(dx * Math.cos(turn) - dz * Math.sin(turn)) - half)) : Math.hypot(dx, dz) - w;
      const at = (j * columns + i) * 2 + part;
      data[at] = Math.min(data[at], Math.max(0, (gap + 0.2) / 2.2) * 255);
    }
  }));
  const texture = new DataTexture(data, columns, rows, RGFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, area: new Vector4(x0, z0, wide, deep) };
}

/** Green-brown canal water: clear and warm over the shallows, with a thin moving line of foam at the bank and wind patches further out. */
export function waterMaterial(ripples: Texture, banks: ReturnType<typeof bankMap>, standing: ReturnType<typeof standingMap>): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: '#625848', roughness: 0.09, metalness: 0, normalMap: ripples, normalScale: new Vector2(0.2, 0.2), transparent: true, opacity: 0.93,
    envMapIntensity: 0.8,
  });
  material.defines = { ...material.defines, OWN_WET: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { rings: touch.rings, raining: touch.raining, body: touch.body, boat: touch.boat, banks: { value: banks.texture }, bankArea: { value: banks.area }, standing: { value: standing.texture }, standingArea: { value: standing.area }, trading: touch.trading }, Mirror.uniforms);
    share(shader);
    // Near the horizon the canal mirrors the trees on the far bank, which the sky picture knows nothing about.
    const mirror = /* glsl */ `#include <lights_fragment_end>
      vec3 bounced = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
      if (mirrorOn > 0.0) {
        vec4 seen = mirrorMatrix * vec4(vFogPlace, 1.0);
        vec3 level = inverseTransformDirection(normal, viewMatrix);
        vec2 spot = clamp(seen.xy / seen.w + level.xz * vec2(0.05, 0.075), 0.002, 0.998);
        float glance = pow(1.0 - saturate(dot(geometryViewDir, normal)), 3.0);
        // Silt under the surface keeps its own colour; the flatter the look, the more of the bank is in it.
        // The big river is thick with silt and keeps a blurred picture only.
        float silt = smoothstep(-30.0, -36.0, vFogPlace.x) * smoothstep(-28.0, -24.0, vFogPlace.z);
        vec3 image = texture2D(mirrorMap, spot).rgb;
        if (silt > 0.0) image = mix(image, (image + texture2D(mirrorMap, clamp(spot + vec2(0.012, 0.007), 0.002, 0.998)).rgb + texture2D(mirrorMap, clamp(spot - vec2(0.011, 0.009), 0.002, 0.998)).rgb + texture2D(mirrorMap, clamp(spot + vec2(-0.006, 0.015), 0.002, 0.998)).rgb) * 0.25 * vec3(0.9, 0.82, 0.68), silt);
        // The side of a ripple that leans away shows the bright sky, the near side the silt below.
        float tilt = dot(level.xz, normalize(cameraPosition.xz - vFogPlace.xz));
        image *= clamp(1.0 - 3.4 * tilt * (1.0 - 0.8 * raining) * (1.0 - smoothstep(20.0, 55.0, vFogDepth)), 0.5, 1.75);
        // Brown water never gives the blue of the sky back whole.
        image = mix(image, dot(image, vec3(0.3, 0.55, 0.15)) * vec3(1.0, 0.99, 0.95), 0.18);
        // The rice stands in a hand's breadth of muddy water, which shows more of its bed than of the sky.
        image *= mix(vec3(1.0), vec3(0.62, 0.58, 0.46), smoothstep(29.0, 32.0, vFogPlace.x));
        reflectedLight.indirectSpecular = image * vec3(0.96, 1.0, 0.88) * (0.24 + 0.62 * glance) * (1.0 - 0.4 * shallow) * (1.0 - 0.45 * smoothstep(0.4, 0.0, post)) * (1.0 - 0.86 * duckweed);
        // Crests that catch the sun blink in scattered points.
        vec3 half_ = normalize(normalize(cameraPosition - vFogPlace) + sunWay);
        float blink = pow(saturate(dot(inverseTransformDirection(normalize(mix(nonPerturbedNormal, normal, 2.2)), viewMatrix), half_)), 420.0);
        reflectedLight.directSpecular += glow * blink * 2.6 * (1.0 - raining) * smoothstep(0.05, 0.3, sunWay.y);
        reflectedLight.indirectDiffuse *= 1.0 - 0.45 * glance;
      } else {
        // Without a mirror the water still knows what stands round it: dark trees low down, the bright haze of the sky above them.
        float glance = pow(1.0 - saturate(dot(geometryViewDir, normal)), 3.0);
        float crowns = 0.16 + 0.05 * sin(vFogPlace.x * 0.7 + bounced.x * 9.0) + 0.04 * sin(vFogPlace.z * 0.9 + bounced.z * 13.0);
        vec3 image = mix(fogColor * vec3(0.2, 0.27, 0.13), fogColor * vec3(0.52, 0.56, 0.58), smoothstep(crowns - 0.1, crowns + 0.5, bounced.y));
        reflectedLight.indirectSpecular = image * (0.24 + 0.62 * glance) * (1.0 - 0.4 * shallow);
        reflectedLight.indirectDiffuse *= 1.0 - 0.45 * glance;
      }`;
    // Four readings at sizes and turns that never line up, bent by slow swells, hide the repeats; far away the ripples flatten out.
    shader.fragmentShader = `uniform sampler2D mirrorMap;\nuniform mat4 mirrorMatrix;\nuniform float mirrorOn;\nuniform float raining;\nuniform float trading;\nuniform vec4 body, boat, bankArea, standingArea;\nuniform sampler2D banks, standing;\nuniform vec4 rings[${touch.rings.value.length}];\n${shader.fragmentShader}`.replace('void main() {', `${WAVES}${DROPLETS}
      float fromBank(vec2 p) {
        vec2 at = (p - bankArea.xy) / bankArea.zw;
        if (min(min(at.x, at.y), min(1.0 - at.x, 1.0 - at.y)) < 0.0) return 1.2;
        float d = texture2D(banks, at).r * 4.0 - 1.0;
        return d < 0.0 ? mix(1.2, 0.0, smoothstep(-0.5, 0.0, d)) : d;
      }
      // Metres to the nearest trunk, post or hull.
      float fromStanding(vec2 p) {
        vec2 at = (p - standingArea.xy) / standingArea.zw;
        if (min(min(at.x, at.y), min(1.0 - at.x, 1.0 - at.y)) < 0.0) return 2.0;
        vec2 near_ = texture2D(standing, at).rg;
        return min(near_.r, mix(1.0, near_.g, trading)) * 2.2 - 0.2;
      }
      vec3 rippleAt(vec2 p) {
        p += 0.9 * vec2(sin(p.y * 0.31 + worldTime * 0.11), sin(p.x * 0.27 - worldTime * 0.09)) + 0.35 * sin(p.yx * 0.83 + 1.3);
        vec3 sum = texture2D(normalMap, p * 0.137 + worldTime * vec2(0.011, 0.017)).xyz * 0.34;
        sum += texture2D(normalMap, mat2(0.36, 0.93, -0.93, 0.36) * p * 0.083 - worldTime * vec2(0.009, -0.006)).xyz * 0.3;
        sum += texture2D(normalMap, mat2(-0.74, 0.67, -0.67, -0.74) * p * 0.211 + worldTime * vec2(0.019, -0.012)).xyz * 0.2;
        sum += texture2D(normalMap, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.029 + worldTime * 0.004).xyz * 0.16;
        sum = mix(sum, vec3(0.5, 0.5, 1.0), smoothstep(5.0, 30.0, vFogDepth) * 0.9);
        // Close by the breeze draws short sharp ripples over the slow ones, most on the open river.
        float open_ = mix(0.35, 1.0, smoothstep(-28.0, -36.0, p.x) * smoothstep(-30.0, -24.0, p.y));
        float fine = open_ * (1.0 - smoothstep(9.0, 46.0, vFogDepth)) * (1.0 - 0.7 * raining);
        if (fine > 0.0) sum.xy += ((texture2D(normalMap, p * vec2(0.55, 1.1) + worldTime * vec2(0.021, 0.034)).xy + texture2D(normalMap, mat2(0.91, 0.42, -0.42, 0.91) * p * vec2(0.8, 1.5) - worldTime * vec2(0.027, 0.018)).xy) - 1.0) * 2.2 * fine;
        return sum;
      }
      void main() {`).replace('#include <normal_fragment_maps>',
      ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv ).xyz', 'rippleAt(vFogPlace.xz)') + /* glsl */ `
      roughnessFactor = mix(roughnessFactor, 0.8, duckweed);
      vec2 slope = ringSlope(vFogPlace.xz) * 1.2 + bodySlope(vFogPlace.xz) + wake.xy;
      // The current breaks on whatever stands in it and runs off in fine rings.
      if (post < 1.7 && vFogDepth < 40.0) {
        vec2 away = vec2(fromStanding(vFogPlace.xz + vec2(0.12, 0.0)), fromStanding(vFogPlace.xz + vec2(0.0, 0.12))) - post;
        slope += away / max(length(away), 0.02) * sin(post * 19.0 - worldTime * 2.3 + 1.5 * sin(vFogPlace.x * 0.9 + vFogPlace.z * 1.3)) * 0.085 * exp(-post * 2.1) * smoothstep(1.7, 1.2, post);
      }
      if (raining > 0.0 && vFogDepth < 24.0) slope += dropSlope(vFogPlace.xz) * 0.85 * (1.0 - vFogDepth / 24.0);
      // Gusts ruffle the canal in moving patches; between them it lies smooth and mirrors the bank.
      normal = normalize(mix(nonPerturbedNormal, normal, 0.45 + 0.9 * gustAt(vFogPlace.xz)));
      normal = normalize(normal - mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y));`).replace('#include <lights_fragment_end>', mirror)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 wake = wakeAt(vFogPlace.xz);
      float foam = max(foamAt(vFogPlace.xz), wake.z);
      float bank = fromBank(vFogPlace.xz);
      float shallow = 1.0 - smoothstep(0.05, 1.5, bank);
      // Silt warms the shallows and lets the bed shine through; the middle is deep and green.
      diffuseColor.rgb = mix(diffuseColor.rgb * vec3(1.0, 0.95, 0.82), vec3(0.235, 0.205, 0.13), shallow * 0.62);
      diffuseColor.a *= 1.0 - 0.38 * shallow * shallow;
      float lap = bank - 0.09 - 0.05 * sin(worldTime * 0.9 + vFogPlace.x * 1.7 + vFogPlace.z * 2.1) - 0.04 * sin(vFogPlace.x * 5.3 - vFogPlace.z * 4.1);
      float broken = 0.5 + 0.5 * sin(vFogPlace.x * 9.1 + 2.0 * sin(vFogPlace.z * 6.3 + worldTime * 0.4)) * sin(vFogPlace.z * 8.3 - worldTime * 0.3);
      foam = max(foam, 0.3 * smoothstep(0.09, 0.0, abs(lap)) * (0.45 + 0.55 * broken) * step(0.001, bank));
      // A second, fainter line runs out behind the first.
      foam = max(foam, 0.1 * smoothstep(0.05, 0.0, abs(lap - 0.2 - 0.06 * sin(worldTime * 0.7 + vFogPlace.x * 2.3))) * broken * step(0.001, bank));
      // Fallen leaves steep in the flooded forest: its water is the colour of tea.
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.05, 0.018), 0.6 * smoothstep(-26.0, -34.0, vFogPlace.z));
      // Bèo tấm: a green skin of tiny leaves that gathers where the current is weak, between the trunks and along the banks.
      float still = max(smoothstep(-26.0, -32.0, vFogPlace.z) * (0.3 + 0.24 * smoothstep(0.9, 0.0, fromStanding(vFogPlace.xz)) + 0.22 * sin(vFogPlace.x * 0.37 + 1.7 * sin(vFogPlace.z * 0.29))), 0.5 * shallow);
      vec2 raft = vFogPlace.xz * 0.75 + 0.5 * sin(vFogPlace.zx * 1.9 + 0.12 * worldTime);
      float weed = still - 0.5 + 0.26 * sin(raft.x * 1.7 + 1.9 * sin(raft.y * 1.3)) * sin(raft.y * 1.9) + 0.2 * sin(vFogPlace.x * 7.3 + 2.0 * sin(vFogPlace.z * 5.1)) * sin(vFogPlace.z * 8.1);
      // Close by every leaf is a little disc of its own; from further off they run together.
      vec2 grid = mat2(0.83, 0.56, -0.56, 0.83) * vFogPlace.xz * 30.0 + 1.1 * sin(vFogPlace.zx * 5.3) + 0.5 * sin(vFogPlace.zx * 13.0);
      vec2 cell = floor(grid);
      vec2 toss = fract(sin(vec2(dot(cell, vec2(12.9898, 78.233)), dot(cell, vec2(39.346, 11.135)))) * 43758.5453);
      // Where the skin is thick they are large and touch; towards its edge only a few are left.
      float disc = length(fract(grid) - 0.5 - 0.5 * (toss - 0.5)) - mix(0.5 * toss.x - 0.16, 0.34 + 0.3 * toss.x, smoothstep(0.0, 0.3, weed));
      float blend = smoothstep(3.5, 9.0, vFogDepth);
      float leaf_ = mix(toss.y, 0.5 + 0.3 * sin(vFogPlace.x * 3.1 + 2.0 * sin(vFogPlace.z * 2.3)) * sin(vFogPlace.z * 3.7), 0.35 + 0.65 * blend);
      float duckweed = smoothstep(0.0, 0.2, weed) * mix(1.0 - smoothstep(-0.06, 0.06, disc), 0.8, max(blend, 0.75 * smoothstep(0.1, 0.45, weed)));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.1, 0.17, 0.035), vec3(0.25, 0.34, 0.085), leaf_), duckweed * 0.9);
      // Close to a trunk or a hull lies its shadow, with a broken thread of foam in it.
      float post = fromStanding(vFogPlace.xz);
      foam = max(foam, 0.26 * smoothstep(-34.0, -26.0, vFogPlace.z) * smoothstep(0.05, 0.0, abs(post - 0.07 - 0.03 * sin(worldTime * 1.1 + vFogPlace.x * 3.0))) * broken);
      diffuseColor.rgb *= 1.0 - mix(0.55 * smoothstep(0.5, 0.0, post), 0.6 * smoothstep(0.14, 0.0, post), duckweed);
      diffuseColor = vec4(mix(diffuseColor.rgb, vec3(0.72, 0.72, 0.6), foam * 0.8), min(1.0, diffuseColor.a + foam));`);
  };
  return material;
}

/**
 * Things built from a picture carry no detail finer than that picture, and up close they look like plastic. This lays a fine
 * grain over them, read from the scan of bare earth: lighter and darker flecks, and a surface that is not equally smooth everywhere.
 */
export function weathered(material: MeshStandardMaterial, grain: Texture): void {
  // Most of what people look at lies at a slant: decks, roofs, table tops.
  if (material.map) material.map.anisotropy = 8;
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    share(shader);
    shader.uniforms.grainMap = { value: grain };
    shader.fragmentShader = `uniform sampler2D grainMap;\n${shader.fragmentShader}`.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
      float flecks = 0.0;
      if (vFogDepth < 13.0) {
        // Laid on from whichever side the surface faces most.
        vec3 flat_ = abs(normalize(cross(dFdx(vFogPlace), dFdy(vFogPlace))));
        vec2 on = flat_.y > max(flat_.x, flat_.z) ? vFogPlace.xz : flat_.x > flat_.z ? vFogPlace.zy : vFogPlace.xy;
        vec3 fine = texture2D(grainMap, on * 1.9).rgb;
        vec3 wide = texture2D(grainMap, on * 0.43 + 0.37).rgb;
        flecks = (dot(fine, vec3(0.5, 0.4, 0.1)) * 0.65 + dot(wide, vec3(0.5, 0.4, 0.1)) * 0.35 - 0.104) * 2.8 * (1.0 - smoothstep(6.0, 13.0, vFogDepth));
        diffuseColor.rgb *= 1.0 + 0.7 * flecks;
      }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor - flecks * 0.6, 0.05, 1.0);');
  };
  material.customProgramCacheKey = () => `weathered ${before.toString().length}`;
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
