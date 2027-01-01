import { CustomToneMapping, ShaderChunk, type Vector3, type WebGLRenderer } from 'three';

/**
 * The look of every surface: filmic contrast with warm lights and rich greens, and morning haze that glows towards
 * the sun and lies low over the water. Both live in code every surface runs anyway, so they cost almost nothing.
 * Must run before the first material is built.
 */
export function setLook(renderer: WebGLRenderer, sun: Vector3): void {
  renderer.toneMapping = CustomToneMapping;
  ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', /* glsl */ `
    vec3 CustomToneMapping( vec3 color ) {
      vec3 c = ACESFilmicToneMapping( color );
      float light = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      c = mix( vec3( light ), c, 1.06 );
      c *= mix( vec3( 0.97, 0.98, 0.96 ), vec3( 1.04, 1.005, 0.92 ), smoothstep( 0.05, 0.7, light ) );
      return saturate( c );
    }`);
  ShaderChunk.fog_pars_vertex = ShaderChunk.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\nvarying vec3 vFogPlace;');
  ShaderChunk.fog_vertex = ShaderChunk.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\nvFogPlace = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );');
  ShaderChunk.fog_pars_fragment = ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\nvarying vec3 vFogPlace;');
  ShaderChunk.fog_fragment = ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', /* glsl */ `
    vec3 fogWay = normalize( vFogPlace - cameraPosition );
    float towards = pow( saturate( dot( fogWay, vec3( ${sun.toArray().map((v) => v.toFixed(4)).join(', ')} ) ) ), 3.0 );
    float low = saturate( 1.0 - vFogPlace.y / 4.0 ) * smoothstep( 14.0, 42.0, vFogDepth ) * 0.3;
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * mix( vec3( 1.0 ), vec3( 1.16, 1.06, 0.86 ), towards ), saturate( fogFactor + low ) );`);
}
