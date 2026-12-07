import {
  ACESFilmicToneMapping, AnimationMixer, DirectionalLight, Group, HemisphereLight,
  LoopOnce, Material, Mesh, OrthographicCamera, PCFSoftShadowMap, PMREMGenerator,
  Scene, SkinnedMesh, SRGBColorSpace, Texture, WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface ExplorerRenderer {
  setPose(stand: number, walkCycles: number): void;
  resize(): void;
  dispose(): void;
}

// The camera has a fixed two-metre vertical frame, with an extra 6cm below the boots.
// Keep the composition stable when the astronaut unfolds from the seated pose.
const FRAME_HEIGHT = 2;
const FLOOR_MARGIN = .06;
const STAND_END = 1.25;
const WALK_START = 1.75;
const WALK_PERIOD = 1;

function disposeModel(model: Group) {
  const meshes: Mesh[] = [];
  model.traverse(object => { if (object instanceof Mesh) meshes.push(object); });
  const materials = new Set<Material>(meshes.flatMap(mesh => mesh.material));
  const textures = new Set<Texture>();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof Texture) textures.add(value);
    }
    material.dispose();
  }
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && texture.source.data instanceof ImageBitmap) {
      texture.source.data.close();
    }
  }
  const skeletons = new Set(meshes.filter((mesh): mesh is SkinnedMesh => mesh instanceof SkinnedMesh).map(mesh => mesh.skeleton));
  for (const skeleton of skeletons) skeleton.dispose();
  for (const geometry of new Set(meshes.map(mesh => mesh.geometry))) geometry.dispose();
}

// A single GLB bundles the mesh, materials and animation. The caller keeps the
// original foreground in place until this promise resolves with a drawn frame.
export async function createExplorerRenderer(
  canvas: HTMLCanvasElement,
  modelUrl: string,
  onFailure: () => void,
  signal?: AbortSignal,
): Promise<ExplorerRenderer> {
  const response = await fetch(modelUrl, { signal });
  if (!response.ok) throw new Error(`Explorer model failed to load (${response.status})`);
  const buffer = await response.arrayBuffer();
  signal?.throwIfAborted();
  const asset = await new GLTFLoader().parseAsync(buffer, '');
  const model = asset.scene;
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 15);
  camera.position.set(0, FRAME_HEIGHT / 2 - FLOOR_MARGIN, 5);
  camera.updateMatrixWorld();

  let renderer: WebGLRenderer | undefined;
  let reflection: WebGLRenderTarget | undefined;
  let mixer: AnimationMixer | undefined;
  let observer: ResizeObserver | undefined;
  let disposed = false;

  function dispose() {
    if (disposed) return;
    disposed = true;
    signal?.removeEventListener('abort', dispose);
    canvas.removeEventListener('webglcontextlost', contextLost);
    observer?.disconnect();
    mixer?.stopAllAction();
    mixer?.uncacheRoot(model);
    scene.environment = null;
    reflection?.dispose();
    scene.traverse(object => {
      if (object instanceof DirectionalLight) object.shadow.dispose();
    });
    disposeModel(model);
    renderer?.dispose();
    renderer?.forceContextLoss();
  }

  function contextLost(event: Event) {
    event.preventDefault();
    dispose();
    onFailure();
  }

  try {
    signal?.throwIfAborted();
    const clip = asset.animations.find(action => action.name === 'ExplorerMotion');
    if (!clip) throw new Error('Missing ExplorerMotion animation');
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;

    const studio = new RoomEnvironment();
    const generator = new PMREMGenerator(renderer);
    try {
      reflection = generator.fromScene(studio, .04);
    } finally {
      generator.dispose();
      studio.dispose();
    }
    scene.environment = reflection.texture;
    scene.environmentIntensity = .55;
    scene.add(new HemisphereLight(0xfff2df, 0x715343, .95));

    const key = new DirectionalLight(0xffe3bd, 2.5);
    key.position.set(3, 5, 4);
    key.target.position.y = .95;
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    Object.assign(key.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: .1, far: 12 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = .008;
    key.shadow.bias = -.00035;
    scene.add(key, key.target);
    const rim = new DirectionalLight(0xffebd5, 1.15);
    rim.position.set(-2, 3, -3);
    scene.add(rim);

    model.traverse(object => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    // Turn the silhouette slightly toward the lens so the far arm and visor read in profile.
    model.rotateY(-.15);
    scene.add(model);
    mixer = new AnimationMixer(model);
    const firstKey = Math.min(...clip.tracks.map(track => track.times[0]));
    const action = mixer.clipAction(clip);
    action.setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    action.time = firstKey;
    mixer.update(0);
    canvas.addEventListener('webglcontextlost', contextLost);
    signal?.addEventListener('abort', dispose, { once: true });

    const draw = () => {
      if (!disposed) renderer!.render(scene, camera);
    };
    let width = 0;
    let height = 0;
    let ratio = 0;
    const resize = () => {
      if (disposed) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const nextRatio = Math.min(window.devicePixelRatio || 1, 1.75, 1280 / Math.max(w, h));
      if (w === width && h === height && nextRatio === ratio) return;
      width = w;
      height = h;
      ratio = nextRatio;
      const halfWidth = FRAME_HEIGHT * w / (2 * h);
      camera.left = -halfWidth;
      camera.right = halfWidth;
      camera.updateProjectionMatrix();
      renderer!.setPixelRatio(ratio);
      renderer!.setSize(w, h, false);
      draw();
    };
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(canvas);

    let previousTime = 0;
    return {
      setPose(stand, walkCycles) {
        if (disposed) return;
        const rise = Math.max(0, Math.min(1, stand));
        const cycles = Math.max(0, walkCycles);
        const leadIn = (WALK_START - STAND_END) / WALK_PERIOD;
        let time = rise * STAND_END;
        if (rise === 1) {
          time = cycles < leadIn ? STAND_END + cycles * WALK_PERIOD
            : WALK_START + ((cycles - leadIn) % 1) * WALK_PERIOD;
        }
        if (time === previousTime) return;
        previousTime = time;
        action.time = firstKey + time;
        mixer!.update(0);
        draw();
      },
      resize,
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
