import {
  BufferGeometry,
  Float32BufferAttribute,
  Material,
  PerspectiveCamera,
  Points,
  ShaderMaterial,
  AdditiveBlending,
  Scene,
} from "three";
import type { WorkerBatchMessage, WorkerRequest } from "./orbital-worker";

const MAX_POINTS = 100_000;

type PointCloudData = { positions: Float32Array; densities: Float32Array };
const cloudCache = new Map<string, PointCloudData>();

function cacheKey(n: number, l: number, m: number): string {
  return `${n},${l},${m}`;
}

const vertexShader = /* glsl */ `
  attribute float density;
  uniform float uMaxDensity;
  uniform float uBaseSize;
  uniform float uOpacity;
  varying float vDensityT;
  varying float vAlpha;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);

    // Normalized density [0, 1]
    float t = uMaxDensity > 0.0 ? density / uMaxDensity : 0.0;
    vDensityT = t;

    // Scale point size: denser points are larger. Range [0.5, 2.0] * base.
    float densityScale = 0.5 + 1.5 * t;
    // Perspective attenuation
    float perspective = 300.0 / -mvPosition.z;
    gl_PointSize = uBaseSize * densityScale * perspective;

    // Alpha modulated by density
    vAlpha = (0.3 + 0.7 * t) * uOpacity;

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = /* glsl */ `
  varying float vDensityT;
  varying float vAlpha;

  void main() {
    // Distance from center of point sprite [0, 1]
    vec2 center = gl_PointCoord - 0.5;
    float r2 = dot(center, center) * 4.0; // r² in [0, 1] at edge

    // Discard outside unit circle
    if (r2 > 1.0) discard;

    // Gaussian falloff
    float falloff = exp(-r2 * 3.0);

    // Color gradient: deep blue → cyan → white based on density
    vec3 deepBlue = vec3(0.0, 0.2, 0.667);
    vec3 cyan = vec3(0.0, 0.8, 1.0);
    vec3 white = vec3(1.0);

    vec3 color;
    if (vDensityT < 0.5) {
      color = mix(deepBlue, cyan, vDensityT * 2.0);
    } else {
      color = mix(cyan, white, (vDensityT - 0.5) * 2.0);
    }

    gl_FragColor = vec4(color, falloff * vAlpha);
  }
`;

function createMaterial(n: number): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uMaxDensity: { value: 0 },
      uBaseSize: { value: 3.0 + 1.5 * n },
      uOpacity: { value: 0.6 },
    },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
}

function createProgressiveMesh(n: number): Points {
  const geometry = new BufferGeometry();
  const positions = new Float32Array(MAX_POINTS * 3);
  const densities = new Float32Array(MAX_POINTS);

  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("density", new Float32BufferAttribute(densities, 1));
  geometry.setDrawRange(0, 0);

  return new Points(geometry, createMaterial(n));
}

export function createOrbitalMesh(
  positions: Float32Array,
  densities: Float32Array,
  n: number,
): Points {
  const count = densities.length;

  let maxDensity = 0;
  for (let i = 0; i < count; i++) {
    if ((densities[i] ?? 0) > maxDensity) maxDensity = densities[i] ?? 0;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("density", new Float32BufferAttribute(densities, 1));

  const material = createMaterial(n);
  material.uniforms["uMaxDensity"]!.value = maxDensity;

  return new Points(geometry, material);
}

// --- State ---

let activeAnimation: number | null = null;
let activeWorker: Worker | null = null;

function removeExistingMesh(scene: Scene): void {
  const existing = scene.children.find((obj) => obj.type === "Points");
  if (existing !== undefined) {
    const points = existing as Points;
    points.geometry.dispose();
    (points.material as Material).dispose();
    scene.remove(existing);
  }
}

function fadeIn(material: ShaderMaterial): void {
  const targetOpacity = 0.6;
  const duration = 300;
  const startTime = performance.now();

  function tick() {
    const elapsed = performance.now() - startTime;
    const progress = Math.min(elapsed / duration, 1);
    material.uniforms["uOpacity"]!.value = targetOpacity * progress;

    if (progress < 1) {
      activeAnimation = requestAnimationFrame(tick);
    } else {
      activeAnimation = null;
    }
  }

  activeAnimation = requestAnimationFrame(tick);
}

function showCached(
  scene: Scene,
  camera: PerspectiveCamera,
  data: PointCloudData,
  n: number,
): void {
  removeExistingMesh(scene);
  const mesh = createOrbitalMesh(data.positions, data.densities, n);
  const material = mesh.material as ShaderMaterial;
  material.uniforms["uOpacity"]!.value = 0;
  scene.add(mesh);
  camera.position.z = 2 * n * n + 10;
  camera.updateProjectionMatrix();
  fadeIn(material);
}

function generateWithWorker(
  scene: Scene,
  camera: PerspectiveCamera,
  n: number,
  l: number,
  m: number,
  onDone: () => void,
): void {
  removeExistingMesh(scene);

  const mesh = createProgressiveMesh(n);
  const material = mesh.material as ShaderMaterial;
  material.uniforms["uOpacity"]!.value = 0.6;
  scene.add(mesh);

  camera.position.z = 2 * n * n + 10;
  camera.updateProjectionMatrix();

  const posAttr = mesh.geometry.getAttribute("position") as Float32BufferAttribute;
  const denAttr = mesh.geometry.getAttribute("density") as Float32BufferAttribute;

  let currentCount = 0;
  let maxDensity = 0;

  const fullPositions = new Float32Array(MAX_POINTS * 3);
  const fullDensities = new Float32Array(MAX_POINTS);

  const worker = new Worker(
    new URL("./orbital-worker.ts", import.meta.url),
    { type: "module" },
  );
  activeWorker = worker;

  worker.onerror = (e) => {
    console.error("[orbital] Worker error:", e.message, e);
    onDone();
  };

  console.log("[orbital] Worker created, posting request", { n, l, m });

  worker.onmessage = (e: MessageEvent<WorkerBatchMessage>) => {
    console.log("[orbital] Worker message received", { batchCount: e.data.batchCount, done: e.data.done });
    const { positions, densities, batchCount, done } = e.data;

    fullPositions.set(positions.subarray(0, batchCount * 3), currentCount * 3);
    fullDensities.set(densities.subarray(0, batchCount), currentCount);

    for (let i = 0; i < batchCount; i++) {
      if ((densities[i] ?? 0) > maxDensity) maxDensity = densities[i] ?? 0;
    }

    posAttr.array.set(positions.subarray(0, batchCount * 3), currentCount * 3);
    denAttr.array.set(densities.subarray(0, batchCount), currentCount);
    posAttr.needsUpdate = true;
    denAttr.needsUpdate = true;

    currentCount += batchCount;
    mesh.geometry.setDrawRange(0, currentCount);
    material.uniforms["uMaxDensity"]!.value = maxDensity;

    if (done) {
      worker.terminate();
      if (activeWorker === worker) activeWorker = null;

      cloudCache.set(cacheKey(n, l, m), {
        positions: new Float32Array(fullPositions.buffer, 0, currentCount * 3),
        densities: new Float32Array(fullDensities.buffer, 0, currentCount),
      });

      onDone();
    }
  };

  const request: WorkerRequest = { n, l, m };
  worker.postMessage(request);
}

export function updateOrbital(
  scene: Scene,
  camera: PerspectiveCamera,
  n: number,
  l: number,
  m: number,
  onDone?: () => void,
): void {
  if (activeAnimation !== null) {
    cancelAnimationFrame(activeAnimation);
    activeAnimation = null;
  }

  if (activeWorker !== null) {
    activeWorker.terminate();
    activeWorker = null;
  }

  const done = onDone ?? (() => {});

  const cached = cloudCache.get(cacheKey(n, l, m));
  if (cached) {
    showCached(scene, camera, cached, n);
    done();
    return;
  }

  generateWithWorker(scene, camera, n, l, m, done);
}
