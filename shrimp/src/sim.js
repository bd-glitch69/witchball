// Shrimp Boxing combat simulation. Pure: no DOM, no Math.random, no clocks.
// createMatch(defA, defB, seed) -> state; step(state, inputs) advances one tick.
// Everything the renderer and commentary need comes out as state + events.

import { PARAMS } from './params.js';
import { RNG, hash32 } from './rng.js';
import { think, aimPitch, coast, holdChoice, holdFollow } from './ai.js';
import { TAU, clamp, wrapAngle } from './util.js';
import { dsin, dcos, datan2, dexp, dpow, dhypot } from './dmath.js';

// States in which a fighter acts for itself.
export const CONTROLLED = new Set(['free', 'turn', 'windup', 'strike', 'dash', 'recover', 'tailflip', 'getup']);
// States that leave a fighter open.
export const VULNERABLE = new Set(['stunned', 'recover', 'stagger', 'tumble', 'getup']);
const LIMP = new Set(['stunned', 'down', 'ko', 'tumble']);

// ---------------------------------------------------------------- geometry

export function capsule(f) {
  const ax = f.facing * dcos(f.pitch), ay = dsin(f.pitch);
  return { x1: f.x + ax * f.hl, y1: f.y + ay * f.hl, x2: f.x - ax * f.hl, y2: f.y - ay * f.hl, r: f.r, ax, ay };
}

export function segSeg(p1x, p1y, q1x, q1y, p2x, p2y, q2x, q2y) {
  const d1x = q1x - p1x, d1y = q1y - p1y, d2x = q2x - p2x, d2y = q2y - p2y;
  const rx = p1x - p2x, ry = p1y - p2y;
  const a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry;
  let s, t;
  const EPS = 1e-9;
  if (a <= EPS && e <= EPS) { s = 0; t = 0; }
  else if (a <= EPS) { s = 0; t = clamp(f / e, 0, 1); }
  else {
    const c = d1x * rx + d1y * ry;
    if (e <= EPS) { t = 0; s = clamp(-c / a, 0, 1); }
    else {
      const b = d1x * d2x + d1y * d2y;
      const denom = a * e - b * b;
      s = denom !== 0 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); }
      else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  const cx1 = p1x + d1x * s, cy1 = p1y + d1y * s, cx2 = p2x + d2x * t, cy2 = p2y + d2y * t;
  return { cx1, cy1, cx2, cy2, dist: dhypot(cx1 - cx2, cy1 - cy2) };
}

// Surface-to-surface distance between two fighters' bodies.
export function gapBetween(f, o) {
  const a = capsule(f), b = capsule(o);
  return segSeg(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2).dist - a.r - b.r;
}

export function moveReach(f, moveName, P = PARAMS) {
  const mv = P.moves[moveName];
  if (!mv.reach) return 0;
  return f.reach * mv.reach + mv.hitR * f.size * 0.6;
}

// How hard one fighter hits another: power against toughness, flattened so
// a big body hurts a small one without one-shotting it.
export function dmgMul(a, d, P = PARAMS) {
  return dpow(a.power / d.tough, P.combat.powerExp);
}

// How softened up a fighter is: 0 fresh, 1 battered and spent. Knockback and
// throws grow with it.
export function softness(f) {
  return clamp(0.75 * (1 - f.hp / f.hpMax) + 0.25 * (1 - f.sta / f.staMax), 0, 1);
}

export function staFactor(f) {
  return 0.55 + 0.45 * clamp(f.sta / (0.4 * f.staMax), 0, 1);
}

export function opp(S, f) { return S.fighters[1 - f.idx]; }

function emit(S, type, data) {
  const e = Object.assign({ type, t: S.t, tick: S.tick }, data);
  S.events.push(e);
  return e;
}

// ---------------------------------------------------------------- setup

function terminalVelocity(thrust, P, drag) {
  const l = P.physics.dragLin * drag, q = P.physics.dragQuad * drag;
  return (-l + Math.sqrt(l * l + 4 * q * thrust)) / (2 * q);
}

function makeFighter(def, idx, P, x, facing) {
  const sp = P.species[def.species];
  const a = def.attrs, s = a.size;
  const f = {
    idx, def, name: def.name, species: def.species, sp,
    size: s, mass: sp.mass * s * s * s, r: sp.r * s, hl: sp.hl * s, reach: sp.reach * s,
    thrust: sp.thrust * a.speed, power: sp.power * a.power, tough: sp.tough * a.toughness,
    grip: sp.grip * a.grip, agility: sp.agility * a.agility, chin: a.chin, heart: a.heart, endurance: a.stamina,
    hpMax: Math.round(sp.hp * s * Math.sqrt(a.toughness)), staMax: Math.round(sp.sta * a.stamina),
    tend: def.tend,
    x, y: 120 + sp.r, vx: 0, vy: 0, px: x, py: 120, facing, pitch: 0, pPitch: 0, spin: 0,
    hp: 0, hpCeil: 0, sta: 0, daze: 0,
    state: 'free', st: 0, sdur: 0, move: null, moveHit: false, moveSerial: 0, aimX: facing, aimY: 0,
    plan: { kind: 'space', t: 0, dur: 0.8, dy: 0, margin: 40 }, decideIn: 0.5,
    cx: 0, cy: 0, ci: 0, thrustMul: 1,
    hold: null, guard: 0, kd: 0, grounded: false, lastHitT: -99, lastHitBy: -1,
    slamFlag: 0, turnWant: 0, lastTurnT: -9, turned: false, tumbleMin: 0,
    reactTo: -1, reactAt: 0, recent: {}, nextStun: false, displaying: false, gassedSaid: false,
    combo: 0, lastLandT: -99, followUpT: -99, thrownMul: 0, openAt: 0, sawOpen: false,
    enc: { fwd: 0, back: 0, up: 0, down: 0 }, encRecent: { fwd: 0, back: 0, up: 0, down: 0 },
    stats: { dmg: 0, landed: 0, attempts: 0, blocked: 0, kds: 0, slams: 0, throws: 0, escapes: 0, bigHits: 0 },
  };
  f.hp = f.hpCeil = f.hpMax;
  f.sta = f.staMax;
  f.termV = terminalVelocity(f.thrust, P, sp.drag);
  f.py = f.y;
  return f;
}

// opts.encouragement: 'both' | 'red' | 'blue' | 'off' (which corners may shout)
// opts.ruleset: 'standard' (ring-outs) | 'enclosed' (no ring-outs, the whole tank)
export function createMatch(defA, defB, seed, P = PARAMS, opts = {}) {
  const ruleset = opts.ruleset === 'enclosed' ? 'enclosed' : 'standard';
  const S = {
    P, seed: seed >>> 0,
    opts: { encouragement: opts.encouragement || 'both', ruleset },
    ring: ruleset === 'standard' ? { left: P.ring.left, right: P.ring.right } : null, rng: new RNG(hash32('match', seed)),
    tick: 0, t: 0, events: [], over: false, result: null, count: null,
    inputLog: [], moveSerial: 0, timeCalls: { 60: false, 10: false }, lastActionT: 0,
  };
  // Moves v1 (opts.moves: 'tame' | 'asis' | 'crazy'). Without it, S.mv is never set and nothing below that reads it runs.
  if (opts.moves && P.mv1 && P.mv1.levels[opts.moves]) {
    S.opts.moves = opts.moves;
    S.mv = Object.assign({ level: opts.moves }, P.mv1.levels[opts.moves]);
    S.P = P = withMovesV1(P);
    S.ref = { offences: [0, 0], warned: [0, 0], deducted: [0, 0], lastCall: -9, x: P.arena.w * 0.5, y: P.arena.h * 0.72, face: 1 };
  }
  const W = P.arena.w;
  S.fighters = [makeFighter(defA, 0, P, W * 0.3, 1), makeFighter(defB, 1, P, W * 0.7, -1)];
  for (const f of S.fighters) f.decideIn = S.rng.range(0.4, 0.9);
  if (S.mv) for (const f of S.fighters) { f.dirt = dirtiness(f.def); f.mvStats = { spins: 0, juggle: 0, chain: 0, dirty: 0 }; }
  emit(S, 'bell', {});
  return S;
}

// The params with the v1 moves alongside the old ones (made once per params object).
const MV_CACHE = new WeakMap();
function withMovesV1(P) {
  if (!MV_CACHE.has(P)) MV_CACHE.set(P, Object.assign({}, P, { moves: Object.assign({}, P.moves, P.mv1.moves), mv1base: P }));
  return MV_CACHE.get(P);
}

// Dirtiness: a tendency rolled like the others, from the fighter's own name and seed on its own stream, so an
// existing fighter's other numbers never move. Most fight clean; a few fight dirty.
export function dirtiness(def) {
  if (def.tend && typeof def.tend.dirtiness === 'number') return def.tend.dirtiness;
  const r = new RNG(hash32('dirtiness-v1', def.species, def.seed, def.name));
  const u = r.next(), w = r.next();
  return clamp(0.08 + 0.32 * u * u + (w < 0.22 ? 0.45 * r.next() + 0.2 : 0), 0.02, 0.97);
}

// ---------------------------------------------------------------- encouragement

const OPPOSITE = { fwd: 'back', back: 'fwd', up: 'down', down: 'up' };

function applyEncouragement(S, inp) {
  const f = S.fighters[inp.corner];
  if (!f || !encouragementAllowed(S, inp.corner)) return;
  const o = opp(S, f);
  let key = inp.dir;
  if (key === 'left' || key === 'right') {
    const oppIsRight = o.x >= f.x;
    key = (key === 'right') === oppIsRight ? 'fwd' : 'back';
  }
  if (!(key in f.enc)) return;
  const E = S.P.encouragement;
  const gain = E.gain / (1 + E.repeatPenalty * f.encRecent[key]);
  f.encRecent[key] += 1;
  f.enc[OPPOSITE[key]] = Math.max(0, f.enc[OPPOSITE[key]] - gain * 0.5);
  f.enc[key] = Math.min(E.perDirCap, f.enc[key] + gain);
  let total = 0;
  for (const k in f.enc) total += f.enc[k];
  if (total > E.totalCap) for (const k in f.enc) f.enc[k] *= E.totalCap / total;
  S.inputLog.push({ tick: S.tick, corner: inp.corner, dir: inp.dir });
  emit(S, 'encourage', { a: f.idx, key, gain });
}

export function encouragementAllowed(S, corner) {
  const m = S.opts.encouragement;
  return m === 'both' || (m === 'red' && corner === 0) || (m === 'blue' && corner === 1);
}

export function encouragementTotal(f) {
  let t = 0;
  for (const k in f.enc) t += f.enc[k];
  return t;
}

// ---------------------------------------------------------------- step

export function step(S, inputs = []) {
  const P = S.P, dt = 1 / P.tick;
  S.events = [];
  for (const inp of inputs) applyEncouragement(S, inp);
  const E = P.encouragement;
  const kEnc = dexp(-dt * Math.LN2 / E.halfLife), kRec = dexp(-dt * Math.LN2 / E.recentHalfLife);
  for (const f of S.fighters) {
    for (const k in f.enc) { f.enc[k] *= kEnc; f.encRecent[k] *= kRec; }
    f.px = f.x; f.py = f.y; f.pPitch = f.pitch;
  }
  if (S.count) updateCount(S, dt);
  for (const f of S.fighters) updateFighter(S, f, dt);
  if (S.scrap) { if (S.over) endScrap(S, null); else scrapUpdate(S, dt); }
  else maybeTangle(S);
  for (const f of S.fighters) if (f.state !== 'held' && f.state !== 'scrap') integrate(S, f, dt);
  for (const f of S.fighters) if (f.state === 'held') attachHeld(S, f);
  for (let it = 0; it < 3; it++) {
    resolveFighters(S, it === 0);
    for (const f of S.fighters) resolveArena(S, f, it === 0);
  }
  if (S.mv) { for (const f of S.fighters) mvTick(S, f); refTick(S, dt); }
  if (S.ring && !S.over) checkRingOut(S);
  for (const f of S.fighters) if (f.state === 'strike') checkStrike(S, f);
  for (const f of S.fighters) vitals(S, f, dt);
  if (!S.over) checkEnd(S);
  S.tick++;
  S.t = S.tick * dt;
}

function setState(f, state, dur = 0) {
  f.state = state; f.st = 0; f.sdur = dur;
  if (state !== 'free') f.displaying = false;
  if (state !== 'dash') f.thrustMul = 1;
}

// ---------------------------------------------------------------- per-fighter state machine

function updateFighter(S, f, dt) {
  const P = S.P, o = opp(S, f);
  f.st += dt;
  f.cx = 0; f.cy = 0; f.ci = 0;
  if (f.guard > 0) f.guard -= dt;
  if (f.slamFlag > 0) f.slamFlag -= dt;
  let tPitch = null; // null = let it spin / hold

  switch (f.state) {
    case 'free':
      think(S, f, o, dt);
      if (f.state === 'free') tPitch = aimPitch(S, f, o);
      break;
    case 'turn':
      if (!f.turned && f.st >= f.sdur * 0.5) { f.facing = -f.facing; f.turned = true; }
      coast(S, f, o);
      if (f.st >= f.sdur) setState(f, 'free');
      tPitch = 0;
      break;
    case 'windup': {
      // Anticipation: draw back slightly and track the target.
      const mv = P.moves[f.move];
      tPitch = aimPitch(S, f, o);
      if (!mv.ranged && edgeBehind(S, f) > 90) { f.cx = -f.facing; f.cy = 0; f.ci = 0.25; }
      if (f.st >= f.sdur) startStrike(S, f, o);
      break;
    }
    case 'strike':
      tPitch = null;
      if (f.st >= f.sdur) endStrike(S, f);
      break;
    case 'dash':
      f.cx = f.aimX; f.cy = f.aimY; f.ci = 1;
      tPitch = datan2(f.aimY, Math.abs(f.aimX)) * 0.8;
      // The charge runs out: the fighter flares its fins as it always does (anywhere in
      // the ring, not a save). What momentum remains still carries it.
      if (f.st >= f.sdur) { emitWhiff(S, f); f.vx *= P.moves.charge.stop; f.vy *= P.moves.charge.stop; setState(f, 'recover', P.moves.charge.recover + P.moves.charge.whiff); }
      break;
    case 'recover':
    case 'stagger':
      tPitch = 0;
      if (f.st >= f.sdur) setState(f, 'free');
      break;
    case 'tailflip':
      tPitch = 0;
      if (f.st >= f.sdur) setState(f, 'free');
      break;
    case 'tumble': {
      if (f.inAir) break; // out of the water (moves v1): nobody rights itself in the air
      const sp = dhypot(f.vx, f.vy);
      const C = P.combat;
      const regain = C.tumbleRecover + C.tumbleRecoverFresh * (1 - softness(f)) * Math.sqrt(f.agility) * (f.nextStun ? 0 : 1);
      if (f.st >= f.tumbleMin && sp < regain) {
        if (f.nextStun) { f.nextStun = false; enterStun(S, f); }
        else setState(f, 'recover', 0.35 / Math.sqrt(f.agility));
      }
      break;
    }
    case 'stunned':
      if (f.st >= f.sdur) {
        setState(f, 'free');
        f.daze = P.combat.stunBase * f.chin * P.combat.stunAfter;
        emit(S, 'recovered', { a: f.idx });
      }
      break;
    case 'cannon':
      // Moves v1, the Cannonball: out of the water, nose turning down toward the opponent for the dive.
      tPitch = clamp(datan2(f.vy, Math.abs(f.vx) + 1), -1.3, 1.3);
      break;
    case 'hold': holdUpdate(S, f, o, dt); break;
    case 'held': heldUpdate(S, f, o, dt); break;
    case 'scrap': break; // scrapUpdate moves both
    case 'down':
      tPitch = 0; // 7 Dec: slumped belly-down on the sand, not rolled onto its back
      break;
    case 'ko':
      // Belly up, rocking gently on the way to the surface.
      tPitch = Math.PI + 0.35 * Math.sin(S.t * 1.1 + f.idx * 2.1);
      break;
    case 'getup':
      tPitch = 0;
      if (f.st >= f.sdur) { setState(f, 'free'); emit(S, 'fight', { a: f.idx }); }
      break;
  }

  // Pitch control and spin.
  if (f.state === 'tumble' || f.state === 'scrap' || ((f.state === 'held') && f.hold && f.hold.spinning)) {
    f.pitch = wrapAngle(f.pitch + f.spin * dt);
    f.spin *= 1 - P.physics.spinDrag * dt;
  } else if (tPitch !== null) {
    const rate = (f.state === 'down' || f.state === 'ko' ? 3 : P.ai.pitchRate * Math.sqrt(f.agility)) * dt;
    const d = wrapAngle(tPitch - f.pitch);
    f.pitch = wrapAngle(f.pitch + clamp(d, -rate, rate));
  }
}

function emitWhiff(S, f) {
  if (!f.moveHit) emit(S, 'whiff', { a: f.idx, b: 1 - f.idx, move: f.move, x: f.x, y: f.y });
}

export function windupScale(f) {
  return (1 / Math.sqrt(f.agility)) * (2 - staFactor(f));
}

// Called by the AI: commit to a move.
export function startMove(S, f, o, moveName) {
  const mv = S.P.moves[moveName];
  f.sta -= mv.sta;
  f.move = moveName;
  f.moveHit = false;
  f.moveSerial = ++S.moveSerial;
  f.stats.attempts++;
  f.recent[moveName] = (f.recent[moveName] || 0) + 1;
  setState(f, 'windup', mv.windup * windupScale(f));
  aimAt(f, o);
  emit(S, 'windup', { a: f.idx, b: o.idx, move: moveName, x: f.x, y: f.y });
}

function aimAt(f, o) {
  const c = capsule(f), oc = capsule(o);
  const q = segSeg(c.x1, c.y1, c.x1, c.y1, oc.x1, oc.y1, oc.x2, oc.y2);
  let dx = q.cx2 - c.x1, dy = q.cy2 - c.y1;
  if (dx * f.facing < 0) dx = f.facing * Math.abs(dy) * 0.3 + f.facing; // never aim behind
  const d = dhypot(dx, dy) || 1;
  f.aimX = dx / d; f.aimY = dy / d;
}

function startStrike(S, f, o) {
  if (S.mv && f.move === 'feint') { feintRelease(S, f, o); return; }
  const P = S.P, mv = P.moves[f.move];
  if (S.mv && mv.multi) { f.snips = 0; f.nextSnip = 0; if (f.move === 'swarm') emit(S, 'swarm', { a: f.idx, b: o.idx, x: o.x, y: o.y }); }
  aimAt(f, o);
  if (f.move === 'charge') {
    // Lead the target a little.
    const lead = 0.25;
    const tx = o.x + o.vx * lead - f.x, ty = o.y + o.vy * lead - f.y;
    const d = dhypot(tx, ty) || 1;
    f.aimX = tx / d; f.aimY = ty / d;
    setState(f, 'dash', mv.dash);
    f.thrustMul = mv.thrustMul;
    f.vx += f.aimX * 220; f.vy += f.aimY * 220;
    emit(S, 'dash', { a: f.idx, x: f.x, y: f.y });
    return;
  }
  setState(f, 'strike', mv.active);
  const lunge = mv.lunge * (0.7 + 0.3 * f.agility);
  f.vx += f.aimX * lunge; f.vy += f.aimY * lunge;
  if (mv.ranged) {
    const c = capsule(f);
    const reach = f.reach * mv.reach * 0.75;
    emit(S, 'snap', { a: f.idx, x: c.x1 + f.aimX * reach, y: c.y1 + f.aimY * reach });
  }
}

function endStrike(S, f) {
  const mv = S.P.moves[f.move];
  emitWhiff(S, f);
  // A move that lands recovers fast: the attacker keeps the pressure on.
  setState(f, 'recover', f.moveHit ? mv.recover * S.P.combat.hitRecoverMul : mv.recover + mv.whiff);
}

// ---------------------------------------------------------------- hits

function checkStrike(S, f) {
  if (f.moveHit) {
    // Moves v1: the flurries (cutter, swarm) land again and again through their active time.
    const m = S.mv && S.P.moves[f.move];
    if (m && m.multi && f.snips < m.multi && f.st >= f.nextSnip) f.moveHit = false; else return;
  }
  const P = S.P, o = opp(S, f), mv = P.moves[f.move];
  if (o.state === 'down' || o.state === 'ko' || S.count) return;
  const c = capsule(f), oc = capsule(o);
  const reach = f.reach * mv.reach;
  let hx1 = c.x1, hy1 = c.y1;
  if (mv.low) hy1 -= f.r * 0.5;
  const tipX = hx1 + f.aimX * reach, tipY = hy1 + f.aimY * reach;
  const q = segSeg(hx1, hy1, tipX, tipY, oc.x1, oc.y1, oc.x2, oc.y2);
  const hitR = mv.hitR * f.size;
  if (q.dist > o.r + hitR) return;
  f.moveHit = true;
  if (f.move === 'grab') { beginHold(S, f, o); return; }
  if (f.move === 'pounce') { beginScrap(S, f, o); return; }
  if (S.mv && mv.multi) { f.snips++; f.nextSnip = f.st + mv.every; }
  applyHit(S, f, o, mv, q.cx2, q.cy2);
}

function applyHit(S, a, d, mv, hx, hy) {
  const P = S.P, C = P.combat, rng = S.rng;
  const name = a.move;
  if (S.mv && d.catching && clawCatch(S, a, d, name, hx, hy)) return;
  const facingToward = (a.x - d.x) * d.facing > 0;
  const blocked = d.guard > 0 && d.state === 'free' && facingToward && !(S.mv && mv.sweep); // the sweep goes under a guard
  const counter = d.state === 'windup' || d.state === 'dash';
  // The snapper's shockwave ignores the shell.
  let dmg = mv.dmg * (mv.ranged ? 1 : dmgMul(a, d, P)) * staFactor(a) * (1 + rng.range(-C.hitVariance, C.hitVariance));
  if (counter) dmg *= C.counterMul;
  const wasStunned = d.state === 'stunned';
  if (wasStunned) dmg *= C.stunnedMul;
  let imp = mv.impulse * (0.6 + 0.4 * a.power) * staFactor(a);
  let daze = mv.daze * (counter ? 1.4 : 1) * (mv.ranged ? 1 : Math.sqrt(dmgMul(a, d, P)));
  // Momentum: hits that chain quickly build into a combo.
  const juggle = d.state === 'tumble';
  if (!blocked) {
    a.combo = S.t - a.lastLandT <= C.comboWindow ? a.combo + 1 : 1;
    a.lastLandT = S.t;
    const cm = Math.min(C.comboMax, 1 + C.comboStep * (a.combo - 1));
    dmg *= cm;
    if (juggle) { dmg *= C.juggleDmg; imp *= C.juggleImpulse; }
    a.followUpT = S.t;
    S.lastActionT = S.t;
  }
  let dx = a.aimX, dy = a.aimY + mv.lift + C.hitLift;
  if (S.mv && name === 'spike') { dx = a.facing * 0.12; dy = -1; } // the Seabed Spike: straight down
  const dl = dhypot(dx, dy) || 1;
  dx /= dl; dy /= dl;
  if (blocked) {
    dmg *= C.blockDmg; imp *= C.blockImpulse; daze *= C.blockDaze;
    d.sta -= mv.dmg * C.blockSta * a.power;
    d.stats.blocked++;
  }
  const dv = imp * dpow(P.physics.massRef / d.mass, P.physics.knockExp) * (C.kbFresh + C.kbGrowth * softness(d));
  d.vx += dx * dv; d.vy += dy * dv;
  if (S.mv && !blocked) mvAirHit(S, a, d, name, juggle, hx, hy);
  // Off-centre blows turn the body (7 Dec): a smack on the head end throws the head
  // back, a smack on the tail end swings it round. The fighter rights itself after.
  if (C.torque && d.state !== 'down' && d.state !== 'ko') {
    const lever = ((hx - d.x) * dy - (hy - d.y) * dx) / (d.hl + d.r);
    d.pitch = wrapAngle(d.pitch + clamp(lever * dv * C.torque, -C.torqueMax, C.torqueMax) * d.facing);
  }
  a.vx -= dx * imp * C.recoil * P.physics.massRef / a.mass;
  a.vy -= dy * imp * C.recoil * P.physics.massRef / a.mass;
  a.stats.landed++;
  const big = !blocked && (dmg >= 8 || dv > C.tumbleDv);
  if (big) a.stats.bigHits++;
  emit(S, blocked ? 'block' : 'hit', { a: a.idx, b: d.idx, move: name, dmg, counter, big, dv, x: hx, y: hy, stunned: wasStunned, combo: blocked ? 0 : a.combo, juggle: !blocked && juggle });
  if (!blocked && a.combo >= 3) emit(S, 'combo', { a: a.idx, b: d.idx, n: a.combo, x: hx, y: hy });
  const late = S.mv && !blocked && mv.dirty === 'late' && (d.state === 'getup' || S.t - (d.freedT || -9) < S.P.mv1.lateWindow);
  if (S.mv && !blocked && mv.dirty && (mv.dirty !== 'late' || late)) { dirtyAct(S, a, d, mv.dirty, late); if (S.over) return; }
  hurt(S, d, dmg, a.idx);
  if (d.state === 'ko') return;
  d.daze += daze;

  if (blocked) {
    if (d.sta <= 0) { d.sta = 0; setState(d, 'stagger', 0.6); emit(S, 'guardbreak', { a: a.idx, b: d.idx }); }
    return;
  }
  if (S.mv && mv.dirty && dirtyHit(S, a, d, mv.dirty)) return;
  // Moves v1: the swarm's tiny jabs keep a stunned fighter up until the last one.
  const holdKd = S.mv && mv.multi && mv.finisher && a.snips < mv.multi;
  if (S.mv && mv.sweep && d.y - d.r < 45 && d.state !== 'held' && d.state !== 'hold') {
    // The Tail-Whip Sweep: a fighter on the sand is knocked off its legs into a tumble.
    setState(d, 'tumble'); d.tumbleMin = 0.5; d.vy = Math.max(d.vy, 380); d.spin = (rng.chance(0.5) ? 1 : -1) * 10;
    d.nextStun = d.daze >= C.stunBase * d.chin;
    emit(S, 'swept', { a: a.idx, b: d.idx, x: d.x, y: d.y, guarded: d.guard > 0 });
    return;
  }
  // Knockdown: a real hit on a stunned fighter.
  if (wasStunned && dmg >= C.knockdownHitDmg && !holdKd) {
    if (dv > C.tumbleDv) d.spin = (rng.chance(0.5) ? 1 : -1) * dv * 0.012 * C.tumbleSpin;
    knockdown(S, d, a.idx);
    return;
  }
  if (holdKd && wasStunned) { d.st = Math.min(d.st, d.sdur * 0.5); return; } // still swarming: it stays stunned
  // A big hit on a badly hurt fighter can put it down.
  if (dmg >= C.lowHpKdDmg && d.hp < d.hpMax * C.lowHpKd && rng.chance(C.lowHpKdChance)) {
    knockdown(S, d, a.idx);
    return;
  }
  // Lobster wind-ups shrug off small hits.
  if (d.state === 'windup' && d.sp.armor && dmg < d.sp.armor) {
    emit(S, 'armor', { a: d.idx, b: a.idx });
    return;
  }
  if (d.state === 'held' || d.state === 'hold') breakHold(S, d.state === 'hold' ? d : opp(S, d), 'hit');
  const stunNow = d.daze >= C.stunBase * d.chin;
  if (dv > C.tumbleDv) {
    setState(d, 'tumble');
    d.tumbleMin = 0.35;
    d.spin = ((dx * d.facing >= 0 ? -1 : 1) * dv * 0.014 + rng.range(-2, 2)) * C.tumbleSpin;
    d.nextStun = stunNow;
  } else if (stunNow) {
    enterStun(S, d);
  } else {
    setState(d, 'stagger', C.staggerBase + dv * C.staggerPerDv);
  }
}

function enterStun(S, f) {
  const C = S.P.combat;
  setState(f, 'stunned', C.stunDur * (1.3 - 0.3 * f.chin) * S.rng.range(0.85, 1.15));
  f.daze = C.stunBase * f.chin;
  emit(S, 'stunned', { a: f.idx, x: f.x, y: f.y });
}

export function hurt(S, f, dmg, by) {
  if (dmg <= 0 || f.state === 'ko') return;
  f.hp -= dmg;
  f.hpCeil -= dmg * S.P.bout.hpCeilLoss;
  f.lastHitT = S.t;
  if (by >= 0) { f.lastHitBy = by; S.fighters[by].stats.dmg += dmg; }
  if (f.hp <= 0) {
    f.hp = 0;
    if (f.hold) breakHold(S, f.state === 'hold' ? f : opp(S, f), 'ko');
    setState(f, 'ko');
    f.spin = 0;
    endMatch(S, 1 - f.idx, 'KO');
  }
}

function knockdown(S, f, by) {
  if (S.over || f.state === 'ko') return;
  if (S.scrap) endScrap(S, null);
  if (f.hold) breakHold(S, f.state === 'hold' ? f : opp(S, f), 'knockdown');
  f.kd++;
  if (by >= 0) S.fighters[by].stats.kds++;
  setState(f, 'down');
  f.guard = 0;
  const B = S.P.bout;
  emit(S, 'knockdown', { a: by, b: f.idx, n: f.kd, x: f.x, y: f.y });
  // TKO: it is over, and the body goes limp and floats up like a KO (7 Dec).
  if (f.kd >= B.tkoKnockdowns) { setState(f, 'ko'); f.spin = 0; endMatch(S, 1 - f.idx, 'TKO'); return; }
  const getUpAt = clamp(
    B.getupBase + (1 - f.hp / f.hpMax) * B.getupHp + (f.kd - 1) * B.getupPerKd
    - (f.heart - 1) * B.getupHeart + S.rng.gauss() * B.getupNoise, 1.5, 14);
  S.count = { who: f.idx, t: 0, shown: 0, getUpAt };
  const o = opp(S, f);
  if (o.state === 'hold' || o.state === 'held') breakHold(S, o.state === 'hold' ? o : f, 'knockdown');
}

function updateCount(S, dt) {
  const c = S.count, B = S.P.bout, f = S.fighters[c.who];
  c.t += dt;
  const n = Math.floor(c.t / B.countSecond);
  if (n > c.shown && n <= B.countTo) {
    c.shown = n;
    emit(S, 'count', { a: f.idx, n });
  }
  if (c.getUpAt < B.countTo && c.t / B.countSecond >= c.getUpAt) {
    S.count = null;
    setState(f, 'getup', 0.9);
    f.daze = 0;
    f.sta = Math.max(f.sta, f.staMax * 0.35);
    f.vy += 120;
    emit(S, 'getup', { a: f.idx, n: c.shown });
  } else if (c.shown >= B.countTo) {
    S.count = null;
    setState(f, 'ko');
    endMatch(S, 1 - f.idx, 'KO');
  }
}

// ---------------------------------------------------------------- the scrap

function canScrap(f) {
  return !['tailflip', 'down', 'ko', 'held', 'hold', 'scrap', 'getup'].includes(f.state);
}

export function beginScrap(S, a, d) {
  if (S.scrap || S.count || !canScrap(a) || !canScrap(d)) { emit(S, 'grabmiss', { a: a.idx, b: d.idx }); return; }
  const P = S.P, Q = P.scrap, rng = S.rng;
  const m = a.mass + d.mass;
  S.scrap = {
    a: a.idx, t: 0,
    dur: rng.range(Q.dur[0], Q.dur[1]) * (0.75 + 0.25 * (a.tend.aggression + d.tend.aggression)),
    cx: (a.x * a.mass + d.x * d.mass) / m, cy: (a.y * a.mass + d.y * d.mass) / m,
    vx: (a.vx * a.mass + d.vx * d.mass) / m * 0.6, vy: (a.vy * a.mass + d.vy * d.mass) / m * 0.6,
    theta: datan2(d.y - a.y, d.x - a.x), omega: (rng.chance(0.5) ? 1 : -1) * rng.range(Q.spin[0], Q.spin[1]),
    rad: (a.r + d.r) * 0.5, nextHit: 0.05, lurch: 0, hits: [0, 0],
  };
  for (const f of [a, d]) {
    if (f.hold) breakHold(S, f.state === 'hold' ? f : opp(S, f), 'release');
    setState(f, 'scrap');
    f.guard = 0;
    f.spin = (rng.chance(0.5) ? 1 : -1) * rng.range(6, 11);
  }
  S.lastActionT = S.t;
  emit(S, 'scrap', { a: a.idx, b: d.idx, x: S.scrap.cx, y: S.scrap.cy });
}

// Two fighters crashing together, both swinging: sometimes they just tangle up.
function maybeTangle(S) {
  const [A, B] = S.fighters;
  const busy = (f) => f.state === 'windup' || f.state === 'strike' || f.state === 'dash';
  if (!busy(A) || !busy(B) || !canScrap(A) || !canScrap(B)) return;
  if (gapBetween(A, B) > 8) return;
  const want = (A.tend.aggression + B.tend.aggression) / 2;
  if (S.rng.chance(S.P.scrap.tangle * (0.5 + want))) beginScrap(S, A, B);
}

function scrapUpdate(S, dt) {
  const Sc = S.scrap, P = S.P, Q = P.scrap, rng = S.rng;
  const A = S.fighters[Sc.a], B = S.fighters[1 - Sc.a];
  if (A.state !== 'scrap' || B.state !== 'scrap') { endScrap(S, null); return; }
  Sc.t += dt;
  // The ball lurches about, sinks a little and slows.
  Sc.lurch -= dt;
  if (Sc.lurch <= 0) {
    const ang = rng.range(0, TAU);
    Sc.vx += dcos(ang) * Q.wander; Sc.vy += dsin(ang) * Q.wander * 0.7;
    Sc.lurch = rng.range(0.15, 0.35);
    if (rng.chance(0.2)) Sc.omega = -Sc.omega;
  }
  const k = dexp(-2.2 * dt);
  Sc.vx *= k; Sc.vy = Sc.vy * k - 60 * dt;
  Sc.cx += Sc.vx * dt; Sc.cy += Sc.vy * dt;
  const floor = Sc.rad + Math.max(A.r, B.r) + 4, roof = P.arena.h - floor;
  if (Sc.cy < floor) { Sc.cy = floor; Sc.vy = Math.abs(Sc.vy) * 0.5; }
  if (Sc.cy > roof) { Sc.cy = roof; Sc.vy = -Math.abs(Sc.vy) * 0.5; }
  const wall = Sc.rad + Math.max(A.hl, B.hl);
  if (Sc.cx < wall) { Sc.cx = wall; Sc.vx = Math.abs(Sc.vx); }
  if (Sc.cx > P.arena.w - wall) { Sc.cx = P.arena.w - wall; Sc.vx = -Math.abs(Sc.vx); }
  Sc.theta += Sc.omega * dt;
  const cx = dcos(Sc.theta), cy = dsin(Sc.theta);
  for (const [f, s] of [[A, -1], [B, 1]]) {
    f.x = Sc.cx + s * cx * Sc.rad; f.y = Sc.cy + s * cy * Sc.rad;
    f.vx = Sc.vx - s * cy * Sc.omega * Sc.rad; f.vy = Sc.vy + s * cx * Sc.omega * Sc.rad;
    f.sta = Math.max(0, f.sta - Q.staDrain * dt);
    f.grounded = false;
  }
  // Blows land all over the place.
  Sc.nextHit -= dt;
  if (Sc.nextHit <= 0) {
    Sc.nextHit = rng.range(Q.hitEvery[0], Q.hitEvery[1]);
    const w = (f) => f.power * (0.5 + f.tend.aggression) * staFactor(f) * (0.6 + 0.4 * f.agility);
    const hitter = rng.chance(w(A) / (w(A) + w(B))) ? A : B, vic = opp(S, hitter);
    const dmg = Q.dmg * dmgMul(hitter, vic, P) * rng.range(0.6, 1.5);
    Sc.hits[hitter.idx]++;
    hitter.stats.landed++;
    emit(S, 'hit', { a: hitter.idx, b: vic.idx, move: 'scrap', dmg, counter: false, big: dmg > 4, dv: 0, x: (A.x + B.x) / 2 + rng.range(-20, 20), y: (A.y + B.y) / 2 + rng.range(-20, 20), stunned: false, combo: 0, juggle: false, scrap: true });
    hurt(S, vic, dmg, hitter.idx);
    if (S.over || vic.state === 'ko') { endScrap(S, null); return; }
  }
  if (Sc.t >= Sc.dur) endScrap(S, true);
}

function endScrap(S, fling) {
  const Sc = S.scrap; S.scrap = null;
  if (!Sc) return;
  const P = S.P, A = S.fighters[0], B = S.fighters[1];
  if (!fling) {
    for (const f of [A, B]) if (f.state === 'scrap') { setState(f, 'tumble'); f.tumbleMin = 0.3; }
    return;
  }
  // The one who landed more comes out on top and flings the other out of the ball.
  let win = Sc.hits[0] === Sc.hits[1] ? (A.hp / A.hpMax >= B.hp / B.hpMax ? A : B) : Sc.hits[0] > Sc.hits[1] ? A : B;
  const lose = opp(S, win);
  let dx = lose.x - win.x, dy = lose.y - win.y + 25;
  const dl = dhypot(dx, dy) || 1; dx /= dl; dy /= dl;
  const C = P.combat;
  const v = P.scrap.fling * (0.6 + 0.4 * win.power) * dpow(P.physics.massRef / lose.mass, P.physics.knockExp) * (C.kbFresh + C.kbGrowth * softness(lose));
  let vx = dx * v, vy = Math.abs(dy) * v * 0.6 + v * 0.35;
  const capH = throwCapH(lose, P);
  if (Math.abs(vx) > capH) { vy += (Math.abs(vx) - capH) * 0.9; vx = Math.sign(vx) * capH; }
  setState(lose, 'tumble'); lose.tumbleMin = 0.4;
  lose.vx = Sc.vx + vx; lose.vy = Sc.vy + vy;
  lose.spin = (vx >= 0 ? -1 : 1) * (8 + v * 0.008);
  lose.lastHitBy = win.idx; lose.lastHitT = S.t;
  setState(win, 'recover', 0.25);
  win.vx = Sc.vx - vx * 0.15; win.vy = Sc.vy;
  win.followUpT = S.t;
  S.lastActionT = S.t;
  emit(S, 'scrapend', { a: win.idx, b: lose.idx, speed: Math.hypot(vx, vy), x: lose.x, y: lose.y, hits: Sc.hits.slice() });
}

// ---------------------------------------------------------------- grappling

function canBeGrabbed(d) {
  return d.state !== 'tailflip' && d.state !== 'down' && d.state !== 'ko' && d.state !== 'held' && d.state !== 'hold';
}

function beginHold(S, a, d) {
  if (!canBeGrabbed(d)) { emit(S, 'grabmiss', { a: a.idx, b: d.idx }); return; }
  const c = capsule(a);
  const theta = datan2(c.ay, c.ax);
  setState(a, 'hold');
  a.hold = { other: d.idx, phase: 'grip', pt: 0, pdur: S.P.grapple.grip, theta, total: 0, dist: a.hl + a.reach * 0.55 + d.hl * 0.8, omega: 0 };
  setState(d, 'held');
  d.hold = { other: a.idx, escape: 0, flipT: 0, spinning: false };
  d.guard = 0;
  S.lastActionT = S.t;
  emit(S, 'grab', { a: a.idx, b: d.idx, x: d.x, y: d.y });
}

export function breakHold(S, holder, why) {
  const H = holder.hold;
  if (!H) return;
  const d = S.fighters[H.other];
  holder.hold = null;
  d.hold = null;
  if (S.mv) holder.freedT = d.freedT = S.t;
  if (holder.state === 'hold') setState(holder, why === 'escape' ? 'stagger' : 'recover', 0.3);
  if (d.state === 'held') setState(d, 'free');
  // Push apart.
  const dx = d.x - holder.x, dy = d.y - holder.y, dl = dhypot(dx, dy) || 1;
  if (why === 'escape' || why === 'release') {
    d.vx += (dx / dl) * 260 * Math.sqrt(S.P.physics.massRef / d.mass);
    d.vy += (dy / dl) * 260 * Math.sqrt(S.P.physics.massRef / d.mass);
    holder.vx -= (dx / dl) * 140; holder.vy -= (dy / dl) * 140;
  }
  if (why === 'escape') { d.stats.escapes++; emit(S, 'escape', { a: d.idx, b: holder.idx, x: d.x, y: d.y }); }
}

// The most horizontal speed a throw can give this body: a fresh fighter is hard
// to throw OUT, so a big throw on it goes up and over instead (wild, not final).
export function throwCapH(d, P = PARAMS) {
  const G = P.grapple;
  return G.throwCapFresh + (G.throwMax - G.throwCapFresh) * Math.min(1, softness(d) * G.throwCapSoft) ** 2;
}

export function throwSpeed(a, d, P = PARAMS) {
  const G = P.grapple;
  const resist = G.freshThrow + (1 - G.freshThrow) * Math.min(1, softness(d) * 1.6);
  return Math.min(G.throwMax, G.throwSpeed * a.power * Math.sqrt(a.grip) * 2 * a.mass / (a.mass + d.mass) * staFactor(a) * resist);
}

export function slamLift(a, d, P = PARAMS) {
  const up = a.thrust * P.grapple.slamThrust * a.sp.vertThrust * staFactor(a) * a.mass / (a.mass + d.mass);
  const sink = (a.sp.sink * a.mass + d.sp.sink * d.mass) / (a.mass + d.mass);
  return up - sink;
}

function holdUpdate(S, a, d, dt) {
  const P = S.P, G = P.grapple, H = a.hold;
  if (!H) { setState(a, 'free'); return; }
  H.pt += dt; H.total += dt;
  a.sta -= P.stamina.holdCost * dt / a.endurance;
  switch (H.phase) {
    case 'grip':
      if (H.heldOn === 1) { hurt(S, d, P.grapple.squeezeDps * 0.6 * dt, a.idx); d.sta -= P.grapple.squeezeStaDrain * 0.5 * dt; if (!a.hold) return; } // (Alpha 0.8.5.2: a hold-on squeeze that knocks it out has ended the hold)
      if (H.pt >= H.pdur && S.mv && !H.heldOn && S.rng.chance(clamp(P.mv1.holdOn * 0.5 * a.dirt * a.dirt * S.mv.dirt, 0, 0.8))) {
        // Moves v1, Holding On: the ref calls the break, and a dirty fighter hangs on and squeezes anyway.
        H.heldOn = 1; H.pdur += P.mv1.holdOnTime;
        emit(S, 'refbreak', { a: a.idx, b: d.idx, x: a.x, y: a.y });
        dirtyAct(S, a, d, 'holdon', S.rng.chance(P.mv1.blatant.holdon));
        break;
      }
      if (H.pt >= H.pdur) {
        if (H.heldOn === 1) H.heldOn = 2;
        const choice = holdChoice(S, a, d);
        startHoldPhase(S, a, d, choice);
      }
      break;
    case 'squeeze': {
      const dmg = G.squeezeDps * dmgMul(a, d, P) * staFactor(a) * dt;
      hurt(S, d, dmg, a.idx);
      d.sta -= G.squeezeStaDrain * dt;
      if (H.pt >= H.pdur && a.state === 'hold') startHoldPhase(S, a, d, holdFollow(S, a, d));
      break;
    }
    case 'spin': {
      const u = clamp(H.pt / H.pdur, 0, 1);
      const ease = u * u * (3 - 2 * u);
      const prev = H.theta;
      H.theta = H.theta0 + H.sweep * ease;
      H.omega = (H.theta - prev) / dt;
      if (u >= 1) {
        if (H.chain && H.chain < S.mv.chain) chainLink(S, a, d);
        else releaseThrow(S, a, d);
      }
      break;
    }
    case 'pbrise':
    case 'pbhang': {
      // The Powerbomb: up with the body overhead, a beat hanging there, then the drive into the sand.
      const G2 = S.P.mv1;
      a.cx = 0; a.cy = 1; a.ci = H.phase === 'pbrise' ? 1 : 0.55; a.thrustMul = G.slamThrust;
      const dth = wrapAngle(Math.PI / 2 - H.theta), stp = 6 * dt, prev = H.theta;
      H.theta += clamp(dth, -stp, stp);
      H.omega = (H.theta - prev) / dt;
      if (H.phase === 'pbrise' && (H.pt >= H.pdur || a.y > P.arena.h - 170)) { H.phase = 'pbhang'; H.pt = 0; H.pdur = G2.powerbombHang; a.vy *= 0.3; emit(S, 'pbhang', { a: a.idx, b: d.idx }); }
      else if (H.phase === 'pbhang') { a.vy *= 0.85; if (H.pt >= H.pdur) { H.phase = 'dive'; H.pt = 0; H.pdur = G.slamDive; emit(S, 'slamdive', { a: a.idx, b: d.idx, bomb: true }); } }
      break;
    }
    case 'rise':
      a.cx = 0; a.cy = 1; a.ci = 1; a.thrustMul = G.slamThrust;
      if (H.pt >= H.pdur || a.y > P.arena.h - 150) { H.phase = 'dive'; H.pt = 0; H.pdur = G.slamDive; emit(S, 'slamdive', { a: a.idx, b: d.idx }); }
      break;
    case 'dive': {
      a.cx = 0; a.cy = -1; a.ci = 1; a.thrustMul = G.slamThrust * 1.3;
      // Swing the held fighter underneath.
      const target = -Math.PI / 2;
      const dth = wrapAngle(target - H.theta);
      const step = 7 * dt;
      const prev = H.theta;
      H.theta += clamp(dth, -step, step);
      H.omega = (H.theta - prev) / dt;
      if (H.pt >= H.pdur) {
        // Never reached the sand: let go downward.
        d.slamFlag = 1.2;
        const vy = Math.min(a.vy, 0) * 1.3 - 200;
        a.hold = null; d.hold = null;
        setState(a, 'recover', 0.45);
        setState(d, 'tumble'); d.tumbleMin = 0.4; d.spin = 4;
        d.vy = vy; d.lastHitBy = a.idx; d.lastHitT = S.t;
        emit(S, 'throw', { a: a.idx, b: d.idx, speed: -vy, slam: true });
      }
      break;
    }
  }
  if (a.state === 'hold' && a.hold) {
    if (H.total > G.maxHold + (H.heldOn ? P.mv1.holdOnTime : 0) && H.phase !== 'spin' && H.phase !== 'dive' && H.phase !== 'pbrise' && H.phase !== 'pbhang') {
      // Moves v1, Holding On: the ref calls the break and a dirty fighter keeps hold anyway.
      if (S.mv && !H.heldOn && S.rng.chance(clamp(P.mv1.holdOn * a.dirt * S.mv.dirt, 0, 0.9))) {
        H.heldOn = true;
        emit(S, 'refbreak', { a: a.idx, b: d.idx, x: a.x, y: a.y });
        dirtyAct(S, a, d, 'holdon', S.rng.chance(P.mv1.blatant.holdon));
        if (!a.hold) return;
      } else { breakHold(S, a, 'release'); emit(S, 'release', { a: a.idx, b: d.idx }); return; }
    }
    const ax = dcos(H.theta), ay = dsin(H.theta);
    a.pitch = wrapAngle(a.facing === 1 ? datan2(ay, ax) : Math.PI - datan2(ay, ax));
  }
}

function startHoldPhase(S, a, d, choice) {
  const P = S.P, G = P.grapple, H = a.hold;
  H.pt = 0;
  if (choice === 'squeeze') {
    H.phase = 'squeeze'; H.pdur = S.rng.range(G.squeezeDur[0], G.squeezeDur[1]);
    emit(S, 'squeeze', { a: a.idx, b: d.idx });
  } else if (choice === 'throw' || choice === 'suplex' || choice === 'launch' || (S.mv && MV_SPIN.has(choice))) {
    if (choice === 'chain') { choice = 'suplex'; H.chain = 1; }
    const K = G.kinds[choice] || P.mv1.kinds[choice];
    H.phase = 'spin'; H.kind = choice; H.sling = 1;
    const W = P.arena.w;
    let tx, ty, minSweep = Math.PI, turns = 0;
    if (S.mv && MV_SPIN.has(choice)) {
      // Moves v1: where each new throw goes. Toward the nearer line (or glass), except the breach, straight up.
      const toL = S.ring ? d.x - S.ring.left : d.x, toR = S.ring ? S.ring.right - d.x : W - d.x;
      const dir = toL < toR ? -1 : 1, rr = S.rng, M = S.mv;
      if (choice === 'hammer') { turns = rr.int(M.spins[0], M.spins[1]); tx = dir * 0.72; ty = 0.7; }
      else if (choice === 'susan') { turns = rr.int(M.susan[0], M.susan[1]); tx = dir; ty = 0.22; }
      else if (choice === 'bowl') { turns = 0; tx = dir; ty = -0.32; }
      else { tx = a.facing * 0.08; ty = 1; } // breach
    } else if (choice === 'suplex') {
      // Over the top and down into the sand behind.
      tx = -a.facing * 0.35; ty = -0.94; minSweep = 0;
    } else if (choice === 'launch') {
      // A full swing that lets go straight up.
      tx = a.facing * 0.2; ty = 1;
    } else {
      turns = K.turns ? S.rng.int(K.turns[0], K.turns[1]) : 0;
      if (S.ring) {
        // Throw for the line when the throw can carry there; else into the sand.
        const toL = d.x - S.ring.left, toR = S.ring.right - d.x;
        const dir = toL < toR ? -1 : 1;
        const near = Math.min(toL, toR);
        const carry = Math.min(throwCapH(d, P), throwSpeed(a, d, P) * K.speed) * P.ring.sling * P.ring.throwTravel;
        if (near < Math.max(P.ring.throwOutRange, carry)) { tx = dir; ty = 0.12; H.sling = P.ring.sling; }
        // Otherwise: high and wild (show-offs love it), or straight into the sand.
        else if (S.rng.chance(0.35 + 0.4 * a.tend.showboat)) { tx = -dir * 0.6; ty = 0.8; }
        else { tx = dir * 0.45; ty = -1; }
      } else {
        const wallDir = d.x < W / 2 ? -1 : 1;
        if (a.y > 230) { tx = wallDir * 0.55; ty = -1; }
        else { tx = wallDir; ty = 0.18; }
      }
    }
    const tl = dhypot(tx, ty);
    tx /= tl; ty /= tl;
    H.dirX = tx; H.dirY = ty;
    // Release when the tangent of the swing points along the throw.
    const ccw = a.facing === 1 ? 1 : -1;
    const thetaEnd = datan2(ty, tx) - ccw * Math.PI / 2;
    let sweep = wrapAngle(thetaEnd - H.theta);
    if (ccw === 1) { while (sweep <= 0) sweep += TAU; while (sweep < minSweep) sweep += TAU; sweep += turns * TAU; }
    else { while (sweep >= 0) sweep -= TAU; while (sweep > -minSweep) sweep -= TAU; sweep -= turns * TAU; }
    H.theta0 = H.theta; H.sweep = sweep;
    H.pdur = G.spinDur * dpow(Math.max(0.6, Math.abs(sweep) / Math.PI), 0.75);
    H.turns = turns;
    d.hold.spinning = true;
    d.spin = sweep / H.pdur;
    emit(S, 'throwspin', { a: a.idx, b: d.idx, kind: choice, turns, ...(H.chain ? { chain: H.chain } : {}) });
  } else if (choice === 'slam') {
    H.phase = 'rise'; H.pdur = G.slamRise;
    emit(S, 'slamrise', { a: a.idx, b: d.idx });
  } else if (S.mv && choice === 'powerbomb') {
    H.phase = 'pbrise'; H.pdur = G.slamRise * 1.2; H.bomb = true;
    emit(S, 'powerbomb', { a: a.idx, b: d.idx });
  } else {
    breakHold(S, a, 'release');
    emit(S, 'release', { a: a.idx, b: d.idx });
  }
}

function releaseThrow(S, a, d) {
  if (S.mv) { releaseThrowV1(S, a, d); return; }
  const H = a.hold, G = S.P.grapple, K = G.kinds[H.kind || 'throw'];
  const v = Math.min(G.throwMax, throwSpeed(a, d, S.P) * K.speed * (H.sling || 1));
  a.hold = null; d.hold = null;
  setState(a, 'recover', 0.4);
  setState(d, 'tumble');
  d.tumbleMin = 0.5;
  let tvx = H.dirX * v, tvy = H.dirY * v;
  // Over the horizontal cap: the excess goes upward (a fresh body sails, it is not
  // thrown out); into the sand, it drives the body down harder instead.
  const capH = throwCapH(d, S.P) * (H.sling || 1);
  if (Math.abs(tvx) > capH) {
    const ex = Math.abs(tvx) - capH;
    tvx = Math.sign(tvx) * capH;
    tvy += H.dirY < -0.5 ? -ex * 0.5 : ex * 0.9;
  }
  d.vx = a.vx + tvx; d.vy = a.vy + tvy;
  d.spin = (H.sweep > 0 ? 1 : -1) * (6 + v * 0.006);
  d.slamFlag = 1.6;
  d.thrownMul = S.P.impact.thrownMul * K.impact;
  d.lastHitBy = a.idx; d.lastHitT = S.t;
  // Equal and opposite, a little.
  a.vx -= H.dirX * v * 0.2 * d.mass / a.mass; a.vy -= H.dirY * v * 0.2 * d.mass / a.mass;
  a.stats.throws++;
  a.followUpT = S.t;
  S.lastActionT = S.t;
  emit(S, 'throw', { a: a.idx, b: d.idx, speed: v, x: d.x, y: d.y, kind: H.kind || 'throw', turns: H.turns || 0, forLine: (H.sling || 1) > 1 });
}

// ---------------------------------------------------------------- moves v1: throws and launches
// Everything from here to the next rule runs only with S.mv (a bout created with opts.moves).

const MV_SPIN = new Set(['hammer', 'susan', 'bowl', 'breach', 'chain']);

// The same release as the tag's releaseThrow, plus what the new throws do on the way out.
function releaseThrowV1(S, a, d) {
  const H = a.hold, G = S.P.grapple, M = S.P.mv1;
  const kind = H.kind || 'throw';
  const K = H.chain > 1 ? M.kinds.chainplex : G.kinds[kind] || M.kinds[kind];
  const big = kind === 'hammer' || kind === 'breach' ? S.mv.big : 1;
  const v = Math.min(G.throwMax, throwSpeed(a, d, S.P) * K.speed * (H.sling || 1) * big);
  a.hold = null; d.hold = null;
  setState(a, 'recover', kind === 'susan' ? 0.8 : 0.4);
  setState(d, 'tumble');
  d.tumbleMin = 0.5;
  let tvx = H.dirX * v, tvy = H.dirY * v;
  const capH = throwCapH(d, S.P) * (H.sling || 1);
  if (Math.abs(tvx) > capH) {
    const ex = Math.abs(tvx) - capH;
    tvx = Math.sign(tvx) * capH;
    tvy += H.dirY < -0.5 ? -ex * 0.5 : ex * 0.9;
  }
  d.vx = a.vx + tvx; d.vy = a.vy + tvy;
  d.spin = (H.sweep > 0 ? 1 : -1) * (6 + v * 0.006);
  d.slamFlag = 1.6;
  d.thrownMul = S.P.impact.thrownMul * K.impact;
  d.lastHitBy = a.idx; d.lastHitT = S.t;
  a.vx -= H.dirX * v * 0.2 * d.mass / a.mass; a.vy -= H.dirY * v * 0.2 * d.mass / a.mass;
  a.stats.throws++;
  a.followUpT = S.t;
  S.lastActionT = S.t;
  if (kind === 'bowl') { d.bowl = M.bowlBounces; d.spin = (tvx >= 0 ? -1 : 1) * 16; d.tumbleMin = 1.0; }
  if (kind === 'breach') { d.breach = 'launch'; d.tumbleMin = 0.9; }
  if (kind === 'launch') {
    // A launched body hangs up there long enough to be juggled, and the launcher goes after it (the Air Juggle).
    d.tumbleMin = 0.9;
    a.plan = { kind: 'pursue', t: 0, dur: 2.2, commit: true, move: null };
    a.decideIn = 2.2;
  }
  const upset = a.species === 'shrimp' && d.species === 'lobster';
  d.flight = { by: a.idx, kind: H.chain > 1 ? 'chain' : kind, x0: d.x, y0: d.y, peak: d.y, turns: H.turns || 0, t0: S.t };
  if (H.turns) a.mvStats.spins = Math.max(a.mvStats.spins, H.turns);
  if (H.chain) a.mvStats.chain = Math.max(a.mvStats.chain, H.chain);
  emit(S, 'throw', { a: a.idx, b: d.idx, speed: v, x: d.x, y: d.y, kind, turns: H.turns || 0, forLine: (H.sling || 1) > 1, chain: H.chain || 0, upset });
  if (kind === 'susan') {
    // Both come out dizzy; the thrower sometimes falls over.
    const C = S.P.combat;
    d.nextStun = true;
    a.daze += C.stunBase * a.chin * M.susanDizzy;
    if (S.rng.chance(M.susanFall)) {
      setState(a, 'tumble'); a.tumbleMin = 0.7; a.nextStun = a.daze >= C.stunBase * a.chin;
      a.spin = (H.sweep > 0 ? 1 : -1) * 9; a.vy -= 120;
      emit(S, 'susanfall', { a: a.idx, x: a.x, y: a.y });
    }
  }
}

// One link of a suplex chain: over the top and into the sand, then the victim's chance to break out
// before the next. Never unstoppable (the author): the chance grows each time and as the chainer tires.
function chainLink(S, a, d) {
  const M = S.P.mv1, H = a.hold, G = S.P.grapple;
  const dmg = G.slamBase * 0.75 * (M.chainDmg / 7) * dmgMul(a, d, S.P) * staFactor(a);
  a.sta = Math.max(0, a.sta - M.chainSta);
  a.mvStats.chain = Math.max(a.mvStats.chain, H.chain);
  S.lastActionT = S.t;
  emit(S, 'suplexlink', { a: a.idx, b: d.idx, n: H.chain, dmg, x: d.x, y: Math.max(0, d.y - d.r) });
  hurt(S, d, dmg, a.idx);
  if (d.state === 'ko' || S.over) return;
  d.daze += dmg * 1.4;
  const p = M.chainBreak[Math.min(H.chain - 1, M.chainBreak.length - 1)] + 0.35 * (1 - staFactor(a)) + 0.05 * (d.heart - 1) / 0.1;
  if (S.rng.chance(clamp(p, 0.15, 0.9))) {
    const flip = d.sp.tailflip > 0.8 && d.sta > 18 && S.rng.chance(0.5);
    emit(S, 'chainbreak', { a: d.idx, b: a.idx, n: H.chain, flip, x: d.x, y: d.y });
    breakHold(S, a, 'escape');
    if (flip) { d.sta -= 10; tailflip(S, d, true, flipWouldCross(S, d)); }
    return;
  }
  // Again: a full turn over the top.
  H.chain++;
  H.theta0 = H.theta;
  H.sweep = (H.sweep > 0 ? 1 : -1) * TAU;
  H.pt = 0;
  H.pdur = G.spinDur * dpow(2, 0.75) * 0.85;
  emit(S, 'throwspin', { a: a.idx, b: d.idx, kind: 'suplex', turns: 0, chain: H.chain });
}

// The air (batch 2). A hit on a flying body keeps it up (the Air Juggle); the Seabed Spike drives it into the sand.
function mvAirHit(S, a, d, name, juggle, hx, hy) {
  const M = S.P.mv1;
  if (name === 'spike') {
    d.slamFlag = 1.4; d.thrownMul = S.P.impact.thrownMul * M.spikeImpact; d.spiked = true;
    d.lastHitBy = a.idx; d.lastHitT = S.t;
    emit(S, 'spike', { a: a.idx, b: d.idx, x: hx, y: hy });
    return;
  }
  if (!juggle) return;
  d.vy += S.mv.juggleLift * dpow(S.P.physics.massRef / d.mass, 0.35);
  d.vx *= 0.55; // kept up, close to the juggler, not knocked away
  if (d.state === 'tumble') d.tumbleMin = Math.max(d.tumbleMin, d.st + 0.6); // and too busy flying to right itself
  d.juggleN = (d.juggleN || 1) + 1;
  a.mvStats.juggle = Math.max(a.mvStats.juggle, d.juggleN);
  if (d.juggleN >= M.juggleFrom) emit(S, 'airjuggle', { a: a.idx, b: d.idx, n: d.juggleN, x: hx, y: hy });
}

// ---------------------------------------------------------------- moves v1: round 1 (batch 3)

// The Feint: the fake wind-up ends, and the real strike comes at once, quick. A fighter who bit on it has dropped
// its guard (or is winding up a counter into it).
function feintRelease(S, f, o) {
  const P = S.P;
  const real = f.sp.moves.haymaker && (!f.sp.moves.jab || S.rng.chance(0.55)) ? 'haymaker' : 'jab';
  const baited = !!o.feintBait;
  if (baited && o.guard > 0) o.guard = 0;
  o.feintBait = false;
  emit(S, 'feint', { a: f.idx, b: o.idx, baited, x: f.x, y: f.y });
  f.move = real; f.moveHit = false; f.moveSerial = ++S.moveSerial;
  f.sta -= P.moves[real].sta * 0.5;
  setState(f, 'windup', P.moves[real].windup * windupScale(f) * 0.35);
  aimAt(f, o);
  emit(S, 'windup', { a: f.idx, b: o.idx, move: real, x: f.x, y: f.y, fromFeint: true });
}

// Called by the AI: a claw-catch is a guess at when the big one lands. Right, and the attacker is left wide open;
// wrong, and the catcher eats it.
export function startCatch(S, f, o) {
  const M = S.P.mv1, sk = M.catchSkill[f.species] || 0.6;
  const arrive = S.t + Math.max(0, o.sdur - o.st) + (o.move === 'charge' ? 0.18 : 0.04);
  const guess = arrive + S.rng.gauss() * M.catchGuess / sk;
  const half = M.catchWidth * sk / 2;
  f.catching = { from: guess - half, to: guess + half, until: Math.max(arrive, guess) + 0.5, move: o.move };
  f.plan = { kind: 'guard', t: 0, dur: f.catching.until - S.t, catch: true };
  f.decideIn = f.catching.until - S.t;
  emit(S, 'catchset', { a: f.idx, b: o.idx, move: o.move });
}

function clawCatch(S, a, d, name, hx, hy) {
  const K = d.catching;
  if (!K || S.t > K.until || (name !== 'haymaker' && name !== 'uppercut' && name !== 'charge')) return false;
  d.catching = null;
  if (S.t >= K.from && S.t <= K.to) {
    setState(a, 'stagger', S.P.mv1.catchStagger);
    a.vx *= 0.2; a.vy *= 0.2;
    a.daze += S.P.combat.stunBase * a.chin * 0.35;
    d.followUpT = S.t; S.lastActionT = S.t;
    emit(S, 'clawcatch', { a: d.idx, b: a.idx, move: name, x: hx, y: hy });
    return true;
  }
  emit(S, 'catchmiss', { a: d.idx, b: a.idx, move: name, early: S.t < K.from, x: hx, y: hy });
  return false; // eats it
}

// A leap after a flying body (the Air Juggle, the Seabed Spike): a burst at where it will be, overshooting
// upward by `above` so a spiker comes down on top.
export function airLeap(S, f, o, above = 0) {
  const M = S.P.mv1, lead = 0.3;
  const tx = o.x + o.vx * lead - f.x, ty = o.y + Math.max(-200, o.vy) * lead + above - f.y, dl = dhypot(tx, ty) || 1;
  const v = M.leap * S.mv.big * (0.75 + 0.25 * f.agility);
  f.vx = tx / dl * v; f.vy = ty / dl * v;
  f.leapT = S.t + M.leapTime;
  f.sta = Math.max(0, f.sta - 7);
  if ((tx >= 0 ? 1 : -1) !== f.facing) { f.facing = -f.facing; }
  emit(S, 'leap', { a: f.idx, b: o.idx, x: f.x, y: f.y });
}

function airCatch(S, a, d, x, y) {
  a.leapT = 0;
  const name = a.sp.moves.uppercut ? 'uppercut' : 'jab';
  a.move = name; a.moveHit = true; a.moveSerial = ++S.moveSerial;
  const dx = d.x - a.x; a.aimX = (dx >= 0 ? 1 : -1) * 0.35; a.aimY = 0.94;
  if ((dx >= 0 ? 1 : -1) !== a.facing) a.facing = -a.facing;
  a.stats.attempts++;
  setState(a, 'recover', 0.12);
  applyHit(S, a, d, S.P.moves[name], x, y);
  if (d.state === 'tumble' && a.sta > 12) { a.plan = { kind: 'pursue', t: 0, dur: 1.4, commit: true, move: null }; a.decideIn = 1.4; } // and again
}

// The Cannonball (shrimp): called by the AI when the shrimp reaches the surface going up. Out it goes, aimed to come
// down over the opponent; back in the water it dives at it (a charge, with the ram's rules).
export function cannonLaunch(S, f, o) {
  const M = S.P.mv1, g = M.airG;
  const vy = Math.max(f.vy, M.cannonUp * S.mv.big);
  const air = 2 * vy / g;
  setState(f, 'cannon');
  f.breach = 'cannon'; f.vy = vy;
  f.vx = clamp((o.x - f.x) / air, -500, 500);
  f.lastCannonT = S.t;
  S.lastActionT = S.t;
  emit(S, 'cannon', { a: f.idx, b: o.idx, x: f.x, y: f.y });
}

function cannonDive(S, f) {
  const o = opp(S, f), M = S.P.mv1;
  const tx = o.x - f.x, ty = o.y - f.y, dl = dhypot(tx, ty) || 1;
  f.breach = 0;
  if (o.state === 'down' || o.state === 'ko' || S.over || S.count) { setState(f, 'recover', 0.4); return; }
  f.facing = tx >= 0 ? 1 : -1;
  setState(f, 'dash', M.cannonDash);
  f.move = 'charge'; f.moveHit = false; f.moveSerial = ++S.moveSerial;
  f.aimX = tx / dl; f.aimY = ty / dl; f.thrustMul = M.cannonThrust; f.cannon = true;
  emit(S, 'dash', { a: f.idx, x: f.x, y: f.y });
}

// Every tick with S.mv: the breach (out of the water and back), the bowled shrimp, and the measure of every
// flight for the Books (how far, how high, how many turns), handed out once the body lands or flies no more.
// ---------------------------------------------------------------- moves v1: dirty moves and the ref

// A dirty move landed (or a hold kept past the break). The crowd always sees it; the ref, some of the time.
// Offences go warning, deduction, disqualification; a blatant first one goes straight to a deduction.
function dirtyAct(S, a, d, kind, blatant) {
  const R = S.ref, P1 = S.P.mv1;
  if (kind === 'late') blatant = S.rng.chance(P1.blatant.late + (blatant && S.fighters[d.idx].state === 'getup' ? 0.3 : 0));
  else if (kind !== 'holdon') blatant = S.rng.chance(P1.blatant[kind] || 0.2);
  a.mvStats.dirty++;
  const far = Math.min(1, dhypot(R.x - (a.x + d.x) * 0.5, R.y - (a.y + d.y) * 0.5) / S.P.arena.w);
  const seen = S.rng.chance((blatant ? P1.refSeeBlatant : P1.refSee) * (1 - 0.4 * far));
  emit(S, 'dirty', { a: a.idx, b: d.idx, kind, blatant, seen, x: d.x, y: d.y });
  if (!seen) return;
  const i = a.idx;
  R.offences[i] += blatant && R.offences[i] === 0 ? 2 : 1;
  R.lastCall = S.t; R.callOn = i;
  const n = R.offences[i];
  if (n === 1) { R.warned[i]++; emit(S, 'refwarn', { a: i, b: d.idx, kind, n: R.offences[i], x: a.x, y: a.y }); }
  else if (n === 2) { R.deducted[i]++; emit(S, 'refdeduct', { a: i, b: d.idx, kind, blatant, n, x: a.x, y: a.y }); }
  else { emit(S, 'refdq', { a: i, b: d.idx, kind, n, x: a.x, y: a.y }); endMatch(S, d.idx, 'DQ'); }
}

// What each dirty move does to the fighter it lands on. True when it has dealt with the hit.
function dirtyHit(S, a, d, kind) {
  const P1 = S.P.mv1;
  if (d.state === 'held' || d.state === 'hold' || d.state === 'stunned') return false;
  switch (kind) {
    case 'poke': // the Eyestalk Poke: dazed and half blind for a moment
      d.blindT = S.t + P1.blindTime;
      setState(d, 'stagger', 0.45);
      return true;
    case 'yank': { // the Antenna Yank: off balance, and pulled toward the nearer line
      const mid = S.ring ? (S.ring.left + S.ring.right) * 0.5 : S.P.arena.w * 0.5;
      d.vx += (d.x < mid ? -1 : 1) * P1.yankPull * Math.sqrt(S.P.physics.massRef / d.mass);
      setState(d, 'stagger', 0.55);
      return true;
    }
    case 'leg': // Pulling a Leg: a trip, down into a tumble
      setState(d, 'tumble'); d.tumbleMin = 0.45; d.vy = Math.max(d.vy, 200); d.spin = (S.rng.chance(0.5) ? 1 : -1) * 8;
      d.nextStun = d.daze >= S.P.combat.stunBase * d.chin;
      emit(S, 'tripped', { a: a.idx, b: d.idx, x: d.x, y: d.y });
      return true;
  }
  return false; // the late hit is just a hit
}

// The ref: a striped fish in the background, keeping its distance, and swimming in to make a call.
function refTick(S, dt) {
  const R = S.ref, P1 = S.P.mv1, [A, B] = S.fighters;
  const calling = S.t - R.lastCall < 1.4 && R.callOn !== undefined;
  let tx, ty;
  if (calling) { const f = S.fighters[R.callOn]; tx = f.x - f.facing * 90; ty = f.y + 70; }
  else { tx = (A.x + B.x) * 0.5; ty = Math.min(S.P.arena.h * 0.8, Math.max(A.y, B.y) + 150); }
  tx = clamp(tx, 60, S.P.arena.w - 60); ty = clamp(ty, 60, S.P.arena.h * 0.62); // mid-water, clear of the surface and the crowd
  const dx = tx - R.x, dy = ty - R.y, dl = dhypot(dx, dy);
  if (!calling && dl < P1.refLazy) R.idle = true; else if (dl > P1.refLazy * 1.6 || calling) R.idle = false;
  const v = Math.min(dl, (calling ? P1.refCallSpeed : P1.refSpeed) * dt);
  if (dl > 1 && !R.idle) { R.x += dx / dl * v; R.y += dy / dl * v; R.face = dx > 0 ? 1 : dx < 0 ? -1 : R.face; }
}

function mvTick(S, f) {
  const P = S.P, Hh = P.arena.h;
  if (f.breach) {
    if (!f.inAir && f.y > Hh) { f.inAir = true; emit(S, 'breach', { a: f.flight ? f.flight.by : -1, b: f.idx, x: f.x, y: Hh, speed: f.vy, own: f.breach === 'cannon' }); }
    else if (f.inAir && f.y < Hh) {
      f.inAir = false;
      emit(S, 'splashdown', { a: f.idx, x: f.x, y: Hh, speed: -f.vy, own: f.breach === 'cannon' });
      if (f.breach === 'cannon' && f.state === 'cannon') cannonDive(S, f);
      f.breach = 0;
    }
    if (f.breach === 'launch' && !f.inAir && f.state !== 'tumble') f.breach = 0;
  }
  if (f.bowl && f.state !== 'tumble') f.bowl = 0;
  if (f.catching && (S.t > f.catching.until || (f.state !== 'free' && f.state !== 'turn'))) f.catching = null;
  if (f.feintBait && S.t - (f.feintBaitT || 0) > 1.2) f.feintBait = false;
  if (f.juggleN && (f.state !== 'tumble' || f.grounded)) f.juggleN = 0;
  if (f.cannon && f.state !== 'dash') f.cannon = false;
  if (f.state === 'cannon' && !f.inAir && f.st > 0.5) setState(f, 'recover', 0.3); // never left the water
  const F = f.flight;
  if (F) {
    if (f.y > F.peak) F.peak = f.y;
    const landed = f.grounded || f.state !== 'tumble' || S.t - F.t0 > 6;
    if (landed && S.t - F.t0 > 0.1) {
      f.flight = null;
      emit(S, 'flight', { a: F.by, b: f.idx, kind: F.kind, dist: Math.abs(f.x - F.x0), height: Math.max(0, F.peak - F.y0), peak: F.peak, turns: F.turns, x: f.x, y: f.y });
      const B = S.mvBest || (S.mvBest = { throw: [0, -1], launch: [0, -1] }), dist = Math.abs(f.x - F.x0), up = Math.max(0, F.peak - F.y0);
      if (F.by >= 0 && dist > B.throw[0]) B.throw = [dist, F.by];
      if (F.by >= 0 && up > B.launch[0]) B.launch = [up, F.by];
    }
  }
}

function doSlam(S, a, d) {
  const G = S.P.grapple;
  const speed = Math.max(-a.vy, 0) + 80;
  const bomb = S.mv && a.hold && a.hold.bomb;
  const dmg = (G.slamBase + G.slamK * speed) * dmgMul(a, d, S.P) * staFactor(a) * (bomb ? S.P.mv1.powerbombMul : 1);
  if (bomb) emit(S, 'powerbombhit', { a: a.idx, b: d.idx, speed, dmg, x: d.x, y: Math.max(0, d.y - d.r) });
  a.hold = null; d.hold = null;
  setState(a, 'recover', 0.5);
  a.vy = Math.abs(a.vy) * 0.25 + 60;
  setState(d, 'tumble');
  d.tumbleMin = 0.45;
  d.vy = speed * 0.35; d.vx = a.facing * 80;
  d.spin = a.facing * -7;
  a.stats.slams++;
  a.followUpT = S.t;
  S.lastActionT = S.t;
  emit(S, 'slam', { a: a.idx, b: d.idx, speed, dmg, x: d.x, y: Math.max(0, d.y - d.r) });
  hurt(S, d, dmg, a.idx);
  if (d.state === 'ko') return;
  d.daze += dmg * 2.2;
  if (dmg >= S.P.impact.knockdownDamage) knockdown(S, d, a.idx);
  else if (d.daze >= S.P.combat.stunBase * d.chin) d.nextStun = true;
}

function heldUpdate(S, d, a, dt) {
  const P = S.P, G = P.grapple, H = d.hold;
  if (!H || !a.hold) { setState(d, 'free'); d.hold = null; return; }
  const phase = a.hold.phase;
  d.sta -= P.stamina.struggleCost * dt / d.endurance;
  if (d.sta < 0) d.sta = 0;
  const struggle = (0.5 * d.power + 0.5 * d.agility) * staFactor(d) * (0.9 + 0.2 * d.heart);
  const resist = a.grip * staFactor(a) * 2 * a.mass / (a.mass + d.mass);
  let rate = G.escapeBase * struggle / (struggle + resist) * 2 * 0.5;
  if (phase === 'spin' || phase === 'dive') rate *= 0.25;
  // Near the edge, a held fighter fights like its life depends on it.
  if (S.ring) rate *= 1 + P.ring.edgeStruggle * clamp(1 - edgeRoom(S, d) / P.ring.throwOutRange, 0, 1);
  H.escape += rate * dt * S.rng.range(0.4, 1.6);
  H.flipT += dt;
  if (H.flipT >= 0.5) {
    H.flipT = 0;
    if (d.sta > 18 && phase !== 'spin' && S.rng.chance(G.tailflipEscapeChance * d.agility * (d.sp.tailflip - 0.5))) {
      breakHold(S, a, 'escape');
      d.sta -= 10;
      tailflip(S, d, true, flipWouldCross(S, d));
      return;
    }
  }
  if (H.escape >= 1) breakHold(S, a, 'escape');
}

function attachHeld(S, d) {
  const a = d.hold ? S.fighters[d.hold.other] : null;
  if (!a || !a.hold) return;
  const H = a.hold;
  const cx = dcos(H.theta), cy = dsin(H.theta);
  d.x = a.x + cx * H.dist; d.y = a.y + cy * H.dist;
  d.vx = a.vx - cy * H.omega * H.dist; d.vy = a.vy + cx * H.omega * H.dist;
  if (!d.hold.spinning) {
    // Held by the head: the body hangs off the claw along the arm, facing the holder
    // (so it never lies across the holder's own shell).
    if ((a.x - d.x) * d.facing < -2) d.facing = -d.facing;
    const ax = -cx, ay = -cy;
    const want = d.facing === 1 ? datan2(ay, ax) : Math.PI - datan2(ay, ax);
    d.pitch = wrapAngle(d.pitch + wrapAngle(want - d.pitch) * 0.2);
  }
}

// Called by the AI and the hold escape.
// over: the fighter chose to flip up and over rather than straight back (a
// decision with the line behind it, taken by the fighter, sometimes wrongly).
export function flipWouldCross(S, f) {
  const sp = S.P.ai.tailflipSpeed * f.sp.tailflip * Math.sqrt(f.agility);
  return !!S.ring && edgeBehind(S, f) < sp * S.P.ring.flipTravel + f.hl;
}

export function tailflip(S, f, escaping = false, over = false) {
  const P = S.P;
  setState(f, 'tailflip', 0.38);
  const sp = P.ai.tailflipSpeed * f.sp.tailflip * Math.sqrt(f.agility) * (0.8 + 0.2 * staFactor(f));
  // Backward and a little up; shrimp shoot off like a cork.
  let dy = f.y < 200 ? 0.45 : f.y > S.P.arena.h - 160 ? -0.35 : 0.2;
  f.vx = -f.facing * sp * 0.9; f.vy = sp * dy;
  if (over) { f.vx = -f.facing * sp * 0.15; f.vy = sp * 0.9; }
  f.sta -= escaping ? 0 : 8;
  emit(S, 'tailflip', { a: f.idx, x: f.x, y: f.y, escaping });
}

// ---------------------------------------------------------------- ring

export function bodyExtentX(f) {
  const c = capsule(f);
  return [Math.min(c.x1, c.x2) - c.r, Math.max(c.x1, c.x2) + c.r];
}

// -1 wholly out on the left, +1 wholly out on the right, 0 still in.
export function outOfRing(S, f) {
  if (!S.ring) return 0;
  const [a, b] = bodyExtentX(f);
  if (b < S.ring.left) return -1;
  if (a > S.ring.right) return 1;
  return 0;
}

// Room between this fighter's tail and the ring edge behind it.
export function edgeBehind(S, f) {
  if (!S.ring) return Infinity;
  return f.facing === 1 ? f.x - S.ring.left : S.ring.right - f.x;
}

// Room between a fighter and the nearer ring edge.
export function edgeRoom(S, f) {
  if (!S.ring) return Infinity;
  return Math.min(f.x - S.ring.left, S.ring.right - f.x);
}

// Wholly over the line is out, at once (outGrace 0). Nothing pulls a body back:
// only its own swimming, before it is wholly over.
function checkRingOut(S) {
  const grace = S.P.ring.outGrace, dt = 1 / S.P.tick;
  const outs = S.fighters.map((f) => {
    const o = f.state === 'ko' || f.inAir ? 0 : outOfRing(S, f); // (moves v1: out of the water is not out of the ring until it comes down)
    f.outT = o ? (f.outT || 0) + dt : 0;
    return f.outT >= grace - 1e-9 ? o : 0;
  });
  const n = (outs[0] ? 1 : 0) + (outs[1] ? 1 : 0);
  if (!n) return;
  let loser;
  if (n === 1) loser = outs[0] ? 0 : 1;
  else {
    const [A, B] = S.fighters;
    const aPutB = B.lastHitBy === 0 && S.t - B.lastHitT < 2.5;
    const bPutA = A.lastHitBy === 1 && S.t - A.lastHitT < 2.5;
    if (aPutB && !bPutA) loser = 1;
    else if (bPutA && !aPutB) loser = 0;
    else {
      emit(S, 'ringout', { a: -1, b: -1, both: true, x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 });
      endMatch(S, -1, 'Double ring-out');
      return;
    }
  }
  const f = S.fighters[loser];
  const pushed = f.lastHitBy === 1 - loser && S.t - f.lastHitT < 2.5;
  emit(S, 'ringout', { a: 1 - loser, b: loser, side: outs[loser], self: !pushed, x: f.x, y: f.y });
  endMatch(S, 1 - loser, 'Ring-out');
}

// ---------------------------------------------------------------- physics

function integrate(S, f, dt) {
  const P = S.P, ph = P.physics;
  if (f.inAir) {
    // Out of the water (moves v1): only the open air's gravity, no swimming and no drag.
    f.vy -= P.mv1.airG * dt;
    f.x += f.vx * dt; f.y += f.vy * dt;
    return;
  }
  let ax = 0, ay = 0;
  let mass = f.mass, sink = f.sp.sink;
  let partner = null;
  if (f.state === 'hold' && f.hold) {
    partner = S.fighters[f.hold.other];
    mass = f.mass + partner.mass;
    sink = (f.sp.sink * f.mass + partner.sp.sink * partner.mass) / mass;
  }
  if (f.ci > 0 && !LIMP.has(f.state)) {
    const tf = f.thrust * f.ci * staFactor(f) * f.thrustMul * (f.mass / mass);
    let tx = f.cx * tf, ty = f.cy * tf * f.sp.vertThrust;
    if (f.grounded) tx *= f.sp.groundThrust;
    ax += tx; ay += ty;
  }
  if (f.state === 'ko') sink = ph.koFloat;
  else if (f.state === 'stunned' || f.state === 'down') sink *= ph.limpSinkScale;
  ay -= sink;
  const spd = dhypot(f.vx, f.vy);
  let drag = f.sp.drag * (f.state === 'tumble' ? ph.tumbleDragScale : 1);
  if (partner) drag *= 1.3;
  if (f.breach && f.vy > 0) drag *= P.mv1.breachDrag; // a breaching body carries to the surface
  if (f.leapT && S.t < f.leapT) drag *= P.mv1.leapDrag; // a leap carries
  const k = ph.dragLin * drag + ph.dragQuad * drag * spd;
  ax -= f.vx * k; ay -= f.vy * k;
  f.vx += ax * dt; f.vy += ay * dt;
  f.x += f.vx * dt; f.y += f.vy * dt;
}

function resolveFighters(S, withImpulse) {
  const [A, B] = S.fighters;
  if (S.scrap) return;
  if ((A.hold && A.hold.other === B.idx) || (B.hold && B.hold.other === A.idx)) return;
  const ca = capsule(A), cb = capsule(B);
  const q = segSeg(ca.x1, ca.y1, ca.x2, ca.y2, cb.x1, cb.y1, cb.x2, cb.y2);
  const minD = ca.r + cb.r;
  if (q.dist >= minD) return;
  let nx, ny;
  if (q.dist > 1e-6) { nx = (q.cx2 - q.cx1) / q.dist; ny = (q.cy2 - q.cy1) / q.dist; }
  else { nx = B.x >= A.x ? 1 : -1; ny = 0; }
  const pen = minD - q.dist;
  const ia = 1 / A.mass, ib = 1 / B.mass;
  // A body jammed against the tank cannot give way: the other one moves.
  let sa = ia / (ia + ib);
  const jamA = jammed(S, ca, -nx, -ny), jamB = jammed(S, cb, nx, ny);
  if (jamA && !jamB) sa = 0; else if (jamB && !jamA) sa = 1;
  A.x -= nx * pen * sa; A.y -= ny * pen * sa;
  B.x += nx * pen * (1 - sa); B.y += ny * pen * (1 - sa);
  if (!withImpulse) return;
  if (S.mv) {
    // Moves v1: a leaper meeting the flying body it leapt at hits it, there and then (the Air Juggle).
    const lp = [A, B].find((f) => f.leapT && S.t < f.leapT && opp(S, f).state === 'tumble' && CONTROLLED.has(f.state));
    if (lp) { airCatch(S, lp, opp(S, lp), (q.cx1 + q.cx2) / 2, (q.cy1 + q.cy2) / 2); return; }
  }
  const vrel = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
  if (vrel >= 0) return;
  const closing = -vrel;
  const e = S.P.physics.fighterRestitution;
  const j = -(1 + e) * vrel / (ia + ib);
  A.vx -= j * ia * nx; A.vy -= j * ia * ny;
  B.vx += j * ib * nx; B.vy += j * ib * ny;
  const R = S.P.ram;
  const va = A.vx * nx + A.vy * ny, vb = -(B.vx * nx + B.vy * ny);
  const rammer = A.state === 'dash' ? A : B.state === 'dash' ? B : null;
  const tumbler = A.state === 'tumble' ? A : B.state === 'tumble' ? B : null;
  if (closing > 120) emit(S, 'bump', { a: A.idx, b: B.idx, speed: closing, x: (q.cx1 + q.cx2) / 2, y: (q.cy1 + q.cy2) / 2 });
  if ((rammer || tumbler) && closing > R.safe) {
    const agg = rammer || tumbler;
    const vic = opp(S, agg);
    const ex = closing - R.safe;
    const massShare = 2 * agg.mass / (agg.mass + vic.mass);
    const blocked = vic.guard > 0 && vic.state === 'free';
    if (S.mv && rammer && vic.catching && clawCatch(S, rammer, vic, 'charge', (q.cx1 + q.cx2) / 2, (q.cy1 + q.cy2) / 2)) return;
    let dmg = R.dmgK * ex * massShare * dmgMul(agg, vic, S.P);
    if (rammer && vic.state === 'windup') dmg *= S.P.combat.counterMul;
    if (rammer && rammer.cannon) { dmg *= S.P.mv1.cannonRam; emit(S, 'cannonhit', { a: agg.idx, b: vic.idx, dmg, x: vic.x, y: vic.y }); rammer.cannon = false; }
    if (blocked) dmg *= 0.5;
    const selfDmg = R.dmgK * ex * Math.min(1.2, 2 - massShare) * R.selfShare / dpow(agg.tough, S.P.combat.powerExp);
    const wasStunned = vic.state === 'stunned';
    const credit = rammer ? agg.idx : (tumbler.lastHitBy >= 0 && tumbler.lastHitBy !== tumbler.idx ? tumbler.lastHitBy : -1);
    S.lastActionT = S.t;
    emit(S, 'ram', { a: agg.idx, b: vic.idx, speed: closing, dmg, rammed: !!rammer, x: (q.cx1 + q.cx2) / 2, y: (q.cy1 + q.cy2) / 2 });
    if (rammer) { agg.stats.landed++; setState(agg, 'recover', S.P.moves.charge.recover); agg.moveHit = true; }
    hurt(S, vic, dmg, rammer ? agg.idx : credit === vic.idx ? -1 : credit);
    hurt(S, agg, selfDmg, -1);
    if (S.over && (vic.state === 'ko' || agg.state === 'ko')) return;
    vic.daze += dmg * R.dazeK;
    const dv = (1 + e) * closing * agg.mass / (agg.mass + vic.mass) * (S.P.combat.kbFresh + S.P.combat.kbGrowth * softness(vic));
    if (wasStunned && dmg >= S.P.combat.knockdownHitDmg) { knockdown(S, vic, agg.idx); return; }
    if (vic.state === 'held' || vic.state === 'hold') return;
    if (CONTROLLED.has(vic.state) || vic.state === 'stagger') {
      if (dv > S.P.combat.tumbleDv) { setState(vic, 'tumble'); vic.tumbleMin = 0.3; vic.spin = (va > 0 ? -1 : 1) * 6; }
      else setState(vic, 'stagger', 0.2 + dv / 1500);
      if (vic.daze >= S.P.combat.stunBase * vic.chin) { if (vic.state === 'tumble') vic.nextStun = true; else enterStun(S, vic); }
    }
  } else if (A.state === 'dash' || B.state === 'dash') {
    // A slow, glancing charge just ends.
    const r = A.state === 'dash' ? A : B;
    setState(r, 'recover', S.P.moves.charge.recover);
  }
  void vb;
}

// Would pushing this capsule along (dx, dy) drive it into the tank?
function jammed(S, c, dx, dy) {
  const A = S.P.arena, m = 1;
  const minY = Math.min(c.y1, c.y2) - c.r, maxY = Math.max(c.y1, c.y2) + c.r;
  const minX = Math.min(c.x1, c.x2) - c.r, maxX = Math.max(c.x1, c.x2) + c.r;
  return (dy < -0.3 && minY <= m) || (dy > 0.3 && maxY >= A.h - m) || (dx < -0.3 && minX <= m) || (dx > 0.3 && maxX >= A.w - m);
}

function resolveArena(S, f, withImpulse) {
  if (f.state === 'held') return;
  const P = S.P, Ar = P.arena, W = Ar.w, Hh = Ar.h;
  const partner = f.state === 'hold' && f.hold ? S.fighters[f.hold.other] : null;
  const bodies = partner ? [f, partner] : [f];
  let shiftX = 0, shiftY = 0;
  let floorPen = false, heldFloor = false;
  for (const b of bodies) {
    const c = capsule(b);
    const minY = Math.min(c.y1, c.y2) - c.r, maxY = Math.max(c.y1, c.y2) + c.r;
    const minX = Math.min(c.x1, c.x2) - c.r, maxX = Math.max(c.x1, c.x2) + c.r;
    if (minY + shiftY < 0) { shiftY = -minY; floorPen = true; if (b !== f) heldFloor = true; }
    if (b.breach) { if (maxY + shiftY > Hh + P.mv1.skyMax) shiftY = Math.min(shiftY, Hh + P.mv1.skyMax - maxY); } // open air over the water
    else if (maxY + shiftY > Hh) shiftY = Math.min(shiftY, Hh - maxY);
    if (minX + shiftX < 0) shiftX = -minX;
    if (maxX + shiftX > W) shiftX = Math.min(shiftX, W - maxX);
  }
  if (partner && f.hold.phase === 'dive' && heldFloor && withImpulse) {
    f.x += shiftX; f.y += shiftY;
    attachHeld(S, partner);
    doSlam(S, f, partner);
    return;
  }
  if (shiftX === 0 && shiftY === 0) {
    f.grounded = false;
    return;
  }
  f.x += shiftX; f.y += shiftY;
  if (partner) attachHeld(S, partner);
  const tumbling = f.state === 'tumble' || LIMP.has(f.state);
  const rest = tumbling ? Ar.tumbleRestitution : Ar.wallRestitution;
  let impactSpeed = 0, surface = null, ix = f.x, iy = f.y;
  if (shiftY > 0) {
    f.grounded = true;
    if (f.vy < 0) {
      if (-f.vy > impactSpeed) { impactSpeed = -f.vy; surface = 'floor'; iy = 0; }
      f.vy = -f.vy * (impactSpeed > 120 ? rest : 0);
    }
    if (f.bowl > 0 && f.state === 'tumble' && withImpulse && impactSpeed > 40) {
      // The Bowling Ball (moves v1): a curled shrimp bounces on along the sand instead of stopping.
      f.vy = impactSpeed * P.mv1.bowlBounce + 150; f.vx *= 0.93; f.bowl--;
      emit(S, 'bowlbounce', { a: f.idx, x: f.x, y: 0, left: f.bowl, speed: Math.abs(f.vx) });
    } else {
      const fr = dexp(-Ar.floorFriction * (f.ci > 0.2 ? 0.25 : 1) / P.tick);
      f.vx *= fr;
    }
  } else f.grounded = false;
  if (shiftY < 0 && f.vy > 0 && f.breach) f.vy = 0; // the top of the sky (never reached in practice)
  else if (shiftY < 0 && f.vy > 0) {
    if (f.vy > impactSpeed) { impactSpeed = f.vy; surface = 'surface'; iy = Hh; }
    f.vy = -f.vy * Ar.surfaceRestitution;
  }
  if (f.inAir && shiftX !== 0 && f.vx * shiftX < 0) {
    // Moves v1: out of the water the glass gives a feeble bounce and the body flops, limp, down the pane.
    const sp = Math.abs(f.vx);
    f.vx = -f.vx * P.mv1.glassBounce; f.vy = Math.min(f.vy, 0) * 0.5;
    if (withImpulse) glassFlop(S, f, sp, shiftX > 0 ? 0 : W);
    shiftX = 0;
  }
  if (shiftX > 0 && f.vx < 0) {
    if (-f.vx > impactSpeed) { impactSpeed = -f.vx; surface = 'wall'; ix = 0; }
    f.vx = -f.vx * rest;
  }
  if (shiftX < 0 && f.vx > 0) {
    if (f.vx > impactSpeed) { impactSpeed = f.vx; surface = 'wall'; ix = W; }
    f.vx = -f.vx * rest;
  }
  if (withImpulse && surface) {
    if (f.state === 'tumble') f.spin = -f.spin * 0.6 + S.rng.range(-3, 3);
    if (f.state === 'dash') setState(f, 'recover', P.moves.charge.recover + 0.2);
    impact(S, f, surface, impactSpeed, ix, iy);
  }
}

function glassFlop(S, f, speed, x) {
  const by = f.flight ? f.flight.by : f.lastHitBy;
  const dmg = Math.min(10, speed * 0.008) / dpow(f.tough, S.P.combat.powerExp);
  if (f.state !== 'tumble' && f.state !== 'ko') setState(f, 'tumble');
  f.tumbleMin = Math.max(f.tumbleMin, f.st + 0.8); f.spin *= 0.15; f.flop = S.t;
  emit(S, 'glassflop', { a: by, b: f.idx, x, y: f.y, speed, dmg });
  if (speed > 150) hurt(S, f, dmg, by >= 0 && by !== f.idx ? by : -1);
}

function impact(S, f, surface, speed, x, y) {
  const I = S.P.impact;
  if (speed > I.fxMin) emit(S, 'impactfx', { a: f.idx, surface, speed, x, y });
  if (surface === 'surface') return; // the surface is soft
  const vulnerable = f.state === 'tumble' || LIMP.has(f.state) || f.state === 'stagger' || f.slamFlag > 0;
  const safe = vulnerable ? I.safeVulnerable : I.safeControlled;
  if (speed <= safe || f.state === 'ko') return;
  const ex = speed - safe;
  const thrown = f.slamFlag > 0;
  const dmg = I.dmgK * ex * ex / dpow(f.tough, S.P.combat.powerExp) * (thrown ? (f.thrownMul || I.thrownMul) : 1);
  const by = thrown || S.t - f.lastHitT < 2.5 ? f.lastHitBy : -1;
  if (f.spiked) { f.spiked = false; if (surface === 'floor') emit(S, 'spikeland', { a: by, b: f.idx, speed, dmg, x, y: 0 }); }
  const wasStunned = f.state === 'stunned';
  emit(S, 'wallhit', { a: by, b: f.idx, surface, speed, dmg, x, y, selfInflicted: !vulnerable });
  hurt(S, f, dmg, by);
  f.slamFlag = 0; f.thrownMul = 0;
  if (f.state === 'ko') return;
  f.daze += I.dazeK * ex * ex;
  if (dmg >= I.knockdownDamage || (wasStunned && dmg >= S.P.combat.knockdownHitDmg)) { knockdown(S, f, by); return; }
  if (f.daze >= S.P.combat.stunBase * f.chin) {
    if (f.state === 'tumble') f.nextStun = true;
    else if (f.state !== 'down') enterStun(S, f);
  }
}

// ---------------------------------------------------------------- vitals and rules

function vitals(S, f, dt) {
  const P = S.P, St = P.stamina;
  if (f.state === 'ko') return;
  const resting = f.state === 'free' && f.plan && (f.plan.kind !== 'attack');
  let regen = St.regen * f.endurance * (resting ? 1 : f.state === 'free' || f.state === 'recover' ? 0.5 : 0.15);
  if (f.displaying) regen *= St.displayBonus;
  if (f.state === 'down' || f.state === 'getup') regen = St.regen * 1.5;
  const cost = St.swimCost * f.ci * f.thrustMul / f.endurance;
  f.sta = clamp(f.sta + (regen * (1 - 0.6 * f.ci) - cost) * dt, 0, f.staMax);
  if (f.state !== 'stunned' && f.state !== 'down') f.daze = Math.max(0, f.daze - P.combat.dazeDecay * f.chin * dt);
  if (S.t - f.lastHitT > P.bout.hpRegenDelay && f.hp < f.hpCeil) f.hp = Math.min(f.hpCeil, f.hp + P.bout.hpRegen * dt);
  if (!f.gassedSaid && f.sta < f.staMax * 0.15) { f.gassedSaid = true; emit(S, 'gassed', { a: f.idx }); }
  if (f.gassedSaid && f.sta > f.staMax * 0.5) f.gassedSaid = false;
}

function checkEnd(S) {
  const B = S.P.bout;
  const left = B.seconds - S.t;
  if (!S.timeCalls[60] && left <= 60) { S.timeCalls[60] = true; emit(S, 'time', { left: 60 }); }
  if (!S.timeCalls[10] && left <= 10) { S.timeCalls[10] = true; emit(S, 'time', { left: 10 }); }
  if (S.t >= B.seconds && !S.count) decision(S);
}

function decision(S) {
  const B = S.P.bout, [A, Bf] = S.fighters;
  const cards = [];
  let wa = 0, wb = 0;
  for (let j = 0; j < 3; j++) {
    const sc = S.fighters.map((f) => f.stats.dmg + f.stats.kds * B.kdPoints + f.stats.landed * B.landedPoints + S.rng.gauss() * B.judgeNoise - (S.ref ? S.ref.deducted[f.idx] * B.kdPoints : 0));
    const ca = Math.round(60 + sc[0] / 3), cb = Math.round(60 + sc[1] / 3);
    cards.push([ca, cb]);
    if (ca > cb) wa++; else if (cb > ca) wb++;
  }
  let winner = -1, method;
  if (wa === wb) method = 'Draw';
  else {
    winner = wa > wb ? 0 : 1;
    const w = Math.max(wa, wb), l = Math.min(wa, wb);
    method = w === 3 ? 'Unanimous decision' : l === 1 ? 'Split decision' : 'Majority decision';
  }
  void A; void Bf;
  endMatch(S, winner, method, cards);
}

function endMatch(S, winner, method, cards = null) {
  if (S.over) return;
  S.over = true;
  S.count = null;
  S.result = { winner, method, t: S.t, cards };
  emit(S, 'end', { a: winner, b: winner >= 0 ? 1 - winner : -1, method, cards });
  for (const f of S.fighters) if (f.hold) breakHold(S, f.state === 'hold' ? f : opp(S, f), 'end');
}

// Moves v1: what a bout with the new moves puts in the Books (null without them). Distances in centimetres, the tank
// taken as 140 cm across (the author, 10 Dec 2026); each [value, by whom] or [corner a, corner b].
export function mvRecord(S) {
  if (!S.mv) return null;
  const cm = (v) => Math.round(v / (S.P.arena.w / 140)), B = S.mvBest || { throw: [0, -1], launch: [0, -1] }, two = (k) => S.fighters.map((f) => f.mvStats[k]);
  return {
    throw: [cm(B.throw[0]), B.throw[1]], launch: [cm(B.launch[0]), B.launch[1]],
    spins: two('spins'), juggle: two('juggle'), chain: two('chain'), dirty: two('dirty'),
    warn: [...S.ref.offences], ded: [...S.ref.deducted],
  };
}

// A short, stable fingerprint of the state, for determinism checks.
export function fingerprint(S) {
  let h = 0;
  const mix = (v) => { h = Math.imul(h ^ Math.round(v * 1000), 2654435761) >>> 0; };
  for (const f of S.fighters) { mix(f.x); mix(f.y); mix(f.vx); mix(f.vy); mix(f.hp); mix(f.sta); mix(f.pitch); }
  mix(S.tick);
  return h >>> 0;
}
