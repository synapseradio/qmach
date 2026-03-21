import {
  BoxGeometry,
  Data3DTexture,
  FloatType,
  LinearFilter,
  RedFormat,
  Mesh,
  PerspectiveCamera,
  Scene,
  Object3D,
  Material,
} from "three";
import { VolumeNodeMaterial } from "three/webgpu";
import { Fn, float, vec3, vec4, mix } from "three/tsl";
import { precomputeConstants } from "./wavefunction";
import type { OrbitalEvaluator } from "./wavefunction";

const GRID_SIZE = 128;

interface VolumeData {
  texture: Data3DTexture;
  rMax: number;
}

const volumeCache = new Map<string, VolumeData>();

function cacheKey(n: number, l: number, m: number): string {
  return `${n},${l},${m}`;
}

function generateDensityTexture(
  evaluator: OrbitalEvaluator,
  rMax: number,
): Data3DTexture {
  const size = GRID_SIZE;
  const data = new Float32Array(size * size * size);

  let maxDensity = 0;
  const scale = (2 * rMax) / size;

  // First pass: compute raw densities and find max
  for (let iz = 0; iz < size; iz++) {
    const z = (iz + 0.5) * scale - rMax;
    for (let iy = 0; iy < size; iy++) {
      const y = (iy + 0.5) * scale - rMax;
      for (let ix = 0; ix < size; ix++) {
        const x = (ix + 0.5) * scale - rMax;

        const r = Math.sqrt(x * x + y * y + z * z);
        if (r < 1e-10) {
          // Avoid singularity at origin — evaluate at tiny r
          const d = evaluator.density(1e-6, 0, 0);
          const idx = ix + iy * size + iz * size * size;
          data[idx] = d;
          if (d > maxDensity) maxDensity = d;
          continue;
        }

        const theta = Math.acos(z / r);
        const phi = Math.atan2(y, x);

        const d = evaluator.density(r, theta, phi);
        const idx = ix + iy * size + iz * size * size;
        data[idx] = d;
        if (d > maxDensity) maxDensity = d;
      }
    }
  }

  // Second pass: normalize to [0, 1]
  if (maxDensity > 0) {
    const invMax = 1 / maxDensity;
    for (let i = 0; i < data.length; i++) {
      data[i] = data[i]! * invMax;
    }
  }

  const texture = new Data3DTexture(data, size, size, size);
  texture.format = RedFormat;
  texture.type = FloatType;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;

  return texture;
}

function getOrGenerateVolume(
  n: number,
  l: number,
  m: number,
): VolumeData {
  const key = cacheKey(n, l, m);
  const cached = volumeCache.get(key);
  if (cached) return cached;

  const rMax = n * n * 3 + 5;
  const evaluator = precomputeConstants(n, l, m);
  const texture = generateDensityTexture(evaluator, rMax);
  const volumeData: VolumeData = { texture, rMax };
  volumeCache.set(key, volumeData);
  return volumeData;
}

function createVolumeMaterial(): VolumeNodeMaterial {
  const material = new VolumeNodeMaterial();
  material.steps = 100;
  material.transparent = true;
  material.depthWrite = false;
  material.side = 1; // BackSide

  // Transfer function: map density to color (blue→cyan→white) and opacity
  // Note: property is `testNode` in three 0.173.0 (types call it `scatteringNode`)
  (material as unknown as Record<string, unknown>)["testNode"] = Fn(
    ({
      mapValue,
      finalColor,
    }: {
      mapValue: ReturnType<typeof float>;
      finalColor: ReturnType<typeof vec4>;
    }) => {
      const d = float(mapValue);

      // Apply a power curve for better contrast
      const t = d.pow(0.6);

      // Color ramp: deep blue → cyan → white
      const deepBlue = vec3(0.0, 0.2, 0.667);
      const cyan = vec3(0.0, 0.8, 1.0);
      const white = vec3(1.0, 1.0, 1.0);

      const col = vec3(
        mix(mix(deepBlue, cyan, t.mul(2.0).clamp(0.0, 1.0)), white, t.sub(0.5).mul(2.0).clamp(0.0, 1.0)),
      );

      // Opacity: denser regions more opaque
      const alpha = t.mul(0.08);

      // Front-to-back compositing
      finalColor.rgb.addAssign(col.mul(alpha).mul(float(1.0).sub(finalColor.a)));
      finalColor.a.addAssign(alpha.mul(float(1.0).sub(finalColor.a)));

      return undefined as unknown as ReturnType<typeof float>;
    },
  );

  return material;
}

let volumeMesh: Mesh | null = null;
let volumeMaterial: VolumeNodeMaterial | null = null;

function removeExistingVolume(scene: Scene): void {
  if (volumeMesh !== null) {
    scene.remove(volumeMesh);
    volumeMesh.geometry.dispose();
    // Don't dispose the material — reuse it
    volumeMesh = null;
  }

  // Also remove any leftover Points meshes from the old pipeline
  const points = scene.children.find((obj: Object3D) => obj.type === "Points");
  if (points) {
    const p = points as Mesh;
    p.geometry.dispose();
    (p.material as Material).dispose();
    scene.remove(points);
  }
}

export function updateVolume(
  scene: Scene,
  camera: PerspectiveCamera,
  n: number,
  l: number,
  m: number,
  onDone?: () => void,
): void {
  removeExistingVolume(scene);

  const { texture, rMax } = getOrGenerateVolume(n, l, m);

  if (volumeMaterial === null) {
    volumeMaterial = createVolumeMaterial();
  }

  (volumeMaterial as unknown as Record<string, unknown>)["map"] = texture;

  const geometry = new BoxGeometry(1, 1, 1);
  volumeMesh = new Mesh(geometry, volumeMaterial);
  // Scale box from [-0.5, 0.5] to [-rMax, rMax]
  volumeMesh.scale.set(2 * rMax, 2 * rMax, 2 * rMax);
  scene.add(volumeMesh);

  camera.position.z = 2 * n * n + 10;
  camera.updateProjectionMatrix();

  onDone?.();
}
