// Canvas renderer. Reads simulation state and events; never writes to them.
// Its own randomness (bubbles, sand) uses Math.random, which is fine: it
// cannot reach the simulation.

import { TAU, clamp, lerp, wrapAngle } from './util.js';
import { rigFor, BASE_COLORS, prepareArt, eyeOf } from './art/species.js';
import { Animator } from './art/animate.js';
import { makeKit } from './art/rig.js';
import { dressKit } from './art/appearance.js';

const HUD = 120;                 // band above the water

const CORNER = ['#d8343a', '#2f6fdc'];
const CORNER_SOFT = ['#ff8a8a', '#8ab4ff'];

export class Renderer {
  constructor(canvas, P) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.P = P;
    this.W = P.arena.w;
    this.H = P.arena.h + HUD;
    canvas.width = this.W;
    canvas.height = this.H;
    this.parts = [];
    this.pops = [];
    this.shake = 0;
    this.hitstop = 0;
    this.flash = 0;
    this.time = 0;
    this.excite = 0;
    this.ghost = [null, null];
    this.anims = [new Animator(), new Animator()];
    this.kits = [];
    prepareArt();
    this.bg = null;
    this.cam = { x: P.arena.w / 2, y: P.arena.h / 2, z: 1 };
    this.crowd = [];
    for (let i = 0; i < 70; i++) this.crowd.push({ x: Math.random() * this.W, row: Math.random() < 0.5 ? 0 : 1, ph: Math.random() * TAU, s: 0.8 + Math.random() * 0.5, hue: Math.random() * 40 });
    this.crowd.sort((a, b) => a.row - b.row);
  }

  sx(x) { return x; }
  // World -> tank-local canvas units (the camera transform does the rest).
  sy(y) { return this.P.arena.h - y; }

  reset() { this.anims = [new Animator(), new Animator()]; this.kits = []; this.parts = []; this.pops = []; this.disp = []; this.stains = []; this.dump = null; this.shake = 0; this.hitstop = 0; this.flash = 0; this.ghost = [null, null]; this.airZ = 1; this.refX = null; this.popQ = []; }

  // ------------------------------------------------------------ events -> effects
  onEvents(events, S, speed) {
    const allowStop = speed <= 2;
    this.mvWords = !!S.mv;
    for (const e of events) {
      switch (e.type) {
        case 'hit': {
          if (this.anims && e.b >= 0) {
            // Ragdoll kick: the struck body's limbs whip away from the blow.
            const d = S.fighters[e.b], a = S.fighters[e.a];
            const fromFront = (a.x - d.x) * d.facing > 0 ? 1 : -1;
            this.anims[e.b].kick(Math.min(1.4, 0.4 + (e.dmg || 0) / 8 + (e.dv || 0) / 900), fromFront, this.rngLook());
          }
          if (e.b >= 0) this.bleed(e.x, e.y, e.dmg || 1, S.fighters[e.b].x - S.fighters[e.a].x, e.scrap ? 0.6 : 1);
          if (e.b >= 0) this.thump(e, S, e.scrap ? 0.55 : 1, allowStop);
          if (e.scrap) {
            this.burst(e.x, e.y, 5, 160, '#fff8d0', 'spark');
            if (e.big && Math.random() < 0.5) this.pop(e.x, e.y + 30, pick(['POW!', 'BIFF!', 'ZOK!', 'WHAP!', 'SMACK!', 'KAPOW!']), '#fff', 20 + e.dmg * 2);
            break;
          }
          const big = e.big;
          this.burst(e.x, e.y, big ? 18 : 7, big ? 260 : 140, '#fff8d0', 'spark');
          this.bubbles(e.x, e.y, big ? 14 : 5, 120);
          if (big) { this.shake = Math.max(this.shake, 10 + e.dmg); if (allowStop) this.hitstop = Math.max(this.hitstop, 0.11); this.excite += 0.5; }
          if (e.counter) this.pop(e.x, e.y + 40, 'COUNTER!', '#ffd34d', 30);
          else if (big) this.pop(e.x, e.y + 40, pick(['THWACK!', 'CLONK!', 'WHAM!', 'KRAK!', 'BONK!']), '#fff', 34);
          if (e.stunned) this.pop(e.x, e.y + 70, 'WHILE IT\'S DIZZY!', '#ffb14d', 18);
          else if (e.juggle && big && !S.mv) this.pop(e.x, e.y + 70, 'AIR JUGGLE!', '#9fe6ff', 20);
          break;
        }
        case 'block':
          this.burst(e.x, e.y, 6, 120, '#aee4ff', 'spark');
          this.pop(e.x, e.y + 34, 'BLOCKED', '#aee4ff', 18);
          break;
        case 'snap':
          this.ring(e.x, e.y, 10, 130, '#ffffff', 0.35);
          this.ring(e.x, e.y, 4, 70, '#fff4a0', 0.25);
          this.burst(e.x, e.y, 10, 200, '#fffbe0', 'spark');
          this.bubbles(e.x, e.y, 16, 160);
          this.pop(e.x, e.y + 36, 'CRACK!', '#fff4a0', 32);
          this.flash = Math.max(this.flash, 0.35);
          this.shake = Math.max(this.shake, 6);
          break;
        case 'windup':
          if (e.move === 'haymaker' || e.move === 'uppercut' || e.move === 'snap') this.glint(e.a, S);
          break;
        case 'dash':
          this.bubbles(e.x, e.y, 10, 90);
          break;
        case 'tailflip':
          this.bubbles(e.x, e.y, 14, 160);
          break;
        case 'grab':
          this.pop(e.x, e.y + 40, 'GOT HIM!', '#ffd0a0', 22);
          this.bubbles(e.x, e.y, 6, 80);
          break;
        case 'throw': {
          let word = e.slam ? 'DOWN YOU GO!' : e.kind === 'suplex' ? 'SUPLEX!' : e.kind === 'launch' ? 'LAUNCHED!' : e.turns >= 2 ? 'GIANT SWING!' : e.forLine ? 'OUT YOU GO!' : 'HEAVE!';
          if (S.mv) word = e.upset ? 'THE UPSET!' : e.kind === 'hammer' ? 'HAMMER THROW!' : e.kind === 'susan' ? 'AND RELEASE!' : e.kind === 'bowl' ? 'BOWLING BALL!' : e.kind === 'breach' ? 'UP AND UP!' : e.chain >= 3 ? 'THE FULL CHAIN!' : word;
          const big = e.speed > 900;
          this.pop(S.fighters[e.b].x, S.fighters[e.b].y + 50, word, e.kind === 'launch' ? '#9fe6ff' : '#ffe08a', big ? 34 : 26);
          this.bubbles(S.fighters[e.b].x, S.fighters[e.b].y, big ? 30 : 18, big ? 320 : 200);
          if (big) { this.shake = Math.max(this.shake, 10); this.ring(S.fighters[e.b].x, S.fighters[e.b].y, 12, 260, '#ffffff', 0.4); }
          this.excite += big ? 1 : 0.4;
          break;
        }
        case 'scrap':
          this.pop(e.x, e.y + 90, 'SCRAP!', '#ffb36b', 40);
          this.bubbles(e.x, e.y, 26, 260);
          this.sand(e.x, Math.max(0, e.y - 80), 10, 300);
          this.shake = Math.max(this.shake, 12);
          this.excite += 1;
          break;
        case 'scrapend': {
          const big = e.speed > 700;
          this.pop(e.x, e.y + 70, big ? 'SENT FLYING!' : 'FLUNG!', '#ffe08a', big ? 34 : 26);
          this.bubbles(e.x, e.y, 20, 240);
          if (big) this.shake = Math.max(this.shake, 12);
          this.excite += big ? 1 : 0.5;
          break;
        }
        case 'combo':
          this.pop(e.x, e.y + 95, S.mv ? `${WORDS[e.n] || 'A HUGE'} PIECE COMBO!` : `${e.n} PIECE COMBO!`, '#ff9a5a', 18 + Math.min(16, e.n * 3));
          this.excite += 0.3 * e.n;
          break;
        case 'slam':
          this.sand(e.x, 0, 40, e.speed);
          this.ring(e.x, 4, 10, 220, '#e8d3a0', 0.5);
          this.pop(e.x, 110, 'SLAM!', '#ffcf5a', 48);
          this.shake = Math.max(this.shake, 26);
          if (allowStop) this.hitstop = Math.max(this.hitstop, 0.16);
          this.excite += 1;
          break;
        case 'impactfx': {
          const sp = e.speed;
          if (e.surface === 'floor') this.sand(e.x, 0, Math.min(30, sp / 30), sp);
          else if (e.surface === 'surface') this.splash(e.x, sp);
          else this.wallCrack(e.x, e.y, sp);
          if (sp > 450) this.shake = Math.max(this.shake, sp / 45);
          break;
        }
        case 'wallhit':
          if (e.dmg > 4) this.pop(e.x === 0 ? e.x + 90 : e.x === this.W ? e.x - 90 : e.x, e.y + 60, e.selfInflicted ? 'OOF.' : 'SPLAT!', '#ffffff', 28);
          if (e.dmg > 8 && allowStop) this.hitstop = Math.max(this.hitstop, 0.12);
          this.excite += e.dmg / 12;
          break;
        case 'ram':
          this.burst(e.x, e.y, 14, 220, '#fff', 'spark');
          this.bubbles(e.x, e.y, 12, 140);
          if (e.dmg > 4) { this.pop(e.x, e.y + 40, 'BOOF!', '#fff', 30); this.shake = Math.max(this.shake, 8 + e.dmg); }
          if (e.b >= 0 && e.a >= 0 && e.dmg > 1) this.thump(e, S, 0.8, allowStop);
          break;
        case 'bump':
          this.bubbles(e.x, e.y, 3, 60);
          break;
        case 'stunned':
          this.pop(e.x, e.y + 60, 'DAZED', '#d0b0ff', 20);
          break;
        case 'knockdown':
          this.bleed(e.x, e.y, 14, 0, 1.4);
          this.pop(e.x, e.y + 80, 'KNOCKDOWN!', '#ff6a5a', 40);
          this.flash = Math.max(this.flash, 0.5);
          this.excite += 1.5;
          break;
        case 'escape':
          this.pop(e.x, e.y + 40, 'FREE!', '#b8ffcf', 22);
          this.bubbles(e.x, e.y, 12, 140);
          break;
        case 'armor':
          this.pop(S.fighters[e.a].x, S.fighters[e.a].y + 60, 'SHRUGS IT OFF', '#c9d6ff', 16);
          break;
        case 'ringout': {
          this.pop(e.x, e.y + 90, e.both ? 'DOUBLE RING-OUT!' : 'RING OUT!', '#ffd24a', 46);
          this.flash = Math.max(this.flash, 0.7);
          this.shake = Math.max(this.shake, 16);
          this.excite += 2.5;
          this.ringFlash = { side: e.side || 0, t: 0 };
          this.bubbles(e.x, e.y, 30, 260);
          break;
        }
        case 'scramble':
          this.pop(e.x, e.y + 55, 'SCRAMBLE!', '#ffe08a', 22);
          this.bubbles(e.x, e.y, 10, 160);
          this.excite += 0.6;
          break;
        case 'leapfrog':
          this.pop(S.fighters[e.a].x, S.fighters[e.a].y + 50, 'OVER THE TOP!', '#c8f0ff', 20);
          break;
        // Moves v1 (only bouts with the new moves raise these): words, never numbers.
        case 'throwspin':
          if (e.kind === 'hammer') this.pop(S.fighters[e.a].x, S.fighters[e.a].y + 80, 'BY THE TAIL!', '#ffe08a', 24);
          else if (e.kind === 'susan') this.pop(S.fighters[e.a].x, S.fighters[e.a].y + 80, 'THE LAZY SUSAN!', '#ffd0f0', 26);
          else if (e.chain === 2) this.pop(S.fighters[e.a].x, S.fighters[e.a].y + 80, 'AGAIN!', '#ffcf5a', 30);
          else if (e.chain >= 3) this.pop(S.fighters[e.a].x, S.fighters[e.a].y + 80, 'AND AGAIN!!', '#ff9a5a', 36);
          break;
        case 'feint':
          if (e.baited) this.pop(e.x, e.y + 60, 'DUMMY!', '#ffd0a0', 24);
          break;
        case 'feintread':
          this.pop(S.fighters[e.a].x, S.fighters[e.a].y + 60, 'NOT BUYING IT', '#c9d6ff', 16);
          break;
        case 'clawcatch':
          this.pop(e.x, e.y + 50, 'CAUGHT!', '#ffcf5a', 36);
          this.burst(e.x, e.y, 14, 200, '#fff8d0', 'spark');
          this.flash = Math.max(this.flash, 0.3);
          if (this.P.fx) this.hitstop = Math.max(this.hitstop, 0.1);
          break;
        case 'catchmiss':
          this.pop(e.x, e.y + 70, e.early ? 'TOO EARLY!' : 'TOO LATE!', '#ff9a8a', 20);
          break;
        case 'swept':
          this.sand(e.x, 0, 22, 420);
          this.pop(e.x, e.y + 60, 'SWEPT!', '#ffe08a', 32);
          break;
        case 'dirty': {
          const w = { poke: 'IN THE EYE!', yank: 'BY THE ANTENNA!', leg: 'LEG PULL!', late: 'LATE!', holdon: 'LET GO!' }[e.kind];
          this.pop(e.x, e.y + 70, w, '#ff8fb0', e.blatant ? 30 : 24);
          if (!e.seen) this.pop(e.x, e.y + 110, 'REF MISSED IT!', '#ffd0dc', 18);
          this.excite += 0.6;
          break;
        }
        case 'tripped':
          this.sand(e.x, 0, 14, 300);
          break;
        case 'refbreak':
          this.pop(S.ref.x, S.ref.y + 45, 'BREAK!', '#ffffff', 22);
          break;
        case 'refwarn':
          this.pop(S.fighters[e.a].x, S.fighters[e.a].y + 120, 'WARNING!', '#ffe08a', 30);
          break;
        case 'refdeduct':
          this.pop(S.fighters[e.a].x, S.fighters[e.a].y + 120, 'POINT OFF!', '#ffb36b', 36);
          this.shake = Math.max(this.shake, 4);
          break;
        case 'refdq':
          this.pop(S.fighters[e.a].x, S.fighters[e.a].y + 130, 'DISQUALIFIED!', '#ff6a5a', 46);
          this.flash = Math.max(this.flash, 0.4);
          break;
        case 'swarm':
          this.pop(e.x, e.y + 80, 'SWARM!', '#ffb36b', 34);
          this.excite += 1;
          break;
        case 'glassflop':
          this.pop(e.x === 0 ? 110 : this.W - 110, e.y + 40, 'SPLAT!', '#ffffff', 34);
          this.wallCrack(e.x, e.y, e.speed);
          this.smears = this.smears || [];
          this.smears.push({ x: e.x, y: e.y, t: 0 });
          this.shake = Math.max(this.shake, 10);
          break;
        case 'leap':
          this.bubbleTrail(e.x, e.y, 14);
          break;
        case 'airjuggle': {
          const w = ['', '', 'JUGGLE!', 'KEEP IT UP!', 'STILL UP!', 'NEVER COMING DOWN!'];
          this.pop(e.x, e.y + 80, w[Math.min(5, e.n)], '#9fe6ff', 22 + Math.min(4, e.n) * 5);
          this.excite += 0.5 * e.n;
          break;
        }
        case 'spike':
          this.pop(e.x, e.y + 60, 'SPIKED!', '#ffcf5a', 40);
          this.ring(e.x, e.y, 10, 160, '#ffffff', 0.35);
          this.shake = Math.max(this.shake, 16);
          if (allowStop) this.hitstop = Math.max(this.hitstop, 0.14);
          break;
        case 'spikeland':
          this.sand(e.x, 0, 50, Math.max(600, e.speed));
          this.foam(e.x, 4, 1.2);
          this.shake = Math.max(this.shake, 22);
          break;
        case 'cannon':
          this.pop(e.x, e.y - 40, 'CANNONBALL!', '#ffe08a', 34);
          this.bubbleTrail(e.x, e.y, 30);
          this.excite += 1;
          break;
        case 'cannonhit':
          this.pop(e.x, e.y + 70, 'DIRECT HIT!', '#ffcf5a', 40);
          this.foam(e.x, e.y, 1);
          this.shake = Math.max(this.shake, 20);
          this.excite += 1.5;
          break;
        case 'susanfall':
          this.pop(e.x, e.y + 60, 'TOO DIZZY!', '#d0b0ff', 24);
          break;
        case 'powerbombhit':
          this.sand(e.x, 0, 60, e.speed * 1.2);
          this.foam(e.x, 4, 1.4);
          this.pop(e.x, 130, 'POWERBOMB!', '#ffcf5a', 50);
          this.shake = Math.max(this.shake, 30);
          if (allowStop) this.hitstop = Math.max(this.hitstop, 0.2);
          this.excite += 1.5;
          break;
        case 'suplexlink':
          this.sand(e.x, 0, 24, 520);
          this.foam(e.x, 4, 0.8);
          this.pop(e.x, 100, e.n === 1 ? 'SUPLEX!' : 'AND ANOTHER!', '#ffcf5a', 34);
          this.shake = Math.max(this.shake, 14);
          if (allowStop) this.hitstop = Math.max(this.hitstop, 0.09);
          this.excite += 0.8;
          break;
        case 'chainbreak':
          this.pop(e.x, e.y + 50, 'BROKE FREE!', '#b8ffcf', 26);
          this.bubbles(e.x, e.y, 14, 160);
          break;
        case 'bowlbounce':
          this.sand(e.x, 0, 10, 300);
          if (e.left === this.P.mv1.bowlBounces - 1) this.pop(e.x, 70, 'BOWLED!', '#ffe08a', 30);
          break;
        case 'breach':
          this.splash(e.x, Math.max(600, e.speed), true);
          this.foam(e.x, this.P.arena.h - 6, 1.2);
          if (!e.own) this.pop(e.x, this.P.arena.h - 60, 'OUT OF THE WATER!', '#cdefff', 34);
          this.excite += 2;
          break;
        case 'splashdown':
          this.splash(e.x, Math.max(500, e.speed), true);
          this.foam(e.x, this.P.arena.h - 6, 1);
          this.bubbleTrail(e.x, this.P.arena.h - 10, 30);
          this.pop(e.x, this.P.arena.h - 70, 'SPLASHDOWN!', '#cdefff', 28);
          break;
        case 'end':
          if (S.result && (S.result.method === 'KO' || S.result.method === 'TKO') && S.result.winner >= 0) {
            const L = S.fighters[1 - S.result.winner];
            this.bleed(L.x, L.y, 22, 0, 2);
            const pq = this.P.fx.poop ?? 1;
            if (pq > 0) this.dump = { idx: L.idx, t: -0.7, dur: 3 * pq, next: 0, plop: false };
          }
          this.excite += 2;
          break;
      }
    }
  }

  rngLook() { return Math.random(); }

  // Blood in water: a spurt of droplets away from the blow that slow at once and
  // smoke out into drifting clouds; the heavier drops sink and stain the sand.
  bleed(x, y, dmg, dir, k = 1) {
    const F = this.P.fx || {}, amt = (F.blood ?? 1) * k;
    if (amt <= 0) return;
    const n = Math.min(40, Math.round((2 + dmg * 1.1) * amt));
    const sx = Math.sign(dir) || (Math.random() < 0.5 ? -1 : 1);
    for (let i = 0; i < n; i++) {
      const a = (Math.random() - 0.5) * 1.6 + (sx > 0 ? 0 : Math.PI) + 0.35 * sx, v = 70 + Math.random() * (120 + dmg * 14);
      this.parts.push({ kind: 'blood', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8 + 40, t: 0, life: 0.5 + Math.random() * 0.6,
        r: 1.2 + Math.random() * 2.4, heavy: Math.random() < 0.18 * Math.min(2, amt), ph: Math.random() * TAU });
    }
    const clouds = Math.min(6, 1 + Math.round(dmg / 6 * amt));
    for (let i = 0; i < clouds; i++) this.cloud(x + (Math.random() - 0.5) * 18, y + (Math.random() - 0.5) * 18, 8 + dmg * 0.8, sx * (10 + Math.random() * 30));
  }

  murk(x, y, r0) {
    if (this.parts.length > 850) return;
    this.parts.push({ kind: 'bloodcloud', rgb: [96, 72, 36], x, y, vx: 0, vy: -4 - Math.random() * 4, t: 0, life: 3 + Math.random() * 2, r0, r1: r0 * (3 + Math.random() * 2), ph: Math.random() * TAU });
  }

  cloud(x, y, r0, vx = 0) {
    if (this.parts.length > 850) return;
    this.parts.push({ kind: 'bloodcloud', x, y, vx, vy: -6 - Math.random() * 6, t: 0, life: 3 + Math.random() * 2.5, r0, r1: r0 * (3 + Math.random() * 2), ph: Math.random() * TAU });
  }

  drawStains(ctx) {
    if (!this.stains || !this.stains.length) return;
    const [r, g, b] = (this.P.fx && this.P.fx.bloodColour) || [150, 14, 26];
    for (const s of this.stains) {
      ctx.fillStyle = `rgba(${r * 0.7 | 0},${g * 0.7 | 0},${b * 0.7 | 0},${s.a})`;
      ctx.beginPath(); ctx.ellipse(this.sx(s.x), this.sy(2.5), s.r, s.r * 0.28, 0, 0, TAU); ctx.fill();
    }
  }

  pop(x, y, text, color, size) {
    if (!this.mvWords) { this.pops.push({ x, y, text, color, size, t: 0, life: 1.0 }); return; }
    // Moves v1, words not numbers: fewer at once, held longer, never on top of each other. A word waits its turn
    // (the bigger first) and is dropped if its moment has passed.
    (this.popQ || (this.popQ = [])).push({ x, y, text, color, size, t: 0, life: 1.7, q: 0 });
  }

  releasePops(dt) {
    const Q = this.popQ;
    if (!Q || !Q.length) return;
    for (const p of Q) p.q += Math.max(dt, 0.004);
    this.popQ = Q.filter((p) => p.q < 0.7 + p.size / 60);
    this.popQ.sort((a, b) => b.size - a.size);
    const live = () => this.pops.filter((p) => p.t < p.life * 0.75).length;
    while (this.popQ.length && live() < 2) {
      const p = this.popQ.shift();
      const w = (q) => q.text.length * q.size * 0.36;
      for (let tries = 0; tries < 6; tries++) {
        const hit = this.pops.find((o) => o.t < o.life && Math.abs(o.x - p.x) < w(o) + w(p) && Math.abs((o.y + o.t * 30) - p.y) < (o.size + p.size) * 0.7);
        if (!hit) break;
        p.y = hit.y + hit.t * 30 + (hit.size + p.size) * 0.75;
      }
      this.pops.push(p);
    }
  }
  // The weight of a landed blow (looks only): a white impact flash, the struck
  // body jolted away from the blow and springing back, shake, and a beat of hitstop.
  // Every hit gets some, scaled by its damage; fx.punch scales the lot.
  thump(e, S, k, allowStop) {
    const pk = (this.P.fx.punch ?? 1) * k, dmg = e.dmg || 1;
    const d = S.fighters[e.b], a = S.fighters[e.a];
    const dir = Math.sign(d.x - a.x) || d.facing * -1;
    const D = this.disp && this.disp[d.idx];
    if (D) {
      const amt = Math.min(46, (7 + dmg * 2.4) * pk); D.ox += dir * amt; D.oy += amt * 0.2;
      // The part that was hit takes the knock (7 Dec): a smack in the face snaps the
      // head up (down, if it came from above); a smack on the tail whips the tail.
      const wb = this.P.fx.wobble ?? 1, pp = D.p ?? d.pitch;
      const s = ((e.x - d.x) * d.facing * Math.cos(pp) + (e.y - d.y) * Math.sin(pp)) / d.hl; // +1 head end, -1 tail end
      const fromAbove = a.y > d.y + 30, up = e.move === 'uppercut' || (!fromAbove && e.y < d.y - 5);
      const pw = Math.min(9, 2.5 + dmg * 0.5) * wb * k;
      if (s > -0.1) D.tv = (D.tv || 0) + (fromAbove ? -1 : 1) * pw * Math.min(1, 0.4 + s);
      if (s < 0.1 && this.anims[d.idx]) { const An = this.anims[d.idx]; An.vel.curl = (An.vel.curl || 0) + (up ? -1 : 1) * pw * 1.3 * Math.min(1, 0.4 - s); An.loose = Math.max(An.loose, 0.6); }
      D.sv = (D.sv || 0) - Math.min(7, 2 + dmg * 0.4) * wb * k;                    // squashed flat by the blow
      if (S.fighters[e.a] && this.disp[a.idx]) { const A = this.disp[a.idx]; A.sv = (A.sv || 0) - 1.5 * wb * k; }
    }
    this.parts.push({ kind: 'impact', x: e.x, y: e.y, vx: 0, vy: 0, t: 0, life: 0.11, r: (20 + dmg * 3.2) * pk, rot: Math.random() * TAU });
    this.shake = Math.max(this.shake, (3 + dmg * 1.2) * pk);
    if (allowStop && k >= 0.8) this.hitstop = Math.max(this.hitstop, Math.min(0.13, (0.035 + dmg * 0.005) * pk));
  }

  burst(x, y, n, sp, color, kind) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = sp * (0.3 + Math.random() * 0.7);
      this.parts.push({ kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.25 + Math.random() * 0.2, color, r: 2 });
    }
  }
  bubbles(x, y, n, sp) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = sp * Math.random();
      this.parts.push({ kind: 'bubble', x: x + Math.random() * 10 - 5, y: y + Math.random() * 10 - 5, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 30, t: 0, life: 1.2 + Math.random() * 1.5, r: 1.5 + Math.random() * 4.5, ph: Math.random() * TAU });
    }
  }
  sand(x, y, n, sp) {
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.1 + Math.random() * 0.8), v = (sp * 0.3) * (0.2 + Math.random());
      this.parts.push({ kind: 'sand', x: x + (Math.random() - 0.5) * 40, y: y + 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 1.5 + Math.random() * 1.5, r: 3 + Math.random() * 8 });
    }
  }
  splash(x, sp, quiet = false) {
    for (let i = 0; i < Math.min(quiet ? 60 : 26, sp / 20); i++) {
      const a = Math.PI * (0.2 + Math.random() * 0.6), v = sp * 0.5 * Math.random();
      this.parts.push({ kind: 'drop', x, y: this.P.arena.h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: quiet ? 1.2 : 0.8, r: 2 + Math.random() * 3 });
    }
    if (!quiet) this.pop(x, this.P.arena.h - 40, 'SPLOOSH', '#cdefff', 22);
  }
  // Moves v1 spectacle: foam on a big impact (a white ring of froth), and a trail of bubbles.
  foam(x, y, k = 1) {
    for (let i = 0; i < 18 * k; i++) {
      const a = Math.random() * TAU, v = 60 + Math.random() * 220 * k;
      this.parts.push({ kind: 'foam', x: x + Math.cos(a) * 10, y: y + Math.abs(Math.sin(a)) * 12, vx: Math.cos(a) * v, vy: Math.abs(Math.sin(a)) * v * 0.6, t: 0, life: 1 + Math.random() * 0.8, r: 4 + Math.random() * 9 * k });
    }
    this.ring(x, y + 4, 12, 140 + 120 * k, 'rgba(255,255,255,0.9)', 0.55);
  }
  bubbleTrail(x, y, n) {
    for (let i = 0; i < n; i++) this.parts.push({ kind: 'bubble', x: x + (Math.random() - 0.5) * 30, y: y - Math.random() * 80, vx: (Math.random() - 0.5) * 40, vy: 40 + Math.random() * 80, t: 0, life: 1.5 + Math.random() * 1.5, r: 1.5 + Math.random() * 4, ph: Math.random() * TAU });
  }
  ring(x, y, r0, r1, color, life) { this.parts.push({ kind: 'ring', x, y, r0, r1, color, t: 0, life }); }
  wallCrack(x, y, sp) {
    this.parts.push({ kind: 'crack', x, y, t: 0, life: 3.0, s: clamp(sp / 900, 0.3, 1.4), seed: Math.random() });
    this.bubbles(x + (x < 10 ? 20 : -20), y, Math.min(16, sp / 50), 120);
  }
  glint(idx, S) {
    const f = S.fighters[idx];
    this.parts.push({ kind: 'glint', follow: idx, x: f.x, y: f.y, t: 0, life: 0.35 });
  }

  // ------------------------------------------------------------ frame
  draw(S, alpha, realDt, ui = {}) {
    const ctx = this.ctx, P = this.P;
    this.time += realDt;
    const simDt = ui.paused ? 0 : realDt * (ui.speed || 1);
    this.updateFx(simDt, S);
    if (!this.bg) this.bg = this.makeBackground();

    ctx.save();
    if (this.shake > 0.3) {
      const sk = this.shake * (P.fx.shake ?? 1);
      ctx.translate((Math.random() - 0.5) * sk, (Math.random() - 0.5) * sk);
      this.shake *= Math.pow(0.0015, realDt);
    }
    // Cellar band, fixed. With the new moves (open air only, the author, 10 Dec 2026), the band is sky instead.
    if (S.mv) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, this.W, HUD); ctx.clip(); this.drawSky(ctx, -HUD * 2, HUD); ctx.restore(); }
    else ctx.drawImage(this.bg, 0, 0, this.W, HUD, 0, 0, this.W, HUD);
    this.drawCrowd(ctx);
    // The tank, through a camera that frames the two fighters.
    // Moves v1, open air only (the author, 10 Dec 2026: no cellar): a body out of the water flies up into the sky,
    // and the camera pulls back to keep the whole arc, sand to apex, in the frame.
    const air = !!S.mv && S.fighters.some((f) => f.inAir || f.breach || f.y > P.arena.h - 60);
    if (air || this.airZ < 1) this.updateAirCam(S, realDt, air);
    else this.updateCam(S, realDt);
    const ah = P.arena.h, z = this.cam.z;
    if (this.airZ < 1 || air) {
      // Sand at the bottom of the canvas, centred, zoomed out (zA <= 1).
      const zA = this.airZ;
      ctx.beginPath(); ctx.rect(0, 0, this.W, this.H); ctx.clip();
      ctx.translate(this.W / 2, this.H); ctx.scale(zA, zA); ctx.translate(-this.W / 2, -ah);
      this.drawSky(ctx, -ah / zA * 3, 0);
      ctx.fillStyle = '#0b3443'; ctx.fillRect(-this.W, 0, this.W * 3, ah + 40);
      this.drawAirGlass(ctx, -ah / zA * 3);
    } else {
      const vw = this.W / z, vh = ah / z;
      const cx0 = clamp(this.cam.x - vw / 2, 0, this.W - vw);
      const cy0 = clamp((ah - this.cam.y) - vh / 2, 0, ah - vh);
      ctx.beginPath(); ctx.rect(0, HUD, this.W, ah); ctx.clip();
      ctx.translate(0, HUD); ctx.scale(z, z); ctx.translate(-cx0, -cy0);
    }
    ctx.drawImage(this.bg, 0, HUD, this.W, ah, 0, 0, this.W, ah);
    this.drawLightRays(ctx);
    this.drawRing(ctx, S, realDt);
    this.drawCracks(ctx);
    if (S.ref) this.drawRef(ctx, S, realDt);

    // Fighters: the one being held is drawn first.
    const order = [...S.fighters].sort((a, b) => (a.state === 'held' ? -1 : 0) - (b.state === 'held' ? -1 : 0));
    for (const f of S.fighters) this.smoothFighter(f, alpha, simDt, S);
    this.drawStains(ctx);
    for (const f of order) this.drawShadow(ctx, f, alpha);
    if (S.scrap) this.drawScrap(ctx, S, alpha, false);
    for (const f of order) this.drawFighter(ctx, f, alpha, S, simDt);
    if (S.scrap) this.drawScrap(ctx, S, alpha, true);
    this.drawParts(ctx);
    this.drawSurface(ctx);
    this.drawGlass(ctx);
    this.drawPops(ctx, simDt);
    ctx.restore();

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,240,${this.flash * 0.35})`;
      ctx.fillRect(0, HUD, this.W, P.arena.h);
      this.flash = Math.max(0, this.flash - realDt * 2.5);
    }
    this.drawHud(ctx, S, realDt);
    if (S.count) this.drawCount(ctx, S);
    if (S.over && S.result) this.drawResult(ctx, S);
    if (ui.paused) this.banner(ctx, 'PAUSED', 'rgba(0,0,0,0.45)');
  }

  // Moves v1: the ref, a black-and-white striped fish in the background. It drifts after the fight and darts in to
  // make a call, one fin raised. The author's picture (10 Dec 2026, REF_PNG) replaces the drawn fish wherever images load.
  drawRef(ctx, S, dt) {
    const R = S.ref;
    if (!this.refImg && typeof Image !== 'undefined') { this.refImg = new Image(); this.refImg.src = REF_PNG; }
    if (this.refX == null) { this.refX = R.x; this.refY = R.y; this.refFace = 1; this.refTurn = 1; this.refVx = 0; this.refFlipT = 0; this.refPhase = 0; }
    const k = 1 - Math.exp(-dt * 12);
    const ox = this.refX;
    this.refX += (R.x - this.refX) * k; this.refY += (R.y - this.refY) * k;
    // Which way it faces comes from how it is actually moving, smoothed, and it only turns round when it means it
    // (moving clearly the other way, and not just after a turn): no flicking back and forth.
    const vx = dt > 0 ? (this.refX - ox) / dt : 0;
    this.refVx += (vx - this.refVx) * (1 - Math.exp(-dt * 3));
    this.refFlipT += dt;
    // (it has to keep heading the other way for a good second, and never turns twice within three)
    if (Math.abs(this.refVx) > 12 && Math.sign(this.refVx) !== this.refFace) this.refWant = (this.refWant || 0) + dt; else this.refWant = 0;
    if (this.refWant > 1.1 && this.refFlipT > 3) { this.refFace = Math.sign(this.refVx); this.refFlipT = 0; this.refWant = 0; }
    this.refTurn += (this.refFace - this.refTurn) * (1 - Math.exp(-dt * 7)); // the turn is a quick swing round, not a flip
    const calling = S.t - R.lastCall < 1.4;
    const t = performance.now() / 1000;
    this.refPhase += dt * (4 + Math.min(8, Math.abs(this.refVx) * 0.04) + (calling ? 5 : 0));
    const x = this.refX, y = this.sy(this.refY) + Math.sin(t * 1.7) * 4;
    ctx.save();
    // Smaller ("not tiny but smaller") and shadowed, back in the water behind the fight (the author, 10 Dec 2026);
    // then, in the game's open-air water, "Make it visible" (the author, 10 Dec 2026): less faded, less sunk.
    ctx.globalAlpha = 0.85;
    ctx.translate(x, y); ctx.scale(0.72, 0.72); ctx.scale(Math.abs(this.refTurn) < 0.15 ? 0.15 * Math.sign(this.refTurn || 1) : this.refTurn, 1);
    if (this.refImg && this.refImg.complete && this.refImg.naturalWidth) {
      // The picture faces left. It swims: a wave runs down the body from head to tail, small at the head and
      // big at the tail, drawn as thin upright slices of the picture each nudged up or down. Faster when it
      // hurries, and fastest when it makes a call.
      if (!this.refTint) {
        // The picture sunk in the water: tinted toward the deep blue once, then reused.
        const c = document.createElement('canvas');
        c.width = this.refImg.naturalWidth; c.height = this.refImg.naturalHeight;
        const g = c.getContext('2d');
        g.drawImage(this.refImg, 0, 0);
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = 'rgba(8,40,54,0.35)'; g.fillRect(0, 0, c.width, c.height);
        this.refTint = c;
      }
      const img = this.refTint, w = 112, h = w * img.height / img.width;
      ctx.scale(-1, 1);
      ctx.rotate(Math.sin(this.refPhase - 1.2) * 0.04);
      const N = 22, sw = img.width / N, dw = w / N;
      for (let i = 0; i < N; i++) {
        const u = (i + 0.5) / N; // 0 at the head, 1 at the tail
        const off = (0.6 + 7 * u * u) * Math.sin(this.refPhase - u * 4.2) - 0.8 * Math.sin(this.refPhase);
        ctx.drawImage(img, i * sw, 0, sw + 0.5, img.height, -w / 2 + i * dw, -h / 2 + off, dw + 0.6, h);
      }
    } else {
      const L = 38, H = 22, wag = Math.sin(t * (calling ? 14 : 6)) * 0.35;
      // tail
      ctx.save(); ctx.translate(-L, 0); ctx.rotate(wag);
      ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(-18, -14); ctx.lineTo(-14, 0); ctx.lineTo(-18, 14); ctx.closePath(); ctx.fill();
      ctx.restore();
      // body, striped
      ctx.save();
      ctx.beginPath(); ctx.ellipse(0, 0, L, H, 0, 0, TAU); ctx.clip();
      ctx.fillStyle = '#f4f1ea'; ctx.fillRect(-L, -H, L * 2, H * 2);
      ctx.fillStyle = '#151515';
      for (let i = -L + 6; i < L - 6; i += 14) ctx.fillRect(i, -H, 7, H * 2);
      ctx.restore();
      ctx.strokeStyle = '#151515'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, L, H, 0, 0, TAU); ctx.stroke();
      // fin: raised when it makes a call
      ctx.fillStyle = '#151515'; ctx.beginPath();
      if (calling) { ctx.moveTo(-4, -H + 4); ctx.lineTo(4, -H - 26); ctx.lineTo(12, -H + 2); }
      else { ctx.moveTo(-10, -H + 3); ctx.lineTo(6, -H - 9); ctx.lineTo(14, -H + 3); }
      ctx.closePath(); ctx.fill();
      // eye and a whistle
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(L - 12, -5, 6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(L - 10, -5, 3, 0, TAU); ctx.fill();
      ctx.fillStyle = '#c9c9c9'; ctx.fillRect(L - 2, 3, 9, 5);
    }
    ctx.restore();
  }

  // Moves v1: the open-air camera. First back to the plain view (z 1), then out as far as the flight needs.
  updateAirCam(S, dt, air) {
    const P = this.P;
    if (this.airZ == null) this.airZ = 1;
    if (this.cam.z > 1.001) { this.cam.z += (1 - this.cam.z) * (1 - Math.exp(-dt * 10)); if (this.cam.z < 1.02) this.cam.z = 1; this.cam.x = this.W / 2; this.cam.y = P.arena.h / 2; return; }
    // Frame the top of the arc (where a rising body will get to), not where it is now, so the camera never lags it.
    const g = P.mv1 ? P.mv1.airG : 1300;
    const top = Math.max(...S.fighters.map((f) => (f.inAir && f.vy > 0 ? f.y + f.vy * f.vy / (2 * g) : f.y) + f.r + 90));
    const want = air ? clamp(this.H / (top + HUD * 0.3), 0.3, 1) : 1;
    const k = 1 - Math.exp(-dt * (want < this.airZ ? 9 : 1.6));
    this.airZ += (want - this.airZ) * k;
    if (!air && this.airZ > 0.995) this.airZ = 1;
  }

  // The tank's glass goes on up past the water (moves v1): a body that hits it out of the water flops down it.
  drawAirGlass(ctx, yTop) {
    for (const x of [0, this.W]) {
      const g = ctx.createLinearGradient(0, yTop, 0, 0);
      g.addColorStop(0, 'rgba(220,245,255,0)'); g.addColorStop(1, 'rgba(220,245,255,0.35)');
      ctx.fillStyle = g; ctx.fillRect(x === 0 ? -6 : x - 2, yTop, 8, -yTop);
    }
    for (const sm of this.smears || []) {
      const y = this.sy(sm.y) + sm.t * 40;
      ctx.fillStyle = `rgba(240,250,255,${0.35 * Math.max(0, 1 - sm.t / 4)})`;
      ctx.fillRect(sm.x === 0 ? 0 : this.W - 10, Math.min(y, 0) - 30, 10, 60 + sm.t * 30);
    }
  }

  // Open air over the water (moves v1): a plain sky from the surface up, a few clouds, the sun.
  drawSky(ctx, yTop, yBottom) {
    const g = ctx.createLinearGradient(0, yTop, 0, yBottom);
    g.addColorStop(0, '#2d6fb8'); g.addColorStop(0.7, '#8cc6ec'); g.addColorStop(1, '#d9eef7');
    ctx.fillStyle = g; ctx.fillRect(-this.W, yTop, this.W * 3, yBottom - yTop);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 7; i++) {
      const x = ((i * 397 + this.time * 6) % (this.W * 2)) - this.W * 0.5, y = yBottom - 140 - (i * 211) % Math.max(200, -yTop * 0.8);
      ctx.beginPath(); ctx.ellipse(x, y, 90, 24, 0, 0, TAU); ctx.ellipse(x + 50, y - 14, 60, 22, 0, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,240,180,0.9)'; ctx.beginPath(); ctx.arc(this.W * 0.82, yBottom - 260, 34, 0, TAU); ctx.fill();
  }

  updateCam(S, dt) {
    const [A, B] = S.fighters, P = this.P;
    const pad = Math.max(A.hl, B.hl) * 2 + 120;
    const minX = Math.min(A.x, B.x) - pad, maxX = Math.max(A.x, B.x) + pad;
    const minY = Math.min(A.y, B.y) - 110, maxY = Math.max(A.y, B.y) + 170;
    const z = clamp(Math.min(this.W / (maxX - minX), P.arena.h / (maxY - minY)), 1, 1.8);
    const k = 1 - Math.exp(-dt * 2.2);
    this.cam.z += (z - this.cam.z) * k;
    this.cam.x += ((minX + maxX) / 2 - this.cam.x) * k;
    this.cam.y += ((minY + maxY) / 2 - this.cam.y) * k;
  }

  updateFx(dt, S) {
    this.excite = Math.max(0, this.excite - dt * 0.6);
    if (this.smears) { for (const sm of this.smears) sm.t += dt; this.smears = this.smears.filter((sm) => sm.t < 4); }
    for (const p of this.parts) {
      p.t += dt;
      if (p.kind === 'bubble') { p.vy += 120 * dt; p.vx *= 1 - 2 * dt; p.vy *= 1 - 1.2 * dt; p.x += (p.vx + Math.sin(p.t * 6 + p.ph) * 15) * dt; p.y += p.vy * dt; if (p.y > this.P.arena.h - 4) p.t = p.life; }
      else if (p.kind === 'sand') { p.vx *= 1 - 2.5 * dt; p.vy = p.vy * (1 - 2.5 * dt) - 30 * dt; p.x += p.vx * dt; p.y = Math.max(0, p.y + p.vy * dt); }
      else if (p.kind === 'drop') { p.vy -= 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      else if (p.kind === 'foam') { p.vx *= 1 - 3 * dt; p.vy *= 1 - 3 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      else if (p.kind === 'spark') { p.vx *= 1 - 6 * dt; p.vy *= 1 - 6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      else if (p.kind === 'blood') {
        // Water drag: the spurt stops almost at once; the heavy drops sink.
        p.vx *= 1 - 5 * dt; p.vy = p.vy * (1 - 5 * dt) - (p.heavy ? 160 : 20) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.heavy) p.life = Math.max(p.life, p.t + 0.1);
        if (p.y <= 3) {
          p.t = p.life;
          if (p.heavy && this.stains) {
            this.stains.push({ x: p.x, r: 4 + Math.random() * 7, a: 0.35 + Math.random() * 0.25 });
            const cap = (this.P.fx && this.P.fx.stains) || 60;
            if (this.stains.length > cap) this.stains.shift();
          }
        } else if (!p.heavy && p.t + dt >= p.life && Math.random() < 0.35) this.cloud(p.x, p.y, 3 + p.r * 1.5, p.vx * 0.3);
      }
      else if (p.kind === 'poop') { p.vx *= 1 - 0.9 * dt; p.vy = p.vy * (1 - 0.9 * dt) - 22 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt; if (p.y <= p.r) { p.y = p.r; p.vx = 0; p.vy = 0; p.spin = 0; } }
      else if (p.kind === 'bloodcloud') { p.vx *= 1 - 0.8 * dt; p.x += (p.vx + Math.sin(p.t * 0.9 + p.ph) * 6) * dt; p.y = Math.max(4, p.y + p.vy * dt); }
      else if (p.kind === 'glint') { const f = S.fighters[p.follow]; p.x = f.x; p.y = f.y; }
    }
    this.parts = this.parts.filter((p) => p.t < p.life);
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
    // Ambient bubbles from swimmers.
    for (const f of S.fighters) {
      const sp = Math.hypot(f.vx, f.vy);
      if (Math.random() < dt * (0.6 + sp / 140)) {
        const c = Math.cos(f.pitch), s = Math.sin(f.pitch);
        this.parts.push({ kind: 'bubble', x: f.x - f.facing * c * f.hl, y: f.y - s * f.hl + 4, vx: 0, vy: 20, t: 0, life: 2, r: 1 + Math.random() * 2.5, ph: Math.random() * TAU });
      }
    }
    const F = this.P.fx || {};
    if ((F.blood ?? 1) > 0) for (const f of S.fighters) {
      const h = f.hp / f.hpMax;
      if (h < (F.bleedBelow ?? 0.45) && Math.random() < dt * (1 + (1 - h) * 5) * (F.blood ?? 1)) this.cloud(f.x + (Math.random() - 0.5) * f.hl, f.y + (Math.random() - 0.3) * f.r, 3 + Math.random() * 4, -f.vx * 0.1);
    }
    // The knocked-out one lets go of everything, from the tail end, on the way up.
    if (this.dump && S.fighters[this.dump.idx]) {
      const Dm = this.dump, f = S.fighters[Dm.idx], Dd = this.disp && this.disp[f.idx];
      Dm.t += dt;
      if (Dm.t >= 0 && Dm.t < Dm.dur) {
        const x = Dd ? Dd.x : f.x, y = Dd ? Dd.y : f.y, p = Dd ? Dd.p : f.pitch, face = Dd ? Dd.face : f.facing;
        const tx = x - face * f.hl * 0.95 * Math.cos(p), ty = y - f.hl * 0.95 * Math.sin(p);
        if (!Dm.plop) { Dm.plop = true; this.pop(tx, ty + 30, pick(['PLOP.', 'PFFRT.', 'BLORP.']), '#c9a46a', 26); this.murk(tx, ty, 10); }
        Dm.next -= dt;
        while (Dm.next <= 0) {
          Dm.next += 0.09 + Math.random() * 0.12;
          const sz = f.hl * (0.1 + Math.random() * 0.08);
          this.parts.push({ kind: 'poop', x: tx, y: ty, vx: -face * Math.cos(p) * (25 + Math.random() * 30) + f.vx * 0.4, vy: -15 - Math.random() * 20 + f.vy * 0.2, t: 0, life: 14, len: sz * (1.6 + Math.random()), r: sz * 0.5, rot: Math.random() * TAU, spin: (Math.random() - 0.5) * 2 });
          if (Math.random() < 0.35) this.murk(tx, ty, 4 + Math.random() * 4);
        }
      } else if (Dm.t >= Dm.dur) this.dump = null;
    }
    if (Math.random() < dt * 1.5) this.parts.push({ kind: 'bubble', x: Math.random() * this.W, y: 2, vx: 0, vy: 30, t: 0, life: 6, r: 1 + Math.random() * 2, ph: Math.random() * TAU });
  }

  makeBackground() {
    const P = this.P, cv = document.createElement('canvas');
    cv.width = this.W; cv.height = this.H;
    const c = cv.getContext('2d');
    // Cellar above the water.
    const top = c.createLinearGradient(0, 0, 0, HUD);
    top.addColorStop(0, '#1b120c'); top.addColorStop(1, '#3a2617');
    c.fillStyle = top; c.fillRect(0, 0, this.W, HUD);
    // Lanterns.
    for (const lx of [180, 700, 1220]) {
      const g = c.createRadialGradient(lx, 20, 2, lx, 20, 160);
      g.addColorStop(0, 'rgba(255,190,90,0.55)'); g.addColorStop(1, 'rgba(255,190,90,0)');
      c.fillStyle = g; c.fillRect(lx - 160, 0, 320, HUD);
    }
    // Water.
    const wg = c.createLinearGradient(0, HUD, 0, this.H);
    wg.addColorStop(0, '#2b8a8c'); wg.addColorStop(0.45, '#17606f'); wg.addColorStop(1, '#0b3443');
    c.fillStyle = wg; c.fillRect(0, HUD, this.W, P.arena.h);
    // Distant rocks and weed.
    c.fillStyle = 'rgba(8,40,50,0.55)';
    for (let i = 0; i < 9; i++) {
      const x = (i * 173 + 40) % this.W, w = 90 + (i * 37) % 120, h = 40 + (i * 53) % 90;
      c.beginPath(); c.ellipse(x, this.H - 10, w, h, 0, Math.PI, 0); c.fill();
    }
    c.strokeStyle = 'rgba(30,90,60,0.55)'; c.lineWidth = 5; c.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const x = (i * 101 + 20) % this.W, h = 60 + (i * 41) % 130;
      c.beginPath(); c.moveTo(x, this.H - 18);
      c.bezierCurveTo(x + 18, this.H - h * 0.4, x - 18, this.H - h * 0.7, x + 6, this.H - h); c.stroke();
    }
    // Sand.
    const sg = c.createLinearGradient(0, this.H - 26, 0, this.H);
    sg.addColorStop(0, '#b59a66'); sg.addColorStop(1, '#7d6440');
    c.fillStyle = sg; c.fillRect(0, this.H - 22, this.W, 22);
    c.fillStyle = 'rgba(80,60,30,0.35)';
    for (let i = 0; i < 220; i++) c.fillRect((i * 97) % this.W, this.H - 20 + (i * 13) % 18, 3, 2);
    // Basin rim.
    c.fillStyle = '#5b4126'; c.fillRect(0, HUD - 10, this.W, 10);
    c.fillStyle = '#7a5733'; c.fillRect(0, HUD - 12, this.W, 3);
    return cv;
  }

  drawCrowd(ctx) {
    const e = Math.min(2.5, this.excite);
    for (const p of this.crowd) {
      const bob = Math.sin(this.time * (3 + e * 3) + p.ph) * (1 + e * 5);
      const y = (p.row ? 104 : 92) - Math.max(0, bob);
      ctx.fillStyle = p.row ? `hsl(${20 + p.hue},25%,14%)` : `hsl(${20 + p.hue},22%,10%)`;
      ctx.beginPath(); ctx.arc(p.x, y - 18 * p.s, 9 * p.s, 0, TAU); ctx.fill();
      ctx.fillRect(p.x - 12 * p.s, y - 10 * p.s, 24 * p.s, 30);
      if (e > 1 && Math.sin(p.ph * 7) > 0.3) { ctx.fillRect(p.x + 6 * p.s, y - 34 * p.s - bob, 4, 18); }
    }
  }

  drawLightRays(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const x = ((i * 260 + this.time * 14) % (this.W + 300)) - 150;
      const a = 0.035 + 0.02 * Math.sin(this.time * 0.7 + i);
      ctx.fillStyle = `rgba(180,255,240,${a})`;
      ctx.beginPath();
      const ah = this.P.arena.h;
      ctx.moveTo(x, 0); ctx.lineTo(x + 70, 0); ctx.lineTo(x + 260, ah); ctx.lineTo(x + 120, ah);
      ctx.fill();
    }
    ctx.restore();
  }

  drawSurface(ctx) {
    ctx.strokeStyle = 'rgba(210,250,255,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= this.W; x += 20) {
      const y = 2 + Math.sin(x * 0.02 + this.time * 2) * 2;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // The ring: shaded out-zones beyond two faint lines of light, glowing when someone is near.
  drawRing(ctx, S, dt) {
    if (!S.ring) return;
    const ah = this.P.arena.h, L = S.ring.left, Rr = S.ring.right;
    const rf = this.ringFlash;
    if (rf) { rf.t += dt; if (rf.t > 2.5) this.ringFlash = null; }
    for (const [side, x0, x1, edge] of [[-1, 0, L, L], [1, Rr, this.W, Rr]]) {
      // Out-zone tint, darker toward the glass.
      const g = ctx.createLinearGradient(edge, 0, side < 0 ? 0 : this.W, 0);
      g.addColorStop(0, 'rgba(120,20,40,0.10)'); g.addColorStop(1, 'rgba(60,0,20,0.30)');
      ctx.fillStyle = g; ctx.fillRect(x0, 0, x1 - x0, ah);
      // Danger: nearest fighter's room to this line.
      let near = 0;
      for (const f of S.fighters) {
        const room = side < 0 ? f.x - L : Rr - f.x;
        near = Math.max(near, clamp(1 - (room - f.hl) / 160, 0, 1));
      }
      const flash = rf && (rf.side === side || rf.side === 0) ? Math.max(0, 1 - rf.t / 2.5) * (0.6 + 0.4 * Math.sin(rf.t * 18)) : 0;
      const glow = Math.max(near * (0.55 + 0.25 * Math.sin(this.time * 9)), flash);
      if (glow > 0.02) {
        const gg = ctx.createLinearGradient(edge - side * 40, 0, edge + side * 30, 0);
        gg.addColorStop(0, 'rgba(255,80,60,0)'); gg.addColorStop(0.6, `rgba(255,90,60,${0.35 * glow})`); gg.addColorStop(1, 'rgba(255,90,60,0)');
        ctx.fillStyle = gg; ctx.fillRect(Math.min(edge - side * 40, edge + side * 30), 0, 70, ah);
      }
      // The line: a faint curtain of light, brighter in danger, and a groove in the sand.
      ctx.save();
      const lg = ctx.createLinearGradient(0, 0, 0, ah);
      const la = 0.10 + 0.45 * glow;
      lg.addColorStop(0, `rgba(255,235,200,${la * 0.25})`); lg.addColorStop(1, `rgba(255,${235 - glow * 120},${200 - glow * 120},${la})`);
      ctx.fillStyle = lg; ctx.fillRect(edge - 1, 0, 2, ah);
      const fy = this.sy(0);
      ctx.fillStyle = 'rgba(70,50,30,0.35)'; ctx.fillRect(edge - 2, fy - 3, 4, 10);
      ctx.fillStyle = `rgba(255,240,210,${0.18 + 0.4 * glow})`; ctx.fillRect(edge - 1, fy - 3, 2, 10);
      ctx.font = '800 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,200,180,0.35)';
      ctx.save(); ctx.translate((x0 + x1) / 2, ah - 60); ctx.fillText('OUT', 0, 0); ctx.restore();
      ctx.restore();
    }
  }

  drawGlass(ctx) {
    ctx.fillStyle = 'rgba(200,240,255,0.10)';
    ctx.fillRect(0, 0, 8, this.P.arena.h);
    ctx.fillRect(this.W - 8, 0, 8, this.P.arena.h);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(30, 20, 14, this.P.arena.h - 60);
  }

  // The scrap: a churning ball of sand, foam and flying claws around the two.
  drawScrap(ctx, S, alpha, front) {
    const [A, B] = S.fighters;
    const x = lerp((A.px + B.px) / 2, (A.x + B.x) / 2, alpha), y = lerp((A.py + B.py) / 2, (A.y + B.y) / 2, alpha);
    const R = Math.max(A.hl, B.hl) * 1.25 + 20, t = this.time;
    const n = front ? 7 : 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + t * (front ? 5.5 : -4) + (front ? 0.4 : 0);
      const wob = 1 + 0.18 * Math.sin(t * 9 + i * 2.1);
      const px = x + Math.cos(a) * R * 0.8 * wob, py = y + Math.sin(a) * R * 0.55 * wob;
      const r = R * (front ? 0.26 : 0.42) * (0.8 + 0.3 * Math.sin(t * 7 + i));
      const g = ctx.createRadialGradient(this.sx(px), this.sy(py), 0, this.sx(px), this.sy(py), r);
      const al = front ? 0.32 : 0.5;
      g.addColorStop(0, `rgba(238,228,200,${al})`); g.addColorStop(1, 'rgba(238,228,200,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(this.sx(px), this.sy(py), r, 0, TAU); ctx.fill();
    }
    if (front) {
      // Speed arcs and the odd star flying out of it.
      ctx.save(); ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const a0 = t * 8 + i * 1.7;
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(this.sx(x), this.sy(y), R * (0.7 + 0.12 * i), a0, a0 + 0.9); ctx.stroke();
      }
      ctx.restore();
      for (let i = 0; i < 3; i++) {
        const a = t * 3 + i * 2.1, d = R * (0.9 + 0.35 * ((t * 1.7 + i * 0.37) % 1));
        star(ctx, this.sx(x + Math.cos(a) * d), this.sy(y + Math.sin(a) * d * 0.7), 5, '#ffe66b');
      }
    }
  }

  drawCracks(ctx) {
    for (const p of this.parts) {
      if (p.kind !== 'crack') continue;
      const a = clamp(1 - p.t / p.life, 0, 1) * 0.7;
      const x = this.sx(p.x), y = this.sy(p.y);
      const dir = p.x < 10 ? 1 : p.x > this.W - 10 ? -1 : 0;
      ctx.strokeStyle = `rgba(230,250,255,${a})`; ctx.lineWidth = 1.5;
      let s = p.seed * 1000;
      const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * TAU + rnd();
        let cx = x, cy = y;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        for (let k = 0; k < 3; k++) {
          cx += Math.cos(ang + (rnd() - 0.5)) * 22 * p.s * (dir ? 0.6 : 1);
          cy += Math.sin(ang + (rnd() - 0.5)) * 22 * p.s;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    }
  }

  drawParts(ctx) {
    for (const p of this.parts) {
      const a = clamp(1 - p.t / p.life, 0, 1);
      const x = this.sx(p.x), y = this.sy(p.y);
      switch (p.kind) {
        case 'bubble':
          ctx.strokeStyle = `rgba(220,250,255,${0.6 * a})`; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(x, y, p.r, 0, TAU); ctx.stroke();
          ctx.fillStyle = `rgba(255,255,255,${0.4 * a})`; ctx.fillRect(x - p.r * 0.4, y - p.r * 0.5, 1.5, 1.5);
          break;
        case 'blood': {
          const [r, g, b] = (this.P.fx && this.P.fx.bloodColour) || [150, 14, 26];
          ctx.fillStyle = `rgba(${r},${g},${b},${0.9 * (p.heavy ? 1 : a)})`;
          ctx.beginPath(); ctx.arc(x, y, p.r, 0, TAU); ctx.fill();
          break;
        }
        case 'bloodcloud': {
          const [r, g, b] = p.rgb || (this.P.fx && this.P.fx.bloodColour) || [150, 14, 26];
          const u = p.t / p.life, rad = lerp(p.r0, p.r1, 1 - (1 - u) * (1 - u));
          const al = 0.32 * Math.min(1, p.t * 6) * (1 - u);
          const gr = ctx.createRadialGradient(x, y, 0, x, y, rad);
          gr.addColorStop(0, `rgba(${r},${g},${b},${al})`); gr.addColorStop(0.6, `rgba(${r},${g},${b},${al * 0.5})`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fill();
          break;
        }
        case 'foam':
          ctx.fillStyle = `rgba(245,252,255,${0.55 * a})`;
          ctx.beginPath(); ctx.arc(x, y, p.r * (0.6 + p.t * 0.8), 0, TAU); ctx.fill();
          break;
        case 'sand':
          ctx.fillStyle = `rgba(190,160,110,${0.45 * a})`;
          ctx.beginPath(); ctx.arc(x, y, p.r * (1 + p.t), 0, TAU); ctx.fill();
          break;
        case 'drop':
          ctx.fillStyle = `rgba(210,245,255,${a})`;
          ctx.beginPath(); ctx.arc(x, y, p.r, 0, TAU); ctx.fill();
          break;
        case 'poop': {
          const s = this.scale || 1;
          ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot); ctx.globalAlpha = Math.min(1, (p.life - p.t) / 2);
          ctx.fillStyle = '#5a3d1c'; ctx.beginPath(); ctx.ellipse(0, 0, p.len * s, p.r * s, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(140,105,60,0.5)'; ctx.beginPath(); ctx.ellipse(-p.len * s * 0.2, -p.r * s * 0.3, p.len * s * 0.5, p.r * s * 0.35, 0, 0, TAU); ctx.fill();
          ctx.restore();
          break;
        }
        case 'impact': {
          const u = p.t / p.life, rr = p.r * (0.55 + 0.7 * u);
          ctx.globalAlpha = 1 - u * u; ctx.fillStyle = '#fffbe8';
          ctx.beginPath();
          for (let i = 0; i < 16; i++) { const an = p.rot + i * TAU / 16, q = i % 2 ? 0.38 : 1; ctx.lineTo(x + Math.cos(an) * rr * q, y + Math.sin(an) * rr * q); }
          ctx.fill(); ctx.globalAlpha = 1;
          break;
        }
        case 'spark':
          ctx.strokeStyle = p.color; ctx.globalAlpha = a; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - p.vx * 0.03, y + p.vy * 0.03); ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        case 'ring': {
          const u = p.t / p.life, r = lerp(p.r0, p.r1, 1 - (1 - u) * (1 - u));
          ctx.strokeStyle = p.color; ctx.globalAlpha = a; ctx.lineWidth = 3 * a + 1;
          ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        }
        case 'glint': {
          ctx.save(); ctx.translate(x, y - 50); ctx.rotate(p.t * 8);
          ctx.fillStyle = `rgba(255,255,220,${a})`;
          ctx.beginPath();
          for (let i = 0; i < 8; i++) { const r = i % 2 ? 4 : 14 * a + 4; ctx.lineTo(Math.cos(i * Math.PI / 4) * r, Math.sin(i * Math.PI / 4) * r); }
          ctx.fill(); ctx.restore();
          break;
        }
      }
    }
  }

  drawPops(ctx, dt) {
    if (this.mvWords) this.releasePops(dt);
    for (const p of this.pops) {
      p.t += Math.max(dt, 0.004);
      const a = clamp(1 - p.t / p.life, 0, 1);
      const sc = 1 + Math.max(0, 0.4 - p.t) * 1.5;
      ctx.save();
      ctx.font = `900 ${p.size}px "Arial Black", Impact, sans-serif`;
      let px = this.sx(p.x);
      if (this.mvWords) {
        // a word stays in the tank: clamped in screen pixels, under whatever zoom and pan the camera has
        const m = ctx.getTransform(), k = m.a || 1, half = (ctx.measureText(p.text).width * sc * k) / 2 + 6, W = ctx.canvas.width;
        const sxp = m.a * px + m.e;
        px = ((half * 2 < W ? clamp(sxp, half, W - half) : W / 2) - m.e) / k;
      }
      ctx.translate(px, this.sy(p.y + p.t * 30));
      ctx.scale(sc, sc);
      ctx.textAlign = 'center';
      ctx.lineWidth = 5; ctx.strokeStyle = `rgba(10,20,30,${a})`;
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color; ctx.globalAlpha = a;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
    this.pops = this.pops.filter((p) => p.t < p.life);
  }

  // Where a fighter is drawn: the simulation's position, but a sudden jump (a grab
  // pulling it in, an escape, a landing, a flip of facing) is eased out over a
  // few frames instead of teleporting. Looks only.
  smoothFighter(f, alpha, dt, S) {
    if (!this.disp) this.disp = [];
    const tx = lerp(f.px, f.x, alpha), ty = lerp(f.py, f.y, alpha);
    const tp = f.pPitch + wrapAngle(f.pitch - f.pPitch) * alpha;
    let D = this.disp[f.idx];
    if (!D) D = this.disp[f.idx] = { tx, ty, tp, ox: 0, oy: 0, op: 0, face: f.facing };
    const sp = Math.hypot(f.vx, f.vy), rate = Math.abs(wrapAngle(f.pitch - f.pPitch)) * S.P.tick;
    if (Math.hypot(tx - D.tx, ty - D.ty) > 22 + sp * dt * 3) { D.ox += D.tx - tx; D.oy += D.ty - ty; }
    const dp = wrapAngle(tp - D.tp);
    if (Math.abs(dp) > 0.35 + rate * dt * 3) D.op -= dp;
    D.tx = tx; D.ty = ty; D.tp = tp;
    const k = Math.exp(-dt * (this.P.fx ? this.P.fx.smoothSnap : 16));
    D.ox *= k; D.oy *= k; D.op *= k;
    // Never trail far behind.
    const off = Math.hypot(D.ox, D.oy);
    if (off > 160) { D.ox *= 160 / off; D.oy *= 160 / off; }
    // Cartoon wobble: a tilt spring and a squash spring, both set ringing by impacts.
    const ws = 1 - Math.exp(-dt * 60), wn = 15, wz = 0.2;
    D.tw = D.tw || 0; D.tv = D.tv || 0; D.sq = D.sq || 0; D.sv = D.sv || 0;
    for (let i = 0; i < 4; i++) {
      const h = dt / 4;
      D.tv += (-wn * wn * D.tw - 2 * wz * wn * D.tv) * h; D.tw += D.tv * h;
      D.sv += (-((wn * 1.3) ** 2) * D.sq - 2 * wz * wn * 1.3 * D.sv) * h; D.sq += D.sv * h;
    }
    D.tw = clamp(D.tw, -0.9, 0.9); D.sq = clamp(D.sq, -0.35, 0.35);
    D.x = tx + D.ox; D.y = ty + D.oy; D.p = tp + D.op + D.tw;
    // Facing: the turn state squashes through itself; any other flip is eased.
    if (f.state === 'turn') D.face = f.facing;
    else D.face += clamp(f.facing - D.face, -dt * 9, dt * 9);
  }

  drawShadow(ctx, f, alpha) {
    const D = this.disp && this.disp[f.idx];
    const x = D ? D.x : lerp(f.px, f.x, alpha), y = D ? D.y : lerp(f.py, f.y, alpha);
    const h = clamp(1 - y / 500, 0, 1);
    ctx.fillStyle = `rgba(0,0,0,${0.25 * h})`;
    ctx.beginPath(); ctx.ellipse(this.sx(x), this.sy(2), f.hl * (1.2 + (1 - h)), 5 * h + 1, 0, 0, TAU); ctx.fill();
  }

  // ------------------------------------------------------------ fighters
  drawFighter(ctx, f, alpha, S, dt = 1 / 60) {
    const D = this.disp && this.disp[f.idx];
    const x = D ? D.x : lerp(f.px, f.x, alpha), y = D ? D.y : lerp(f.py, f.y, alpha);
    const pitch = D ? D.p : f.pPitch + wrapAngle(f.pitch - f.pPitch) * alpha;
    const face = D ? (Math.abs(D.face) < 0.08 ? 0.08 * Math.sign(D.face || f.facing) : D.face) : f.facing;
    let squash = 1;
    if (f.state === 'turn') squash = Math.max(0.08, Math.abs(Math.cos(Math.PI * clamp(f.st / f.sdur, 0, 1))));
    // Corner halo: a soft glow in the corner colour, so the two read apart at a glance.
    const hr = f.hl * 1.9;
    const hg = ctx.createRadialGradient(this.sx(x), this.sy(y), f.r * 0.5, this.sx(x), this.sy(y), hr);
    hg.addColorStop(0, CORNER_HALO[f.idx]); hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(this.sx(x), this.sy(y), hr, hr * 0.7, 0, 0, TAU); ctx.fill();
    // The eye stalks turn toward the opponent, in the fighter's own frame.
    const o = S.fighters[1 - f.idx];
    const look = clamp(-Math.atan2(o.y - y, (o.x - x) * f.facing) + pitch, -1.2, 1.2);
    if (!this.anims) this.reset();
    const ch = this.anims[f.idx].update(animView(f, S), dt, look);
    if (!this.kits[f.idx] || this.kits[f.idx].species !== f.species || this.kits[f.idx].hl !== f.hl) {
      const kit = this.appearance ? this.appearance(f) : makeKit({ ...BASE_COLORS[f.species], corner: CORNER_BAND[f.idx] }, { lw: 1.3 / f.hl });
      // lookFor(f): the specimen's appearance genome (main.js); looks only.
      const look = this.lookFor ? this.lookFor(f) : null;
      if (look && look.species === f.species) dressKit(kit, look, 2);
      kit.species = f.species; kit.hl = f.hl;
      this.kits[f.idx] = kit;
    }
    const spd = Math.hypot(f.vx, f.vy);
    if (spd > 650 && (f.state === 'tumble' || f.state === 'dash')) {
      const k = clamp((spd - 650) / 900, 0, 1), ux = f.vx / spd, uy = f.vy / spd;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = -2; i <= 2; i++) {
        const ox = -uy * i * f.r * 0.35, oy = ux * i * f.r * 0.35;
        const len = f.hl * (1.2 + 2.2 * k) * (1 - Math.abs(i) * 0.18);
        ctx.strokeStyle = `rgba(235,250,255,${(0.10 + 0.22 * k) * (1 - Math.abs(i) * 0.25)})`;
        ctx.lineWidth = 2 + 2 * k;
        ctx.beginPath();
        ctx.moveTo(this.sx(x + ox - ux * f.hl * 0.6), this.sy(y + oy - uy * f.hl * 0.6));
        ctx.lineTo(this.sx(x + ox - ux * (f.hl * 0.6 + len)), this.sy(y + oy - uy * (f.hl * 0.6 + len)));
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(this.sx(x), this.sy(y));
    const sq = D ? D.sq || 0 : 0;
    ctx.scale(face * squash * (1 + sq), 1 - sq * 0.9);
    ctx.rotate(-pitch);
    // Knocked out: the body rolls over, belly up.
    ctx.scale(1, 1 - 2 * ch.flip);
    ctx.scale(f.hl, f.hl);
    // A knock to the face pivots the head at the waist; the tail uncurls to match,
    // so the head moves and the tail stays put.
    const chd = D && D.tw ? { ...ch, curl: ch.curl - D.tw / 2.85 } : ch;
    const rig = rigFor(f.species), Wm = rig.draw(ctx, chd, this.kits[f.idx]);
    // overFighter (optional, set by a page that frames the viewer): drawn over the fighter in its own frame, looks only
    if (this.overFighter) this.overFighter(ctx, f, rig, Wm);
    // Out cold: X for eyes, drawn over the illustration's own eye.
    if (f.state === 'ko') {
      const m = Wm[rig.index.get('carapace')], E = eyeOf(f.species);
      ctx.save(); ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      ctx.fillStyle = '#f4f1e6'; ctx.beginPath(); ctx.arc(E.x, E.y, E.r * 1.25, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#141414'; ctx.lineWidth = E.r * 0.55; ctx.lineCap = 'round';
      const q = E.r * 0.95;
      ctx.beginPath(); ctx.moveTo(E.x - q, E.y - q); ctx.lineTo(E.x + q, E.y + q); ctx.moveTo(E.x + q, E.y - q); ctx.lineTo(E.x - q, E.y + q); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    const pose = { eyes: f.state === 'stunned' || f.state === 'down' ? 'dizzy' : '' };
    // Stars over a dazed head.
    if (pose.eyes === 'dizzy') {
      const hx = this.sx(x), hy = this.sy(y + f.r + 22);
      for (let i = 0; i < 3; i++) {
        const a = this.time * 5 + i * TAU / 3;
        star(ctx, hx + Math.cos(a) * 22, hy + Math.sin(a) * 6, 6, '#ffe66b');
      }
    }
  }

  // ------------------------------------------------------------ HUD
  drawHud(ctx, S, dt) {
    const P = this.P;
    const [A, B] = S.fighters;
    this.bar(ctx, A, 0, 30, 18, false, dt, S);
    this.bar(ctx, B, 1, this.W - 30, 18, true, dt, S);
    // Clock.
    // (a bout over keeps its clock where it stopped: the water still moves, the time does not)
    const left = Math.max(0, P.bout.seconds - (S.over && S.result ? S.result.t : S.t));
    const m = Math.floor(left / 60), s = Math.floor(left % 60);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, this.W / 2 - 62, 10, 124, 46, 8); ctx.fill();
    ctx.font = '900 30px "Arial Black", Impact, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = left < 10 ? '#ff7b6b' : '#f5e9c8';
    ctx.fillText(`${m}:${String(s).padStart(2, '0')}`, this.W / 2, 45);
    ctx.font = '600 11px sans-serif'; ctx.fillStyle = '#c9b48c';
    // (WB-158: the seed is the prototype's own readout, not shown in the game's frame)
    if (!this.embed) ctx.fillText(`SEED ${S.seed}`, this.W / 2, 70);
  }

  bar(ctx, f, corner, x0, y0, right, dt, S) {
    const dir = right ? -1 : 1;
    // Name.
    ctx.font = '800 17px "Arial Black", sans-serif';
    ctx.textAlign = right ? 'right' : 'left';
    ctx.fillStyle = '#f5e9c8';
    ctx.fillText(f.name.toUpperCase(), x0, y0 + 2);
    ctx.font = '600 11px sans-serif'; ctx.fillStyle = CORNER_SOFT[corner];
    // East and west, then the grade, then the kind (the author, 10 Dec 2026: "instead of 'red corner' or 'blue corner' have it say
    // east and west corner, then their rank, and then if they're lobster/cray/shrimp"); the colours stay. The grade comes
    // from the Basin (this.grades); without one (the prototype's own page) the origin closes the line, as before.
    const g = this.grades && this.grades[corner];
    const tag = g ? `${corner ? 'WEST' : 'EAST'} CORNER · ${g.toUpperCase()} · ${f.sp.label.toUpperCase()}`
      : `${corner ? 'WEST' : 'EAST'} CORNER · ${f.sp.label.toUpperCase()} · ${f.def.origin.toUpperCase()}`;
    ctx.fillText(tag, x0 + dir * 0, y0 + 16);
    // No health or stamina bars (7 Dec): eyes on the fight. Knockdown pips stay.
    const w = 520, x = right ? x0 - w : x0;
    const sy = y0 + 26;
    // Knockdowns.
    for (let i = 0; i < this.P.bout.tkoKnockdowns; i++) {
      const kx = right ? x0 - 6 - i * 18 : x0 + 6 + i * 18;
      ctx.fillStyle = i < f.kd ? '#ff6a4d' : 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.arc(kx, sy + 4, 6, 0, TAU); ctx.fill();
    }
    // Moves v1: the ref's calls against this fighter, for the people with money on it.
    if (S.ref && S.ref.offences[corner]) {
      const R = S.ref, n = R.offences[corner];
      const txt = n >= 3 ? 'DISQUALIFIED' : R.deducted[corner] ? (R.warned[corner] ? 'WARNED TWICE · POINT OFF' : 'POINT OFF') : 'WARNED';
      ctx.font = '800 11px sans-serif'; ctx.fillStyle = n >= 2 ? '#ff9a7a' : '#ffe08a';
      ctx.textAlign = right ? 'right' : 'left';
      const kx = this.P.bout.tkoKnockdowns * 18 + 8;
      ctx.fillText(txt, right ? x0 - kx : x0 + kx, sy + 8);
    }
    // Encouragement arrows (or a plain "not listening" when the corner is off).
    const ey = sy + 24;
    const m = S.opts ? S.opts.encouragement : 'both';
    if (!(m === 'both' || m === (corner ? 'blue' : 'red'))) {
      ctx.font = '600 10px sans-serif'; ctx.fillStyle = 'rgba(201,180,140,0.45)';
      ctx.textAlign = right ? 'right' : 'left';
      ctx.fillText('CORNER OFF', right ? x0 - 12 : x0 + 12, ey + 4);
      return;
    }
    const keys = [['up', 0, -1], ['down', 0, 1], ['back', -1, 0], ['fwd', 1, 0]];
    let ex = right ? x0 - 12 : x0 + 12;
    ctx.font = '600 10px sans-serif'; ctx.fillStyle = '#c9b48c';
    ctx.textAlign = right ? 'right' : 'left';
    ctx.fillText('CORNER', right ? x0 - 110 : x0 + 110, ey + 4);
    for (const [k, ax, ay] of keys) {
      const v = clamp(f.enc[k] / this.P.encouragement.perDirCap, 0, 1);
      const sxDir = right ? -ax : ax;
      ctx.save(); ctx.translate(ex, ey);
      ctx.rotate(Math.atan2(ay, sxDir));
      ctx.fillStyle = `rgba(255,220,120,${0.15 + v * 0.85})`;
      ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-6, -7); ctx.lineTo(-6, 7); ctx.fill();
      ctx.restore();
      ex += right ? -22 : 22;
    }
  }

  drawCount(ctx, S) {
    const c = S.count;
    const n = c.shown;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '900 140px "Arial Black", Impact, sans-serif';
    ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    const txt = n > 0 ? String(n) : '';
    ctx.strokeText(txt, this.W / 2, HUD + 260);
    ctx.fillStyle = '#ffefc7'; ctx.fillText(txt, this.W / 2, HUD + 260);
    ctx.font = '800 22px "Arial Black", sans-serif';
    ctx.fillText(`${S.fighters[c.who].name.toUpperCase()} IS DOWN`, this.W / 2, HUD + 300);
    ctx.restore();
  }

  drawResult(ctx, S) {
    const r = S.result;
    const wn = r.winner >= 0 ? S.fighters[r.winner] : null;
    ctx.save();
    ctx.fillStyle = 'rgba(10,15,20,0.6)';
    ctx.fillRect(0, HUD + 170, this.W, 150);
    ctx.textAlign = 'center';
    ctx.font = '900 46px "Arial Black", Impact, sans-serif';
    ctx.fillStyle = wn ? CORNER[r.winner] : '#ddd';
    ctx.lineWidth = 6; ctx.strokeStyle = '#000';
    const head = wn ? `${wn.name.toUpperCase()} WINS` : 'A DRAW';
    ctx.strokeText(head, this.W / 2, HUD + 225); ctx.fillText(head, this.W / 2, HUD + 225);
    ctx.font = '700 20px sans-serif'; ctx.fillStyle = '#f5e9c8';
    const m = Math.floor(r.t / 60), s = Math.floor(r.t % 60);
    let sub = `${r.method.toUpperCase()} · ${m}:${String(s).padStart(2, '0')}`;
    if (r.cards) sub += '   ·   ' + r.cards.map((c) => `${c[0]}-${c[1]}`).join('  ');
    ctx.fillText(sub, this.W / 2, HUD + 262);
    if (!this.embed) { ctx.font = '600 14px sans-serif'; ctx.fillStyle = '#c9b48c'; ctx.fillText('R for a rematch · N for a new bout', this.W / 2, HUD + 296); }
    ctx.restore();
  }

  banner(ctx, text, bg) {
    ctx.fillStyle = bg; ctx.fillRect(0, this.H / 2 - 40, this.W, 80);
    ctx.font = '900 44px "Arial Black", Impact, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#fff'; ctx.fillText(text, this.W / 2, this.H / 2 + 15);
  }
}

// ------------------------------------------------------------ drawing helpers

function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function star(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r, a = i * Math.PI / 5 - Math.PI / 2;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.fill();
}

const CORNER_BAND = ['#e2373d', '#2f6fdc'];
const CORNER_HALO = ['rgba(255,70,70,0.22)', 'rgba(70,140,255,0.24)'];

// Moves v1: counts in words in the tank (the ruling: words, not numbers).
const WORDS = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE'];
// Moves v1: each new move borrows the nearest pose the rig already has (the Cannonball is a curled ball, the Spike a
// claw raised overhead and brought down).
const POSE_STATE = { cannon: 'tumble' };
const POSE_MOVE = { spike: 'haymaker', feint: 'haymaker', cutter: 'jab', swarm: 'jab', sweep: 'uppercut', poke: 'jab', yank: 'grab', legpull: 'uppercut', latehit: 'haymaker' };

// What the animation driver reads from a fighter (it never sees the sim itself).
function animView(f, S) {
  const other = S.fighters[1 - f.idx];
  return {
    idx: f.idx, facing: f.facing, wobble: S.P.fx.wobble ?? 1, species: f.species,
    // (moves v1: a fighter set for a claw-catch holds its claws open, as for a grab)
    state: S.mv ? (f.catching && f.state === 'free' ? 'windup' : POSE_STATE[f.state] || f.state) : f.state,
    move: S.mv ? (f.catching && f.state === 'free' ? 'grab' : POSE_MOVE[f.move] || f.move) : f.move,
    st: f.catching && f.state === 'free' ? 1 : f.st, sdur: f.catching && f.state === 'free' ? 1 : f.sdur, vx: f.vx, vy: f.vy,
    guard: f.guard, grounded: f.grounded, displaying: f.displaying, sta: f.sta, staMax: f.staMax,
    hold: f.state === 'hold' ? f.hold : null,
    spinRate: wrapAngle(f.pitch - f.pPitch) * S.P.tick,
    heldPhase: f.state === 'held' && other.hold ? other.hold.phase : null,
    celebrating: !!(S.over && S.result && S.result.winner === f.idx),
  };
}

// The ref, as the author drew it (10 Dec 2026): a striped fish with a whistle. Inline, so the sandbox keeps its files.
const REF_PNG = 'data:image/png;base64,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';
