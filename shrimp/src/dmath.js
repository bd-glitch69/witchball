// Deterministic maths for the simulation.
// Math.sin, cos, atan2, exp, pow and hypot are not required to give the same
// last bit on every JavaScript engine, and a chaotic fight amplifies one bit
// into a different bout. These use only + - * / and sqrt, which IEEE 754
// rounds identically everywhere, so a seed plays the same in Node, Chrome,
// Edge, Firefox and Safari.

const PI = 3.141592653589793;
const HALF_PI = 1.5707963267948966;
const LN2 = 0.6931471805599453;

function sinPoly(x) { // |x| <= pi/4
  const x2 = x * x;
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800 + x2 / 6227020800))))));
}
function cosPoly(x) { // |x| <= pi/4
  const x2 = x * x;
  return 1 + x2 * (-1 / 2 + x2 * (1 / 24 + x2 * (-1 / 720 + x2 * (1 / 40320 + x2 * (-1 / 3628800 + x2 / 479001600)))));
}

// Reduce to r in [-pi/4, pi/4] and a quadrant q.
function reduce(x) {
  const k = Math.round(x / HALF_PI);
  return [x - k * HALF_PI, ((k % 4) + 4) % 4];
}

export function dsin(x) {
  if (!Number.isFinite(x)) return NaN;
  const [r, q] = reduce(x);
  return q === 0 ? sinPoly(r) : q === 1 ? cosPoly(r) : q === 2 ? -sinPoly(r) : -cosPoly(r);
}

export function dcos(x) {
  if (!Number.isFinite(x)) return NaN;
  const [r, q] = reduce(x);
  return q === 0 ? cosPoly(r) : q === 1 ? -sinPoly(r) : q === 2 ? -cosPoly(r) : sinPoly(r);
}

// atan for |x| <= 1, via two half-angle reductions and a short series.
function atanUnit(x) {
  let y = x / (1 + Math.sqrt(1 + x * x));
  y = y / (1 + Math.sqrt(1 + y * y));
  const y2 = y * y;
  let s = 0, term = y;
  for (let n = 0; n < 12; n++) { s += term / (2 * n + 1); term *= -y2; }
  return 4 * s;
}

export function datan(x) {
  if (Number.isNaN(x)) return NaN;
  if (x > 1) return HALF_PI - atanUnit(1 / x);
  if (x < -1) return -HALF_PI - atanUnit(1 / x);
  return atanUnit(x);
}

export function datan2(y, x) {
  if (x > 0) return datan(y / x);
  if (x < 0) return y >= 0 ? datan(y / x) + PI : datan(y / x) - PI;
  if (y > 0) return HALF_PI;
  if (y < 0) return -HALF_PI;
  return 0;
}

export function dexp(x) {
  if (Number.isNaN(x)) return NaN;
  if (x > 709) return Infinity;
  if (x < -745) return 0;
  const k = Math.round(x / LN2);
  const r = x - k * LN2;
  let s = 1, term = 1;
  for (let n = 1; n < 18; n++) { term *= r / n; s += term; }
  // Multiply by 2^k exactly.
  let p = 1, b = k >= 0 ? 2 : 0.5, e = Math.abs(k);
  while (e) { if (e & 1) p *= b; b *= b; e >>= 1; }
  return s * p;
}

export function dlog(x) {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  if (x === Infinity) return Infinity;
  // x = m * 2^e with m in [sqrt(1/2), sqrt(2)).
  let e = 0, m = x;
  while (m >= 1.4142135623730951) { m /= 2; e++; }
  while (m < 0.7071067811865476) { m *= 2; e--; }
  // log(m) = 2 atanh(z), z = (m-1)/(m+1), |z| <= 0.172
  const z = (m - 1) / (m + 1), z2 = z * z;
  let s = 0, term = z;
  for (let n = 0; n < 14; n++) { s += term / (2 * n + 1); term *= z2; }
  return 2 * s + e * LN2;
}

export function dpow(a, b) {
  if (b === 0) return 1;
  if (a === 0) return 0;
  if (a < 0) return NaN; // the sim never needs negative bases
  return dexp(b * dlog(a));
}

export function dhypot(x, y) {
  return Math.sqrt(x * x + y * y);
}

