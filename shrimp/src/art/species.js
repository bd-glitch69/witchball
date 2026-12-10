// The three species, cut from the licensed reference illustration
// (art-source/reference-three-species.png: top shrimp, middle lobster in red,
// bottom crayfish in blue) and pinned to rigs. The art is the illustration's
// own pixels; this file only says where to cut and where each piece pivots.
//
// Coordinates are source-image pixels. The animals face left in the image; the
// rig frame faces +x (head) with +y down, so x is mirrored when converting.
// Pose channels (animate.js): curl, beat, fan, nS nE nW nO (near claw), fS fE fW
// fO (far claw), legA legSw tuck, swim, antA antL, look, breathe.

import { Rig } from './rig.js';
import { cutPart, onArtReady, loadReference } from './cutout.js';
import { defineSegment } from './define.js';

// Seams run dorsal point -> ventral point, from the carapace back to the tail fan.
const MAPS = {
  lobster: {
    origin: [158, 218], pxPerHl: 63,
    carapace: [[60, 186], [100, 185], [158, 187], [159, 236], [140, 241], [120, 241], [105, 237], [85, 227], [68, 215], [57, 206]],
    patches: [{ poly: [[66, 213], [86, 212], [110, 225], [116, 239], [100, 240], [80, 229]], sample: [132, 231] }],
    seams: [[[155, 192], [156, 234]], [[178, 194], [180, 237]], [[198, 199], [193, 239]], [[214, 212], [203, 244]], [[226, 228], [210, 252]], [[234, 240], [214, 257]]],
    segPad: [6, 16], fan: [[212, 254], [236, 237], [249, 247], [258, 262], [257, 281], [244, 293], [223, 293], [210, 277]],
    claws: {
      f: { arm: [[61, 210], [83, 209], [101, 218], [113, 230], [111, 241], [96, 239], [77, 229], [63, 222]], shoulder: [106, 233],
        palm: [[71, 213], [71, 233], [61, 247], [55, 257], [47, 263], [37, 267], [25, 269], [21, 256], [26, 239], [40, 223], [55, 213]], wrist: [66, 220],
        dac: [[51, 240], [63, 241], [63, 252], [57, 263], [48, 267], [43, 258], [45, 246]], hinge: [58, 242], openSign: -1 },
      n: { arm: [[91, 240], [104, 233], [121, 233], [123, 246], [113, 262], [100, 269], [87, 263], [83, 250]], shoulder: [114, 240],
        palm: [[85, 249], [98, 261], [103, 271], [99, 285], [85, 297], [64, 303], [42, 305], [27, 301], [29, 290], [44, 284], [56, 283], [55, 262], [70, 255]], wrist: [96, 262],
        dac: [[56, 259], [57, 284], [44, 285], [31, 281], [23, 272], [29, 263], [44, 259]], hinge: [56, 264], openSign: 1 },
    },
    legs: { w: 8, lines: [[[106, 236], [92, 240], [80, 246]], [[122, 238], [114, 258], [110, 290]], [[130, 239], [126, 262], [128, 290]], [[138, 239], [140, 262], [146, 285]], [[146, 238], [152, 260], [162, 285]]] },
    swim: null,
    antennae: { pivot: [71, 197], poly: [[42, 126], [94, 126], [82, 190], [77, 199], [66, 200], [57, 190]] },
    rest: { nS: 0.7, nE: -0.55, fS: 0.85, fE: -0.45, nO: 0.15, fO: 0.1 },
    kind: 'crusher', clawGain: 0.75,
  },

  crayfish: {
    origin: [165, 370], pxPerHl: 48,
    carapace: [[85, 341], [100, 333], [148, 337], [152, 385], [130, 387], [115, 383], [100, 376], [90, 363], [83, 350]],
    patches: [
      { poly: [[84, 350], [102, 357], [105, 375], [92, 373], [84, 362]], sample: [125, 364] },
      { poly: [[98, 374], [127, 373], [127, 387], [98, 386]], sample: [132, 376] },
    ],
    seams: [[[147, 344], [150, 383]], [[169, 350], [168, 387]], [[185, 355], [184, 390]], [[199, 361], [196, 392]], [[213, 368], [207, 394]], [[226, 377], [208, 396]]],
    // Its seams are thin light lines in the illustration: darken and widen them, shade the undersides.
    define: { hueGap: 22, band: 0.34, belly: 0.24, sheen: 0.08, round: 0.14 },
    segPad: [6, 6], fan: [[205, 395], [226, 375], [237, 379], [245, 392], [245, 405], [237, 415], [222, 421], [205, 419], [201, 406]],
    claws: {
      f: { arm: [[69, 349], [88, 349], [105, 359], [105, 373], [92, 375], [71, 369]], shoulder: [100, 366],
        palm: [[75, 349], [75, 371], [58, 377], [42, 381], [28, 389], [13, 387], [19, 374], [13, 370], [32, 357], [52, 349]], wrist: [74, 360],
        dac: [[52, 373], [59, 378], [44, 385], [28, 390], [15, 389], [27, 380]], hinge: [55, 375], openSign: 1 },
      n: { arm: [[91, 378], [110, 373], [127, 375], [129, 389], [118, 399], [100, 401], [89, 395]], shoulder: [122, 382],
        palm: [[91, 377], [103, 392], [99, 407], [82, 415], [66, 421], [46, 427], [35, 423], [49, 410], [59, 404], [40, 401], [31, 397], [48, 385], [70, 379]], wrist: [100, 390],
        dac: [[59, 403], [73, 410], [62, 419], [46, 427], [35, 425], [47, 414]], hinge: [68, 406], openSign: 1 },
    },
    legs: { w: 9, lines: [[[124, 386], [110, 402], [104, 422]], [[132, 388], [126, 406], [124, 428]], [[141, 388], [143, 408], [146, 428]], [[150, 388], [150, 408], [155, 425]], [[163, 386], [170, 402], [178, 420]], [[172, 384], [184, 398], [196, 418]]] },
    swim: null,
    antennae: { pivot: [89, 347], poly: [[0, 307], [62, 307], [97, 338], [93, 352], [84, 352], [60, 343], [30, 339], [0, 342]] },
    rest: { nS: 0.6, nE: -0.5, fS: 0.75, fE: -0.45, nO: 0.15, fO: 0.1 },
    kind: 'pincer', clawGain: 0.8,
  },

  shrimp: {
    origin: [150, 95], pxPerHl: 59,
    carapace: [[52, 64], [80, 54], [84, 43], [120, 39], [150, 41], [161, 45], [167, 89], [150, 91], [130, 89], [110, 87], [95, 83], [85, 77], [65, 73]],
    patches: [],
    seams: [[[160, 46], [166, 88]], [[192, 50], [177, 93]], [[215, 68], [185, 100]], [[230, 98], [189, 108]], [[227, 126], [190, 122]], [[214, 148], [184, 132]], [[189, 161], [160, 145]]],
    segPad: [9, 3], fan: [[160, 139], [191, 162], [171, 171], [140, 171], [109, 163], [103, 148], [111, 133], [140, 137]],
    // No claws in the reference: the front walking legs strike (the snap is the crack, not a claw).
    claws: null,
    legs: { w: 7, lines: [[[115, 84], [97, 92], [86, 100], [83, 111]], [[127, 87], [106, 100], [98, 116], [100, 128]], [[140, 89], [120, 103], [116, 118], [132, 128]]], strikers: [0, 1] },
    swim: { w: 6, lines: [[1, [[176, 95], [164, 106], [154, 118]]], [2, [[184, 104], [170, 113], [158, 124]]], [3, [[188, 114], [174, 121], [162, 129]]], [4, [[188, 124], [178, 128], [168, 134]]]] },
    antennae: { pivot: [90, 77], poly: [[16, 4], [212, 4], [204, 36], [88, 40], [52, 50], [46, 62], [56, 68], [100, 76], [100, 88], [38, 92], [16, 70]], minusCarapace: true },
    rest: { nS: 0.55, nE: -0.55, fS: 0.7, fE: -0.5, nO: 0.15, fO: 0.1 },
    kind: 'snapper', clawGain: 0.6,
  },
};

export const SPECIES_ART = Object.keys(MAPS);
export const REGIONS = ['carapace', 'abdomen', 'tail', 'claws', 'legs', 'swimmerets', 'antennae'];
// Flat colours for the HUD and anything that wants a species tint.
export const BASE_COLORS = { shrimp: { shell: '#ef8b6b' }, lobster: { shell: '#e4322a' }, crayfish: { shell: '#1f62d8' } };

// ------------------------------------------------------------ rig construction

const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const norm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

// A segment's mask: the quad between two seams, pushed outward past the
// dorsal and ventral edges and forward under the segment in front.
function segmentPoly(sa, sb, padD, padV, over) {
  const outA = norm([sa[0][0] - sa[1][0], sa[0][1] - sa[1][1]]), outB = norm([sb[0][0] - sb[1][0], sb[0][1] - sb[1][1]]);
  const fwd = norm([mid(sa[0], sa[1])[0] - mid(sb[0], sb[1])[0], mid(sa[0], sa[1])[1] - mid(sb[0], sb[1])[1]]);
  const p = (pt, o, pad, f) => [pt[0] + o[0] * pad + fwd[0] * f, pt[1] + o[1] * pad + fwd[1] * f];
  return [p(sa[0], outA, padD, over), p(sb[0], outB, padD, 0), p(sb[1], outB, -padV, 0), p(sa[1], outA, -padV, over)];
}

function buildRig(species) {
  const M = MAPS[species];
  const k = 1 / M.pxPerHl;
  const parts = [];
  // Rig units from source pixels, relative to a pivot: mirrored x.
  const rel = (pt, piv) => [-(pt[0] - piv[0]) * k, (pt[1] - piv[1]) * k];
  const pivots = {};
  const add = (name, parent, pivot, mask, opts) => { pivots[name] = pivot; parts.push({ name, parent, pivot, mask, ...opts }); };

  add('body', null, M.origin, null, {});
  add('carapace', 'body', M.origin, { poly: M.carapace }, { patches: M.patches, layer: 6, region: 'carapace' });
  add('antennae', 'carapace', M.antennae.pivot, { poly: M.antennae.poly, minus: M.antennae.minusCarapace ? [M.carapace] : null }, { layer: 0.5, region: 'antennae', kind: 'antennae' });

  const S = M.seams, n = S.length - 1;
  for (let i = 0; i < n; i++) {
    const piv = mid(S[i][0], S[i][1], 0.3);
    add(`seg${i}`, i ? `seg${i - 1}` : 'carapace', piv, { poly: segmentPoly(S[i], S[i + 1], M.segPad[0], M.segPad[1], 3) },
      { layer: 4 + (n - i) * 0.01, region: 'abdomen', kind: 'seg', i, n, seamA: S[i], seamB: S[i + 1] });
  }
  add('fan', `seg${n - 1}`, mid(S[n][0], S[n][1], 0.3), { poly: M.fan }, { layer: 3.6, region: 'tail', kind: 'fan' });

  M.legs.lines.forEach((line, i) => {
    const strike = M.legs.strikers ? M.legs.strikers.indexOf(i) : -1;
    add(`leg${i}`, 'carapace', line[0], { strokes: [line], w: M.legs.w },
      { layer: strike === 0 ? 6.8 : 2 + i * 0.01, region: strike >= 0 ? 'claws' : 'legs', kind: strike >= 0 ? (strike === 0 ? 'nLeg' : 'fLeg') : 'leg', i });
  });
  if (M.swim) M.swim.lines.forEach(([seg, line], j) => add(`swim${j}`, `seg${seg}`, line[0], { strokes: [line], w: M.swim.w }, { layer: 3.5, region: 'swimmerets', kind: 'swim', i: j }));

  if (M.claws) {
    for (const s of ['f', 'n']) {
      const C = M.claws[s], L0 = s === 'n' ? 7 : 6.5;
      add(`${s}Arm`, 'carapace', C.shoulder, { poly: C.arm }, { layer: L0, region: 'claws', kind: `${s}Arm` });
      add(`${s}Palm`, `${s}Arm`, C.wrist, { poly: C.palm }, { layer: L0 + 0.2, region: 'claws', kind: `${s}Palm` });
      add(`${s}Dac`, `${s}Palm`, C.hinge, { poly: C.dac }, { layer: L0 + 0.1, region: 'claws', kind: `${s}Dac`, openSign: C.openSign });
    }
  }

  const R = M.rest, G = M.clawGain;
  const drives = {
    seg: (p) => (ch) => -(((ch.curl || 0) * [0.35, 0.5, 0.55, 0.55, 0.5, 0.45][p.i % 6]) + (ch.beat || 0) * 0.3) * (species === 'shrimp' ? 0.9 : 1),
    fan: () => (ch) => -(ch.curl || 0) * 0.4 + ((ch.fan || 0) - 0.25) * 0.25 - (ch.beat || 0) * 0.35,
    antennae: () => (ch) => (ch.antL || 0) * 0.35 + (ch.antA || 0) * 0.06,
    leg: (p) => (ch) => (ch.legSw || 0) * 0.22 * Math.sin((ch.legA || 0) + p.i * 1.1) + (ch.tuck || 0) * 0.7,
    swim: (p) => (ch) => 0.3 * Math.sin((ch.swim || 0) + p.i * 0.8) + (ch.tuck || 0) * 0.4,
    nLeg: () => (ch) => ((ch.nS || 0) - R.nS + ((ch.nE || 0) - R.nE) * 0.5) * G,
    fLeg: () => (ch) => ((ch.fS || 0) - R.fS + ((ch.fE || 0) - R.fE) * 0.5) * G,
    nArm: () => (ch) => ((ch.nS || 0) - R.nS) * G,
    fArm: () => (ch) => ((ch.fS || 0) - R.fS) * G,
    nPalm: () => (ch) => ((ch.nE || 0) - R.nE) * G * 0.8 + (ch.nW || 0),
    fPalm: () => (ch) => ((ch.fE || 0) - R.fE) * G * 0.8 + (ch.fW || 0),
    nDac: (p) => (ch) => p.openSign * ((ch.nO || 0) - R.nO) * 0.7,
    fDac: (p) => (ch) => p.openSign * ((ch.fO || 0) - R.fO) * 0.7,
  };

  const bones = parts.map((p) => {
    const parentPivot = p.parent ? pivots[p.parent] : M.origin;
    const [x, y] = p.parent ? rel(p.pivot, parentPivot) : [0, 0];
    const b = { name: p.name, parent: p.parent, x, y, rest: 0, layer: p.layer, region: p.region, part: p };
    if (p.kind && drives[p.kind]) { b.drive = drives[p.kind](p); b.min = -2.6; b.max = 2.6; }
    if (p.kind === 'seg') { b.min = -0.9; b.max = 0.6; }
    if (p.name === 'body') b.scale = (ch) => [1, 1 + 0.02 * (ch.breathe || 0)];
    if (p.mask) b.draw = (ctx, K) => drawSprite(ctx, K, species, p, k);
    return b;
  });
  return new Rig({ name: species, bones, restChannels: {} });
}

// ------------------------------------------------------------ sprites

const SPRITES = {};

export function prepareArt(onDone) {
  loadReference();
  onArtReady(() => {
    for (const sp of SPECIES_ART) {
      if (SPRITES[sp]) continue;
      SPRITES[sp] = {};
      const D = MAPS[sp].define;
      for (const b of rigFor(sp).bones) {
        if (!b.part.mask) continue;
        const cut = cutPart(b.part);
        if (D && (b.part.kind === 'seg' || b.part.kind === 'fan')) defineSegment(cut, b.part, D);
        SPRITES[sp][b.name] = cut;
      }
    }
    if (onDone) onDone();
  });
}
export function artReady() { return SPRITES.lobster !== undefined; }
export function spriteOf(species, name) { return SPRITES[species] && SPRITES[species][name]; }

function drawSprite(ctx, K, species, p, k) {
  // K.sprite (a specimen's painted set) may return null while it is still being painted.
  const s = K.sprite ? K.sprite(species, p.name) : spriteOf(species, p.name);
  if (!s) return;
  const res = s.res || 1;
  ctx.save();
  ctx.scale(-k, k);
  ctx.drawImage(s.canvas, s.x0 - p.pivot[0], s.y0 - p.pivot[1], s.canvas.width / res, s.canvas.height / res);
  ctx.restore();
}

const RIGS = new Map();
export function rigFor(species) {
  if (!RIGS.has(species)) RIGS.set(species, buildRig(species));
  return RIGS.get(species);
}

export function partsOf(species) { return rigFor(species).bones.filter((b) => b.part.mask).map((b) => b.part); }
export function mapOf(species) { return MAPS[species]; }
// Where the eye sits in the illustration (source px, measured 7 Dec) and its radius.
const EYES = { lobster: { pt: [76.7, 199.2], r: 5.5 }, crayfish: { pt: [99.4, 347.5], r: 3.2 }, shrimp: { pt: [89.4, 58.1], r: 4.6 } };
// The eye in the carapace bone's frame (rig units), for drawing over it.
export function eyeOf(species) {
  const M = MAPS[species], E = EYES[species], k = 1 / M.pxPerHl;
  return { x: -(E.pt[0] - M.origin[0]) * k, y: (E.pt[1] - M.origin[1]) * k, r: E.r * k };
}
export function speciesRest(species) { return MAPS[species].rest; }
export function clawKind(species) { return MAPS[species].kind; }
