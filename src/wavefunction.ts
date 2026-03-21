/**
 * Pure math module for hydrogen atom wavefunctions in atomic units (a0 = 1).
 * No external dependencies.
 */

export type QuantumNumbers = { n: number; l: number; m: number };

export function validateQuantumNumbers(qn: QuantumNumbers): boolean {
  const { n, l, m } = qn;
  if (!Number.isInteger(n) || !Number.isInteger(l) || !Number.isInteger(m)) {
    return false;
  }
  return n >= 1 && l >= 0 && l < n && m >= -l && m <= l;
}

// --- Internal math helpers ---

/** Factorial for non-negative integers. Returns 1 for n=0. */
export function factorial(n: number): number {
  if (n < 0) return NaN;
  if (n === 0 || n === 1) return 1;
  let result = 1;
  for (let i = 2; i <= n; i++) {
    result *= i;
  }
  return result;
}

/**
 * Binomial coefficient C(n, k) = n! / (k! * (n-k)!).
 * Returns 0 when k < 0 or k > n.
 */
function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  // Use the smaller of k, n-k for efficiency
  const k2 = Math.min(k, n - k);
  let result = 1;
  for (let i = 0; i < k2; i++) {
    result = (result * (n - i)) / (i + 1);
  }
  return result;
}

/**
 * Associated Laguerre polynomial L_n^k(x).
 *
 * L_n^k(x) = sum_{j=0}^{n} (-1)^j * C(n+k, n-j) * x^j / j!
 */
export function associatedLaguerre(n: number, k: number, x: number): number {
  let sum = 0;
  for (let j = 0; j <= n; j++) {
    const sign = j % 2 === 0 ? 1 : -1;
    sum += sign * binomial(n + k, n - j) * Math.pow(x, j) / factorial(j);
  }
  return sum;
}

/**
 * Associated Legendre polynomial P_l^m(cos theta).
 * Includes the Condon-Shortley phase (-1)^m.
 * Only valid for m >= 0. For m < 0, use the relation handled by the caller.
 */
export function associatedLegendre(l: number, m: number, x: number): number {
  if (m < 0) {
    // P_l^{-m} = (-1)^m * (l-m)!/(l+m)! * P_l^m
    const absM = -m;
    return (
      (absM % 2 === 0 ? 1 : -1) *
      (factorial(l - absM) / factorial(l + absM)) *
      associatedLegendre(l, absM, x)
    );
  }

  // Base cases
  if (l === 0 && m === 0) return 1;

  // P_m^m = (-1)^m * (2m-1)!! * (1-x^2)^(m/2)
  // Start from P_m^m and recurse up in l.

  // Compute P_m^m
  let pmm = 1.0;
  if (m > 0) {
    const sinTheta = Math.sqrt(1 - x * x);
    let doubleFactorial = 1.0;
    for (let i = 1; i <= m; i++) {
      doubleFactorial *= 2 * i - 1;
    }
    pmm = (m % 2 === 0 ? 1 : -1) * doubleFactorial * Math.pow(sinTheta, m);
  }

  if (l === m) return pmm;

  // P_{m+1}^m = x * (2m+1) * P_m^m
  let pmmp1 = x * (2 * m + 1) * pmm;
  if (l === m + 1) return pmmp1;

  // Recurrence: (l-m)*P_l^m = x*(2l-1)*P_{l-1}^m - (l+m-1)*P_{l-2}^m
  let result = 0;
  for (let ll = m + 2; ll <= l; ll++) {
    result = (x * (2 * ll - 1) * pmmp1 - (ll + m - 1) * pmm) / (ll - m);
    pmm = pmmp1;
    pmmp1 = result;
  }
  return result;
}

/**
 * Real spherical harmonic Y_lm(theta, phi).
 *
 * m > 0: Y_lm = sqrt(2) * N_lm * P_l^m(cos theta) * cos(m * phi)
 * m = 0: Y_l0 = N_l0 * P_l^0(cos theta)
 * m < 0: Y_lm = sqrt(2) * N_l|m| * P_l^|m|(cos theta) * sin(|m| * phi)
 *
 * N_lm = sqrt( (2l+1)/(4*pi) * (l-|m|)!/(l+|m|)! )
 */
export function realSphericalHarmonic(
  l: number,
  m: number,
  theta: number,
  phi: number,
): number {
  const absM = Math.abs(m);
  const norm = Math.sqrt(
    ((2 * l + 1) / (4 * Math.PI)) *
      (factorial(l - absM) / factorial(l + absM)),
  );
  const plm = associatedLegendre(l, absM, Math.cos(theta));

  if (m > 0) {
    return Math.SQRT2 * norm * plm * Math.cos(m * phi);
  }
  if (m < 0) {
    return Math.SQRT2 * norm * plm * Math.sin(absM * phi);
  }
  // m === 0
  return norm * plm;
}

/**
 * Radial wavefunction R_nl(r) in atomic units (a0 = 1).
 *
 * R_nl(r) = sqrt( (2/n)^3 * (n-l-1)! / (2n * (n+l)!) ) * exp(-r/n) * (2r/n)^l * L_{n-l-1}^{2l+1}(2r/n)
 */
export function radialWavefunction(
  n: number,
  l: number,
  r: number,
): number {
  const rho = (2 * r) / n;
  const normSq =
    Math.pow(2 / n, 3) * (factorial(n - l - 1) / (2 * n * factorial(n + l)));
  const norm = Math.sqrt(normSq);
  const expPart = Math.exp(-rho / 2); // exp(-r/n) = exp(-rho/2)
  const rhoPowL = Math.pow(rho, l);
  const laguerre = associatedLaguerre(n - l - 1, 2 * l + 1, rho);

  return norm * expPart * rhoPowL * laguerre;
}

/**
 * Full hydrogen wavefunction psi(n, l, m, r, theta, phi).
 * Returns the real-valued wavefunction using real spherical harmonics.
 */
export function wavefunction(
  n: number,
  l: number,
  m: number,
  r: number,
  theta: number,
  phi: number,
): number {
  return radialWavefunction(n, l, r) * realSphericalHarmonic(l, m, theta, phi);
}

/**
 * Probability density |psi(n, l, m, r, theta, phi)|^2.
 */
export function computeProbabilityDensity(
  n: number,
  l: number,
  m: number,
  r: number,
  theta: number,
  phi: number,
): number {
  const psi = wavefunction(n, l, m, r, theta, phi);
  return psi * psi;
}

// --- Precomputed evaluator ---

export interface OrbitalEvaluator {
  density(r: number, theta: number, phi: number): number;
  radialSq(r: number): number;
  angularSq(theta: number, phi: number): number;
}

export interface RadialCDF {
  rValues: Float64Array;
  cdf: Float64Array;
}

/**
 * Tabulate the radial probability distribution P(r) = r² * |R_nl(r)|²
 * and build its cumulative distribution function for inverse-CDF sampling.
 */
export function tabulateRadialCDF(
  evaluator: OrbitalEvaluator,
  rMax: number,
  steps = 1000,
): RadialCDF {
  const rValues = new Float64Array(steps + 1);
  const pdf = new Float64Array(steps + 1);

  for (let i = 0; i <= steps; i++) {
    const r = (i / steps) * rMax;
    rValues[i] = r;
    pdf[i] = r * r * evaluator.radialSq(r);
  }

  // Trapezoidal integration for CDF
  const cdf = new Float64Array(steps + 1);
  cdf[0] = 0;
  for (let i = 1; i <= steps; i++) {
    const dr = rValues[i]! - rValues[i - 1]!;
    cdf[i] = cdf[i - 1]! + 0.5 * (pdf[i - 1]! + pdf[i]!) * dr;
  }

  // Normalize to [0, 1]
  const total = cdf[steps]!;
  if (total > 0) {
    for (let i = 0; i <= steps; i++) {
      cdf[i] = cdf[i]! / total;
    }
  }

  return { rValues, cdf };
}

/**
 * Sample a radius from the tabulated radial CDF via inverse-CDF + binary search.
 */
export function sampleRadiusCDF(radialCdf: RadialCDF): number {
  const u = Math.random();
  const { rValues, cdf } = radialCdf;
  const len = cdf.length;

  // Binary search for the interval where cdf[lo] <= u < cdf[hi]
  let lo = 0;
  let hi = len - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid]! <= u) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  // Linear interpolation within the interval
  const cdfLo = cdf[lo]!;
  const cdfHi = cdf[hi]!;
  const frac = cdfHi > cdfLo ? (u - cdfLo) / (cdfHi - cdfLo) : 0;
  return rValues[lo]! + frac * (rValues[hi]! - rValues[lo]!);
}

/**
 * Estimate the maximum of |Y_lm(theta, phi)|² over the sphere by scanning
 * a coarse grid. Returns max * 1.2 safety factor.
 */
export function estimateMaxAngularSq(evaluator: OrbitalEvaluator): number {
  let maxVal = 0;
  const thetaSteps = 90;
  const phiSteps = 90;
  for (let it = 0; it <= thetaSteps; it++) {
    const theta = (it / thetaSteps) * Math.PI;
    for (let ip = 0; ip <= phiSteps; ip++) {
      const phi = (ip / phiSteps) * 2 * Math.PI;
      const val = evaluator.angularSq(theta, phi);
      if (val > maxVal) maxVal = val;
    }
  }
  return maxVal * 1.2;
}

/**
 * Precompute all (n,l,m)-dependent constants so per-point evaluation avoids
 * factorial, binomial, sqrt, and normalization recomputation.
 *
 * The returned evaluator's hot path uses:
 *  exp(-rho/2) * rho^l * hornerLaguerre(rho) * legendreRecurrence(cosTheta) * cos/sin(m*phi)
 */
export function precomputeConstants(
  n: number,
  l: number,
  m: number,
): OrbitalEvaluator {
  const absM = Math.abs(m);
  const twoOverN = 2 / n;

  // Radial normalization: sqrt( (2/n)^3 * (n-l-1)! / (2n * (n+l)!) )
  const radialNorm = Math.sqrt(
    Math.pow(twoOverN, 3) *
      (factorial(n - l - 1) / (2 * n * factorial(n + l))),
  );

  // Spherical harmonic normalization: sqrt( (2l+1)/(4π) * (l-|m|)!/(l+|m|)! )
  const ylmNorm = Math.sqrt(
    ((2 * l + 1) / (4 * Math.PI)) *
      (factorial(l - absM) / factorial(l + absM)),
  );

  // sqrt(2) multiplier for m ≠ 0
  const angularPrefix = m !== 0 ? Math.SQRT2 * ylmNorm : ylmNorm;

  // Laguerre polynomial coefficients for L_{n-l-1}^{2l+1}(rho).
  // L_p^k(x) = sum_{j=0}^{p} (-1)^j * C(p+k, p-j) * x^j / j!
  // Store coefficients c_j so L(x) = c_0 + c_1*x + c_2*x^2 + ...
  const p = n - l - 1;
  const k = 2 * l + 1;
  const laguerreCoeffs = new Float64Array(p + 1);
  for (let j = 0; j <= p; j++) {
    const sign = j % 2 === 0 ? 1 : -1;
    laguerreCoeffs[j] = sign * binomial(p + k, p - j) / factorial(j);
  }

  // Evaluate Laguerre via Horner's method: c_p*x^p + ... + c_0
  // Horner: result = c_p; result = result*x + c_{p-1}; ...
  function hornerLaguerre(x: number): number {
    let result = laguerreCoeffs[p]!;
    for (let j = p - 1; j >= 0; j--) {
      result = result * x + laguerreCoeffs[j]!;
    }
    return result;
  }

  // Associated Legendre via recurrence (same algorithm, no factorial calls).
  // This is already efficient — the main win is avoiding re-normalizing.
  function legendrePlm(cosTheta: number): number {
    return associatedLegendre(l, absM, cosTheta);
  }

  function radialSq(r: number): number {
    const rho = twoOverN * r;
    const expPart = Math.exp(-rho / 2);
    const rhoPowL = l === 0 ? 1 : l === 1 ? rho : Math.pow(rho, l);
    const laguerre = hornerLaguerre(rho);
    const radial = radialNorm * expPart * rhoPowL * laguerre;
    return radial * radial;
  }

  function angularSq(theta: number, phi: number): number {
    const plm = legendrePlm(Math.cos(theta));
    let angular: number;
    if (m > 0) {
      angular = Math.cos(m * phi);
    } else if (m < 0) {
      angular = Math.sin(absM * phi);
    } else {
      angular = 1;
    }
    const ang = angularPrefix * plm * angular;
    return ang * ang;
  }

  function density(r: number, theta: number, phi: number): number {
    return radialSq(r) * angularSq(theta, phi);
  }

  return { density, radialSq, angularSq };
}
