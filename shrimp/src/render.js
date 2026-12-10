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

  reset() { this.anims = [new Animator(), new Animator()]; this.kits = []; this.parts = []; this.pops = []; this.disp = []; this.stains = []; this.dump = null; this.shake = 0; this.hitstop = 0; this.flash = 0; this.ghost = [null, null]; }

  // ------------------------------------------------------------ events -> effects
  onEvents(events, S, speed) {
    const allowStop = speed <= 2;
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
          else if (e.juggle && big) this.pop(e.x, e.y + 70, 'AIR JUGGLE!', '#9fe6ff', 20);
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
          const word = e.slam ? 'DOWN YOU GO!' : e.kind === 'suplex' ? 'SUPLEX!' : e.kind === 'launch' ? 'LAUNCHED!' : e.turns >= 2 ? 'GIANT SWING!' : e.forLine ? 'OUT YOU GO!' : 'HEAVE!';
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
          this.pop(e.x, e.y + 95, `${e.n} PIECE COMBO!`, '#ff9a5a', 18 + Math.min(16, e.n * 3));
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

  pop(x, y, text, color, size) { this.pops.push({ x, y, text, color, size, t: 0, life: 1.0 }); }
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
  splash(x, sp) {
    for (let i = 0; i < Math.min(26, sp / 20); i++) {
      const a = Math.PI * (0.2 + Math.random() * 0.6), v = sp * 0.5 * Math.random();
      this.parts.push({ kind: 'drop', x, y: this.P.arena.h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.8, r: 2 + Math.random() * 3 });
    }
    this.pop(x, this.P.arena.h - 40, 'SPLOOSH', '#cdefff', 22);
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
    // Cellar band, fixed.
    ctx.drawImage(this.bg, 0, 0, this.W, HUD, 0, 0, this.W, HUD);
    this.drawCrowd(ctx);
    // The tank, through a camera that frames the two fighters.
    this.updateCam(S, realDt);
    const ah = P.arena.h, z = this.cam.z;
    const vw = this.W / z, vh = ah / z;
    const cx0 = clamp(this.cam.x - vw / 2, 0, this.W - vw);
    const cy0 = clamp((ah - this.cam.y) - vh / 2, 0, ah - vh);
    ctx.beginPath(); ctx.rect(0, HUD, this.W, ah); ctx.clip();
    ctx.translate(0, HUD); ctx.scale(z, z); ctx.translate(-cx0, -cy0);
    ctx.drawImage(this.bg, 0, HUD, this.W, ah, 0, 0, this.W, ah);
    this.drawLightRays(ctx);
    this.drawRing(ctx, S, realDt);
    this.drawCracks(ctx);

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
    for (const p of this.parts) {
      p.t += dt;
      if (p.kind === 'bubble') { p.vy += 120 * dt; p.vx *= 1 - 2 * dt; p.vy *= 1 - 1.2 * dt; p.x += (p.vx + Math.sin(p.t * 6 + p.ph) * 15) * dt; p.y += p.vy * dt; if (p.y > this.P.arena.h - 4) p.t = p.life; }
      else if (p.kind === 'sand') { p.vx *= 1 - 2.5 * dt; p.vy = p.vy * (1 - 2.5 * dt) - 30 * dt; p.x += p.vx * dt; p.y = Math.max(0, p.y + p.vy * dt); }
      else if (p.kind === 'drop') { p.vy -= 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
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
    for (const p of this.pops) {
      p.t += Math.max(dt, 0.004);
      const a = clamp(1 - p.t / p.life, 0, 1);
      const sc = 1 + Math.max(0, 0.4 - p.t) * 1.5;
      ctx.save();
      ctx.translate(this.sx(p.x), this.sy(p.y + p.t * 30));
      ctx.scale(sc, sc);
      ctx.font = `900 ${p.size}px "Arial Black", Impact, sans-serif`;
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
    ctx.fillText(`SEED ${S.seed}`, this.W / 2, 70);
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

// What the animation driver reads from a fighter (it never sees the sim itself).
function animView(f, S) {
  const other = S.fighters[1 - f.idx];
  return {
    idx: f.idx, facing: f.facing, wobble: S.P.fx.wobble ?? 1, species: f.species, state: f.state, move: f.move, st: f.st, sdur: f.sdur, vx: f.vx, vy: f.vy,
    guard: f.guard, grounded: f.grounded, displaying: f.displaying, sta: f.sta, staMax: f.staMax,
    hold: f.state === 'hold' ? f.hold : null,
    spinRate: wrapAngle(f.pitch - f.pPitch) * S.P.tick,
    heldPhase: f.state === 'held' && other.hold ? other.hold.phase : null,
    celebrating: !!(S.over && S.result && S.result.winner === f.idx),
  };
}
