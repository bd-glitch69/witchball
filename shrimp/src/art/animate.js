// Procedural animation: the combat state drives the pose, never the reverse.
// targetPose() reads a fighter (or a lab stand-in with the same fields) and
// returns pose channels; Animator eases toward them with per-channel springs,
// adds the cycles (legs, swimmerets, antennae, breathing) and hit flinches.
// Rendering only: nothing here touches the simulation.

import { speciesRest, clawKind } from './species.js';

const CH = ['curl', 'fan', 'nS', 'nE', 'nW', 'nO', 'fS', 'fE', 'fW', 'fO', 'legSw', 'tuck', 'antL', 'flip', 'limp'];

function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

// How far a claw may turn from the reference art's own rest pose. The claws are
// cut-outs of one drawing: a big crusher swung too far reads as pasted over the
// head (raised) or hanging through the legs (dropped). Shrimp arms are thin and
// take any angle. [arm min, arm max] on the shoulder, [min, max] on the elbow,
// in channel units relative to rest (negative raises).
const POSE_LIMITS = {
  lobster: { arm: [-0.62, 0.35], farArm: [-0.35, 0.35], palm: [-0.85, 0.4] },
  crayfish: { arm: [-0.45, 0.45], farArm: [-0.35, 0.45], palm: [-0.55, 0.5] },
};
function limitClaws(P, species, R) {
  const L = POSE_LIMITS[species];
  if (!L) return;
  const lim = (v, r, [lo, hi]) => Math.min(r + hi, Math.max(r + lo, v));
  P.nS = lim(P.nS, R.nS, L.arm); P.fS = lim(P.fS, R.fS, L.farArm || L.arm);
  P.nE = lim(P.nE, R.nE, L.palm); P.fE = lim(P.fE, R.fE, L.palm);
}

// v: { species, state, move, st, sdur, vx, vy, guard, grounded, displaying, sta, staMax, hold, heldPhase, celebrating }
export function targetPose(v, t) {
  const R = speciesRest(v.species);
  const P = { curl: 0, fan: 0.25, nS: R.nS, nE: R.nE, nW: 0, nO: 0.15, fS: R.fS, fE: R.fE, fW: 0, fO: 0.1, legSw: 0.5, tuck: 0, antL: 0, flip: 0, limp: 0, beat: 0, fast: 0 };
  const u = clamp01(v.sdur > 0 ? v.st / v.sdur : 0);
  const speed = Math.hypot(v.vx || 0, v.vy || 0);
  const shrimp = clawKind(v.species) === 'snapper';
  // Claws folded back along the body: arms dropped a little, forearms folded
  // hard back so the palms lie against the curled tail.
  const drop = clawKind(v.species) === 'crusher' ? -0.45 : 0.45; // the crusher's claws are too big to drop: raise them
  const tuckClaws = () => {
    if (shrimp) { P.nS = R.nS + drop; P.nE = 2.3; P.fS = R.fS + drop + 0.05; P.fE = 2.3; }
    else { P.nS = R.nS - 0.3; P.nE = R.nE + 0.45; P.fS = R.fS - 0.25; P.fE = R.fE + 0.45; } // claws drawn in close under the chin
    P.nO = 0; P.fO = 0;
  };
  switch (v.state) {
    case 'free':
    case 'turn':
      if (v.grounded) { P.legSw = 1; }
      else if (speed > 140) { P.legSw = 0.3; P.tuck = 0.35; P.fan = 0.55; P.beat = Math.sin(t * 9) * 0.12; }
      if (v.state === 'turn') P.curl = 0.25;
      if (v.guard > 0) { P.nS = -0.55; P.nE = -1.55; P.nO = 0; P.fS = -0.4; P.fE = -1.45; P.fO = 0; P.curl = 0.3; P.tuck = 0.3; P.fast = 1; }
      if (v.displaying || v.celebrating) { P.nS = -1.15; P.nE = -0.35; P.nO = 1; P.fS = -0.95; P.fE = -0.3; P.fO = 1; P.fan = 1; P.antL = -0.3; P.nW = Math.sin(t * 7) * 0.25; }
      if (v.staMax && v.sta < v.staMax * 0.15) { P.nS += 0.35; P.fS += 0.35; P.legSw *= 0.5; }
      break;
    case 'windup':
      P.fast = 1;
      switch (v.move) {
        case 'jab': P.nS = 0.4; P.nE = -1.0; P.nO = 0.35; break;
        case 'haymaker': P.nS = -1.65; P.nE = -0.35 - 0.3 * u; P.nO = 0.65; P.curl = 0.15; P.fS = 0.9; break;
        case 'uppercut': P.nS = 1.7; P.nE = 0.45; P.nO = 0.45; P.curl = 0.35 * u; P.tuck = 0.3; break;
        case 'snap': P.nS = 0.25; P.nE = -0.3; P.nO = 1; P.nW = -0.15 * u; break;
        case 'grab': P.nS = 0.12; P.nE = -0.1; P.nO = 1; P.fS = 0.22; P.fE = -0.1; P.fO = 1; break;
        case 'charge': P.curl = 0.55 * u; P.tuck = 0.7; P.nS = 0.25; P.nE = 0.05; P.nO = 0; P.fS = 0.3; P.fE = 0.05; P.fan = 0.9; break;
      }
      break;
    case 'strike':
      P.fast = 1;
      switch (v.move) {
        case 'jab': P.nS = 0.05; P.nE = -0.05; P.nO = 0.1; break;
        case 'haymaker': P.nS = 0.55; P.nE = -0.15; P.nO = 0.15; P.fS = 1.0; break;
        case 'uppercut': P.nS = -1.25; P.nE = -0.55; P.nO = 0.2; P.curl = -0.1; break;
        case 'snap': P.nS = 0.15; P.nE = -0.08; P.nO = 0; P.nW = 0.12; break;
        case 'grab': P.nS = 0.0; P.nE = 0.0; P.nO = 0.9; P.fS = 0.05; P.fE = 0; P.fO = 0.9; break;
      }
      break;
    case 'dash':
      P.fast = 1; P.nS = 0.12; P.nE = 0; P.nO = 0; P.fS = 0.18; P.fE = 0; P.fO = 0; P.tuck = 0.85; P.fan = 0.9; P.legSw = 0;
      P.beat = Math.sin(t * 20) * 0.35;
      break;
    case 'recover': P.curl = 0.05; break;
    case 'stagger':
      P.nS = -0.85; P.nE = 0.8; P.nO = 0.85; P.fS = -0.6; P.fE = 0.7; P.fO = 0.8; P.curl = 0.28; P.antL = 0.45; P.fast = 1;
      break;
    case 'tailflip':
      // The escape: a full-body flex of the tail, legs and claws pulled in.
      P.curl = Math.sin(u * Math.PI) * 1.05; P.fan = 1; P.tuck = 1; tuckClaws(); P.fast = 2;
      break;
    case 'tumble':
      P.curl = 1; P.tuck = 1; tuckClaws(); P.fan = 0.1; P.antL = 0.3; P.fast = 1;
      break;
    case 'stunned':
      P.curl = 0.22; P.nS = 1.15; P.nE = 0.6; P.nO = 0.5; P.fS = 1.25; P.fE = 0.6; P.fO = 0.5; P.legSw = 0.12; P.limp = 1; P.antL = 0.6;
      break;
    case 'down':
      // Knocked down: slumped belly-down on the sand, claws flopped forward, feelers
      // drooping, tail half curled, legs twitching now and then (7 Dec: was a curled ball on its back).
      P.curl = 0.4; P.tuck = 0.15; P.fan = 0; P.limp = 1; P.antL = 0.95;
      P.nS = 0.6; P.nE = 0.3; P.nO = 0.65; P.fS = 0.75; P.fE = 0.35; P.fO = 0.6;
      P.legSw = 0.06 + 0.5 * Math.pow(Math.max(0, Math.sin(t * 2.3)), 12);
      break;
    case 'getup': P.curl = 0.3; P.legSw = 1.3; break;
    case 'ko':
      P.flip = 1; P.curl = 0.12; P.tuck = 0; P.legSw = 0.25; P.nS = 1.0; P.nE = 0.8; P.nO = 0.6; P.fS = 1.1; P.fE = 0.8; P.fO = 0.6; P.limp = 1; P.antL = 0.7; P.fan = 0;
      break;
    case 'hold': {
      const ph = v.hold ? v.hold.phase : 'grip';
      P.fast = 1; P.nS = 0.08; P.nE = -0.15; P.nO = 0.04; P.fS = 0.14; P.fE = -0.15; P.fO = 0.04;
      if (ph === 'squeeze') { P.nW = Math.sin(t * 30) * 0.06; P.curl = 0.15; }
      if (ph === 'spin') {
        P.fan = 1; P.beat = Math.sin(t * 22) * 0.3; P.tuck = 0.6;
        const k = clamp01(v.hold.pdur ? v.hold.pt / v.hold.pdur : 0);
        // Suplex: the holder arches back, claws over its head. Launch: it gathers
        // low, then drives the claws up through the release.
        if (v.hold.kind === 'suplex') { P.curl = -0.12 - 0.2 * k; P.nS = -0.6 - 0.6 * k; P.fS = -0.5 - 0.6 * k; P.nE = -0.25; P.fE = -0.25; P.fan = 0.6; }
        else if (v.hold.kind === 'launch') { P.curl = 0.35 * (1 - k); P.nS = 0.35 - 1.5 * k; P.fS = 0.35 - 1.4 * k; P.nE = -0.2; P.fE = -0.2; }
      }
      if (ph === 'rise') { P.nS = -0.45; P.fS = -0.4; P.fan = 1; P.beat = Math.sin(t * 16) * 0.3; }
      if (ph === 'dive') { P.nS = 0.55; P.fS = 0.55; P.curl = 0.3; }
      break;
    }
    case 'scrap':
      // All claws and legs: a flailing tangle.
      P.fast = 2;
      P.curl = 0.35 + 0.45 * Math.sin(t * 13); P.tuck = 0.3 + 0.3 * Math.sin(t * 9 + 1);
      P.nS = Math.sin(t * 17) * 1.3; P.nE = 0.4 + Math.sin(t * 23 + 1) * 1.1; P.nO = 0.5 + 0.5 * Math.sin(t * 29);
      P.fS = Math.sin(t * 19 + 2) * 1.3; P.fE = 0.4 + Math.sin(t * 21 + 3) * 1.1; P.fO = 0.5 + 0.5 * Math.sin(t * 31 + 1);
      P.legSw = 1.6; P.fan = 0.5 + 0.5 * Math.sin(t * 15); P.antL = 0.7;
      break;
    case 'held':
      P.curl = 0.3 + 0.3 * Math.sin(t * 11); P.nS = -0.6 + 0.5 * Math.sin(t * 13); P.nE = 0.3; P.nO = 0.9;
      P.fS = -0.4 + 0.5 * Math.sin(t * 12 + 1); P.fO = 0.9; P.legSw = 1.6; P.antL = 0.3;
      // Being swung: balled up, claws folded in (the curled pose).
      if (v.heldPhase === 'spin') { P.curl = 0.85; P.tuck = 1; tuckClaws(); P.legSw = 0.4; P.fast = 1; }
      break;
  }
  if (shrimp && v.state === 'free' && !v.guard && !v.displaying) P.nO = 0.25 + 0.1 * Math.sin(t * 2.3); // the snapper ticks
  limitClaws(P, v.species, R);
  return P;
}

// Ragdoll: every pose channel is a damped spring toward its target. Normally
// stiff and well damped (it just eases), but a hit kicks the limbs and goes loose
// for a moment, and a tumbling body goes floppy and lets the spin throw its
// claws, tail and antennae about. Rendering only.
const RAG = {
  // channel: [min, max, inertia (how much body spin flings it), kick from a hit at the front]
  curl: [-0.45, 1.15, 0.5, 0.9], fan: [0, 1, 0, 0.4], tuck: [0, 1, 0.2, 0.3], legSw: [0, 1.8, 0, 0], antL: [-0.5, 1.2, 1.0, 1.4],
  nS: [-2.1, 2.1, 1.0, -2.2], nE: [-1.8, 2.5, 0.8, 2.0], nW: [-0.6, 0.6, 0.4, 0.5], nO: [0, 1, 0, 0.8],
  fS: [-2.1, 2.1, 1.0, -1.8], fE: [-1.8, 2.5, 0.8, 1.7], fW: [-0.6, 0.6, 0.4, 0.4], fO: [0, 1, 0, 0.6],
  limp: [0, 1, 0, 0],
};
const RAG_KEYS = Object.keys(RAG);

export class Animator {
  constructor() { this.ch = null; this.vel = {}; this.loose = 0; this.flinchK = 0; this.time = Math.random() * 10; }

  flinch(k = 1) { this.flinchT = Math.max(this.flinchT || 0, k); }

  // A hit: the limbs whip away from the blow and the joints go loose for a moment.
  // front: +1 struck from the front (claws thrown back), -1 from behind.
  kick(k = 1, front = 1, r = 0.5) {
    this.loose = Math.min(1, this.loose + 0.5 + 0.4 * k);
    for (const c of RAG_KEYS) {
      const kv = RAG[c][3];
      if (!kv) continue;
      this.vel[c] = (this.vel[c] || 0) + kv * k * 9 * front * (0.7 + 0.6 * ((r * (c.length + 3) * 7.13) % 1));
    }
  }

  // Returns channels ready for the rig. dt in seconds of sim time.
  update(v, dt, look = 0) {
    this.time += dt;
    const t = this.time;
    const T = targetPose(v, t);
    if (!this.ch) {
      this.ch = { legA: 0, swim: 0 };
      for (const k of CH) this.ch[k] = T[k];
    }
    const C = this.ch;
    const slow = 1 - Math.exp(-dt * 2.5);
    C.flip += (T.flip - C.flip) * slow;
    // Looseness: a hit, a tumble, a scrap or a limp body.
    const floppy = v.state === 'tumble' ? 0.75 : v.state === 'scrap' ? 0.5 : v.state === 'ko' ? 0.95 : v.state === 'stunned' || v.state === 'down' ? 0.6 : 0;
    this.loose = Math.max(floppy, this.loose * Math.exp(-dt * 3));
    // Inertia (7 Dec): the limbs feel the body's real changes of speed. Shoved
    // backward, claws and feelers fly forward; lifted, they lag down. No canned clip.
    const W = v.wobble ?? 1;
    if (W > 0 && this.pvx !== undefined && v.state !== 'held' && v.state !== 'scrap') {
      const df = ((v.vx || 0) - this.pvx) * (v.facing || 1), du = (v.vy || 0) - this.pvy;
      const jolt = Math.abs(df) + Math.abs(du);
      if (jolt > 2) {
        for (const k of RAG_KEYS) {
          const [, , inertia, kick] = RAG[k];
          this.vel[k] = (this.vel[k] || 0) + Math.max(-14, Math.min(14, (-df * kick * 0.011 + du * inertia * 0.009) * W));
        }
        this.loose = Math.max(this.loose, Math.min(0.85, jolt / 500 * W));
      }
    }
    this.pvx = v.vx || 0; this.pvy = v.vy || 0;
    const w0 = T.fast === 2 ? 26 : T.fast ? 20 : 9;
    const w = w0 * (1 - 0.65 * this.loose), zeta = 1 - 0.8 * this.loose;
    // Integrate in small steps so the springs stay stable at any playback speed.
    const nSub = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / nSub;
    for (let s = 0; s < nSub; s++) {
      for (const k of RAG_KEYS) {
        const [lo, hi, inertia] = RAG[k];
        let vk = this.vel[k] || 0;
        let acc = w * w * (T[k] - C[k]) - 2 * zeta * w * vk;
        // A spinning body flings its loose parts outward, lagging behind the spin.
        if (this.loose > 0.05 && inertia) acc += -(v.spinRate || 0) * 6 * inertia * this.loose * Math.cos(t * 3 + k.length);
        // Out cold: every loose part dangles and sways, trailing the body as it floats up.
        if (v.state === 'ko' && inertia) acc += inertia * (10 * Math.sin(t * (1.2 + inertia) + k.length * 1.7) - 0.05 * (v.vy || 0));
        vk += acc * h;
        let x = C[k] + vk * h;
        if (x < lo) { x = lo; vk = Math.abs(vk) * 0.3; }
        if (x > hi) { x = hi; vk = -Math.abs(vk) * 0.3; }
        C[k] = x; this.vel[k] = vk;
      }
    }
    const speed = Math.hypot(v.vx || 0, v.vy || 0);
    C.legA += dt * (3 + speed / 30) * (v.state === 'held' ? 3 : 1);
    C.swim += dt * (5 + speed / 18);
    C.beat = T.beat;
    C.antA = Math.sin(t * 1.6 + (v.idx || 0) * 2) * (1 - C.limp * 0.7) + Math.sin(t * 3.7) * 0.3;
    C.breathe = Math.sin(t * 2.2);
    C.look = look * (1 - C.limp);
    // A hit makes the whole animal flinch: claws thrown back, tail snapped in.
    // Eased in over a few frames (not a one-frame jump), then out.
    this.flinchT = (this.flinchT || 0) * Math.exp(-dt * 7);
    this.flinchK += (this.flinchT - this.flinchK) * (1 - Math.exp(-dt * 35));
    if (this.flinchK > 0.01) {
      const k = this.flinchK;
      C.nS -= 0.5 * k; C.nE += 0.5 * k; C.fS -= 0.35 * k; C.curl += 0.3 * k; C.antL += 0.4 * k;
    }
    return C;
  }
}

// A lab stand-in: everything targetPose reads, for a named pose.
export const LAB_POSES = [
  ['idle', { state: 'free' }],
  ['swim', { state: 'free', vx: 260 }],
  ['walk', { state: 'free', grounded: true }],
  ['guard', { state: 'free', guard: 1 }],
  ['display', { state: 'free', displaying: true }],
  ['jab', { state: 'windup', move: 'jab', cycle: ['windup', 'strike'] }],
  ['haymaker', { state: 'windup', move: 'haymaker', cycle: ['windup', 'strike'] }],
  ['uppercut', { state: 'windup', move: 'uppercut', cycle: ['windup', 'strike'] }],
  ['snap', { state: 'windup', move: 'snap', cycle: ['windup', 'strike'] }],
  ['grab', { state: 'windup', move: 'grab', cycle: ['windup', 'strike'] }],
  ['charge', { state: 'windup', move: 'charge', cycle: ['windup', 'dash'] }],
  ['hold', { state: 'hold', hold: { phase: 'squeeze' } }],
  ['throw spin', { state: 'hold', hold: { phase: 'spin' } }],
  ['slam rise', { state: 'hold', hold: { phase: 'rise' } }],
  ['held', { state: 'held' }],
  ['hit', { state: 'stagger', flinch: true }],
  ['tail-flip', { state: 'tailflip', loop: 0.5 }],
  ['tumble', { state: 'tumble' }],
  ['knocked down', { state: 'down' }],
  ['stunned', { state: 'stunned' }],
  ['knocked out', { state: 'ko' }],
];
