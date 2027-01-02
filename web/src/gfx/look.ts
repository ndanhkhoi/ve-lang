import { Color, CustomToneMapping, Material, ShaderChunk, Vector3, Vector4, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { clock } from '../core/clock';
import { HOUSE, KITCHEN, NEIGHBOURS, PORCH } from '../world/layout';

/** What every surface knows about the day: the same wind, sun, haze and passing clouds reach everything at once. */
export const nature = {
  worldTime: clock,
  /** 0 is dead calm, 1 a fresh breeze, 2 a storm. */
  wind: { value: 0.7 },
  /** How dark the shadows of passing clouds are. */
  clouds: { value: 0.26 },
  sunWay: { value: new Vector3(0.7, 0.5, 0.4).normalize() },
  /** 1 once rain has soaked the ground; it dries slowly afterwards. */
  wet: { value: 0 },
  /** How high the water stands now. */
  tide: { value: 0 },
  /** Where the camera looks (the player's chest) and how wide the view to it is kept open; 0 wide leaves everything standing. */
  sight: { value: new Vector4() },
  /** Colour the haze takes on towards the sun. */
  glow: { value: new Color(1.16, 1.06, 0.86) },
};
/** Every material with its own `onBeforeCompile` has to call this too. */
export const share = (shader: Pick<WebGLProgramParametersWithUniforms, 'uniforms'>) => void Object.assign(shader.uniforms, nature);

const COMMON = /* glsl */ `
uniform float worldTime, wind, clouds, wet, tide;
uniform vec3 sunWay, glow;
uniform vec4 sight;
/** Gusts cross the land as moving fronts, so a field bends in waves. */
float gustAt(vec2 p) {
  float front = dot(p, vec2(0.86, 0.5)) * 0.24 - worldTime * 1.05;
  float g = sin(front) * 0.5 + sin(front * 0.47 + p.y * 0.13 + 1.7) * 0.5;
  return wind * (0.35 + 0.65 * smoothstep(-0.35, 0.9, g));
}
`;

/**
 * Bright, fresh colours with open shadows, haze that glows towards the sun and lies low over the water, and cloud shadows.
 * All of it sits in code every surface runs anyway. Must run before the first material is built.
 */
export function setLook(renderer: WebGLRenderer, light: boolean): void {
  renderer.toneMapping = CustomToneMapping;
  Material.prototype.onBeforeCompile = share;
  const edit = (chunk: keyof typeof ShaderChunk, from: string, to: string) => {
    if (!ShaderChunk[chunk].includes(from)) throw new Error(`${chunk} changed`);
    (ShaderChunk as Record<string, string>)[chunk] = ShaderChunk[chunk].replace(from, to);
  };
  edit('tonemapping_pars_fragment', 'vec3 CustomToneMapping( vec3 color ) { return color; }', /* glsl */ `
    vec3 CustomToneMapping( vec3 color ) {
      vec3 c = ACESFilmicToneMapping( color );
      float light = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      // Dull colours gain more than those already strong, so leaves turn fresh and skin stays skin.
      float strong = max( c.r, max( c.g, c.b ) ) - min( c.r, min( c.g, c.b ) );
      c = max( mix( vec3( light ), c, 1.42 - 0.24 * smoothstep( 0.15, 0.6, strong ) ), 0.0 );
      // Leaves lean to a deep, true green; sunlit grass is never neon.
      float leaf = saturate( ( c.g - max( c.r, c.b ) ) * 3.0 / ( c.g + 0.05 ) );
      c *= mix( vec3( 1.0 ), vec3( 0.93, 0.78, 1.25 ), leaf );
      // Shadows are lifted and keep a little of the blue sky; lights stay warm.
      c = mix( c, pow( c, vec3( 0.94 ) ), 1.0 - smoothstep( 0.1, 0.65, light ) );
      // A gentle S-curve gives the bright picture its depth back.
      c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.52 );
      // Middle tones sit lower than the brightest, so whites and sky stand out.
      c *= mix( 0.76, 0.95, smoothstep( 0.0, 0.75, light ) );
      c *= mix( vec3( 0.97, 1.0, 1.04 ), vec3( 1.03, 1.01, 0.95 ), smoothstep( 0.05, 0.6, light ) );
      return saturate( c );
    }`);
  edit('fog_pars_vertex', 'varying float vFogDepth;', `varying float vFogDepth;\nvarying vec3 vFogPlace;\n${COMMON}`);
  edit('fog_vertex', 'vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\nvFogPlace = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );');
  edit('fog_pars_fragment', 'varying float vFogDepth;', `varying float vFogDepth;\nvarying vec3 vFogPlace;\n${COMMON}`);
  // Whatever stands between the camera and the player thins out to a fine grain.
  edit('clipping_planes_fragment', '#if NUM_CLIPPING_PLANES > 0', /* glsl */ `
    #if defined( USE_FOG ) && ! defined( PERSON )
    #ifdef TRUNK
    if ( sight.w > 0.0 ) {
    #else
    if ( sight.w > 0.0 && vFogPlace.y > sight.y - 0.95 ) {
    #endif
      vec3 look = sight.xyz - cameraPosition;
      float far = dot( vFogPlace - cameraPosition, look ) / dot( look, look );
      vec3 off = vFogPlace - cameraPosition - look * far;
      // A trunk goes as a whole; a stump left standing would look sawn off.
      #ifdef TRUNK
      float aside = length( off.xz ) * 1.5;
      #else
      float aside = length( off );
      #endif
      // Leaves are so many that a narrow opening would still leave the player hidden.
      #ifdef USE_ALPHATEST
      aside *= 0.58;
      #endif
      // Roofs people walk behind give way in a wider round; the smaller the number, the wider.
      #ifdef VEIL
      aside *= VEIL;
      #endif
      float cover = ( 1.0 - smoothstep( sight.w * 0.55, sight.w, aside ) ) * ( 1.0 - smoothstep( 0.74, 0.86, far ) );
      // Close to the camera even the foot of a trunk gives way; near the player only what is above the knee.
      #ifndef TRUNK
      if ( vFogPlace.y < sight.y - 0.4 ) cover *= 1.0 - smoothstep( 0.5, 0.7, far );
      #endif
      if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) < cover * 0.9 ) discard;
    }
    #endif
    #if NUM_CLIPPING_PLANES > 0`);
  edit('fog_fragment', 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', /* glsl */ `
    float towards = pow( saturate( dot( normalize( vFogPlace - cameraPosition ), sunWay ) ), 3.0 );
    float low = saturate( 1.0 - vFogPlace.y / 4.0 ) * smoothstep( 14.0, 42.0, vFogDepth ) * 0.1;
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * mix( vec3( 1.0 ), glow, towards ), saturate( fogFactor + low ) );`);
  // Rain darkens whatever lies open to the sky and makes it shine, most where it faces up. The land and the water do this in their own way.
  const open = [HOUSE, KITCHEN].map((b, i) => `any(greaterThan(abs(vFogPlace.xz - vec2(${((b.x0 + b.x1) / 2).toFixed(2)}, ${((b.z0 + (i ? b.z1 : PORCH.z1)) / 2).toFixed(2)})), vec2(${((b.x1 - b.x0) / 2 + 0.3).toFixed(2)}, ${(((i ? b.z1 : PORCH.z1) - b.z0) / 2 + 0.3).toFixed(2)})))`).join(' && ');
  (ShaderChunk as Record<string, string>).normal_fragment_maps += /* glsl */ `
    #if defined( STANDARD ) && defined( USE_FOG ) && ! defined( OWN_WET )
    if ( wet > 0.02 && ( vFogPlace.y > 2.6 || ( ${open} ) ) ) {
      float rained = wet * saturate( inverseTransformDirection( normal, viewMatrix ).y * 0.75 + 0.35 );
      diffuseColor.rgb *= 1.0 - 0.3 * rained;
      // Leaves and straw drink the rain; only closed surfaces shine with it.
      #ifdef USE_ALPHATEST
      roughnessFactor = mix( roughnessFactor, 0.72, rained );
      #else
      roughnessFactor = mix( roughnessFactor, 0.3 + 0.2 * roughnessFactor, rained );
      #endif
    }
    // Wood that stands or floats in the river has drunk its fill up to a little above the water line.
    #ifndef AFLOAT
    if ( vFogPlace.y < tide + 0.3 ) {
      float drunk = 1.0 - smoothstep( 0.06, 0.2, vFogPlace.y - tide + 0.025 * sin( vFogPlace.x * 11.0 + vFogPlace.z * 9.0 ) );
      diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.46, 0.47, 0.4 ), drunk );
      roughnessFactor = mix( roughnessFactor, 0.45, drunk );
    }
    #endif
    #endif`;
  if (light) {
    // A phone's chip skips hidden surfaces only where a shader never throws pixels away, so only leaves and trunks may thin out.
    (ShaderChunk as Record<string, string>).clipping_planes_fragment = ShaderChunk.clipping_planes_fragment.replace('! defined( PERSON )', '! defined( PERSON ) && ( defined( USE_ALPHATEST ) || defined( VEIL ) || defined( TRUNK ) )');
    // Gloss is worked out only for what is glossy: water, glaze, wet ground.
    edit('lights_physical_pars_fragment', 'vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',
      'vec3 specularBRDF = vec3( 0.0 );\n\tif ( material.roughness < 0.6 ) specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );');
    edit('lights_fragment_maps', 'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
      'vec3 iblRadiance = irradiance * RECIPROCAL_PI * 0.6;\n\t\tif ( material.roughness < 0.6 ) iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );');
  }
  // Under a roof the open sky gives less and less light towards the back wall.
  const glsl = (v: number) => v.toFixed(3);
  const roofs = [
    { x0: HOUSE.x0 - 0.7, x1: HOUSE.x1 + 0.7, z0: HOUSE.z0 - 0.7, z1: PORCH.z1 + 0.5, high: 2.5 },
    { x0: KITCHEN.x0 - 0.3, x1: KITCHEN.x1, z0: KITCHEN.z0 - 0.3, z1: KITCHEN.z1 + 0.3, high: 2 },
    ...Object.values(NEIGHBOURS).map(({ x, z, w, d }) => ({ x0: x - w / 2 - 0.5, x1: x + w / 2 + 0.5, z0: z - d / 2 - 0.5, z1: z + d / 2 + 0.5, high: 2.7 })),
  ];
  const underRoof = /* glsl */ `
    float under = 0.0;
    ${roofs.map((b) => `{
      vec2 inner = min(vFogPlace.xz - vec2(${glsl(b.x0)}, ${glsl(b.z0)}), vec2(${glsl(b.x1)}, ${glsl(b.z1)}) - vFogPlace.xz);
      float deep = min(vFogPlace.z - ${glsl(b.z0)}, ${glsl(b.z1)} - vFogPlace.z);
      under = max(under, smoothstep(0.0, 0.7, min(inner.x, inner.y)) * (1.0 - smoothstep(${glsl(b.high)}, ${glsl(b.high + 0.5)}, vFogPlace.y)) * (0.12 + 0.24 * smoothstep(0.4, 2.3, deep)));
    }`).join(' ')}`;
  const cloudShade = /* glsl */ `
    vec2 over = vFogPlace.xz + vec2( worldTime * 0.9, worldTime * 0.5 );
    float shade = 1.0 - clouds * smoothstep( 0.25, 0.85, sin( over.x * 0.055 ) * sin( over.y * 0.047 ) + 0.5 * sin( over.x * 0.11 - over.y * 0.083 ) );`;
  if (light) {
    // Both change slowly from place to place, so a phone works them out at the corners and blends in between.
    for (const chunk of ['fog_pars_vertex', 'fog_pars_fragment'] as const) edit(chunk, 'varying vec3 vFogPlace;', 'varying vec3 vFogPlace;\nvarying float vUnder, vShade;');
    edit('fog_vertex', '- viewMatrix[ 3 ].xyz );', `- viewMatrix[ 3 ].xyz );\n{ ${underRoof} vUnder = under; }\n{ ${cloudShade} vShade = shade; }`);
  }
  edit('aomap_fragment', '#ifdef USE_AOMAP', /* glsl */ `
    #ifdef USE_FOG
    {
      ${light ? 'float under = vUnder;' : underRoof}
      reflectedLight.indirectDiffuse *= 1.0 - under;
      reflectedLight.indirectSpecular *= 1.0 - under;
    }
    #endif
    #ifdef USE_AOMAP`);
  edit('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', /* glsl */ `getDirectionalLightInfo( directionalLight, directLight );
    #ifdef USE_FOG
    {
      ${light ? 'float shade = vShade;' : cloudShade}
      directLight.color *= shade;
    }
    #endif`);
}
