// Fighter AI. Each fighter commits to a plan (approach and throw a move, keep
// distance, back off, get above, show off, chase a flying opponent) and only
// reconsiders at decision points, so it never jitters. It reacts to an
// opponent's wind-up, and notices openings, only after its own reaction time.
// It presses after landing, gets restless when nothing happens, and judges
// range by where the opponent will be when the move arrives. Its mistakes come
// from its tendencies: reckless fighters start too early and charge at the
// line, patient ones hang back, showboats display. Encouragement multiplies
// option weights; it never picks for the fighter.

import { capsule, segSeg, gapBetween, moveReach, startMove, tailflip, flipWouldCross, throwSpeed, throwCapH, slamLift, edgeRoom, windupScale, softness, cannonLaunch, airLeap, startCatch, VULNERABLE } from './sim.js';
import { clamp } from './util.js';
import { datan2, dexp, dpow, dhypot } from './dmath.js';

const BIG_REACT = new Set(['haymaker', 'uppercut', 'charge', 'grab', 'snap']);

function nudge(S, f) {
  const k = S.P.encouragement.effect / S.P.encouragement.perDirCap;
  return { fwd: 1 + k * f.enc.fwd, back: 1 + k * f.enc.back, up: 1 + k * f.enc.up, down: 1 + k * f.enc.down };
}

// Which side of the opponent I'm on: -1 left of it, +1 right of it.
function sideOf(f, o) {
  const dx = f.x - o.x;
  if (Math.abs(dx) < 4) return -f.facing;
  return dx < 0 ? -1 : 1;
}

export function aimPitch(S, f, o) {
  const dx = Math.abs(o.x - f.x) + 1, dy = o.y - f.y;
  let p = datan2(dy, dx) * 0.6 + f.cy * 0.25;
  return clamp(p, -S.P.ai.maxPitch, S.P.ai.maxPitch);
}

// Steer toward a point with arrive behaviour (no overshoot, no buzzing).
function steer(f, tx, ty, intensity = 1) {
  const dx = tx - f.x, dy = ty - f.y;
  const dist = dhypot(dx, dy);
  const want = Math.min(f.termV * intensity, dist * 2.4);
  let dvx = (dist > 1 ? (dx / dist) * want : 0) - f.vx;
  let dvy = (dist > 1 ? (dy / dist) * want : 0) - f.vy;
  const mag = dhypot(dvx, dvy);
  if (mag < 1) return;
  f.cx = dvx / mag; f.cy = dvy / mag;
  f.ci = Math.min(1, mag / 140) * intensity;
}

export function coast(S, f, o) {
  if (f.plan) execute(S, f, o, 0, true);
  f.ci *= 0.5;
}

function clampTarget(S, f, x, y) {
  const m = f.hl + f.r + 6 + (S.ring ? 50 * S.P.ai.edgeSense : 0); // 7 Dec: never park on the line by choice
  const lo = S.ring ? S.ring.left + m : m, hi = S.ring ? S.ring.right - m : S.P.arena.w - m;
  return [clamp(x, lo, hi), clamp(y, f.r + 4, S.P.arena.h - f.r - 30)];
}

// Ring geometry from f's point of view: how near the opponent is to the edge
// behind it (a ring-out chance), and how near f is to the edge behind itself.
function ringSense(S, f, o) {
  if (!S.ring) return { hunt: 0, danger: 0 };
  const R = S.P.ring, side = sideOf(f, o);
  const oBehind = side < 0 ? S.ring.right - o.x : o.x - S.ring.left;
  const myBehind = side < 0 ? f.x - S.ring.left : S.ring.right - f.x;
  return { hunt: clamp(1 - oBehind / R.huntRange, 0, 1), danger: clamp(1 - myBehind / R.dangerRange, 0, 1) };
}

// Distance between centres that leaves a given gap, side-on.
function centreDist(f, o, gap) { return f.hl + f.r + o.hl + o.r + gap; }

export function think(S, f, o, dt) {
  const P = S.P, A = P.ai;
  // After the bell: celebrate or lie there.
  if (S.over) {
    f.plan = { kind: S.result && S.result.winner === f.idx ? 'celebrate' : 'space', t: 0, dur: 99, dy: 0, margin: 120 };
    execute(S, f, o, dt);
    return;
  }
  if (S.count) {
    if (f.plan.kind !== 'corner') f.plan = { kind: 'corner', t: 0, dur: 99 };
    execute(S, f, o, dt);
    turnCheck(S, f, o, dt);
    return;
  }
  if (f.plan.kind === 'corner') { f.plan = { kind: 'space', t: 0, dur: 0.6, dy: 0, margin: 60 }; f.decideIn = 0.4; }

  // Near the line, or heading over it fast: everything else waits, swim back in.
  // Ordinary swimming only; a fighter that is moving too fast simply goes over.
  if (S.ring && !S.over) {
    const m = f.hl * 0.5;
    const roomR = S.ring.right - f.x, roomL = f.x - S.ring.left;
    const heading = f.vx > 120 && roomR < f.vx * 0.45 + f.hl ? -1 : f.vx < -120 && roomL < -f.vx * 0.45 + f.hl ? 1 : 0;
    const back = f.x < S.ring.left + m ? 1 : f.x > S.ring.right - m ? -1 : heading;
    if (back) {
      if (f.plan.kind !== 'scramble') {
        f.plan = { kind: 'scramble', t: 0, dur: 99 };
        if (f.x < S.ring.left || f.x > S.ring.right) S.events.push({ type: 'scramble', t: S.t, tick: S.tick, a: f.idx, x: f.x, y: f.y });
      }
      f.cx = back; f.cy = 0.15; f.ci = 1;
      return;
    }
    if (f.plan.kind === 'scramble') { f.plan = { kind: 'space', t: 0, dur: 0.5, dy: 0, margin: 80 }; f.decideIn = 0.3; }
  }

  if (turnCheck(S, f, o, dt)) return;

  // Notice a wind-up (after reaction time) and maybe respond.
  if ((o.state === 'windup') && o.moveSerial !== f.reactTo) {
    f.reactTo = o.moveSerial;
    f.reactAt = S.t + (A.reaction + S.rng.range(-A.reactionNoise, A.reactionNoise)) / dpow(f.agility, 0.7) + (S.mv && f.blindT > S.t ? 0.45 : 0);
  }
  if (f.reactAt && S.t >= f.reactAt) {
    f.reactAt = 0;
    if (o.state === 'windup' && o.moveSerial === f.reactTo && react(S, f, o)) return;
  }

  // Openings: the opponent hurt, whiffing or flying. Noticed after reaction time.
  const T = f.tend;
  const open = VULNERABLE.has(o.state) || o.state === 'tumble';
  if (open && !f.sawOpen) {
    f.sawOpen = true;
    f.openAt = S.t + (A.reaction + S.rng.range(-A.reactionNoise, A.reactionNoise)) / dpow(f.agility, 0.7) * (1.4 - 0.8 * T.aggression);
  }
  if (!open) { f.sawOpen = false; f.openAt = 0; }
  const pressing = f.plan.kind === 'attack' || f.plan.kind === 'pursue';
  const seeOpening = f.openAt && S.t >= f.openAt;
  const followUp = f.followUpT > (f.followSeen || -99) && S.t - f.followUpT < A.followUp;
  if (!pressing && (seeOpening || followUp)) {
    f.openAt = 0;
    f.followSeen = f.followUpT;
    f.plan = decide(S, f, o);
    f.decideIn = S.rng.range(A.decideTime[0], A.decideTime[1]) * (0.6 + T.patience * 0.6);
    execute(S, f, o, dt);
    return;
  }

  f.plan.t += dt;
  f.decideIn -= dt;
  const fade = dexp(-dt / P.ai.repeatMemory);
  for (const k in f.recent) f.recent[k] *= fade;
  const done = f.plan.t >= f.plan.dur || (f.plan.kind !== 'attack' && !f.plan.commit && f.decideIn <= 0 && f.plan.t >= (f.plan.minDur || 0.4));
  if (done) {
    f.plan = decide(S, f, o);
    f.decideIn = S.rng.range(A.decideTime[0], A.decideTime[1]) * (0.6 + f.tend.patience * 0.6) / nudge(S, f).fwd; // "get in there": less dithering
  }
  execute(S, f, o, dt);
}

function turnCheck(S, f, o, dt) {
  const P = S.P;
  const behind = (o.x - f.x) * f.facing < -Math.max(18, f.hl * P.ai.turnHysteresis);
  if (behind) f.turnWant += dt; else f.turnWant = 0;
  if (f.turnWant > 0.12 && S.t - f.lastTurnT > P.ai.turnCooldown) {
    f.state = 'turn'; f.st = 0; f.sdur = P.ai.turnTime / Math.sqrt(f.agility); f.turned = false;
    f.lastTurnT = S.t; f.turnWant = 0; f.displaying = false;
    return true;
  }
  return false;
}

function react(S, f, o) {
  const P = S.P, T = f.tend, n = nudge(S, f);
  if (S.mv && o.move === 'feint') {
    // Moves v1, the Feint: a patient fighter sees it for what it is and does nothing; anyone else bites.
    if (S.rng.chance(clamp(0.1 + T.patience * 1.1, 0, 0.92))) { S.events.push({ type: 'feintread', t: S.t, tick: S.tick, a: f.idx, b: o.idx }); return true; }
    f.feintBait = true; f.feintBaitT = S.t;
  }
  const shown = S.mv && o.move === 'feint' ? 'haymaker' : o.move; // what the wind-up looks like
  const mv = P.moves[shown];
  const remaining = o.sdur - o.st;
  const g = gapBetween(f, o);
  const threat = shown === 'charge' ? g < 600 : g < moveReach(o, shown, P) * 1.35 + 30;
  if (!threat) return false;
  const opts = [];
  if (shown !== 'grab') opts.push([(0.4 + T.patience) * n.back * (BIG_REACT.has(shown) ? 1 : 0.6), 'guard']);
  if (f.sta > 14) opts.push([0.35 * f.sp.tailflip * f.agility * (BIG_REACT.has(shown) ? 1.4 : 0.5) * (shown === 'grab' ? 1.6 : 1) * n.up, 'dodge']);
  // Moves v1, the Claw-Catch: a risky parry of a big wind-up. Lobsters best.
  if (S.mv && (shown === 'haymaker' || shown === 'uppercut' || shown === 'charge')) opts.push([0.45 * (P.mv1.catchSkill[f.species] || 0.6) ** 1.5 * (0.4 + T.recklessness + 0.4 * T.showboat) * S.mv.freq, 'catch']);
  const jabT = P.moves.jab.windup * 1 / Math.sqrt(f.agility);
  if (f.sta > 6 && g < moveReach(f, 'jab', P) && jabT < remaining) opts.push([(0.3 + T.aggression) * n.fwd * 1.3, 'counter']);
  const grabT = P.moves.grab.windup / Math.sqrt(f.agility);
  if (f.sp.moves.grab && f.sta > 8 && g < moveReach(f, 'grab', P) && grabT < remaining && mv.big) opts.push([T.grappling * 1.4 * n.down * f.sp.moves.grab, 'grab']);
  opts.push([0.25 + T.recklessness * 0.5, 'ignore']);
  const choice = S.rng.weighted(opts);
  switch (choice) {
    case 'guard':
      f.guard = Math.max(remaining + 0.25, 0.35);
      f.plan = { kind: 'guard', t: 0, dur: remaining + 0.3 };
      f.decideIn = remaining + 0.3;
      return true;
    case 'dodge':
      tailflip(S, f, false, flipWouldCross(S, f)); // 7 Dec: never flip yourself out
      return true;
    case 'counter':
      startMove(S, f, o, 'jab');
      return true;
    case 'grab':
      startMove(S, f, o, 'grab');
      return true;
    case 'catch':
      startCatch(S, f, o);
      return true;
  }
  return false;
}

// Moves v1: the species' own moves and its new strikes, the new ones times the setting.
function movesV1Weights(S, f) {
  const W = Object.assign({}, f.sp.moves), add = S.P.mv1.weights[f.species] || {};
  for (const k in add) W[k] = add[k] * S.mv.freq;
  // The dirty moves: a clean fighter almost never, a dirty one often.
  const D = S.P.mv1.dirty, kd = 2 * dpow(f.dirt, 1.5) * S.mv.dirt;
  for (const m in D) W[m] = D[m] * kd;
  return W;
}

function styleWeight(name, T, f, o) {
  const strike = 1 - T.grappling * 0.5;
  switch (name) {
    case 'jab': return strike * (1.2 - T.recklessness * 0.5);
    case 'haymaker': return strike * (0.5 + T.recklessness);
    case 'uppercut': return strike * (0.4 + T.recklessness) * (o.y >= f.y - 30 ? 1.2 : 0.6);
    case 'snap': return 0.6 + T.patience * 0.8;
    case 'charge': return T.aggression * (0.4 + T.recklessness);
    case 'pounce': return (0.3 + T.aggression) * (0.5 + T.recklessness);
    case 'grab': {
      const feasible = clamp(f.power * f.grip * f.mass / o.mass, 0.2, 1.5);
      return (0.35 + T.grappling * 1.8) * feasible;
    }
    // Moves v1 (only reached with S.mv).
    case 'feint': return strike * (0.4 + T.showboat * 0.6 + T.patience * 0.4) * (o.tend.patience > 0.6 ? 0.8 : 1);
    case 'cutter': return strike * (0.6 + T.patience * 0.5);
    case 'sweep': return (0.4 + T.recklessness * 0.6) * (o.y - o.r < 50 ? 3 : 0.08) * (o.guard > 0 ? 2 : 1);
    case 'swarm': return o.state === 'stunned' ? 3 + T.aggression * 2 : 0;
  }
  return 1;
}

export function decide(S, f, o) {
  const P = S.P, T = f.tend, rng = S.rng, M = P.moves, n = nudge(S, f);
  const g = gapBetween(f, o);
  const hpF = f.hp / f.hpMax, staF = f.sta / f.staMax, oHpF = o.hp / o.hpMax;
  const vuln = VULNERABLE.has(o.state);
  const tired = staF < 0.3;
  const desperation = clamp((oHpF - hpF) * f.heart, 0, 0.6);
  const ring = ringSense(S, f, o);
  const cornered = S.ring ? ring.danger > 0.55 : (f.x < f.hl + 90 && o.x > f.x) || (f.x > P.arena.w - f.hl - 90 && o.x < f.x);
  const above = f.y > o.y + 80;
  const opts = [];
  const add = (w, plan) => { if (w > 0.001) opts.push([w, plan]); };
  // Urgency: the longer nothing happens, the likelier an attack (aggression
  // feels it most). Follow-up: just landed, so press on.
  const A = P.ai;
  const idle = S.t - (S.lastActionT || 0);
  const urgency = 1 + clamp(idle / A.urgency, 0, 2) * (0.5 + T.aggression);
  const follow = S.t - f.followUpT < A.followUp ? 1 + 1.5 * T.aggression : 1;
  const flying = o.state === 'tumble';
  const spikeable = S.mv && (flying || (o.state === 'stunned' || o.state === 'stagger')) && o.y > o.r + 90;

  const MW = S.mv ? movesV1Weights(S, f) : f.sp.moves;
  for (const name of Object.keys(MW)) {
    let w = MW[name];
    if (!w) continue;
    const mv = M[name];
    if (f.sta < mv.sta * 0.8) continue;
    const reach = name === 'charge' ? mv.maxGap : moveReach(f, name, P);
    const far = Math.max(0, g - reach);
    w *= styleWeight(name, T, f, o);
    if (S.mv && mv.dirty === 'late') w *= o.state === 'getup' || S.t - (o.freedT || -9) < P.mv1.lateWindow ? 6 : 0;
    w /= 1 + P.ai.repeatPenalty * (name === f.sp.signature ? 0.4 : 1) * (f.recent[name] || 0);
    w *= 1 / (1 + far / (200 + 320 * T.aggression));
    if (vuln) w *= mv.big ? 2.6 : 1.6;
    if (tired) w *= name === 'jab' ? 0.8 : 0.4;
    w *= n.fwd;
    if (name === 'grab') w *= n.down;
    if (name === 'charge') {
      if (g < mv.minGap + 20) w *= 0.2;
      if (above) w *= 1.4 * n.up;
    }
    if (name === 'haymaker' && above) w *= 1.3 * n.up;
    // Smell a ring-out: big knockback when the opponent's back is to the edge.
    if (name === 'haymaker' || name === 'uppercut') w *= 1 + 2 * ring.hunt;
    // A charge at a fighter on the line can carry the charger over it too:
    // reckless fighters do it anyway, careful ones think twice.
    if (name === 'charge') w *= Math.max(0.15, 1 + ring.hunt * (2.2 * T.recklessness - 1.1));
    if (name === 'grab') w *= 1 + 2 * ring.hunt;
    if (name === 'snap' && o.state === 'stunned') w *= 0.2;
    // Back to the line: get off it before trading, unless the opponent is open.
    if (!vuln) w *= Math.max(0.3, 1 - 0.45 * A.edgeSense * ring.danger);
    w *= (1 + desperation) * urgency * follow;
    add(w, { kind: 'attack', move: name, t: 0, dur: 0.7 + far / f.termV * 1.3 });
  }
  // Chase a flying opponent for an aerial follow-up.
  if (flying || (vuln && o.y > o.r + 60)) {
    add(A.pursue * (0.4 + T.aggression + 0.5 * T.aerial) * n.fwd * follow * (tired ? 0.5 : 1) * (S.mv && flying ? 1 + 1.5 * T.aerial * S.mv.freq : 1), { kind: 'pursue', t: 0, dur: 1.5 });
  }
  // Moves v1, the Cannonball (shrimp): up and out of the water, and down onto the opponent.
  if (S.mv && f.species === 'shrimp' && !tired && g > 120 && o.y < P.arena.h * 0.6 && S.t - (f.lastCannonT || -99) > 6) {
    add(0.55 * (0.3 + T.aerial + 0.5 * T.showboat) * S.mv.freq * n.up, { kind: 'cannon', t: 0, dur: 2.6, commit: true });
  }
  // Moves v1, the Seabed Spike: a body up in the water is worth chasing for it.
  if (spikeable && f.sta > M.spike.sta && f.y > 60) {
    add(1.4 * (0.4 + T.aerial + 0.3 * T.showboat) * S.mv.freq * n.up * follow, { kind: 'pursue', move: 'spike', t: 0, dur: 1.6, commit: true });
  }
  add((0.1 + T.patience * A.spaceWeight) * n.back * (tired ? 1.6 : 1) * (vuln ? 0.3 : 1) / urgency / n.fwd,
    { kind: 'space', t: 0, dur: rng.range(0.35, 0.75) * (0.7 + T.patience), dy: rng.range(-60, 110), margin: rng.range(5, 30) });
  if (ring.danger > 0) add((0.4 + T.aerial + 0.5 * A.edgeSense) * 1.8 * ring.danger * (1 + A.edgeSense * ring.danger) * n.up * Math.sqrt(f.sp.vertThrust), { kind: 'leapfrog', t: 0, dur: 2.2, stage: 1, side0: sideOf(f, o) });
  add(((tired ? 0.55 : 0.04) + (hpF < 0.35 ? 0.5 * (1 - T.aggression) : 0)) * n.back * (cornered ? 0.3 : 1) * (1 - ring.danger),
    { kind: 'retreat', t: 0, dur: rng.range(1.0, 2.0) });
  add(T.aerial * 0.3 * n.up * (above ? 0.15 : 1) * (cornered ? 1.8 : 1) * (f.sp.vertThrust) / urgency,
    { kind: 'rise', t: 0, dur: rng.range(0.6, 1.1) });
  add(T.showboat * 0.1 * (vuln || g > 350 ? 2 : 0.5) * (tired ? 1.5 : 1) * (desperation > 0.2 ? 0.3 : 1) / urgency / n.fwd,
    { kind: 'display', t: 0, dur: rng.range(0.6, 1.0) });
  if (cornered && f.sp.tailflip > 0.8 && f.sta > 20) add(0.35 * f.sp.tailflip * n.up, { kind: 'escape', t: 0, dur: 0.1 });

  const plan = rng.weighted(opts) || { kind: 'space', t: 0, dur: 1, dy: 0, margin: 40 };
  plan.minDur = Math.min(plan.dur, 0.35 + T.patience * 0.4);
  if (plan.kind === 'display') S.events.push({ type: 'display', t: S.t, tick: S.tick, a: f.idx });
  return plan;
}

function execute(S, f, o, dt, coastOnly = false) {
  const P = S.P, p = f.plan, M = P.moves;
  const side = sideOf(f, o);
  f.displaying = false;
  if (S.mv && f.state === 'free' && p.kind !== 'cannon' && !(p.kind === 'pursue' && p.move === 'spike')) f.thrustMul = 1; // (moves v1: the burst ends with the plan)
  switch (p.kind) {
    case 'attack': {
      const mv = M[p.move];
      const g = gapBetween(f, o);
      const facingOk = (o.x - f.x) * f.facing > -6;
      if (p.move === 'charge') {
        if (!coastOnly && facingOk && g >= mv.minGap && g <= mv.maxGap && f.sta >= mv.sta * 0.8) { startMove(S, f, o, 'charge'); return; }
        const d = g < mv.minGap ? centreDist(f, o, mv.minGap + 80) : centreDist(f, o, mv.maxGap * 0.6);
        const [tx, ty] = clampTarget(S, f, o.x + side * d, o.y + clamp(f.y - o.y, -40, 160) * 0.8);
        steer(f, tx, ty, 0.9);
        return;
      }
      const reach = moveReach(f, p.move, P);
      if (!coastOnly && facingOk && inRange(S, f, o, p.move, g, reach) && forwardOk(f, o) && f.sta >= mv.sta * 0.8) { startMove(S, f, o, p.move); return; }
      const d = centreDist(f, o, Math.max(4, reach * 0.55));
      const dyPref = clamp(f.y - o.y, -30, 110) * 0.5 + (mv.low ? -f.r * 0.6 : 0);
      const [tx, ty] = clampTarget(S, f, o.x + side * d, o.y + dyPref);
      steer(f, tx, ty, 1);
      return;
    }
    case 'pursue': {
      // Chase a flying (or hurt) opponent and hit it again in the air.
      const still = o.state === 'tumble' || VULNERABLE.has(o.state);
      if (!still && p.t > 0.25) { p.t = p.dur; return; }
      if (!p.move) p.move = pursuitMove(S, f, o);
      if (p.move === 'spike') { pursueSpike(S, f, o, p, coastOnly); return; }
      const mv = M[p.move];
      const g = gapBetween(f, o);
      const reach = moveReach(f, p.move, P);
      const facingOk = (o.x - f.x) * f.facing > -6;
      const airborne = S.mv && o.state === 'tumble'; // moves v1: swing at a flying body from anywhere in reach (the Air Juggle)
      if (airborne && !coastOnly && !p.leapt && g > reach * 1.6 && o.y > f.y + 60) { p.leapt = true; airLeap(S, f, o); return; }
      if (!coastOnly && (facingOk || airborne) && (inRange(S, f, o, p.move, g, reach) || (airborne && g < reach * 1.2)) && (forwardOk(f, o) || airborne) && f.sta >= mv.sta * 0.8) { startMove(S, f, o, p.move); p.t = p.dur; return; }
      const lead = clamp(dhypot(o.x - f.x, o.y - f.y) / (f.termV + 1), 0, 0.5);
      const px = o.x + o.vx * lead, py = o.y + o.vy * lead;
      const [tx, ty] = clampTarget(S, f, px + side * centreDist(f, o, reach * 0.45), py + (mv.low ? -f.r * 0.8 : 0));
      steer(f, tx, ty, 1);
      return;
    }
    case 'space': {
      const d = centreDist(f, o, moveReach(o, 'jab', P) + (p.margin || 40));
      const [tx, ty] = clampTarget(S, f, o.x + side * d, o.y + (p.dy || 0));
      steer(f, tx, ty, 0.6);
      return;
    }
    case 'guard': {
      f.cx = 0; f.cy = 0; f.ci = 0;
      return;
    }
    case 'retreat': {
      const W = P.arena.w;
      const tx0 = side < 0 ? Math.max(f.hl + 60, o.x - 520) : Math.min(W - f.hl - 60, o.x + 520);
      const [tx, ty] = clampTarget(S, f, tx0, Math.max(o.y + 60, 180));
      steer(f, tx, ty, 0.8);
      return;
    }
    case 'rise': {
      const [tx, ty] = clampTarget(S, f, o.x + side * centreDist(f, o, 60), o.y + 170 + f.r);
      steer(f, tx, ty, 0.9);
      if (Math.abs(f.y - ty) < 30 && p.t > 0.3) p.t = p.dur;
      return;
    }
    case 'leapfrog': {
      // Back to the edge: go up, then over the top to the other side.
      if (sideOf(f, o) !== p.side0) { p.t = p.dur; return; }
      if (p.stage === 1) {
        const [tx, ty] = clampTarget(S, f, f.x - side * 30, o.y + o.r + f.r + 170);
        steer(f, tx, ty, 1);
        if (f.y > o.y + o.r + f.r + 110) { p.stage = 2; S.events.push({ type: 'leapfrog', t: S.t, tick: S.tick, a: f.idx, b: o.idx }); }
      } else {
        const [tx, ty] = clampTarget(S, f, o.x - side * centreDist(f, o, 40), o.y + o.r + f.r + 90);
        steer(f, tx, ty, 1);
      }
      return;
    }
    case 'cannon': {
      // Straight up for the surface, flat out; the sim takes it from there (cannonLaunch).
      const top = P.arena.h - f.r - 18;
      if (!coastOnly && f.y > top - 30 && f.vy > 150) { cannonLaunch(S, f, o); p.t = p.dur; return; }
      f.cx = clamp((o.x - f.x) / 600, -0.3, 0.3); f.cy = 1; f.ci = 1; f.thrustMul = 1.8;
      return;
    }
    case 'display': {
      f.displaying = true;
      f.ci = 0;
      return;
    }
    case 'escape': {
      if (!coastOnly) { tailflip(S, f, false, flipWouldCross(S, f)); p.t = p.dur; }
      return;
    }
    case 'corner': {
      const W = P.arena.w;
      const lo = S.ring ? S.ring.left + 120 : 170, hi = S.ring ? S.ring.right - 120 : W - 170;
      const [tx, ty] = clampTarget(S, f, side < 0 ? lo : hi, 160);
      steer(f, tx, ty, 0.6);
      f.displaying = dhypot(tx - f.x, ty - f.y) < 60;
      return;
    }
    case 'celebrate': {
      const [tx, ty] = clampTarget(S, f, f.x, P.arena.h * 0.55);
      steer(f, tx, ty, 0.3);
      f.displaying = true;
      return;
    }
  }
  void dt;
}

// Will the move arrive with the opponent inside its reach? Allows for the
// closing speed over the wind-up. Recklessness starts early; patience waits.
function inRange(S, f, o, name, g, reach) {
  const A = S.P.ai, T = f.tend, mv = S.P.moves[name];
  const dx = o.x - f.x, dy = o.y - f.y, d = dhypot(dx, dy) || 1;
  const closing = ((f.vx - o.vx) * dx + (f.vy - o.vy) * dy) / d;
  const wt = mv.windup * windupScale(f);
  const gPred = g - clamp(closing, -300, 600) * wt * 0.8;
  // "Get in there" from the corner: it lets fly a touch sooner.
  const early = 1 + A.rangeEarly * T.recklessness - 0.12 * T.patience + 0.25 * (nudge(S, f).fwd - 1);
  return gPred <= reach * 0.9 * early && g <= reach * 1.7;
}

// Moves v1, the Seabed Spike: get above the flying body (a leap after it), then strike straight down.
function pursueSpike(S, f, o, p, coastOnly) {
  const P = S.P, mv = P.moves.spike, g = gapBetween(f, o), reach = moveReach(f, 'spike', P);
  if (!coastOnly && !p.leapt && o.state === 'tumble' && g > reach * 1.6 && o.y > f.y - 40) { p.leapt = true; airLeap(S, f, o, 90); return; }
  if (!coastOnly && f.y > o.y - 20 && g < reach * 1.3 && f.sta >= mv.sta * 0.8) { startMove(S, f, o, 'spike'); f.thrustMul = 1; p.t = p.dur; return; }
  // Came up short, underneath it: hit it on the way instead (a juggle).
  if (!coastOnly && p.leapt && o.state === 'tumble' && g < moveReach(f, 'jab', P) * 1.2) { startMove(S, f, o, f.sp.moves.uppercut ? 'uppercut' : 'jab'); f.thrustMul = 1; p.t = p.dur; return; }
  const lead = 0.25;
  const [tx, ty] = clampTarget(S, f, o.x + o.vx * lead - f.facing * 10, o.y + o.vy * lead + o.r + f.r + 40);
  steer(f, tx, ty, 1);
  f.thrustMul = 1.7;
}

function pursuitMove(S, f, o) {
  const opts = [];
  if (S.mv && o.state === 'tumble' && o.y > o.r + 90 && f.sta > S.P.moves.spike.sta) opts.push([(0.4 + f.tend.aerial + 0.3 * f.tend.showboat) * 1.1 * S.mv.freq, 'spike']);
  for (const name of ['uppercut', 'haymaker', 'jab', 'snap', 'grab']) {
    let w = f.sp.moves[name] || 0;
    if (!w || f.sta < S.P.moves[name].sta) continue;
    if (name === 'uppercut') w *= f.y < o.y - 10 ? 2.2 : 0.6;
    if (name === 'haymaker') w *= 1.4;
    if (name === 'grab') w *= 0.5 + f.tend.grappling;
    if (S.mv && o.state === 'tumble' && (name === 'jab' || name === 'uppercut')) w *= 2.2; // moves v1: quick ones keep a body up
    opts.push([w, name]);
  }
  return S.rng.weighted(opts) || 'jab';
}

// The opponent should be roughly in front of the claws, not over our head.
function forwardOk(f, o) {
  const c = capsule(f), oc = capsule(o);
  const q = segSeg(c.x1, c.y1, c.x1, c.y1, oc.x1, oc.y1, oc.x2, oc.y2);
  const dx = q.cx2 - c.x1, dy = q.cy2 - c.y1;
  const d = dhypot(dx, dy) || 1;
  return (dx * c.ax + dy * c.ay) / d > 0.35 || d < f.r;
}

// What to do with an opponent once we have hold of it.
// Can a throw from here carry the opponent over the line? 0..1.
function lineReach(S, a, d) {
  if (!S.ring) return 0;
  const P = S.P, G = P.grapple;
  const carry = Math.min(throwCapH(d, P), throwSpeed(a, d, P) * G.kinds.throw.speed) * P.ring.sling * P.ring.throwTravel;
  return clamp(1 - (edgeRoom(S, d) - Math.max(P.ring.throwOutRange, carry)) / 250, 0, 1);
}

export function holdChoice(S, a, d) {
  const P = S.P, T = a.tend, n = nudge(S, a), H = a.sp.hold;
  const tv = throwSpeed(a, d, P);
  const lift = slamLift(a, d, P);
  const line = lineReach(S, a, d);
  const opts = [
    [(0.5 + T.recklessness) * (tv / 900) * n.up * H.throw * (1 + P.ring.huntBoost * line), 'throw'],
    [(0.3 + T.grappling) * H.suplex * n.down * (1 - 0.5 * line), 'suplex'],
    [(0.2 + T.aerial) * H.launch * n.up * (1 - 0.5 * line), 'launch'],
    [(0.2 + T.patience * 0.4) * H.squeeze * (1 + 0.5 * (n.down - 1)) * (1 - 0.6 * line), 'squeeze'],
    [0.04, 'release'],
  ];
  if (lift > P.grapple.slamMinLift) opts.push([(0.3 + T.grappling) * 1.2 * H.slam * n.down * clamp(lift / 400, 0.4, 1.5), 'slam']);
  if (S.mv) movesV1Holds(S, a, d, opts, tv, lift, line);
  return S.rng.weighted(opts);
}

// Moves v1: the new throws join the old ones. A shrimp can only really throw a lobster that is already
// badly softened (the author's ruling); until then it can only squeeze or let go.
const THROWS = new Set(['throw', 'suplex', 'launch', 'slam', 'hammer', 'susan', 'powerbomb', 'chain', 'bowl', 'breach']);
function movesV1Holds(S, a, d, opts, tv, lift, line) {
  const P = S.P, M = P.mv1, W = M.hold[a.species], T = a.tend, n = nudge(S, a), k = S.mv.freq;
  const show = 0.3 + T.showboat + 0.5 * T.recklessness;
  for (const o of opts) if (o[1] === 'launch') o[0] *= (1.4 + T.aerial * 2.5) * k; // the way into the Air Juggle
  opts.push([show * W.hammer * k * n.up * clamp(tv / 900, 0.3, 1.5) * (1 + 0.5 * line), 'hammer']);
  opts.push([(0.15 + T.showboat) * W.susan * k * clamp(tv / 900, 0.3, 1.5), 'susan']);
  if (lift > P.grapple.slamMinLift) opts.push([(0.3 + T.grappling + 0.4 * T.showboat) * W.powerbomb * k * n.down * clamp(lift / 400, 0.4, 1.5), 'powerbomb']);
  opts.push([(0.3 + T.grappling) * W.chain * k * n.down, 'chain']);
  if (d.species === 'shrimp') opts.push([show * W.bowl * k, 'bowl']);
  opts.push([(0.1 + T.aerial + 0.3 * T.showboat) * W.breach * k * n.up * clamp(tv / 1100, 0.2, 1.4), 'breach']);
  if (a.species === 'shrimp' && d.species === 'lobster') {
    if (softness(d) < M.upsetSoft) { for (const o of opts) if (THROWS.has(o[1])) o[0] = 0; }
    else for (const o of opts) if (o[1] === 'throw' || o[1] === 'hammer') o[0] += 0.6; // the upset: it goes for it
  }
}

// After a squeeze: finish it.
export function holdFollow(S, a, d) {
  const tv = throwSpeed(a, d, S.P), H = a.sp.hold, T = a.tend;
  const line = lineReach(S, a, d);
  const opts = [
    [(0.6 + tv / 1200) * H.throw * (1 + S.P.ring.huntBoost * line), 'throw'],
    [(0.3 + T.grappling) * H.suplex, 'suplex'],
    [(0.2 + T.aerial) * H.launch, 'launch'],
    [0.15, 'release'],
  ];
  if (S.mv) movesV1Holds(S, a, d, opts, tv, -1e9, line);
  return S.rng.weighted(opts);
}
