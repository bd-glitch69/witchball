// Segment definition: an image pass over the cut-out abdomen sprites (the
// reference art itself, recoloured and shaded; nothing is redrawn). The crayfish
// in the illustration has thin, light seam lines on a flat shell, so its tail
// reads as one smooth piece beside the lobster's banded one. This pass gives it
// the lobster's treatment: the seam lines become dark bands a pixel wider, and
// each segment gets a darker underside, so the segments read on their own.
// The appearance painter then recolours these sprites like any other.

function defHue(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 1e-6) return [0, 0];
  let h;
  if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  const l = (mx + mn) / 510, s = d / 255 / (1 - Math.abs(2 * l - 1) || 1);
  return [h, s];
}

const defHueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const defSmooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// cut: { canvas, x0, y0 } in source pixels. part: the rig part (kind 'seg' or 'fan').
// opt: { hueGap, band, belly, sheen } from the species map.
export function defineSegment(cut, part, opt) {
  const cv = cut.canvas, w = cv.width, h = cv.height;
  const c = cv.getContext('2d', { willReadFrequently: true });
  const id = c.getImageData(0, 0, w, h), d = id.data;
  // The shell's own hue: median over saturated opaque pixels.
  const hues = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { const [hh, s] = defHue(d[i], d[i + 1], d[i + 2]); if (s > 0.35) hues.push(hh); }
  if (!hues.length) return;
  hues.sort((a, b) => a - b);
  const body = hues[hues.length >> 1];
  // The shell's own colour, for the dark bands.
  let br = 0, bg = 0, bb = 0, bn = 0;
  const seam = new Uint8Array(w * h);
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    if (d[i + 3] < 60) continue;
    const [hh, s] = defHue(d[i], d[i + 1], d[i + 2]);
    if (s > 0.2 && defHueDist(hh, body) > opt.hueGap) seam[p] = 1;
    else if (d[i + 3] > 200) { br += d[i]; bg += d[i + 1]; bb += d[i + 2]; bn++; }
  }
  if (!bn) return;
  br /= bn; bg /= bn; bb /= bn;
  // Widen the seams by a pixel, onto shell only.
  const wide = seam.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    if (seam[p] || d[p * 4 + 3] < 60) continue;
    if ((x > 0 && seam[p - 1]) || (x < w - 1 && seam[p + 1]) || (y > 0 && seam[p - w]) || (y < h - 1 && seam[p + w])) wide[p] = 2;
  }
  // Dorsal -> ventral coordinate for the underside shading.
  let d0 = null, dv = null, len2 = 1;
  if (part.kind === 'seg' && opt.belly > 0) {
    d0 = [(part.seamA[0][0] + part.seamB[0][0]) / 2, (part.seamA[0][1] + part.seamB[0][1]) / 2];
    const v1 = [(part.seamA[1][0] + part.seamB[1][0]) / 2, (part.seamA[1][1] + part.seamB[1][1]) / 2];
    dv = [v1[0] - d0[0], v1[1] - d0[1]]; len2 = dv[0] * dv[0] + dv[1] * dv[1] || 1;
  }
  // Front -> back coordinate inside the segment, for the rounded (barrel) shading.
  let ma = null, ab = null, lab2 = 1;
  if (part.kind === 'seg' && opt.round > 0) {
    ma = [(part.seamA[0][0] + part.seamA[1][0]) / 2, (part.seamA[0][1] + part.seamA[1][1]) / 2];
    const mb = [(part.seamB[0][0] + part.seamB[1][0]) / 2, (part.seamB[0][1] + part.seamB[1][1]) / 2];
    ab = [mb[0] - ma[0], mb[1] - ma[1]]; lab2 = ab[0] * ab[0] + ab[1] * ab[1] || 1;
  }
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
    const i = p * 4;
    if (d[i + 3] === 0) continue;
    if (wide[p]) {
      const k = wide[p] === 1 ? opt.band : (opt.band + 1) / 2;
      d[i] = br * k; d[i + 1] = bg * k; d[i + 2] = bb * k;
      continue;
    }
    if (d0) {
      const sx = cut.x0 + x + 0.5 - d0[0], sy = cut.y0 + y + 0.5 - d0[1];
      const s = (sx * dv[0] + sy * dv[1]) / len2;
      let k = 1 - opt.belly * defSmooth(0.48, 0.68, s) + opt.sheen * (1 - defSmooth(0.05, 0.3, s));
      if (ma) {
        const t = ((cut.x0 + x + 0.5 - ma[0]) * ab[0] + (cut.y0 + y + 0.5 - ma[1]) * ab[1]) / lab2;
        k *= 1 - opt.round * (1 - Math.sin(Math.PI * Math.min(1, Math.max(0, t))));
      }
      d[i] = Math.min(255, d[i] * k); d[i + 1] = Math.min(255, d[i + 1] * k); d[i + 2] = Math.min(255, d[i + 2] * k);
    }
  }
  c.putImageData(id, 0, 0);
}
