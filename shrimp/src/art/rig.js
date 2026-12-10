// A small 2D skeletal rig for side-on crustaceans. Rendering only: it never
// reads or writes simulation state, only a set of named pose channels.
//
// Frame: +x toward the head, +y down (canvas), units of the fighter's half
// length (sim `hl`). A bone sits at (x, y) in its parent's frame, turned by
// rest + drive(channels), clamped to [min, max]. Its part draws in the bone's
// own frame, so anything painted on it (patterns, scars) moves with it.

import { clamp } from '../util.js';

// 2x3 affine [a, b, c, d, e, f]: (x, y) -> (a x + c y + e, b x + d y + f), like canvas.
export function matMul(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
export function matLocal(x, y, ang, sx = 1, sy = 1) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return [c * sx, s * sx, -s * sy, c * sy, x, y];
}
export function matInv(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}
export function matApply(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }

// def: { name, bones: [{ name, parent, x, y, rest, min, max, drive(ch), sx, sy, layer, draw(ctx, K, ch), region }] }
// Bones must be listed parent-first.
export class Rig {
  constructor(def) {
    this.def = def;
    this.bones = def.bones;
    this.index = new Map(this.bones.map((b, i) => [b.name, i]));
    for (const b of this.bones) {
      if (b.parent && !this.index.has(b.parent)) throw new Error(`${def.name}: bone ${b.name} has unknown parent ${b.parent}`);
      if (b.parent && this.index.get(b.parent) > this.index.get(b.name)) throw new Error(`${def.name}: bone ${b.name} listed before its parent`);
    }
    this.order = this.bones.filter((b) => b.draw).slice().sort((a, b) => (a.layer || 0) - (b.layer || 0));
    // Rest pose: patterns are laid out in rest space, then ride on the bones.
    this.restWorld = this.solve(def.restChannels || {});
    this.restInv = this.restWorld.map(matInv);
  }

  angle(b, ch) {
    const d = b.drive ? b.drive(ch) : 0;
    return clamp((b.rest || 0) + d, b.min ?? -Infinity, b.max ?? Infinity);
  }

  // World (fighter-frame) matrix for every bone.
  // K.scaleOf(bone) (optional): a specimen's proportions, as an extra bone scale.
  solve(ch, K = null) {
    const out = new Array(this.bones.length);
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i];
      const sc = b.scale ? b.scale(ch) : null;
      const ks = K && K.scaleOf ? K.scaleOf(b) : null;
      const sx = (sc ? sc[0] : 1) * (ks ? ks[0] : 1), sy = (sc ? sc[1] : 1) * (ks ? ks[1] : 1);
      const local = matLocal(b.x || 0, b.y || 0, this.angle(b, ch), sx, sy);
      out[i] = b.parent ? matMul(out[this.index.get(b.parent)], local) : local;
    }
    return out;
  }

  // Draw in the current canvas frame (already at the fighter, facing and pitch applied).
  draw(ctx, ch, K) {
    const W = this.solve(ch, K);
    for (const b of this.order) {
      const i = this.index.get(b.name);
      if (K.hidden && K.hidden.has(b.region || b.name)) continue;
      ctx.save();
      ctx.transform(W[i][0], W[i][1], W[i][2], W[i][3], W[i][4], W[i][5]);
      K.bone = b; K.restInv = this.restInv[i]; K.restWorld = this.restWorld[i];
      b.draw(ctx, K, ch);
      ctx.restore();
    }
    return W;
  }
}

// The painting kit a part draws with. v0.03 paints flat colours per role;
// the cosmetic layer (appearance.js) replaces `paint` with patterned fills that
// are clipped to the part and laid out in rest space.
export function makeKit(colors, opts = {}) {
  const K = {
    colors,
    lw: opts.lw ?? 0.035,
    hidden: opts.hidden || null,
    bone: null, restInv: null, restWorld: null,
    // Fill a closed path with a colour role, then shading drawn inside it
    // (`detail`, clipped to the part), then the outline.
    part(ctx, role, path, detail = null, outline = true) {
      ctx.beginPath(); path(ctx);
      K.paint(ctx, role, path);
      if (detail) { ctx.save(); ctx.beginPath(); path(ctx); ctx.clip(); detail(); ctx.restore(); }
      if (outline && K.lw > 0) { ctx.beginPath(); path(ctx); ctx.strokeStyle = K.colors.line; ctx.lineWidth = K.lw; ctx.lineJoin = 'round'; ctx.stroke(); }
    },
    paint(ctx, role) {
      ctx.fillStyle = K.colors[role] || K.colors.shell;
      ctx.fill();
    },
    // An unpatterned detail (shading, teeth, eyes).
    flat(ctx, role, path) {
      ctx.beginPath(); path(ctx);
      ctx.fillStyle = K.colors[role] || role;
      ctx.fill();
    },
    line(ctx, role, width, path) {
      ctx.beginPath(); path(ctx);
      ctx.strokeStyle = K.colors[role] || role; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke();
    },
  };
  return K;
}
