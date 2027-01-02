import {
  DirectionalLight, EquirectangularReflectionMapping, FogExp2, HemisphereLight, LinearFilter, type LoadingManager, PCFShadowMap, PMREMGenerator, RepeatWrapping, Scene,
  SRGBColorSpace, type Texture, TextureLoader, WebGLRenderer,
} from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { setLook } from '../gfx/look';
import { World } from '../world/world';

/** Everything that stands ready before the play begins: renderer, light, sky and the built world. */
export type Stage = {
  renderer: WebGLRenderer; scene: Scene; sun: DirectionalLight; fill: HemisphereLight; clouds: Texture; arrow: Texture; world: World;
  /** A phone, or a device that asked for less. */
  light: boolean;
  /** How often this device has run out of graphics memory. */
  ease: number;
};

/** Throws when the device has no 3D graphics. `ease`: how often it has run out of graphics memory before. */
export function openRenderer(light: boolean, ease: number): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas: document.querySelector<HTMLCanvasElement>('#view')!, antialias: ease === 0, powerPreference: 'high-performance' });
  setLook(renderer, light);
  renderer.toneMappingExposure = 0.94;
  renderer.shadowMap.enabled = ease < 2;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = !light;
  return renderer;
}

export function buildStage(renderer: WebGLRenderer, manager: LoadingManager, models: GLTFLoader, light: boolean, ease: number): Stage {
  const scene = new Scene();
  scene.fog = new FogExp2('#c9d6d6', 0.014);
  const pictures = new TextureLoader(manager);
  const clouds = pictures.load(light ? 'sky/sky-small.webp' : 'sky/sky.webp');
  clouds.wrapS = RepeatWrapping;
  clouds.colorSpace = SRGBColorSpace;
  clouds.generateMipmaps = false;
  clouds.minFilter = LinearFilter;
  const arrow = pictures.load('ui/mui-ten.webp');
  arrow.colorSpace = SRGBColorSpace;
  arrow.anisotropy = 4;
  new HDRLoader(manager).load('sky/sky.hdr', (texture) => {
    texture.mapping = EquirectangularReflectionMapping;
    const maker = new PMREMGenerator(renderer);
    scene.environment = maker.fromEquirectangular(texture).texture;
    texture.dispose();
    maker.dispose();
  });
  scene.environmentIntensity = 1.05;
  const sun = new DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(light ? 1024 : 2560);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 80 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2.5;
  // Light from the ground and the open sky, so faces under a nón lá stay readable.
  const fill = new HemisphereLight('#e9f0ff', '#c9a982', 0.75);
  scene.add(sun, sun.target, fill);
  return { renderer, scene, sun, fill, clouds, arrow, light, ease, world: new World(scene, manager, models, light) };
}
