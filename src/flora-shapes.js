/** Deterministic distribution for the vegetation, wind and outcrops. */
export function seed(n) {
  return () => {
    n = (n + 0x6D2B79F5) | 0
    let t = Math.imul(n ^ (n >>> 15), n | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
