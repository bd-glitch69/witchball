// A weekend tournament: 16 fighters, single elimination, Friday to Sunday, with a
// bookmaker. Pure and deterministic from its seed (the UI only reads and writes
// this state). The book prices bouts by simulating them with its own slightly
// wrong idea of each fighter (a misread that shrinks as it watches them fight),
// so its odds are honest estimates, not predictions.

import { RNG, hash32 } from './rng.js';
import { PARAMS } from './params.js';
import { createMatch, step, mvRecord } from './sim.js';
import { generateFighter, ATTRS } from './fighters.js';
import { clamp } from './util.js';

// Tunables: change freely while playtesting.
export const BOOK = {
  margin: 0.06,         // bookmaker's overround on a bout (6%)
  outrightMargin: 0.2,  // and on the outright market
  sims: 20,             // simulated bouts behind each bout price
  outrightSims: 6,      // ...behind each pairing in the outright market
  prior: 3,             // pulls every estimate toward 50/50 (the book hedges)
  misread: 0.1,         // how wrong the book is about each attribute, before seeing a fight
  learn: 0.5,           // each fight it watches halves its misread of both fighters
  minProb: 0.04,
};
export const START_WALLET = 5000;
export const SPECIES_MIX = [[0.4, 'shrimp'], [0.33, 'crayfish'], [0.27, 'lobster']];
export const ROUND_NAMES = ['Round of 16', 'Quarterfinal', 'Semifinal', 'Final'];
export const DAYS = ['Friday', 'Saturday', 'Sunday'];

export const roundOf = (i) => (i < 8 ? 0 : i < 12 ? 1 : i < 14 ? 2 : 3);
export const dayOf = (i) => (i < 8 ? 0 : i < 12 ? 1 : 2);

// ------------------------------------------------------------ names

const T_ADJ = ['Grand', 'Brackish', 'Great Northern', 'Royal', 'Last Chance', 'Low Tide', 'Annual', 'Unlicensed', 'Bottom-Feeder', 'Bucket', 'Saltmarsh', 'Midnight', 'Spring Tide', 'Undisputed', 'Unholy'];
const T_NOUN = ['Pinch', 'Claw-Off', 'Shell Shock', 'Brine Cup', 'Scuttle', 'Bisque Bowl', 'Pot Trophy', 'Kettle', 'Snap Classic', 'Molt Masters', 'Tail Whip', 'Grudge Tank', 'Bucket Open', 'Sandbar Shield'];
const SPONSORS = ["Docherty's Fish Paste", 'Hennigan Bait & Tackle', 'Old Mother Crump\'s Gin', 'The Mudlark Brewery', 'Pelloe & Sons Netting', 'Gristle Brand Pork Scratchings', 'Saint Odo\'s Liniment', 'The Brackwater Gazette'];
const V_PLACE = ['Pier Nine Tank Hall', 'The Old Wash-House', 'The Drowned Ox', 'St Barnaby\'s Swimming Baths (Disused)', 'The Gutting Shed', 'Harbourmaster\'s Cellar', 'The Lido at Low Wrackham', 'The Corn Exchange Aquarium', 'Furnace Street Bathhouse', 'The Sluice Gate Social Club'];
const V_TOWN = ['Saltmarsh', 'Grimsby-on-Wrack', 'Orra Lakes', 'Port Mallow', 'Dunbrine', 'Kettleby', 'Silt End', 'Muckle Ferry', 'Cold Harbour', 'East Bilge'];
const V_FEEL = ['damp and rowdy', 'thick with pipe smoke', 'sold out and sweating', 'half flooded', 'loud, wet and in good voice', 'smelling powerfully of vinegar', 'packed to the gutters'];

// ------------------------------------------------------------ setup

function misreadFor(r) {
  const m = {};
  for (const k of ATTRS) m[k] = r.gauss();
  m.size = r.gauss() * 0.4;
  return m;
}

export function createTournament(seed, wallet = START_WALLET, number = 1) {
  const r = new RNG(hash32('weekend', seed));
  const year = 1890 + (seed % 40);
  const name = `The ${r.pick(T_ADJ)} ${r.pick(T_NOUN)}`;
  const venue = { name: r.pick(V_PLACE), town: r.pick(V_TOWN), feel: r.pick(V_FEEL) };
  const T = {
    v: 1, seed: seed >>> 0, number, name, sponsor: r.pick(SPONSORS), venue, year,
    fighters: [], slots: [], bouts: [], cur: 0, day: 0, dayBreak: false,
    wallet, startWallet: wallet, bets: [], betSeq: 1, outrightOpen: true, outright: null, done: false,
  };
  const names = new Set();
  for (let i = 0; i < 16; i++) {
    const species = r.weighted(SPECIES_MIX);
    let fseed = hash32('wk-fighter', seed, i) % 99999 + 1, def = generateFighter(species, fseed, undefined, (n) => names.has(n));
    for (let k = 0; k < 20 && names.has(def.name); k++) { fseed = fseed % 99999 + 1; def = generateFighter(species, fseed, undefined, (n) => names.has(n)); }
    names.add(def.name);
    T.fighters.push({
      id: i, species, fseed, lookSeed: hash32('wk-look', seed, i), def,
      mis: misreadFor(r), unc: 1, out: null,
    });
  }
  // Seeding: a random draw.
  T.slots = shuffle(r, [...Array(16).keys()]);
  for (let i = 0; i < 15; i++) T.bouts.push({ i, a: i < 8 ? T.slots[2 * i] : null, b: i < 8 ? T.slots[2 * i + 1] : null, seed: hash32('wk-bout', seed, i) % 99999 + 1, res: null, p: null, odds: null });
  return T;
}

function shuffle(r, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = r.int(0, i); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const fighter = (T, id) => T.fighters[id];
export const massOf = (f) => PARAMS.species[f.species].mass * f.def.attrs.size ** 3;
export const currentBout = (T) => (T.done ? null : T.bouts[T.cur]);

// ------------------------------------------------------------ fighting

// Run one bout to the end. Returns the result and what happened in it.
// moves: a Basin with the new moves (moves v1) fights and prices its bouts with them; without, as the tag has it.
export function simBout(dA, dB, seed, moves) {
  const S = createMatch(dA, dB, seed, PARAMS, { encouragement: 'off', ruleset: 'standard', ...(moves ? { moves } : {}) });
  const low = [1, 1];
  let throws = 0, scraps = 0, maxCombo = 0;
  while (!S.over && S.tick < PARAMS.tick * 300) {
    step(S);
    for (const e of S.events) {
      if (e.type === 'throw' && e.kind) throws++;
      else if (e.type === 'scrap') scraps++;
      else if (e.type === 'combo') maxCombo = Math.max(maxCombo, e.n);
    }
    for (let i = 0; i < 2; i++) low[i] = Math.min(low[i], S.fighters[i].hp / S.fighters[i].hpMax);
  }
  if (!S.over) S.result = { winner: -1, method: 'Draw', t: S.t };
  return {
    win: S.result.winner, m: S.result.method, t: +S.result.t.toFixed(1),
    dmg: S.fighters.map((f) => Math.round(f.stats.dmg)), kds: S.fighters.map((f) => f.stats.kds),
    landed: S.fighters.map((f) => f.stats.landed), low: low.map((x) => +x.toFixed(2)), throws, scraps, maxCombo,
    ...(moves ? { mv: mvRecord(S) } : {}),
  };
}

// Elimination: a draw (double ring-out) is fought again on a fresh seed.
export function fightOut(T, b) {
  const A = fighter(T, b.a), B = fighter(T, b.b);
  const tries = [];
  let seed = b.seed;
  for (let k = 0; k < 6; k++) {
    const res = simBout(A.def, B.def, seed, T.moves);
    tries.push({ seed, ...res });
    if (res.win >= 0) break;
    seed = seed % 99999 + 1;
  }
  const last = tries[tries.length - 1];
  if (last.win < 0) last.win = last.dmg[0] >= last.dmg[1] ? 0 : 1, last.m = 'Referee\'s decision';
  return { ...last, redo: tries.length - 1, firstSeed: b.seed };
}

// ------------------------------------------------------------ the book

// The book's idea of a fighter: the real one, misread.
function bookDef(T, f) {
  const d = { ...f.def, attrs: { ...f.def.attrs } };
  const k = BOOK.misread * f.unc;
  for (const a of ATTRS) d.attrs[a] = clamp(d.attrs[a] * (1 + f.mis[a] * k), 0.5, 1.5);
  d.attrs.size = clamp(d.attrs.size * (1 + f.mis.size * k * 0.4), 0.7, 1.35);
  return d;
}

// The book's probability that a beats b (cached per state of knowledge).
export function bookProb(T, a, b, n = BOOK.sims) {
  T.cache = T.cache || {};
  const A = fighter(T, a), B = fighter(T, b);
  const key = `${a}/${b}/${A.unc}/${B.unc}/${n}`;
  if (T.cache[key] !== undefined) return T.cache[key];
  const dA = bookDef(T, A), dB = bookDef(T, B);
  let w = 0;
  for (let k = 0; k < n; k++) {
    // Half from each corner, so the corner itself never counts.
    const flip = k & 1;
    const res = flip ? simBout(dB, dA, hash32('book', T.seed, a, b, k) % 99999 + 1, T.moves) : simBout(dA, dB, hash32('book', T.seed, a, b, k) % 99999 + 1, T.moves);
    const aw = flip ? res.win === 1 : res.win === 0;
    w += res.win < 0 ? 0.5 : aw ? 1 : 0;
  }
  const p = (w + BOOK.prior) / (n + 2 * BOOK.prior);
  T.cache[key] = p;
  return p;
}

export const toOdds = (p, margin = BOOK.margin, min = BOOK.minProb) => Math.max(1.01, Math.round(100 / (clamp(p, min, 1 - min) * (1 + margin))) / 100);

// Price the current bout (once: the price is what you bet at).
export function priceBout(T, b) {
  if (b.p === null) {
    b.p = bookProb(T, b.a, b.b);
    b.odds = [toOdds(b.p), toOdds(1 - b.p)];
  }
  return b.odds;
}

// The outright market: every pairing the bracket could produce, then the bracket.
export function outrightPairs(T) {
  const out = [];
  for (let a = 0; a < 16; a++) for (let b = a + 1; b < 16; b++) out.push([a, b]);
  return out;
}
export function outrightOdds(T) {
  const P = (a, b) => (a < b ? bookProb(T, a, b, BOOK.outrightSims) : 1 - bookProb(T, b, a, BOOK.outrightSims));
  // reach[r][slot]: chance the fighter in this slot wins round r.
  let reach = T.slots.map(() => 1);
  for (let r = 0; r < 4; r++) {
    const size = 1 << r, next = new Array(16).fill(0);
    for (let s = 0; s < 16; s++) {
      const block = Math.floor(s / size), opp = block ^ 1;
      let p = 0;
      for (let o = opp * size; o < (opp + 1) * size; o++) p += reach[o] * P(T.slots[s], T.slots[o]);
      next[s] = reach[s] * p;
    }
    reach = next;
  }
  const odds = new Array(16);
  T.slots.forEach((id, s) => { odds[id] = { p: reach[s], odds: toOdds(reach[s], BOOK.outrightMargin, 0.004) }; });
  return odds;
}

// ------------------------------------------------------------ bets

export function placeBet(T, kind, pick, stake) {
  stake = Math.floor(stake);
  if (!(stake > 0) || stake > T.wallet) return null;
  let odds, bout = null;
  if (kind === 'outright') {
    if (!T.outrightOpen || !T.outrightBook) return null;
    odds = T.outrightBook[pick].odds;
  } else {
    const b = currentBout(T);
    if (!b || b.res || b.live || (pick !== b.a && pick !== b.b)) return null;
    odds = priceBout(T, b)[pick === b.a ? 0 : 1];
    bout = b.i;
  }
  const bet = { id: T.betSeq++, kind, bout, pick, odds, stake, status: 'open', ret: 0 };
  T.wallet -= stake;
  T.bets.push(bet);
  return bet;
}

function settle(T, bet, won, at) {
  bet.settledAt = at;
  bet.status = won ? 'won' : 'lost';
  bet.ret = won ? Math.round(bet.stake * bet.odds) : 0;
  T.wallet += bet.ret;
}

// Decide the current bout (watched or skipped: the same fight), settle, move on.
export function resolveCurrent(T) {
  const b = currentBout(T);
  if (!b || b.res) return b;
  priceBout(T, b);
  T.outrightOpen = false;
  b.res = fightOut(T, b);
  const W = b.res.win === 0 ? b.a : b.b, L = b.res.win === 0 ? b.b : b.a;
  b.winner = W; b.loser = L;
  fighter(T, L).out = b.i;
  for (const id of [b.a, b.b]) fighter(T, id).unc *= BOOK.learn;
  for (const bet of T.bets) {
    if (bet.status !== 'open') continue;
    if (bet.kind === 'ml' && bet.bout === b.i) settle(T, bet, bet.pick === W, b.i);
    if (bet.kind === 'outright' && bet.pick === L) settle(T, bet, false, b.i);
    if (bet.kind === 'outright' && b.i === 14 && bet.pick === W) settle(T, bet, true, b.i);
  }
  if (b.i < 14) {
    const n = nextBoutIndex(b.i);
    T.bouts[n][b.i % 2 === 0 ? 'a' : 'b'] = W;
  }
  T.cur++;
  if (T.cur >= 15) T.done = true;
  else if (dayOf(T.cur) !== dayOf(b.i)) T.dayBreak = true;
  return b;
}

export function nextBoutIndex(i) {
  if (i < 8) return 8 + (i >> 1);
  if (i < 12) return 12 + ((i - 8) >> 1);
  return 14;
}

// The fighter's path so far.
export const boutsOf = (T, id) => T.bouts.filter((b) => b.res && (b.a === id || b.b === id));

// ------------------------------------------------------------ the weekend in review

export function review(T) {
  const done = T.bouts.filter((b) => b.res);
  const champ = T.bouts[14].res ? T.bouts[14].winner : null;
  const mem = [];
  const nm = (id) => fighter(T, id).def.name;
  const fin = done.filter((b) => b.res.m !== 'Decision').sort((x, y) => x.res.t - y.res.t)[0];
  if (fin) mem.push(['Fastest finish', `${nm(fin.winner)} beat ${nm(fin.loser)} by ${fin.res.m.toLowerCase()} in ${fin.res.t.toFixed(1)}s (${ROUND_NAMES[roundOf(fin.i)]})`]);
  const up = done.map((b) => [b.winner === b.a ? b.p : 1 - b.p, b]).sort((x, y) => x[0] - y[0])[0];
  if (up && up[0] < 0.45) mem.push(['Biggest upset', `${nm(up[1].winner)} over ${nm(up[1].loser)} at ${up[1].odds[up[1].winner === up[1].a ? 0 : 1].toFixed(2)} (the book gave ${Math.round(up[0] * 100)}%)`]);
  const cb = done.map((b) => [b.res.low[b.res.win], b]).sort((x, y) => x[0] - y[0])[0];
  if (cb && cb[0] < 0.45) mem.push(['Comeback', `${nm(cb[1].winner)} was down to ${Math.round(cb[0] * 100)}% and still beat ${nm(cb[1].loser)}`]);
  const war = done.map((b) => [b.res.dmg[0] + b.res.dmg[1], b]).sort((x, y) => y[0] - x[0])[0];
  if (war) mem.push(['Fight of the weekend', `${nm(war[1].a)} v ${nm(war[1].b)}: ${war[0]} damage dealt, ${war[1].res.scraps} scraps, ${war[1].res.throws} throws`]);
  const big = done.filter((b) => massOf(fighter(T, b.winner)) * 1.8 < massOf(fighter(T, b.loser)))[0];
  if (big) mem.push(['Giant-killer', `${nm(big.winner)} (${massOf(fighter(T, big.winner)).toFixed(2)}) beat ${nm(big.loser)} (${massOf(fighter(T, big.loser)).toFixed(2)})`]);
  const staked = T.bets.reduce((s, b) => s + b.stake, 0), returned = T.bets.reduce((s, b) => s + b.ret, 0);
  return { champ, mem, staked, returned, net: T.wallet - T.startWallet };
}

export function saveT(T) { const { cache, ...rest } = T; return JSON.stringify(rest); }
export function loadT(s) { const T = JSON.parse(s); if (!T || T.v !== 1 || T.fighters.length !== 16) throw new Error('not a weekend'); return T; }
