export function getOrbitalName(n: number, l: number, m: number): string {
  if (l === 0) {
    return `${n}s`;
  }
  if (l === 1) {
    const sub = m === 0 ? "p_z" : m === 1 ? "p_x" : "p_y";
    return `${n}${sub}`;
  }
  if (l === 2) {
    let sub: string;
    if (m === 0) sub = "d_z²";
    else if (m === 1) sub = "d_xz";
    else if (m === -1) sub = "d_yz";
    else if (m === 2) sub = "d_x²-y²";
    else sub = "d_xy";
    return `${n}${sub}`;
  }
  if (l === 3) {
    return `${n}f`;
  }
  return `${n}[l=${l}, m=${m}]`;
}
