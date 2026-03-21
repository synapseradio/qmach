/**
 * Generates 3D point clouds distributed according to |ψ|² for hydrogen
 * orbitals using rejection sampling.
 */

import {
  computeProbabilityDensity,
  precomputeConstants,
} from "./wavefunction";

const DEFAULT_COUNT = 20_000;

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

  const radialSteps = 100;
  for (const [theta, phi] of axisDirections) {
    for (let i = 0; i <= radialSteps; i++) {
      const r = (i / radialSteps) * rMax;
      const d = computeProbabilityDensity(n, l, m, r, theta, phi);
      if (d > maxDensity) maxDensity = d;
    }
  }

  // Sample at 45-degree diagonals to catch off-axis peaks (d_xy, d_x²-y²).
  const diagonals: Array<[number, number]> = [
    [Math.PI / 2, Math.PI / 4],
    [Math.PI / 2, (3 * Math.PI) / 4],
    [Math.PI / 4, 0],
    [Math.PI / 4, Math.PI / 2],
  ];
  for (const [theta, phi] of diagonals) {
    for (let i = 0; i <= radialSteps; i++) {
      const r = (i / radialSteps) * rMax;
      const d = computeProbabilityDensity(n, l, m, r, theta, phi);
      if (d > maxDensity) maxDensity = d;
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
  const effectiveCount = count ?? DEFAULT_COUNT;
  const rMax = n * n * 3 + 5;
  const maxDensity = estimateMaxDensity(n, l, m, rMax);

  // Precompute all (n,l,m)-dependent constants for the hot loop
  const evaluator = precomputeConstants(n, l, m);

  const positions = new Float32Array(3 * effectiveCount);
  const densities = new Float32Array(effectiveCount);

  let accepted = 0;

  while (accepted < effectiveCount) {
    // Sample in spherical coordinates for much better acceptance rate.
    // r³ distribution gives uniform volume sampling in a sphere.
    const r = rMax * Math.cbrt(Math.random());
    const theta = Math.acos(1 - 2 * Math.random());
    const phi = 2 * Math.PI * Math.random();

    const density = evaluator.density(r, theta, phi);
    const acceptProb = density / maxDensity;

    if (Math.random() < acceptProb) {
      const sinTheta = Math.sin(theta);
      const x = r * sinTheta * Math.cos(phi);
      const y = r * sinTheta * Math.sin(phi);
      const z = r * Math.cos(theta);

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
