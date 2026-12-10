// Cut-out art: the licensed reference illustration (art-source/) is keyed off
// its white background and cut into anatomical parts at load time. Each part
// becomes a small canvas sprite that a rig bone carries. Nothing here touches
// the simulation, and the source file is never modified.
//
// A part's mask is a polygon or a stroked polyline in source pixels. Patches
// fill regions of a part that another part covered in the illustration (a claw
// arm across the carapace, say), sampled from the part's own colour, so moving
// the covering part never exposes a hole.

// The build replaces this with a data: URL so the bundle opens from disk.
export const REFERENCE_SRC = 'art-source/reference-three-species.png';

export const SHEETS = { image: null, keyed: null, ready: false, listeners: [] };

export function onArtReady(fn) {
  if (SHEETS.ready) fn(); else SHEETS.listeners.push(fn);
}

export function loadReference() {
  if (SHEETS.image || typeof Image === 'undefined' || typeof document === 'undefined') return;
  const img = new Image();
  SHEETS.image = img;
  img.onload = () => {
    SHEETS.keyed = keyBackground(img);
    SHEETS.ready = true;
    for (const fn of SHEETS.listeners.splice(0)) fn();
  };
  img.src = REFERENCE_SRC;
}

// White background -> transparent, by flood fill from the border, so white
// teeth inside a claw stay. Edge pixels get partial alpha (de-fringed).
function keyBackground(img) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.drawImage(img, 0, 0);
  const id = c.getImageData(0, 0, w, h), d = id.data;
  const isBg = (i) => { const r = d[i], g = d[i + 1], b = d[i + 2]; return Math.min(r, g, b) > 226 && Math.max(r, g, b) - Math.min(r, g, b) < 30; };
  const bg = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) { stack.push(x, (h - 1) * w + x); }
  for (let y = 0; y < h; y++) { stack.push(y * w, y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop();
    if (bg[p] || !isBg(p * 4)) continue;
    bg[p] = 1;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (y > 0) stack.push(p - w);
    if (y < h - 1) stack.push(p + w);
  }
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    const x = p % w, y = (p / w) | 0;
    // The stock file has a thin dark frame line; no animal touches the edge.
    if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) bg[p] = 1;
    if (bg[p]) { d[i + 3] = 0; continue; }
    const edge = (x > 0 && bg[p - 1]) || (x < w - 1 && bg[p + 1]) || (y > 0 && bg[p - w]) || (y < h - 1 && bg[p + w]);
    if (!edge) continue;
    // Light fringe pixels are part white: estimate coverage and un-mix the white.
    const m = Math.min(d[i], d[i + 1], d[i + 2]);
    const a = Math.max(0.12, Math.min(1, (255 - m) / 120));
    if (a < 1) {
      for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, Math.round(255 - (255 - d[i + k]) / a)));
      d[i + 3] = Math.round(255 * a);
    }
  }
  c.putImageData(id, 0, 0);
  return cv;
}

function maskBounds(mask) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pad = (mask.w || 0) / 2 + 2;
  for (const pts of mask.strokes || [mask.poly]) {
    for (const [x, y] of pts) { x0 = Math.min(x0, x - pad); y0 = Math.min(y0, y - pad); x1 = Math.max(x1, x + pad); y1 = Math.max(y1, y + pad); }
  }
  return [Math.floor(x0), Math.floor(y0), Math.ceil(x1), Math.ceil(y1)];
}

function tracePoly(c, pts, ox, oy) {
  c.moveTo(pts[0][0] - ox, pts[0][1] - oy);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0] - ox, pts[i][1] - oy);
}

function sample(x, y) {
  const c = SHEETS.keyed.getContext('2d');
  const p = c.getImageData(Math.round(x), Math.round(y), 1, 1).data;
  return `rgb(${p[0]},${p[1]},${p[2]})`;
}

// Cut one part. Returns { canvas, x0, y0 } in source pixels.
export function cutPart(part) {
  const [x0, y0, x1, y1] = maskBounds(part.mask);
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, x1 - x0); cv.height = Math.max(1, y1 - y0);
  const c = cv.getContext('2d');
  c.fillStyle = '#000'; c.strokeStyle = '#000';
  c.beginPath();
  if (part.mask.strokes) {
    c.lineWidth = part.mask.w; c.lineCap = 'round'; c.lineJoin = 'round';
    for (const pts of part.mask.strokes) tracePoly(c, pts, x0, y0);
    c.stroke();
  } else {
    tracePoly(c, part.mask.poly, x0, y0); c.closePath(); c.fill();
  }
  // Regions that belong to other parts come out of the mask.
  if (part.mask.minus) {
    c.globalCompositeOperation = 'destination-out';
    for (const pts of part.mask.minus) { c.beginPath(); tracePoly(c, pts, x0, y0); c.closePath(); c.fill(); }
  }
  c.globalCompositeOperation = 'source-in';
  c.drawImage(SHEETS.keyed, -x0, -y0);
  c.globalCompositeOperation = 'source-over';
  for (const pt of part.patches || []) {
    c.fillStyle = sample(pt.sample[0], pt.sample[1]);
    c.beginPath(); tracePoly(c, pt.poly, x0, y0); c.closePath(); c.fill();
  }
  return { canvas: cv, x0, y0 };
}
