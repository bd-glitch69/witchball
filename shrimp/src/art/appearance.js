// Cosmetic identity (v0.04): a seeded appearance genome per specimen, a
// copyable descriptor, and the painter that recolours the cut-out sprites.
//
// Separation (nothing here reaches the simulation):
//   identity + combat attributes   fighters.js (name, origin, attrs, tendencies)
//   cosmetic genetics              genome.palette / .pattern / .marks / .wear
//   proportions (visual only)      genome.prop: drawn bigger or smaller, never
//                                  heavier, longer-reaching or harder to hit
//   temporary condition            not built (would be a render-time layer)
//
// Patterns are laid out in body coordinates, not per part: u runs from the head
// along the carapace and down the chain of abdominal segments to the tail fan
// (each segment parameterised between its two seams), v across the body. A
// pixel on a seam gets the same (u, v) from both segments, so a stripe is one
// stripe: when the tail curls, it bends with the segments and stays whole.
//
// There are no rarity labels anywhere, by ruling: which specimens look
// exceptional is for people to notice.

import { RNG, hash32 } from '../rng.js';
import { mapOf, spriteOf, rigFor, artReady } from './species.js';

export const PATTERN_FAMILIES = ['solid', 'speckled', 'spotted', 'banded', 'mottled', 'marbled', 'calico', 'gradient', 'twotone', 'patches'];
export const FAMILY_LABELS = {
  solid: 'Solid', speckled: 'Speckled', spotted: 'Spotted', banded: 'Banded', mottled: 'Mottled', marbled: 'Marbled',
  calico: 'Calico', gradient: 'Gradient', twotone: 'Two-tone', patches: 'High-contrast patches',
};
export const MARK_KINDS = ['none', 'speckle', 'dorsal', 'rim', 'freckles'];
export const MARK_LABELS = { none: 'None', speckle: 'Fine speckle', dorsal: 'Dorsal stripe', rim: 'Dark rims', freckles: 'Freckles' };
export const LOOK_COLOURS = ['shell', 'abdomen', 'claw', 'legs', 'pattern', 'secondary'];
export const PROPORTIONS = { claw: [0.78, 1.28], abdomen: [0.9, 1.12], antennae: [0.7, 1.35], legs: [0.88, 1.14], fan: [0.85, 1.2] };

// ------------------------------------------------------------ the genome

// Colourways: [hue centre, hue spread, saturation range, lightness range] with
// a weight per species. Internal only; never shown.
const COLOURWAYS = [
  // hue  spread  sat          light          shrimp crayfish lobster
  [2, 10, [0.65, 0.9], [0.42, 0.55], [8, 12, 24]],     // red
  [20, 8, [0.7, 0.95], [0.48, 0.6], [26, 10, 10]],     // orange
  [215, 22, [0.55, 0.85], [0.34, 0.5], [6, 26, 13]],   // blue
  [48, 8, [0.75, 0.95], [0.5, 0.62], [6, 6, 7]],       // yellow
  [95, 30, [0.3, 0.55], [0.28, 0.4], [5, 12, 10]],     // olive
  [24, 10, [0.35, 0.55], [0.24, 0.34], [4, 12, 9]],    // brown
  [285, 25, [0.45, 0.7], [0.38, 0.5], [5, 6, 7]],      // purple
  [338, 14, [0.55, 0.8], [0.6, 0.74], [20, 5, 6]],     // pink
  [40, 20, [0.06, 0.2], [0.8, 0.9], [12, 5, 6]],       // pale
  [220, 20, [0.12, 0.3], [0.11, 0.2], [3, 6, 5]],      // near-black
  [180, 14, [0.45, 0.7], [0.38, 0.5], [5, 6, 3]],      // teal
];
const SPECIES_COL = { shrimp: 0, crayfish: 1, lobster: 2 };

const rnd3 = (x) => Math.round(x * 1000) / 1000;
const wrapHue = (h) => ((h % 360) + 360) % 360;
const clampN = (x, a, b) => (x < a ? a : x > b ? b : x);

function colourway(r, species) {
  const col = SPECIES_COL[species] ?? 2;
  const w = r.weighted(COLOURWAYS.map((c) => [c[4][col], c]));
  return [wrapHue(w[0] + r.range(-w[1], w[1])), r.range(w[2][0], w[2][1]), r.range(w[3][0], w[3][1])];
}
function variant(r, c) {
  return [wrapHue(c[0] + r.range(-25, 25)), clampN(c[1] + r.range(-0.2, 0.15), 0.05, 1), clampN(c[2] + r.range(-0.14, 0.14), 0.1, 0.9)];
}
function scheme(r, c) {
  const k = r.weighted([[30, 'dark'], [20, 'light'], [15, 'complement'], [20, 'analog'], [15, 'mono']]);
  if (k === 'dark') return [c[0], clampN(c[1] + 0.05, 0, 1), c[2] * r.range(0.3, 0.55)];
  if (k === 'light') return [wrapHue(c[0] + r.range(-15, 15)), c[1] * 0.6, clampN(c[2] + r.range(0.22, 0.36), 0, 0.93)];
  if (k === 'complement') return [wrapHue(c[0] + 180 + r.range(-20, 20)), clampN(c[1], 0.45, 0.9), clampN(c[2], 0.3, 0.6)];
  if (k === 'analog') return [wrapHue(c[0] + r.pick([-1, 1]) * r.range(30, 60)), c[1], clampN(c[2] + r.range(-0.12, 0.12), 0.15, 0.8)];
  return r.chance(0.5) ? [c[0], 0.15, r.range(0.07, 0.13)] : [c[0], 0.12, r.range(0.86, 0.94)];
}
const clip = (x, [a, b]) => clampN(x, a, b);

export function genomeFor(species, seed) {
  seed >>>= 0;
  const r = new RNG(hash32('look', species, seed));
  const shell = colourway(r, species);
  const abdomen = r.chance(0.7) ? shell.slice() : variant(r, shell);
  const claw = r.chance(0.55) ? shell.slice() : r.chance(0.6) ? variant(r, shell) : colourway(r, species);
  const legs = r.chance(0.5) ? [claw[0], claw[1] * 0.9, clampN(claw[2] + 0.07, 0, 0.9)] : [shell[0], shell[1] * 0.8, clampN(shell[2] + 0.1, 0, 0.92)];
  const pattern = scheme(r, shell);
  const secondary = scheme(r, shell);
  const family = r.weighted([[18, 'solid'], [12, 'speckled'], [12, 'spotted'], [13, 'banded'], [10, 'mottled'], [8, 'marbled'], [7, 'calico'], [9, 'gradient'], [5, 'twotone'], [7, 'patches']]);
  const rot = family === 'banded' ? r.range(-0.35, 0.35)
    : family === 'twotone' || family === 'gradient' ? r.pick([0, Math.PI / 2, Math.PI, -Math.PI / 2]) + r.range(-0.2, 0.2)
      : r.range(0, Math.PI);
  const g = {
    v: 1, species, seed,
    palette: { shell, abdomen, claw, legs, pattern, secondary },
    pattern: {
      family, seed: r.int(1, 2147483646), px: r.range(-3, 3), py: r.range(-2, 2), scale: r.range(0.6, 1.5), rot,
      coverage: r.range(0.25, 0.7), intensity: r.range(0.6, 1), claws: r.chance(0.6),
    },
    marks: { kind: r.weighted([[45, 'none'], [18, 'speckle'], [15, 'dorsal'], [11, 'rim'], [11, 'freckles']]), amount: r.range(0.3, 1) },
    wear: r.next() ** 2 * 0.8,
    prop: {
      claw: clip(1 + r.gauss() * 0.09, PROPORTIONS.claw), abdomen: clip(1 + r.gauss() * 0.04, PROPORTIONS.abdomen),
      antennae: clip(1 + r.gauss() * 0.12, PROPORTIONS.antennae), legs: clip(1 + r.gauss() * 0.05, PROPORTIONS.legs),
      fan: clip(1 + r.gauss() * 0.07, PROPORTIONS.fan),
    },
  };
  return roundLook(g);
}

function roundLook(g) {
  const out = JSON.parse(JSON.stringify(g, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? rnd3(v) : v)));
  return out;
}

// ------------------------------------------------------------ descriptor

// "SB1." + base64url(JSON). Copy it, paste it back, get the same specimen.
export function encodeLook(g) {
  const b = btoa(JSON.stringify(roundLook(g)));
  return 'SB1.' + b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeLook(s) {
  s = String(s || '').trim();
  if (!s.startsWith('SB1.')) throw new Error('not a specimen descriptor (they start SB1.)');
  let b = s.slice(4).replace(/-/g, '+').replace(/_/g, '/');
  while (b.length % 4) b += '=';
  const g = JSON.parse(atob(b));
  if (!g || g.v !== 1 || !mapOf(g.species) || !PATTERN_FAMILIES.includes(g.pattern?.family)) throw new Error('descriptor is damaged');
  for (const k of LOOK_COLOURS) if (!Array.isArray(g.palette?.[k]) || g.palette[k].length !== 3) throw new Error(`descriptor lacks colour ${k}`);
  if (!MARK_KINDS.includes(g.marks?.kind)) throw new Error('descriptor has an unknown marking');
  for (const [k, lim] of Object.entries(PROPORTIONS)) g.prop[k] = clip(Number(g.prop?.[k]) || 1, lim);
  return g;
}

// ------------------------------------------------------------ noise (pure)

function hn(ix, iy, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1103515245);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hn(ix, iy, seed), b = hn(ix + 1, iy, seed), c = hn(ix, iy + 1, seed), d = hn(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(x, y, seed, oct = 4) {
  let s = 0, amp = 0.5, n = 0;
  for (let o = 0; o < oct; o++) { s += amp * vnoise(x, y, seed + o * 131); n += amp; x *= 2.03; y *= 2.03; amp *= 0.5; }
  return s / n;
}
// Jittered dots: distance to the nearest dot, in units of that dot's radius
// (< 1 inside a dot). density: share of cells that hold a dot.
function dots(x, y, seed, density, rmin, rmax) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let best = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j;
    if (hn(cx, cy, seed) > density) continue;
    const px = cx + 0.2 + 0.6 * hn(cx, cy, seed + 1), py = cy + 0.2 + 0.6 * hn(cx, cy, seed + 2);
    const r = rmin + (rmax - rmin) * hn(cx, cy, seed + 3);
    const d = Math.hypot(x - px, y - py) / r;
    if (d < best) best = d;
  }
  return best;
}
const sstep = (a, b, x) => { const t = clampN((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Pattern weights at body point (u, v) (half-lengths): [pattern colour, secondary colour].
export function patternAt(P, u, v) {
  const c = Math.cos(P.rot), s = Math.sin(P.rot);
  const x0 = u - P.px * 0.3, y0 = v - P.py * 0.3;
  const x = (x0 * c - y0 * s) / P.scale, y = (x0 * s + y0 * c) / P.scale;
  const cov = P.coverage, sd = P.seed;
  let a = 0, b = 0;
  switch (P.family) {
    case 'solid': break;
    case 'speckled': a = 1 - sstep(0.75, 1, dots(x * 8, y * 8, sd, 0.25 + cov, 0.14, 0.3)); break;
    case 'spotted': {
      const d = dots(x * 2.4, y * 2.4, sd, 0.3 + cov * 0.6, 0.22, 0.42);
      a = 1 - sstep(0.9, 1, d);
      break;
    }
    case 'banded': {
      const t = x * 2.2 + 0.35 * (fbm(x * 1.2, y * 1.2, sd, 2) - 0.5);
      const f = t - Math.floor(t);
      a = sstep(-0.03, 0.03, cov * 0.8 - f) * sstep(-0.03, 0.03, f);
      break;
    }
    case 'mottled': {
      const n = fbm(x * 1.7 + 11, y * 1.7, sd), t = 0.66 - cov * 0.34;
      a = sstep(t - 0.07, t + 0.07, n);
      b = 0.5 * (1 - sstep(0.2, 0.3, n));
      break;
    }
    case 'marbled': {
      const m = Math.abs(Math.sin((x * 1.6 + fbm(x * 1.1, y * 1.1, sd) * 5) * Math.PI));
      a = 1 - sstep(0, 0.07 + cov * 0.3, m);
      const m2 = Math.abs(Math.sin((y * 2.1 + fbm(x * 1.3 + 7, y * 1.3, sd + 9) * 4) * Math.PI));
      b = 0.6 * (1 - sstep(0, 0.05, m2));
      break;
    }
    case 'calico': {
      const n1 = fbm(x * 1.4, y * 1.4, sd), n2 = fbm(x * 1.4 + 31, y * 1.4, sd + 77);
      a = sstep(-0.02, 0.02, n1 - (0.62 - cov * 0.22));
      b = (1 - a) * sstep(-0.02, 0.02, n2 - (0.6 - cov * 0.18));
      break;
    }
    case 'gradient': a = sstep(-0.9, 0.9, x / 1.6 + (cov - 0.5) * 1.4); break;
    case 'twotone': {
      const t = x + (cov - 0.5) * 1.6 + 0.08 * (fbm(y * 2, x * 0.5, sd, 2) - 0.5);
      a = sstep(-0.02, 0.02, t);
      break;
    }
    case 'patches': {
      const n = fbm(x * 0.95, y * 0.95, sd, 3), t = 0.64 - cov * 0.28;
      a = sstep(t - 0.012, t + 0.012, n);
      b = 1 - sstep(0.27, 0.29, n);
      break;
    }
  }
  const k = P.intensity;
  return [a * k, b * k];
}

// Secondary markings. vn: 0 at the dorsal edge, 1 at the ventral (NaN off the body).
export function marksAt(M, seed, u, v, vn) {
  switch (M.kind) {
    case 'speckle': return 1 - sstep(0.7, 1, dots(u * 13, v * 13, seed + 501, 0.15 + 0.45 * M.amount, 0.12, 0.26));
    case 'freckles': return 1 - sstep(0.85, 1, dots(u * 4.5, v * 4.5, seed + 601, 0.12 + 0.25 * M.amount, 0.18, 0.34));
    case 'dorsal': return vn === vn ? 1 - sstep(0.06 + 0.16 * M.amount, 0.1 + 0.16 * M.amount, vn) : 0;
    case 'rim': return vn === vn ? 0.8 * Math.max(1 - sstep(0, 0.1 + 0.08 * M.amount, vn), sstep(0.88 - 0.08 * M.amount, 1, vn)) : 0;
    default: return 0;
  }
}

// ------------------------------------------------------------ body coordinates

const FRAMES = {};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];
const len2 = (a) => Math.hypot(a[0], a[1]);
const unit = (a) => { const l = len2(a) || 1; return [a[0] / l, a[1] / l]; };
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function framesOf(species) {
  if (FRAMES[species]) return FRAMES[species];
  const M = mapOf(species), S = M.seams, n = S.length - 1, k = 1 / M.pxPerHl;
  const mids = S.map((s) => lerp2(s[0], s[1], 0.5));
  const U = [0];
  for (let i = 0; i < n; i++) U.push(U[i] + len2(sub(mids[i + 1], mids[i])));
  // A rigid frame at a seam: along points away from the body side it closes.
  const rigid = (si, toward) => {
    const across = unit(sub(S[si][1], S[si][0]));
    let along = [-across[1], across[0]];
    if (dot2(along, toward) < 0) along = [-along[0], -along[1]];
    return { m: mids[si], along, across, U: U[si], h: len2(sub(S[si][1], S[si][0])) };
  };
  const front = rigid(0, sub(mids[1], mids[0]));
  const back = rigid(n, sub(mids[n], mids[n - 1]));
  // Carapace column spans (dorsal top, ventral bottom) for the dorsal/rim marks.
  const poly = M.carapace, span = new Map();
  const xs = poly.map((p) => p[0]);
  for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
    let top = Infinity, bot = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a[0] <= x && b[0] >= x) || (b[0] <= x && a[0] >= x)) {
        const y = a[0] === b[0] ? Math.min(a[1], b[1]) : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
        const y2 = a[0] === b[0] ? Math.max(a[1], b[1]) : y;
        top = Math.min(top, y); bot = Math.max(bot, y2);
      }
    }
    if (top < bot) span.set(x, [top, bot]);
  }
  FRAMES[species] = { S, n, k, U, front, back, span };
  return FRAMES[species];
}

// Inverse bilinear on the quad between seams i and i+1: (t along, s dorsal->ventral).
function quadST(F, i, p) {
  const D0 = F.S[i][0], V0 = F.S[i][1], D1 = F.S[i + 1][0], V1 = F.S[i + 1][1];
  let t = 0.5, s = 0.5;
  for (let it = 0; it < 6; it++) {
    const D = lerp2(D0, D1, t), V = lerp2(V0, V1, t);
    const q = lerp2(D, V, s);
    const ex = q[0] - p[0], ey = q[1] - p[1];
    const dt = [(1 - s) * (D1[0] - D0[0]) + s * (V1[0] - V0[0]), (1 - s) * (D1[1] - D0[1]) + s * (V1[1] - V0[1])];
    const ds = [V[0] - D[0], V[1] - D[1]];
    const det = dt[0] * ds[1] - dt[1] * ds[0];
    if (Math.abs(det) < 1e-9) break;
    t -= (ex * ds[1] - ey * ds[0]) / det;
    s -= (dt[0] * ey - dt[1] * ex) / det;
  }
  return [t, s];
}

// Body coordinates of source pixel p for a part: [u, v, vn] (u, v in half-lengths).
export function bodyUV(species, part, p) {
  const F = framesOf(species);
  const segOf = part.kind === 'seg' ? part.i : part.kind === 'swim' ? Number(String(part.parent).slice(3)) : -1;
  if (segOf >= 0) {
    const [t, s] = quadST(F, segOf, p);
    const D = lerp2(F.S[segOf][0], F.S[segOf + 1][0], t), V = lerp2(F.S[segOf][1], F.S[segOf + 1][1], t);
    const len = F.U[segOf + 1] - F.U[segOf];
    return [(F.U[segOf] + t * len) * F.k, (s - 0.5) * len2(sub(V, D)) * F.k, part.kind === 'seg' ? s : NaN];
  }
  const R = part.kind === 'fan' ? F.back : F.front;
  const d = sub(p, R.m);
  const u = R.U + dot2(d, R.along), w = dot2(d, R.across);
  let vn = NaN;
  if (part.kind === 'fan') vn = 0.5 + w / R.h;
  else if (part.name === 'carapace') {
    const sp = F.span.get(Math.round(p[0]));
    if (sp) vn = (p[1] - sp[0]) / (sp[1] - sp[0]);
  }
  return [u * F.k, w * F.k, vn];
}

// ------------------------------------------------------------ colour

function hsl2rgb(h, s, l, out, o) {
  h = wrapHue(h) / 60;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h % 2) - 1)), m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 1) { r = c; g = x; } else if (h < 2) { r = x; g = c; } else if (h < 3) { g = c; b = x; }
  else if (h < 4) { g = x; b = c; } else if (h < 5) { r = x; b = c; } else { r = c; b = x; }
  out[o] = (r + m) * 255; out[o + 1] = (g + m) * 255; out[o + 2] = (b + m) * 255;
}
function rgb2hsl(r, g, b, out) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  out[0] = h; out[1] = s; out[2] = l;
}
// A palette colour at the illustration's local shading (shade 1 = the reference tone).
function shaded(c, shade, refL, out, o) {
  const l = shade <= 1 ? c[2] * shade : c[2] + (1 - c[2]) * Math.min(1, (shade - 1) / (1 / refL - 1));
  hsl2rgb(c[0], c[1], clampN(l, 0, 1), out, o);
}

const REF_L = {};
function refLightness(species) {
  if (REF_L[species]) return REF_L[species];
  const s = spriteOf(species, 'carapace');
  const d = s.canvas.getContext('2d').getImageData(0, 0, s.canvas.width, s.canvas.height).data;
  const ls = [], hsl = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue;
    rgb2hsl(d[i], d[i + 1], d[i + 2], hsl);
    if (hsl[1] > 0.3 && hsl[2] > 0.15 && hsl[2] < 0.9) ls.push(hsl[2]);
  }
  ls.sort((a, b) => a - b);
  REF_L[species] = ls.length ? ls[ls.length >> 1] : 0.5;
  return REF_L[species];
}

const REGION_COLOUR = { carapace: 'shell', abdomen: 'abdomen', tail: 'abdomen', claws: 'claw', legs: 'legs', swimmerets: 'legs', antennae: 'legs' };

// Recolour one part sprite at `res` times source resolution.
function paintPart(species, g, part, res, refL) {
  const base = spriteOf(species, part.name);
  if (!base) return null;
  const w = Math.max(1, Math.round(base.canvas.width * res)), h = Math.max(1, Math.round(base.canvas.height * res));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  c.drawImage(base.canvas, 0, 0, w, h);
  const id = c.getImageData(0, 0, w, h), d = id.data;
  const P = g.palette, region = part.region;
  const own = P[REGION_COLOUR[region] || 'shell'];
  const patterned = region !== 'claws' || g.pattern.claws;
  const onBody = region === 'carapace' || region === 'abdomen' || region === 'tail';
  const hsl = [0, 0, 0], ca = [0, 0, 0], cb = [0, 0, 0], cc = [0, 0, 0], p = [0, 0];
  const wear = g.wear, wseed = g.pattern.seed + 9001;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      if (d[i + 3] === 0) continue;
      rgb2hsl(d[i], d[i + 1], d[i + 2], hsl);
      // Keep the illustration's own neutrals: eyes, teeth, black spots, white bands.
      if (hsl[1] < 0.22 || hsl[2] < 0.09 || hsl[2] > 0.93) continue;
      const shade = hsl[2] / refL;
      p[0] = base.x0 + (x + 0.5) / res; p[1] = base.y0 + (y + 0.5) / res;
      const [u, v, vn] = bodyUV(species, part, p);
      shaded(own, shade, refL, ca, 0);
      let r = ca[0], gg = ca[1], b = ca[2];
      if (patterned) {
        const [wa, wb] = patternAt(g.pattern, u, v);
        if (wa > 0) { shaded(P.pattern, shade, refL, cb, 0); r += (cb[0] - r) * wa; gg += (cb[1] - gg) * wa; b += (cb[2] - b) * wa; }
        if (wb > 0) { shaded(P.secondary, shade, refL, cc, 0); r += (cc[0] - r) * wb; gg += (cc[1] - gg) * wb; b += (cc[2] - b) * wb; }
      }
      if (g.marks.kind !== 'none' && (onBody || g.marks.kind === 'speckle' || g.marks.kind === 'freckles')) {
        const wm = marksAt(g.marks, g.pattern.seed, u, v, vn);
        if (wm > 0) {
          const mc = g.marks.kind === 'rim' || g.marks.kind === 'dorsal' ? P.pattern : P.secondary;
          shaded([mc[0], mc[1], mc[2] * (g.marks.kind === 'rim' ? 0.5 : 1)], shade, refL, cc, 0);
          r += (cc[0] - r) * wm; gg += (cc[1] - gg) * wm; b += (cc[2] - b) * wm;
        }
      }
      if (wear > 0.02) {
        // Old shell: faded, chalky patches and fine scratches.
        const n = fbm(u * 3.2, v * 3.2, wseed, 3);
        const fade = wear * sstep(0.45, 0.72, n) * 0.7;
        const grey = (r + gg + b) / 3;
        r += (grey + 40 - r) * fade; gg += (grey + 40 - gg) * fade; b += (grey + 36 - b) * fade;
        if (wear > 0.25) {
          const sc = Math.abs(Math.sin((u * 0.8 + v * 0.6) * 38 + fbm(u * 2, v * 2, wseed + 5, 2) * 9));
          if (sc < 0.05 * wear && hn(Math.floor(u * 6), Math.floor(v * 6), wseed + 7) < wear) { r += (235 - r) * 0.45; gg += (225 - gg) * 0.45; b += (210 - b) * 0.45; }
        }
      }
      d[i] = r; d[i + 1] = gg; d[i + 2] = b;
    }
  }
  c.putImageData(id, 0, 0);
  return { canvas: cv, x0: base.x0, y0: base.y0, res };
}

// ------------------------------------------------------------ painted sets + kits

const PAINTED = new Map();
const MAX_PAINTED = 420;
// The lab sets a per-frame deadline so a gallery paints a few specimens a frame.
export const PAINT = { deadline: Infinity };

export function paintedFor(g, res) {
  const key = `${encodeLook(g)}@${res}`;
  let hit = PAINTED.get(key);
  if (hit) return hit;
  if (!artReady() || performance.now() > PAINT.deadline) return null;
  const refL = refLightness(g.species);
  const sprites = {};
  for (const b of rigFor(g.species).bones) if (b.part.mask) sprites[b.name] = paintPart(g.species, g, b.part, res, refL);
  hit = { sprites };
  PAINTED.set(key, hit);
  if (PAINTED.size > MAX_PAINTED) PAINTED.delete(PAINTED.keys().next().value);
  return hit;
}

// Bone scale from proportions (visual only).
export function propScale(g, b) {
  const P = g.prop;
  const kind = b.part && b.part.kind;
  let s = 1;
  if (kind === 'nArm' || kind === 'fArm' || kind === 'nLeg' || kind === 'fLeg') s = P.claw;
  else if (b.name === 'seg0') s = P.abdomen;
  else if (kind === 'antennae') s = P.antennae;
  else if (kind === 'leg') s = P.legs;
  else if (kind === 'fan') s = P.fan;
  return s === 1 ? null : [s, s];
}

// Turn a plain kit into a specimen kit: sprites come from the painted set.
export function dressKit(K, g, res) {
  let painted = null;
  K.look = g;
  K.sprite = (species, name) => {
    if (!painted) painted = paintedFor(g, res);
    return painted ? painted.sprites[name] : null;
  };
  K.scaleOf = (b) => propScale(g, b);
  return K;
}
