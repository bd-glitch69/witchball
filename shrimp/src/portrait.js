// Still portraits of specimens, for pages that list fighters (the Basin, the
// weekend tournament). Drawn once, in a guard stance, cached as data URLs and
// filled in a few per frame so a long list never stalls the page.

import { rigFor, prepareArt } from './art/species.js';
import { Animator } from './art/animate.js';
import { makeKit } from './art/rig.js';
import { genomeFor, dressKit } from './art/appearance.js';

const PT_FIT = { lobster: [4.1, 2.9], crayfish: [5.0, 2.5], shrimp: [4.0, 3.2] };
const PT_OFF = { lobster: [-0.25, 0.25], crayfish: [-0.6, 0.2], shrimp: [0.1, 0.35] };
export const PT_BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

// size: the fighter's size factor (0.8..1.28): bigger individuals fill more of the frame.
// look (optional, a game addition): a whole look genome (a bred fighter's) in place of the seed's.
export function drawPortrait(species, lookSeed, size = 1, cw = 300, chh = 200, look = null) {
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = chh;
  const ctx = cv.getContext('2d');
  const g = look || genomeFor(species, lookSeed);
  const [L, T] = PT_FIT[species];
  const hl = Math.min(cw * 0.94 / L, chh * 0.9 / T) * (0.8 + 0.2 * Math.min(1, Math.max(0, (size - 0.8) / 0.48)));
  const anim = new Animator();
  const v = { species, idx: 0, vx: 0, vy: 0, sta: 100, staMax: 100, st: 0, sdur: 1, state: 'free', guard: 1 };
  let ch;
  for (let i = 0; i < 30; i++) ch = anim.update(v, 0.05, 0);
  const kit = dressKit(makeKit({}, { lw: 0, hidden: new Set() }), g, 1);
  const off = PT_OFF[species];
  ctx.save();
  ctx.translate(cw / 2 + off[0] * hl, chh / 2 + off[1] * hl);
  ctx.scale(1, 1 - 2 * ch.flip);
  ctx.scale(hl, hl);
  rigFor(species).draw(ctx, ch, kit);
  ctx.restore();
  return cv.toDataURL();
}

// A gallery: portraits by key, painted lazily into <img data-pid="key">.
export class PortraitGallery {
  constructor(describe) { this.describe = describe; this.urls = new Map(); this.queue = []; this.ok = false; }
  start() { prepareArt(() => { this.ok = true; this.pump(); }); }
  clear() { this.urls.clear(); this.queue.length = 0; }
  pump() {
    if (!this.ok) return;
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < 14) {
      const key = this.queue.shift();
      if (this.urls.has(key)) continue;
      const d = this.describe(key);
      if (!d) continue;
      const url = drawPortrait(d.species, d.lookSeed, d.size, undefined, undefined, d.look || null);
      this.urls.set(key, url);
      for (const im of document.querySelectorAll(`img[data-pid="${key}"]`)) im.src = url;
    }
    if (this.queue.length) requestAnimationFrame(() => this.pump());
  }
  img(key, cls = '') {
    if (!this.urls.has(key) && !this.queue.includes(key)) { this.queue.push(key); if (this.queue.length === 1) requestAnimationFrame(() => this.pump()); }
    return `<img class="pt ${cls}" data-pid="${key}" src="${this.urls.get(key) || PT_BLANK}" alt="">`;
  }
}
