/**
 * Generates 3D point clouds distributed according to |ψ|² for hydrogen
 * orbitals using rejection sampling.
 */

import { computeProbabilityDensity } from "./wavefunction";

const DEFAULT_COUNT = 50_000;

/**
 * Estimates the maximum probability density for orbital (n, l, m) by
 * sampling candidate points known to contain the peak.
 *
 * Strategy:
 *  - For s orbitals (l=0), the maximum is at r=0.
 *  - For all orbitals, scan along the six Cartesian semi-axes at radii
 *    spaced up to r_max, and on a coarse 3D grid. Take the maximum found,
 *    then multiply by a safety factor to avoid under-estimating.
 */
function estimateMaxDensity(
  n: number,
  l: number,
  m: number,
  rMax: number,
): number {
  let maxDensity = 0;

  // For s orbitals the peak is at the origin.
  if (l === 0) {
    const d = computeProbabilityDensity(n, l, m, 0, 0, 0);
    if (d > maxDensity) maxDensity = d;
  }

  // Sample along each Cartesian semi-axis at many radii.
  // theta/phi for each axis direction:
  //   +x: theta=PI/2, phi=0
  //   -x: theta=PI/2, phi=PI
  //   +y: theta=PI/2, phi=PI/2
  //   -y: theta=PI/2, phi=3PI/2
  //   +z: theta=0,    phi=0  (any phi)
  //   -z: theta=PI,   phi=0
  const axisDirections: Array<[number, number]> = [
    [Math.PI / 2, 0],
    [Math.PI / 2, Math.PI],
    [Math.PI / 2, Math.PI / 2],
    [Math.PI / 2, (3 * Math.PI) / 2],
    [0, 0],
    [Math.PI, 0],
  ];

  const radialSteps = 200;
  for (const [theta, phi] of axisDirections) {
    for (let i = 0; i <= radialSteps; i++) {
      const r = (i / radialSteps) * rMax;
      const d = computeProbabilityDensity(n, l, m, r, theta, phi);
      if (d > maxDensity) maxDensity = d;
    }
  }

  // Also sample a coarse 3D grid to catch off-axis peaks (p, d orbitals).
  const gridSteps = 10; // 10^3 = 1000 points
  for (let ix = -gridSteps; ix <= gridSteps; ix++) {
    for (let iy = -gridSteps; iy <= gridSteps; iy++) {
      for (let iz = -gridSteps; iz <= gridSteps; iz++) {
        const x = (ix / gridSteps) * rMax;
        const y = (iy / gridSteps) * rMax;
        const z = (iz / gridSteps) * rMax;
        const r = Math.sqrt(x * x + y * y + z * z);
        if (r === 0) {
          const d = computeProbabilityDensity(n, l, m, 0, 0, 0);
          if (d > maxDensity) maxDensity = d;
          continue;
        }
        const theta = Math.acos(z / r);
        const phi = Math.atan2(y, x);
        const d = computeProbabilityDensity(n, l, m, r, theta, phi);
        if (d > maxDensity) maxDensity = d;
      }
    }
  }

  // Safety factor: multiply by 1.5 to avoid under-estimating the max,
  // which would bias the distribution. Over-estimating only costs speed.
  return maxDensity * 1.5;
}

/**
 * Generates points in 3D space distributed according to |ψ(n,l,m)|² using
 * rejection sampling.
 *
 * @param n - Principal quantum number (n >= 1)
 * @param l - Azimuthal quantum number (0 <= l < n)
 * @param m - Magnetic quantum number (-l <= m <= l)
 * @param count - Number of accepted points to generate (default: 80,000 for n≥3, 50,000 otherwise)
 * @returns positions: Float32Array of length 3*count ([x,y,z, x,y,z, ...])
 *          densities: Float32Array of length count
 */
export function generateOrbitalPoints(
  n: number,
  l: number,
  m: number,
  count?: number,
): { positions: Float32Array; densities: Float32Array } {
  const effectiveCount = count ?? (n >= 3 ? 80_000 : DEFAULT_COUNT);
  const rMax = 2 * n * n * (n + 5);
  const maxDensity = estimateMaxDensity(n, l, m, rMax);

  const positions = new Float32Array(3 * effectiveCount);
  const densities = new Float32Array(effectiveCount);

  let accepted = 0;

  while (accepted < effectiveCount) {
    // Uniform sample in [-rMax, rMax]³
    const x = (Math.random() * 2 - 1) * rMax;
    const y = (Math.random() * 2 - 1) * rMax;
    const z = (Math.random() * 2 - 1) * rMax;

    const r = Math.sqrt(x * x + y * y + z * z);

    let theta: number;
    let phi: number;
    if (r === 0) {
      theta = 0;
      phi = 0;
    } else {
      theta = Math.acos(z / r);
      phi = Math.atan2(y, x);
    }

    const density = computeProbabilityDensity(n, l, m, r, theta, phi);
    const acceptProb = density / maxDensity;

    if (Math.random() < acceptProb) {
      const base = accepted * 3;
      positions[base] = x;
      positions[base + 1] = y;
      positions[base + 2] = z;
      densities[accepted] = density;
      accepted++;
    }
  }

  return { positions, densities };
}
