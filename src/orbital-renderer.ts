import {
  BufferGeometry,
  Float32BufferAttribute,
  Material,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  AdditiveBlending,
  Color,
  Scene,
} from "three";
import { generateOrbitalPoints } from "./point-cloud";

const colorDeepBlue = new Color("#0033aa");
const colorCyan = new Color("#00ccff");
const colorWhite = new Color("#ffffff");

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

  const colorData = new Float32Array(count * 3);
  const c = new Color();

  for (let i = 0; i < count; i++) {
    const t = maxDensity > 0 ? (densities[i] ?? 0) / maxDensity : 0;

    if (t < 0.5) {
      c.lerpColors(colorDeepBlue, colorCyan, t * 2);
    } else {
      c.lerpColors(colorCyan, colorWhite, (t - 0.5) * 2);
    }

    const base = i * 3;
    colorData[base] = c.r;
    colorData[base + 1] = c.g;
    colorData[base + 2] = c.b;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colorData, 3));

  const material = new PointsMaterial({
    size: 0.06 + 0.04 * n,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.6,
    blending: AdditiveBlending,
    depthWrite: false,
  });

  return new Points(geometry, material);
}

let activeAnimation: number | null = null;

export function updateOrbital(
  scene: Scene,
  camera: PerspectiveCamera,
  n: number,
  l: number,
  m: number,
): void {
  // Cancel any in-progress animation
  if (activeAnimation !== null) {
    cancelAnimationFrame(activeAnimation);
    activeAnimation = null;
  }

  // Remove old mesh immediately (dispose GPU resources)
  const existing = scene.children.find((obj) => obj.type === "Points");
  if (existing !== undefined) {
    const points = existing as Points;
    points.geometry.dispose();
    (points.material as Material).dispose();
    scene.remove(existing);
  }

  // Generate new points (heavy computation)
  const { positions, densities } = generateOrbitalPoints(n, l, m);
  const mesh = createOrbitalMesh(positions, densities, n);

  // Start at opacity 0 for fade-in
  const material = mesh.material as PointsMaterial;
  material.opacity = 0;
  scene.add(mesh);

  // Update camera
  camera.position.z = 2 * n * n + 10;
  camera.updateProjectionMatrix();

  // Fade in over ~300ms
  const targetOpacity = 0.6;
  const duration = 300;
  const startTime = performance.now();

  function animateFadeIn() {
    const elapsed = performance.now() - startTime;
    const progress = Math.min(elapsed / duration, 1);
    material.opacity = targetOpacity * progress;

    if (progress < 1) {
      activeAnimation = requestAnimationFrame(animateFadeIn);
    } else {
      activeAnimation = null;
    }
  }

  activeAnimation = requestAnimationFrame(animateFadeIn);
}
