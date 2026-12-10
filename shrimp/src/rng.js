// Seeded randomness. The simulation never calls Math.random.

export function hash32(...parts) {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    const s = String(p);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 0x9e37;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class RNG {
  constructor(seed) {
    this.s = (seed >>> 0) || 0x9e3779b9;
  }
  next() {
    // mulberry32
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  // Roughly normal, mean 0, sd 1 (sum of four uniforms).
  gauss() {
    let u = 0;
    for (let i = 0; i < 4; i++) u += this.next();
    return (u - 2) / 0.57735;
  }
  // items: [[weight, value], ...]
  weighted(items) {
    let total = 0;
    for (const it of items) total += it[0];
    if (total <= 0) return items.length ? items[0][1] : null;
    let r = this.next() * total;
    for (const it of items) {
      r -= it[0];
      if (r <= 0) return it[1];
    }
    return items[items.length - 1][1];
  }
}
