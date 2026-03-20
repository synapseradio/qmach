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
