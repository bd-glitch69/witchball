// Fighter generation: species + fighter seed -> a fighter definition.
// A definition is plain data, so it can later come from ownership, breeding
// or a save file instead of a seed.

import { RNG, hash32 } from './rng.js';
import { PARAMS } from './params.js';
import { clamp } from './util.js';
import { makeName } from './fnames.js';

export const ATTRS = ['power', 'speed', 'agility', 'toughness', 'stamina', 'grip', 'chin', 'heart'];
export const TENDS = ['aggression', 'grappling', 'patience', 'recklessness', 'showboat', 'aerial'];

export const ORIGINS = [
  'Gullmarch', 'Bayou Black', 'Iskar', 'Bell Sound', 'Longacre', 'Orra Lakes',
  'Old Keep', 'Altair', 'Blue Sky Coast', 'Myrcene Heights', 'Willis Hollows', 'Saint Orisonne',
];

// taken(name), optional: names already in use, so this fighter is named afresh (src/fnames.js).
export function generateFighter(species, fseed, P = PARAMS, taken = null) {
  const r = new RNG(hash32('fighter', species, fseed));
  const sp = P.species[species];
  const A = P.attributes;
  const attrs = {};
  for (const k of ATTRS) attrs[k] = clamp(1 + r.gauss() * A.sd, A.min, A.max);
  attrs.size = clamp(1 + r.gauss() * A.sizeSd, A.sizeMin, A.sizeMax);
  const tend = {};
  for (const k of TENDS) tend[k] = clamp(sp.tend[k] + r.gauss() * A.tendSd, 0.03, 0.97);
  const origin = r.pick(ORIGINS);
  // Names come from their own stream (src/fnames.js): they never move an attribute.
  const { name, epithet } = makeName(species, fseed, origin, attrs, tend, sp.tend, taken);
  return {
    species, seed: fseed >>> 0, name, epithet, origin,
    attrs, tend,
    hue: r.range(-14, 14),
    record: { w: r.int(0, 14), l: r.int(0, 9) },
  };
}

// 1..99 rating for display.
export function rating(factor) {
  return Math.round(clamp(50 + (factor - 1) * 180, 1, 99));
}
