// The Basin: a persistent world of fighters with ages, weights, lifespans,
// records and careers, and a fight card every week. Pure data and seeded
// randomness: the same world seed and the same weeks give the same world, and
// any recorded bout can be rebuilt exactly (fighterDefAt + the bout seed).
// Nothing here touches the renderer; the world page and the game page read it.

import { RNG, hash32 } from './rng.js';
import { PARAMS } from './params.js';
import { createMatch, step, mvRecord } from './sim.js';
import { generateFighter, ATTRS } from './fighters.js';
import { clamp } from './util.js';

export const WEEKS_PER_YEAR = 52;

// Tunables, exposed like the combat params.
export const WORLD = {
  population: 100,          // active fighters the Basin keeps
  historyWeeks: 52,         // weeks of results simulated before you arrive
  cardSize: [6, 10],        // bouts on a card, main event last
  titleEvery: 4,            // the belt is on the line every this many weeks
  restWeeks: 3,             // minimum weeks between bouts
  injury: { KO: [5, 9], TKO: [3, 6] }, // extra weeks out after losing this way
  rematchGap: 12,           // the same pair is not matched again within this many weeks
  massRatio: 1.9,           // bouts are made within this weight ratio...
  freakShow: 0.04,          // ...except, now and then, a mismatch for the crowd
  eloK: 36,
  sizeSd: 0.075,            // individual weight: wider than a one-off bout
  // Lives in years. adult: debut age; peak: [start, end]; life: [mean, sd].
  life: {
    shrimp: { adult: 0.35, peak: [0.6, 1.3], life: [2.4, 0.35], grows: 0 },
    crayfish: { adult: 0.8, peak: [1.8, 3.8], life: [5.5, 0.8], grows: 0.004 },
    lobster: { adult: 2.0, peak: [6, 18], life: [45, 8], grows: 0.009 }, // lobsters never stop growing
  },
};

const SPECIES = ['shrimp', 'crayfish', 'lobster'];
const SPECIES_SHARE = [[0.36, 'shrimp'], [0.34, 'crayfish'], [0.30, 'lobster']];
const yrs = (w) => w / WEEKS_PER_YEAR;
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------ fighters

function newFighter(W, id, species, bornWeek) {
  const L = WORLD.life[species];
  const r = new RNG(hash32('world-fighter', W.seed, id));
  const taken = (n) => !!W.names[n];
  let fseed = hash32('fseed', W.seed, id) % 99999 + 1, base = generateFighter(species, fseed, PARAMS, taken);
  // Names are unique in the Basin, living or dead.
  for (let k = 0; k < 30 && W.names[base.name]; k++) { fseed = (fseed * 7 + 13) % 99999 + 1; base = generateFighter(species, fseed, PARAMS, taken); }
  W.names[base.name] = id;
  const shift = clamp(1 + r.gauss() * 0.15, 0.7, 1.35);
  const lifeY = Math.max(L.peak[1] * 1.15, L.life[0] + r.gauss() * L.life[1]);
  return {
    id, species, fseed, lookSeed: hash32('world-look', W.seed, id),
    name: base.name, epithet: base.epithet, origin: base.origin,
    born: bornWeek,
    debut: bornWeek + Math.round(L.adult * WEEKS_PER_YEAR * clamp(1 + r.gauss() * 0.1, 0.8, 1.2)),
    peakStart: Math.round(L.peak[0] * shift * WEEKS_PER_YEAR),
    peakEnd: Math.round(L.peak[1] * shift * clamp(1 + r.gauss() * 0.12, 0.75, 1.3) * WEEKS_PER_YEAR),
    lifespan: Math.round(lifeY * WEEKS_PER_YEAR),
    decline: clamp(0.32 + r.gauss() * 0.1, 0.12, 0.55), // ages well (low) or badly (high)
    sizeBase: clamp(1 + r.gauss() * WORLD.sizeSd, 0.84, 1.18),
    status: 'active', endWeek: null, endReason: null,
    rec: { w: 0, l: 0, d: 0, ko: 0, tko: 0, ro: 0, dec: 0, koLost: 0 },
    pre: null,                  // record from before the Basin's books (older fighters)
    elo: 0, eloHist: [],
    bouts: [], restUntil: -999, streak: 0, best: 0,
    titleReigns: 0, titleDefences: 0,
  };
}

// How far through life: young, prime, veteran... as a 0..1 fitness factor.
export function primeFactor(f, week) {
  const age = week - f.born;
  if (age < f.peakStart) return 0.86 + 0.14 * smooth((age - (f.debut - f.born)) / Math.max(1, f.peakStart - (f.debut - f.born)));
  if (age <= f.peakEnd) return 1;
  return 1 - f.decline * clamp((age - f.peakEnd) / Math.max(1, f.lifespan - f.peakEnd), 0, 1.2);
}

export function sizeAt(f, week) {
  const L = WORLD.life[f.species], age = week - f.born;
  const grow = 0.9 + 0.1 * smooth(age / Math.max(1, f.peakStart));
  const later = Math.max(0, yrs(age - f.peakStart)) * L.grows;
  return clamp(f.sizeBase * grow * (1 + later), 0.78, 1.28);
}

export function massAt(f, week) {
  const s = sizeAt(f, week);
  return PARAMS.species[f.species].mass * s * s * s;
}

export function ageYears(f, week) { return yrs(week - f.born); }

export function stageOf(f, week) {
  const age = week - f.born;
  if (f.status === 'dead') return 'deceased';
  if (f.status === 'retired') return 'retired';
  if (week < f.debut) return 'too young';
  if (age < f.peakStart) return 'up-and-comer';
  if (age <= f.peakEnd) return 'in its prime';
  return primeFactor(f, week) > 0.85 ? 'veteran' : 'old-timer';
}

// What a past bout needs to rebuild a fighter exactly: its record as it stood.
// Stable v1 (a game addition): a fighter with its own numbers (f.gen: owned, trained or bred) keeps them as they stood too.
export function snapOf(f) {
  const s = { w: f.rec.w, l: f.rec.l, d: f.rec.d, koLost: f.rec.koLost };
  if (f.gen) s.g = { attrs: { ...f.gen.attrs }, tend: { ...f.gen.tend }, cond: f.gen.cond ?? 1, hue: f.gen.hue };
  return s;
}

// Stable v1: the fighter's own numbers (f.gen, as of the snap) in place of its seed's. Without f.gen, the seed's.
function baseOf(f, snap) {
  const base = generateFighter(f.species, f.fseed);
  const g = snap && snap.g ? snap.g : f.gen;
  if (!g) return base;
  const attrs = { ...g.attrs }, c = g.cond ?? 1;
  // condition (care, neglect): the wind, the legs and the punch go first
  if (c !== 1) { attrs.stamina *= c; attrs.speed *= 0.5 + 0.5 * c; attrs.power *= 0.5 + 0.5 * c; }
  return { ...base, attrs, tend: { ...g.tend }, hue: g.hue ?? base.hue };
}

// The fighter definition the simulation fights with, as of a given week
// (snap: the record as it stood then; default: now).
export function fighterDefAt(f, week, snap = snapOf(f)) {
  const base = baseOf(f, snap);
  const m = primeFactor(f, week);
  const a = { ...base.attrs };
  a.speed *= m; a.agility *= m; a.stamina *= m;
  a.power *= 0.9 + 0.1 * m;
  a.grip *= Math.sqrt(m);
  a.toughness *= 0.92 + 0.08 * m;
  // Every knockout taken costs a little chin, for good.
  a.chin *= Math.sqrt(m) * Math.pow(0.975, snap.koLost);
  a.size = sizeAt(f, week);
  for (const k of ATTRS) a[k] = clamp(a[k], 0.5, 1.45);
  const n = snap.w + snap.l + snap.d;
  const t = { ...base.tend };
  // Experience: the old hands are a touch more patient, a touch less reckless.
  const xp = clamp(n / 30, 0, 1);
  t.patience = clamp(t.patience + 0.1 * xp, 0.03, 0.97);
  t.recklessness = clamp(t.recklessness - 0.1 * xp, 0.03, 0.97);
  return {
    ...base, attrs: a, tend: t,
    name: f.name, epithet: f.epithet, origin: f.origin,
    record: { w: snap.w + (f.pre ? f.pre.w : 0), l: snap.l + (f.pre ? f.pre.l : 0) },
    world: { id: f.id, week, age: +ageYears(f, week).toFixed(1) },
  };
}

// ------------------------------------------------------------ personality

const TEND_TAGS = {
  aggression: 'brawler', grappling: 'grappler', patience: 'counter-puncher',
  recklessness: 'wild card', showboat: 'showboat', aerial: 'high flyer',
};

export function personality(f) {
  const d = baseOf(f, null), sp = PARAMS.species[f.species];
  const tags = [];
  const rel = Object.keys(TEND_TAGS).map((k) => [d.tend[k] - sp.tend[k], k]).sort((x, y) => y[0] - x[0]);
  if (rel[0][0] > 0.06) tags.push(TEND_TAGS[rel[0][1]]);
  if (rel[1][0] > 0.12) tags.push(TEND_TAGS[rel[1][1]]);
  const A = d.attrs;
  if (A.chin > 1.15) tags.push('iron chin'); else if (A.chin < 0.86) tags.push('glass jaw');
  if (A.heart > 1.15) tags.push('never quits');
  if (A.power > 1.15) tags.push('heavy claws');
  if (A.speed > 1.15) tags.push('quick');
  if (A.stamina < 0.86) tags.push('gasses early');
  if (f.decline < 0.2) tags.push('ages well');
  if (!tags.length) tags.push('journeyman');
  return tags.slice(0, 4);
}

// ------------------------------------------------------------ world

export function createWorld(seed) {
  const W = {
    v: 1, seed: seed >>> 0, week: -WORLD.historyWeeks, start: 0,
    fighters: [], bouts: [], news: [], names: {},
    champion: null, titleHistory: [], favourites: [], nextId: 1, nextCard: null,
  };
  const r = new RNG(hash32('world-founders', seed));
  // The founders: spread over their lives, some young, some in their prime, a few old.
  for (let i = 0; i < WORLD.population; i++) {
    const species = r.weighted(SPECIES_SHARE);
    const L = WORLD.life[species];
    const ageY = L.adult + r.next() * r.next() * (L.peak[1] * 1.25 - L.adult) + (r.chance(0.12) ? r.range(0, L.life[0] - L.peak[1]) * 0.6 : 0);
    const f = newFighter(W, W.nextId++, species, W.week - Math.round(ageY * WEEKS_PER_YEAR));
    f.debut = Math.min(f.debut, W.week);
    if (f.lifespan <= W.week - f.born + 30) f.lifespan = W.week - f.born + 30 + r.int(0, 60);
    // The years before the books: a record to match the age.
    const careerY = Math.max(0, yrs(W.week - f.debut));
    const n = Math.round(careerY * r.range(5, 9));
    if (n > 0) { const w = Math.round(n * clamp(0.5 + r.gauss() * 0.18, 0.1, 0.9)); f.pre = { w, l: n - w }; }
    W.fighters.push(f);
  }
  for (const f of W.fighters) {
    const d = fighterDefAt(f, W.week);
    const q = ['power', 'speed', 'agility', 'toughness', 'chin', 'grip'].reduce((s, k) => s + d.attrs[k], 0) / 6;
    f.elo = Math.round(1500 + (q - 1) * 900 + (f.pre ? (f.pre.w - f.pre.l) * 6 : 0));
  }
  return W;
}

export const byId = (W, id) => W.fighters[id - 1];
export const activeFighters = (W) => W.fighters.filter((f) => f.status === 'active' && f.debut <= W.week);

function addNews(W, text, ids = [], kind = 'news') { W.news.push({ week: W.week, text, ids, kind }); }

// Births, deaths, retirements: the Basin keeps its population.
function lifeEvents(W) {
  if (W.lifeDone === W.week) return;
  W.lifeDone = W.week;
  const r = new RNG(hash32('life', W.seed, W.week));
  for (const f of W.fighters) {
    if (f.status === 'dead') continue;
    const age = W.week - f.born;
    if (age >= f.lifespan) {
      const was = f.status;
      f.status = 'dead'; f.endWeek = W.week;
      if (was === 'active') f.endReason = 'died while still fighting';
      if (W.champion === f.id) vacate(W, `${f.name} died with the belt`);
      addNews(W, was === 'active'
        ? `${f.name} has died at ${ageYears(f, W.week).toFixed(1)}, still on the active list. ${f.rec.w}-${f.rec.l} in the Basin's books. The cellar raises a glass.`
        : `${f.name}, retired, has died at ${ageYears(f, W.week).toFixed(1)}.`, [f.id], 'death');
      continue;
    }
    if (f.status !== 'active' || W.week < f.debut) continue;
    // Stable v1: a fighter someone keeps retires when its owner says so, not on the Basin's dice
    if (age > f.peakEnd && !f.kept) {
      const m = primeFactor(f, W.week);
      const last = f.bouts.slice(-3).map((b) => W.bouts[b]).filter(Boolean);
      const losing = last.length === 3 && last.every((b) => b.win !== (b.a === f.id ? 0 : 1));
      const p = 0.004 + (1 - m) * 0.05 + (losing ? 0.05 : 0) + (f.rec.koLost > 4 ? 0.02 : 0);
      if (r.chance(p)) {
        f.status = 'retired'; f.endWeek = W.week;
        f.endReason = losing ? 'retired after three straight losses' : 'retired';
        if (W.champion === f.id) vacate(W, `${f.name} retired as champion`);
        addNews(W, `${f.name} retires at ${ageYears(f, W.week).toFixed(1)}: ${f.rec.w}-${f.rec.l}${f.titleReigns ? `, ${f.titleReigns} title reign${f.titleReigns > 1 ? 's' : ''}` : ''}.`, [f.id], 'retire');
      }
    }
  }
  // Newcomers keep the numbers up (counting those about to debut).
  const coming = W.fighters.filter((f) => f.status === 'active').length;
  for (let i = coming; i < WORLD.population; i++) {
    const species = r.weighted(SPECIES_SHARE);
    const L = WORLD.life[species];
    const f = newFighter(W, W.nextId++, species, 0);
    f.born = W.week - Math.round(L.adult * WEEKS_PER_YEAR) + r.int(1, 8);
    f.debut = f.born + Math.round(L.adult * WEEKS_PER_YEAR);
    const d = fighterDefAt(f, f.debut);
    const q = ['power', 'speed', 'agility', 'toughness', 'chin', 'grip'].reduce((s, k) => s + d.attrs[k], 0) / 6;
    f.elo = Math.round(1420 + (q - 1) * 600);
    W.fighters.push(f);
  }
}

function vacate(W, why) {
  W.titleHistory.push({ week: W.week, id: W.champion, end: why });
  W.champion = null;
  addNews(W, `The Plough and Net Belt is vacant: ${why}.`, [], 'title');
}

// ------------------------------------------------------------ the card

function lastMet(W, a, b) {
  for (let i = a.bouts.length - 1; i >= 0; i--) { const bt = W.bouts[a.bouts[i]]; if (bt.a === b.id || bt.b === b.id) return bt; }
  return null;
}

function meetings(W, a, b) { return a.bouts.map((i) => W.bouts[i]).filter((bt) => bt.a === b.id || bt.b === b.id); }

function canMeet(W, a, b, freak) {
  if (a.id === b.id) return false;
  const lm = lastMet(W, a, b);
  if (lm && W.week - lm.week < WORLD.rematchGap) return false;
  const ma = massAt(a, W.week), mb = massAt(b, W.week);
  return freak || Math.max(ma, mb) / Math.min(ma, mb) <= WORLD.massRatio;
}

// Make this week's card (without fighting it). Bouts: [{a, b, main, title, seed}].
export function makeCard(W) {
  const r = new RNG(hash32('card', W.seed, W.week));
  // (stable v1: a kept fighter its owner hasn't entered stays off the card)
  const pool = activeFighters(W).filter((f) => f.restUntil <= W.week && !f.hold);
  const used = new Set();
  const bouts = [];
  const n = Math.min(r.int(WORLD.cardSize[0], WORLD.cardSize[1]), Math.floor(pool.length / 2));
  const ranked = pool.slice().sort((x, y) => y.elo - x.elo);
  // Main event: the belt every few weeks, otherwise the best fight that can be made.
  let main = null;
  const champ = W.champion && byId(W, W.champion);
  const titleWeek = W.week % WORLD.titleEvery === 0 || !W.champion;
  if (titleWeek && champ && ranked.includes(champ)) {
    const ch = ranked.find((f) => f !== champ && canMeet(W, champ, f, false));
    if (ch) main = { a: champ, b: ch, title: true };
  } else if (titleWeek && !W.champion) {
    for (let i = 0; i < Math.min(6, ranked.length) && !main; i++) for (let j = i + 1; j < Math.min(8, ranked.length); j++) if (canMeet(W, ranked[i], ranked[j], false)) { main = { a: ranked[i], b: ranked[j], title: true, vacant: true }; break; }
  }
  if (!main) {
    // A rivalry if there is one near the top, else the closest top pairing.
    let best = null, bestScore = -1e9;
    for (let i = 0; i < Math.min(10, ranked.length); i++) for (let j = i + 1; j < Math.min(12, ranked.length); j++) {
      const a = ranked[i], b = ranked[j];
      if (champ && (a === champ || b === champ) && !titleWeek) continue;
      if (!canMeet(W, a, b, false)) continue;
      const met = meetings(W, a, b);
      const split = met.length && met.some((m) => m.win === 0) && met.some((m) => m.win === 1);
      const score = (a.elo + b.elo) / 2 - Math.abs(a.elo - b.elo) * 0.8 + (split ? 120 : met.length ? 40 : 0) + r.gauss() * 25;
      if (score > bestScore) { bestScore = score; best = { a, b, rivalry: met.length > 0 }; }
    }
    main = best;
  }
  if (main) { used.add(main.a.id); used.add(main.b.id); }
  // (stable v1: a fighter a player keeps and has entered is booked: the nearest-rated opponent it can fairly meet,
  // not another of the player's, longest-waiting first, up to the card's size. No dice, so a Basin with no such
  // fighter draws exactly as before.)
  const entered = pool.filter((f) => f.kept && !used.has(f.id));
  if (entered.length) {
    entered.sort((x, y) => x.restUntil - y.restUntil || x.id - y.id);
    for (const a of entered) {
      if (used.has(a.id) || bouts.length >= n - (main ? 1 : 0)) continue;
      let b = null;
      for (const o of ranked) if (!o.kept && !used.has(o.id) && canMeet(W, a, o, false) && (!b || Math.abs(o.elo - a.elo) < Math.abs(b.elo - a.elo))) b = o;
      if (b) { used.add(a.id); used.add(b.id); bouts.push({ a: a.id, b: b.id, freak: false, booked: true }); }
    }
  }
  // The undercard: near neighbours in the rankings, with some shuffling.
  const order = ranked.filter((f) => !used.has(f.id)).map((f) => [f.elo + r.gauss() * 90, f]).sort((x, y) => y[0] - x[0]).map((x) => x[1]);
  for (let i = 0; i < order.length && bouts.length < n - (main ? 1 : 0); i++) {
    const a = order[i];
    if (used.has(a.id)) continue;
    const freak = r.chance(WORLD.freakShow);
    for (let j = i + 1; j < Math.min(order.length, i + 7); j++) {
      const b = order[j];
      if (used.has(b.id) || !canMeet(W, a, b, freak)) continue;
      used.add(a.id); used.add(b.id);
      bouts.push({ a: a.id, b: b.id, freak: freak && massAt(a, W.week) / massAt(b, W.week) > WORLD.massRatio || freak && massAt(b, W.week) / massAt(a, W.week) > WORLD.massRatio });
      break;
    }
  }
  // Lighter bouts open the night.
  bouts.reverse();
  if (main) bouts.push({ a: main.a.id, b: main.b.id, main: true, title: !!main.title, vacant: !!main.vacant, rivalry: !!main.rivalry });
  bouts.forEach((b, i) => { b.seed = hash32('bout', W.seed, W.week, i) % 99999 + 1; b.i = i; });
  return { week: W.week, bouts };
}

// ------------------------------------------------------------ fighting a bout

const T = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export function fightBout(W, card, cb) {
  const A = byId(W, cb.a), B = byId(W, cb.b);
  const snap = [snapOf(A), snapOf(B)];
  const dA = fighterDefAt(A, W.week, snap[0]), dB = fighterDefAt(B, W.week, snap[1]);
  const S = createMatch(dA, dB, cb.seed, PARAMS, { encouragement: 'off', ruleset: 'standard', ...(W.moves ? { moves: W.moves } : {}) });
  const n = { scraps: 0, suplex: 0, launch: 0, giant: 0, slams: [0, 0], kds: [0, 0], maxCombo: 0, low: [1, 1], lastThrow: null, wallhits: 0 };
  while (!S.over && S.tick < PARAMS.tick * 300) {
    step(S);
    for (const e of S.events) {
      switch (e.type) {
        case 'scrap': n.scraps++; break;
        case 'throw':
          if (e.kind === 'suplex') n.suplex++; else if (e.kind === 'launch') n.launch++; else if (e.turns >= 2) n.giant++;
          if (e.kind) n.lastThrow = { by: e.a, kind: e.turns >= 2 ? 'giant swing' : e.kind, t: S.t };
          break;
        case 'slam': if (e.a >= 0) n.slams[e.a]++; break;
        case 'knockdown': n.kds[e.b]++; break;
        case 'combo': n.maxCombo = Math.max(n.maxCombo, e.n); break;
        case 'wallhit': n.wallhits++; break;
      }
    }
    for (let i = 0; i < 2; i++) n.low[i] = Math.min(n.low[i], S.fighters[i].hp / S.fighters[i].hpMax);
  }
  if (!S.over) { S.over = true; S.result = { winner: -1, method: 'Draw', t: S.t }; }
  const res = S.result;
  const bout = {
    id: W.bouts.length, week: W.week, i: cb.i, a: A.id, b: B.id, seed: cb.seed, snap,
    main: !!cb.main, title: !!cb.title, vacant: !!cb.vacant, rivalry: !!cb.rivalry, freak: !!cb.freak,
    win: res.winner, m: res.method, t: +res.t.toFixed(1),
    st: S.fighters.map((f) => [f.stats.landed, Math.round(f.stats.dmg), f.stats.kds, f.stats.throws, f.stats.slams, f.stats.escapes]),
    n: { scraps: n.scraps, suplex: n.suplex, launch: n.launch, giant: n.giant, kds: n.kds, combo: n.maxCombo, low: n.low.map((x) => +x.toFixed(2)), walls: n.wallhits },
    elo: [A.elo, B.elo], mass: [+massAt(A, W.week).toFixed(2), +massAt(B, W.week).toFixed(2)], age: [+ageYears(A, W.week).toFixed(1), +ageYears(B, W.week).toFixed(1)],
  };
  if (W.moves) bout.mv = mvRecord(S); // moves v1: the throws, the air and the ref's calls, for the Books and the bout sheet
  bout.line = boutLine(W, bout, n, A, B);
  W.bouts.push(bout);
  settle(W, bout, A, B);
  return bout;
}

function boutLine(W, b, n, A, B) {
  if (b.win < 0) return b.m === 'Double ring-out' ? `${A.name} and ${B.name} went out of the ring together at ${T(b.t)}: a draw.` : `${A.name} and ${B.name} fought to a draw.`;
  const Wn = b.win === 0 ? A : B, L = b.win === 0 ? B : A, wi = b.win, li = 1 - wi;
  let how;
  switch (b.m) {
    case 'KO': how = `knocked out ${L.name} at ${T(b.t)}`; break;
    case 'TKO': how = `stopped ${L.name} at ${T(b.t)} (${n.kds[li]} knockdowns)`; break;
    case 'Ring-out': {
      const lt = n.lastThrow && n.lastThrow.by === wi && b.t - n.lastThrow.t < 2.5 ? n.lastThrow.kind : null;
      how = lt ? `threw ${L.name} out of the ring with a ${lt === 'throw' ? 'big throw' : lt} at ${T(b.t)}` : `put ${L.name} out of the ring at ${T(b.t)}`;
      break;
    }
    case 'DQ': how = `won when ${L.name} was disqualified at ${T(b.t)}`; break;
    default: how = `beat ${L.name} on the cards`;
  }
  const extra = [];
  if (n.low[wi] < 0.3) extra.push(`came back from ${Math.round((1 - n.low[wi]) * 100)}% down`);
  if (n.kds[wi] > 0 && b.m !== 'TKO') extra.push(`survived ${n.kds[wi] === 1 ? 'a knockdown' : `${n.kds[wi]} knockdowns`}`);
  if (n.scraps >= 2) extra.push(`${n.scraps} scraps`);
  if (n.giant + n.suplex + n.launch >= 2) extra.push(`${n.giant + n.suplex + n.launch} big throws`);
  if (n.combo >= 4) extra.push(`a ${n.combo}-hit combination`);
  if (b.freak) extra.push('a freak-show mismatch');
  const upset = (b.elo[li] - b.elo[wi]) > 150;
  return `${upset ? 'Upset! ' : ''}${Wn.name} ${how}${extra.length ? '; ' + extra.join(', ') : ''}.`;
}

function settle(W, b, A, B) {
  const exp = 1 / (1 + Math.pow(10, (B.elo - A.elo) / 400));
  const sA = b.win === 0 ? 1 : b.win === 1 ? 0 : 0.5;
  const k = WORLD.eloK * (b.title ? 1.25 : 1) * (b.m === 'KO' || b.m === 'TKO' ? 1.15 : 1);
  A.elo = Math.round(A.elo + k * (sA - exp)); B.elo = Math.round(B.elo + k * ((1 - sA) - (1 - exp)));
  const key = { KO: 'ko', TKO: 'tko', 'Ring-out': 'ro', Decision: 'dec' }[b.m];
  for (const [f, me] of [[A, 0], [B, 1]]) {
    f.bouts.push(b.id);
    f.eloHist.push([W.week, f.elo]);
    f.restUntil = W.week + WORLD.restWeeks;
    if (b.win < 0) { f.rec.d++; f.streak = 0; continue; }
    if (b.win === me) { f.rec.w++; if (key) f.rec[key]++; f.streak = Math.max(1, f.streak + 1); f.best = Math.max(f.best, f.streak); }
    else {
      f.rec.l++; f.streak = Math.min(-1, f.streak - 1);
      const inj = WORLD.injury[b.m];
      if (inj) f.restUntil += new RNG(hash32('injury', W.seed, b.id, me)).int(inj[0], inj[1]);
      if (b.m === 'KO') f.rec.koLost++;
    }
  }
  // The belt.
  if (b.title && b.win >= 0) {
    const Wn = b.win === 0 ? A : B, L = b.win === 0 ? B : A;
    if (W.champion === Wn.id) { Wn.titleDefences++; addNews(W, `${Wn.name} defends the Plough and Net Belt against ${L.name} (${b.m}).`, [Wn.id, L.id], 'title'); }
    else {
      if (W.champion) W.titleHistory.push({ week: W.week, id: W.champion, end: `lost to ${Wn.name}` });
      W.champion = Wn.id; Wn.titleReigns++;
      W.titleHistory.push({ week: W.week, id: Wn.id, start: true });
      addNews(W, `NEW CHAMPION: ${Wn.name} takes the Plough and Net Belt from ${b.vacant ? 'the vacancy' : L.name} (${b.m}).`, [Wn.id, L.id], 'title');
    }
  }
  // Streaks and milestones worth a line.
  for (const f of [A, B]) {
    if (f.streak === 5 || f.streak === 8 || f.streak === 12) addNews(W, `${f.name} has won ${f.streak} in a row.`, [f.id], 'streak');
    if (!f.pre && f.rec.w + f.rec.l === 1 && b.win >= 0) addNews(W, `${f.name} debuts with a ${b.win === (f === A ? 0 : 1) ? 'win' : 'loss'}.`, [f.id], 'debut');
  }
  if ((b.elo[1 - b.win] - b.elo[b.win]) > 220 && b.win >= 0) addNews(W, `Upset of the week: ${b.line}`, [A.id, B.id], 'upset');
}

// ------------------------------------------------------------ the calendar

// Fight this week's card and move on a week. Returns the bouts fought.
export function runWeek(W) {
  lifeEvents(W);
  const card = W.nextCard && W.nextCard.week === W.week ? W.nextCard : makeCard(W);
  const out = card.bouts.map((cb) => fightBout(W, card, cb));
  W.week++;
  W.nextCard = null;
  return out;
}

// The card for the coming week, made now so it can be watched before it is run.
export function upcomingCard(W) {
  if (!W.nextCard || W.nextCard.week !== W.week) { lifeEvents(W); W.nextCard = makeCard(W); }
  return W.nextCard;
}

export function rankings(W, species = null) {
  return activeFighters(W).filter((f) => !species || f.species === species).sort((a, b) => b.elo - a.elo);
}

// Save files: the whole world as JSON (plain data already).
export function saveWorld(W) { return JSON.stringify(W); }
export function loadWorld(s) {
  const W = JSON.parse(s);
  if (!W || W.v !== 1 || !Array.isArray(W.fighters)) throw new Error('not a Basin save');
  return W;
}

export { SPECIES };

// The two definitions a recorded bout was fought with, for watching it again.
export function boutDefs(W, b) {
  return [fighterDefAt(byId(W, b.a), b.week, b.snap[0]), fighterDefAt(byId(W, b.b), b.week, b.snap[1])];
}

// A card bout not yet fought: as the fighters stand now.
export function cardDefs(W, cb) {
  return [fighterDefAt(byId(W, cb.a), W.week), fighterDefAt(byId(W, cb.b), W.week)];
}

// ------------------------------------------------------------ moves v1: what a fighter does most

// The three things a fighter does most with the new moves, from three quiet bouts against stock opponents (the
// fighter card's Moves line). Everybody jabs, so the jab is left out (the author, 10 Dec 2026).
export const MOVE_LABEL = {
  jab: 'Jab', haymaker: 'Haymaker', uppercut: 'Uppercut', snap: 'Snap', charge: 'Charge', pounce: 'Pounce', feint: 'Feint',
  cutter: 'Cutter', sweep: 'Tail-Whip Sweep', swarm: 'Swarm', spike: 'Seabed Spike', poke: 'Eyestalk Poke', yank: 'Antenna Yank',
  legpull: 'Leg Pull', latehit: 'Late Hit', throw: 'Throw', hammer: 'Hammer Throw', susan: 'Lazy Susan', chain: 'Suplex Chain',
  suplex: 'Suplex', bowl: 'Bowling Ball', breach: 'Out of the Water', launch: 'Launch', slam: 'Slam', powerbomb: 'Powerbomb',
  cannon: 'Cannonball', squeeze: 'Squeeze', catch: 'Claw-Catch', holdon: 'Holding On',
};
export function topMoves(def, level = 'asis') {
  const n = {}, add = (k) => { n[k] = (n[k] || 0) + 1; };
  ['shrimp', 'crayfish', 'lobster'].forEach((sp, j) => {
    const T = createMatch(def, generateFighter(sp, 7001 + j), hash32('moves-line', j, def.seed), PARAMS, { encouragement: 'off', moves: level });
    while (!T.over && T.t < 60) {
      step(T);
      for (const e of T.events) {
        if (e.a !== 0) continue;
        if (e.type === 'windup' && e.move !== 'grab' && e.move !== 'jab') add(e.move);
        else if (e.type === 'throw') add(e.slam ? 'slam' : e.kind || 'throw');
        else if (e.type === 'powerbombhit' || e.type === 'squeeze' || e.type === 'cannon') add(e.type === 'powerbombhit' ? 'powerbomb' : e.type);
        else if (e.type === 'clawcatch' || e.type === 'catchmiss') add('catch');
        else if (e.type === 'dirty' && e.kind === 'holdon') add('holdon');
      }
    }
  });
  return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => MOVE_LABEL[k] || k);
}
// Moves v1: a fighter's dirtiness (its own stream; "fights dirty" on the card above about 0.6).
export { dirtiness } from './sim.js';
