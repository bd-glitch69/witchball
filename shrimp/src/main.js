// UI glue: fighter selection, the loop, speed, pause, rematch, encouragement,
// the commentary feed and shareable seeds. The simulation knows none of this.

import { PARAMS } from './params.js';
import { createMatch, step, fingerprint } from './sim.js';
import { generateFighter, rating, ATTRS, TENDS } from './fighters.js';
import { Renderer } from './render.js';
import { Commentary, VOICES } from './commentary.js';
import { genomeFor, encodeLook, decodeLook } from './art/appearance.js';
import { hash32 } from './rng.js';
import { topMoves } from './world.js';

const P = PARAMS;
const DT = 1 / P.tick;
const SPECIES = ['shrimp', 'crayfish', 'lobster'];
const $ = (id) => document.getElementById(id);

const randSeed = () => Math.floor(Math.random() * 99999) + 1;

const setup = {
  seed: randSeed(),
  enc: 'both',          // which corners may shout: both | red | blue | off
  rules: 'standard',    // standard (ring-outs) | enclosed
  moves: 'off',         // moves v1: off | tame | asis | crazy (readHash: the prototype's own page starts at asis)
  corners: [
    { species: 'shrimp', fseed: randSeed() },
    { species: 'lobster', fseed: randSeed() },
  ],
};

// URL hash: #m=1234&a=shrimp.55&b=lobster.66
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('m')) setup.seed = Number(h.get('m')) >>> 0;
  if (['both', 'red', 'blue', 'off'].includes(h.get('enc'))) setup.enc = h.get('enc');
  if (h.get('rules') === 'enclosed') setup.rules = 'enclosed';
  // mv: the new moves (moves v1). The page on its own starts with them as is; inside the hub, or with a fighter
  // brought in whole (da/db), they stay off unless asked for, so a bout the books recorded replays as it was.
  setup.moves = ['off', 'tame', 'asis', 'crazy'].includes(h.get('mv')) ? h.get('mv') : h.get('embed') === '1' || h.get('da') || h.get('db') ? 'off' : 'asis';
  // skip=SECONDS fast-forwards the first bout (handy for seeds worth watching).
  setup.skip = Number(h.get('skip')) || 0;
  ['a', 'b'].forEach((k, i) => {
    const v = h.get(k);
    if (!v) return;
    const [sp, fs] = v.split('.');
    if (SPECIES.includes(sp)) setup.corners[i].species = sp;
    if (fs) setup.corners[i].fseed = Number(fs) >>> 0;
  });
  // da / db: a whole fighter definition (a Basin fighter as of its bout), base64 JSON.
  ['da', 'db'].forEach((k, i) => {
    if (!h.get(k)) return;
    try { const d = JSON.parse(decodeURIComponent(escape(atob(h.get(k))))); if (d.species === setup.corners[i].species) setup.corners[i].def = d; } catch { /* ignore */ }
  });
  // back: where we came from (the Basin or a tournament).
  const bk = h.get('back');
  setup.embed = h.get('embed') === '1';
  if (h.get('occ')) { try { setup.occ = JSON.parse(decodeURIComponent(escape(atob(h.get('occ'))))); } catch { /* ignore */ } }
  if (bk && /^(basin|world|weekend|tournament).html(#.*)?$/.test(bk)) setup.back = bk;
  // la / lb: a specimen descriptor from the lab (appearance only; the fighter
  // seed still decides the fighter).
  // ga / gb: each corner's grade (kyu/dan) from the Basin, for the header only.
  setup.grades = ['ga', 'gb'].map((k) => (h.get(k) || '').slice(0, 20));
  ['la', 'lb'].forEach((k, i) => {
    if (!h.get(k)) return;
    try { const g = decodeLook(h.get(k)); if (g.species === setup.corners[i].species) setup.corners[i].look = g; } catch { /* ignore a bad descriptor */ }
  });
}
function writeHash() {
  const c = setup.corners;
  const extra = (setup.enc !== 'both' ? `&enc=${setup.enc}` : '') + (setup.rules !== 'standard' ? `&rules=${setup.rules}` : '') + (setup.embed && setup.moves === 'off' ? '' : `&mv=${setup.moves}`);
  const looks = c.map((x, i) => (x.look ? `&${i ? 'lb' : 'la'}=${encodeLook(x.look)}` : '')).join('')
    + c.map((x, i) => (x.def ? `&${i ? 'db' : 'da'}=${encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(x.def)))))}` : '')).join('')
    + (setup.back ? `&back=${encodeURIComponent(setup.back)}` : '') + (setup.embed ? '&embed=1' : '');
  history.replaceState(null, '', `#m=${setup.seed}&a=${c[0].species}.${c[0].fseed}&b=${c[1].species}.${c[1].fseed}${extra}${looks}`);
}

let S = null, comm = null, renderer = null;
let paused = false, speed = 1, acc = 0, last = performance.now();
// An occasion's title card is read before the first bell: the bout waits until it has gone (presentation only).
let hold = 0;
const pending = [];

function defs() {
  return setup.corners.map((c) => c.def || generateFighter(c.species, c.fseed));
}

function startBout() {
  const [a, b] = defs();
  S = createMatch(a, b, setup.seed, P, { encouragement: setup.enc, ruleset: setup.rules, ...(setup.moves !== 'off' ? { moves: setup.moves } : {}) });
  comm = new Commentary(S, ...(setup.occ && typeof setup.occ.venue === 'string' && setup.occ.venue ? [setup.occ.venue] : []));
  renderer.reset();
  acc = 0;
  pending.length = 0;
  endReplay(); hl = null; hlClosed = false; bk = { flights: [] };
  $('feed').innerHTML = '';
  $('seed').value = setup.seed;
  $('enc').value = setup.enc;
  $('rules').value = setup.rules;
  $('moves').value = setup.moves;
  writeHash();
  showHint();
  if (setup.occ) {
    // An occasion (a tournament bout, the final): the booth sets the scene first.
    feed(setup.occ.lines.map((text, i) => ({ voice: i % 2 ? 'col' : 'pbp', prio: 3, t: 0, text })));
    const ban = $('occ') || Object.assign(document.createElement('div'), { id: 'occ' });
    ban.className = `occ ${setup.occ.kind || ''}`;
    ban.innerHTML = `<div class="o1">${esc(setup.occ.title)}</div><div class="o2">${esc(setup.occ.sub || '')}</div>`;
    document.querySelector('.stage').appendChild(ban);
    ban.style.animation = 'none'; void ban.offsetWidth; ban.style.animation = '';
    hold = performance.now() + 5500; // .occ's animation (style.css)
  }
  feed(comm.process(S));
  if (setup.skip) {
    const lines = [];
    while (!S.over && S.t < setup.skip) { step(S); watchEvents(S); lines.push(...comm.process(S)); }
    feed(lines.slice(-12));
    setup.skip = 0;
  }
  renderCards();
  drawBooks();
}

function feed(lines) {
  const el = $('feed');
  for (const l of lines) {
    const d = document.createElement('div');
    d.className = `line ${l.voice} p${l.prio}`;
    const m = Math.floor(l.t / 60), s = Math.floor(l.t % 60);
    d.innerHTML = `<span class="t">${m}:${String(s).padStart(2, '0')}</span><span class="who">${l.voice === 'pbp' ? VOICES.pbp.split(' ')[1].toUpperCase() : 'RUSK'}:</span>`;
    d.appendChild(document.createTextNode(l.text));
    el.prepend(d);
  }
  // Inside the hub: the booth's latest line, for its strip under the fight.
  const l = lines[lines.length - 1];
  if (l && setup.embed && window.parent !== window) window.parent.postMessage({ sb: 'line', voice: l.voice, who: l.voice === 'pbp' ? VOICES.pbp.split(' ')[1] : 'Rusk', text: l.text }, '*');
  while (el.childNodes.length > 120) el.removeChild(el.lastChild);
}

function statRow(label, v, cls = '') {
  const pct = Math.round(v * 100);
  return `<div class="stat ${cls}"><span>${label}</span><span class="b"><i style="width:${pct}%"></i></span><span class="v">${Math.round(v * 99)}</span></div>`;
}

function renderCards() {
  for (let i = 0; i < 2; i++) {
    const c = setup.corners[i];
    const d = S.fighters[i].def;
    const f = S.fighters[i];
    const sp = P.species[c.species];
    const el = $(`card${i}`);
    el.className = `card c${i}`;
    const attrRows = ATTRS.map((k) => statRow(k[0].toUpperCase() + k.slice(1), rating(d.attrs[k]) / 99)).join('');
    const tendRows = TENDS.map((k) => statRow(k[0].toUpperCase() + k.slice(1), d.tend[k], 't')).join('') + (S.mv ? statRow('Dirtiness', f.dirt, 't') : '');
    const mvl = S.mv ? `<div class="sub" id="mvline${i}" style="color:#ffd9a0">Moves: …</div>` : '';
    const dirty = S.mv && f.dirt > 0.6 ? ` <small style="font:800 11px sans-serif;color:#ff8fb0;letter-spacing:1px">FIGHTS DIRTY</small>` : '';
    const keys = i === 0 ? ['W', 'A', 'S', 'D'] : ['↑', '←', '↓', '→'];
    el.innerHTML = `
      <h3>${esc(d.name)}${d.epithet ? ` <small style="font:italic 13px Georgia;color:#c9b48c">${esc(d.epithet)}</small>` : ''}${dirty}</h3>
      <div class="sub">${i ? 'West' : 'East'} corner · ${sp.label}, ${sp.weightClass} · of ${esc(d.origin)} · record ${d.record.w}-${d.record.l} ·
        size ${(d.attrs.size * 100).toFixed(0)}% · ${f.mass.toFixed(2)} units of mass${d.world ? ` · age ${d.world.age} yrs` : ` · fighter #${c.fseed}`}</div>${mvl}
      <div class="row species">${SPECIES.map((s) => `<button data-c="${i}" data-sp="${s}" class="${s === c.species ? 'on' : ''}">${P.species[s].label}</button>`).join('')}
        <button data-c="${i}" data-reroll="1" title="Same species, new attributes">Reroll fighter</button></div>
      <div class="grid"><div><h4>Attributes</h4>${attrRows}</div><div><h4>Tendencies</h4>${tendRows}</div></div>
      <div class="encwrap${hears(i) ? '' : ' muted'}">
        <div class="enc">
          <span></span><button data-c="${i}" data-dir="up" title="Get above it (${keys[0]})">↑</button><span></span>
          <button data-c="${i}" data-dir="left" title="${keys[1]}">←</button><button data-c="${i}" data-dir="down" title="Take it to the sand (${keys[2]})">↓</button><button data-c="${i}" data-dir="right" title="${keys[3]}">→</button>
        </div>
        <div class="encnote">${hears(i) ? '' : '<b>Not listening: encouragement is off for this corner.</b> '}Shout from the corner (${keys.join(' ')}). Toward the opponent: get in there. Away: box clever. Up: get above it, throw it. Down: take it to the sand. Repeats count for less; the fighter decides.</div>
      </div>
      <div class="fstats" id="fstats${i}"></div>`;
    if (S.mv) { const lvl = setup.moves, mine = S; setTimeout(() => { if (S === mine && $(`mvline${i}`)) $(`mvline${i}`).textContent = 'Moves: ' + movesLine(d, lvl); }, 30 + i * 30); }
  }
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function updateStats() {
  for (let i = 0; i < 2; i++) {
    const f = S.fighters[i], st = f.stats;
    const el = $(`fstats${i}`);
    if (el) el.textContent = `Landed ${st.landed} of ${st.attempts} · damage dealt ${st.dmg.toFixed(0)} · throws ${st.throws} · slams ${st.slams} · escapes ${st.escapes} · knockdowns scored ${st.kds}`;
  }
}

function frame(now) {
  const realDt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (replay) { replayFrame(realDt); requestAnimationFrame(frame); return; }
  if (S.over && S.mv && !S.booked && !setup.embed) { S.booked = true; bookIt(S); } // (in the game the Basin keeps its own Books)
  if (S.over && S.mv && hl && !S.replayed && !paused) {
    if (!S.replayAt) S.replayAt = now + 2600;
    else if (now >= S.replayAt) { S.replayed = true; startReplay(); requestAnimationFrame(frame); return; }
  }
  if (!paused && now >= hold) {
    if (renderer.hitstop > 0) renderer.hitstop -= realDt;
    else {
      acc += realDt * speed;
      let n = 0;
      while (acc >= DT && n < 80) {
        step(S, pending.splice(0));
        if (S.mv) watchEvents(S);
        renderer.onEvents(S.events, S, speed);
        feed(comm.process(S));
        acc -= DT;
        n++;
        if (renderer.hitstop > 0) { acc = DT * 0.999; break; } // hold the impact frame itself
      }
    }
  }
  renderer.draw(S, paused ? 1 : Math.min(1, acc / DT), realDt, { paused, speed });
  // Inside a tournament page: tell it when the bout is over.
  if (S.over && !S.told && window.parent !== window) { S.told = true; window.parent.postMessage({ sb: 'over', winner: S.result.winner, method: S.result.method, t: S.result.t }, '*'); }
  if ((S.tick & 7) === 0) updateStats();
  requestAnimationFrame(frame);
}

function hears(corner) {
  return setup.enc === 'both' || setup.enc === (corner ? 'blue' : 'red');
}

function showHint() {
  const h = $('hint');
  const red = 'the east corner with <b>W A S D</b>', blue = 'the west corner with the <b>arrow keys</b>';
  const ring = setup.rules === 'standard' ? ' Standard rules: wholly out of the ring loses.' : ' Enclosed tank: no ring-outs, the glass is the only edge.';
  h.classList.toggle('muted', setup.enc === 'off');
  h.innerHTML = setup.enc === 'off' ? 'Encouragement is <b>off</b>: pure AI, nothing you press reaches either fighter.' + ring
    : 'Encourage ' + (setup.enc === 'both' ? red + ', ' + blue : setup.enc === 'red' ? red + ' (west is not listening)' : blue + ' (east is not listening)') + '. They hear you, and do what they like.' + ring;
}

function encourage(corner, dir) {
  if (!S || S.over || !hears(corner)) return;
  pending.push({ corner, dir });
}

function wire() {
  $('go').onclick = () => { setup.seed = (Number($('seed').value) >>> 0) || randSeed(); startBout(); };
  $('rematch').onclick = () => startBout();
  $('reseed').onclick = () => { setup.seed = randSeed(); startBout(); };
  $('newbout').onclick = newBout;
  $('pause').onclick = togglePause;
  $('enc').onchange = (e) => { setup.enc = e.target.value; startBout(); };
  $('rules').onchange = (e) => { setup.rules = e.target.value; startBout(); };
  $('moves').onchange = (e) => { setup.moves = e.target.value; startBout(); };
  $('speed').onchange = (e) => { speed = Number(e.target.value); };
  $('copy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(location.href); $('copy').textContent = 'Copied'; setTimeout(() => ($('copy').textContent = 'Copy link'), 1200); };
  document.querySelector('.corners').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const c = Number(b.dataset.c);
    if (b.dataset.sp) { setup.corners[c].species = b.dataset.sp; setup.corners[c].look = null; setup.corners[c].def = null; startBout(); }
    else if (b.dataset.reroll) { setup.corners[c].fseed = randSeed(); setup.corners[c].look = null; setup.corners[c].def = null; startBout(); }
    else if (b.dataset.dir) encourage(c, b.dataset.dir);
  });
  const keyMap = {
    KeyW: [0, 'up'], KeyA: [0, 'left'], KeyS: [0, 'down'], KeyD: [0, 'right'],
    ArrowUp: [1, 'up'], ArrowLeft: [1, 'left'], ArrowDown: [1, 'down'], ArrowRight: [1, 'right'],
  };
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') $('go').click(); return; }
    if (replay && (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); endReplay(); return; }
    if (keyMap[e.code]) { e.preventDefault(); if (!e.repeat) encourage(...keyMap[e.code]); return; }
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    else if (e.code === 'KeyR' && !setup.embed) startBout();
    else if (e.code === 'KeyN' && !setup.embed) newBout();
    else if (e.key >= '1' && e.key <= '6') { const v = ['0.25', '0.5', '1', '2', '4', '8'][Number(e.key) - 1]; $('speed').value = v; speed = Number(v); }
  });
  // A double tap on the tank pauses and plays on, as the space bar does; a double click with a mouse too (the author,
  // 7 Dec 2026: "can we make the doubletap/doubleclick work for the fight view", as it works on the baseball field).
  const tank = $('tank');
  tank.style.touchAction = 'manipulation';
  let tapped = { t: -1e9, x: 0, y: 0 }, down = null, lastPointer = 'mouse';
  tank.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; down = e.pointerType !== 'mouse' && e.isPrimary ? { x: e.clientX, y: e.clientY } : null; });
  tank.addEventListener('pointercancel', () => { down = null; });
  tank.addEventListener('pointerup', (e) => {
    if (replay) { endReplay(); return; }
    const from = down;
    down = null;
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 12) { tapped.t = -1e9; return; }
    const now = performance.now();
    if (now - tapped.t < 320 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 48) { tapped.t = -1e9; e.preventDefault(); togglePause(); }
    else tapped = { t: now, x: e.clientX, y: e.clientY };
  });
  tank.addEventListener('dblclick', (e) => { if (lastPointer !== 'mouse') return; e.preventDefault(); window.getSelection()?.removeAllRanges(); togglePause(); });
  tank.addEventListener('mousedown', (e) => { if (e.detail > 1) e.preventDefault(); });
}

// ---------------------------------------------------------------- moves v1: the replay, the Books, the Moves line
// Sandbox only, and only for a bout with the new moves. None of it touches the bout: the replay is a second copy
// of the same bout, played again from its seed and the shouts it heard.

// What counts as the bout's biggest moment (the replay shows the biggest; ties go to the later).
const HL = {
  throw: (e) => (e.upset ? 14 : e.chain >= 3 ? 10 : ({ hammer: 6, susan: 7, bowl: 6, breach: 8, launch: 4, chain: 6, suplex: 3, throw: 2 }[e.kind] || 0) + Math.min(4, (e.turns || 0) * 0.5)),
  powerbombhit: () => 9, airjuggle: (e) => (e.n >= 3 ? 4 + e.n : 0), spikeland: () => 7, cannonhit: () => 8, glassflop: () => 6,
  knockdown: () => 5, ringout: () => 9, refdq: () => 10, clawcatch: () => 5, swept: () => 3, tripped: () => 3, swarm: () => 3,
};
let hl = null, hlClosed = false, bk = { flights: [] }, replay = null;
const REPLAY_SPEED = 0.3;

function watchEvents(T) {
  for (const e of T.events) {
    const f = !hlClosed && HL[e.type]; // (after the bell nothing more counts as the bout's moment)
    if (f) { const sc = f(e); if (sc > 0 && (!hl || sc >= hl.score)) hl = { score: sc, tick: T.tick, type: e.type, b: e.b, ends: false }; }
    if (e.type === 'flight') bk.flights.push(e);
  }
  // (a moment that ends the bout: the replay gives it its whole follow-through)
  if (T.over) { hlClosed = true; if (hl && hl.tick === T.tick) hl.ends = true; }
}

function startReplay() {
  const [a, b] = defs();
  const R = createMatch(a, b, setup.seed, P, { encouragement: setup.enc, ruleset: setup.rules, moves: setup.moves });
  const log = S.inputLog;
  let li = 0;
  const stepR = () => {
    const ins = [];
    while (li < log.length && log[li].tick <= R.tick) { ins.push({ corner: log[li].corner, dir: log[li].dir }); li++; }
    step(R, ins);
  };
  // The moment, a little before and after. It plays on past the bout's end (the copy keeps moving as the live bout
  // does: a fighter rung out or thrown still flies), and while the one it happened to is still in the air, to a cap.
  const from = Math.max(0, hl.tick - Math.round(2.4 * P.tick)), to = hl.tick + Math.round((hl.ends ? 2.5 : 1.8) * P.tick);
  while (R.tick < from && !R.over) stepR();
  renderer.reset();
  replay = { R, to, cap: hl.tick + Math.round(8 * P.tick), b: hl.b, stepR, acc: 0 };
  const ov = $('replay') || Object.assign(document.createElement('div'), { id: 'replay' });
  ov.style.cssText = 'position:absolute;left:0;right:0;top:19%;text-align:center;pointer-events:none;font:900 22px "Arial Black",Impact,sans-serif;color:#fff;letter-spacing:4px;text-shadow:0 2px 6px #000';
  ov.innerHTML = 'REPLAY<div style="font:600 12px sans-serif;letter-spacing:1px;color:#ffe9b8">tap, or press Esc, to skip</div>';
  document.querySelector('.stage').appendChild(ov);
}

function replayFrame(realDt) {
  const r = replay, R = r.R;
  if (renderer.hitstop > 0) renderer.hitstop -= realDt;
  else {
    r.acc += realDt * REPLAY_SPEED;
    while (r.acc >= DT) {
      r.stepR();
      renderer.onEvents(R.events, R, REPLAY_SPEED);
      r.acc -= DT;
      if (replayDone(r)) break;
      if (renderer.hitstop > 0) { r.acc = DT * 0.999; break; }
    }
  }
  renderer.draw(R, Math.min(1, r.acc / DT), realDt, { paused: false, speed: REPLAY_SPEED });
  if (replayDone(r)) { r.hang = (r.hang || 0) + realDt; if (r.hang > 1.2) endReplay(); }
}

// Finished: past the follow-through, and the one the moment happened to has come down (or the cap is reached).
function replayDone(r) {
  if (r.R.tick >= r.cap) return true;
  if (r.R.tick < r.to) return false;
  const v = r.b >= 0 ? r.R.fighters[r.b] : null;
  if (v && (v.flight || v.state === 'held' || v.state === 'tumble')) { r.to = r.R.tick + Math.round(0.6 * P.tick); return false; }
  return true;
}

function endReplay() {
  if (!replay) return;
  replay = null;
  renderer.reset();
  const ov = $('replay');
  if (ov) ov.remove();
}

// The Books: the records, kept in this browser. Distances in centimetres (PROVISIONAL: the tank as 140 cm across).
const BOOKS_KEY = 'sb-moves-books-v1';
const BOOK_ROWS = [
  ['throw', 'Longest throw', (v) => `${Math.round(v)} cm`],
  ['launch', 'Highest launch', (v) => `${Math.round(v)} cm`],
  ['spins', 'Most spins', (v) => `${v} turns`],
  ['juggle', 'Longest juggle', (v) => `${v} hits in the air`],
  ['chain', 'Most suplexes chained', (v) => `${v}`],
  ['warnings', 'Most warnings in a bout', (v) => `${v}`],
];
function loadBooks() { try { return JSON.parse(localStorage.getItem(BOOKS_KEY)) || {}; } catch { return {}; } }
function bookIt(T) {
  const B = loadBooks(), date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const who = (i) => `${T.fighters[i].name} (${T.fighters[i].sp.label})`;
  const link = location.pathname + location.search + location.hash;
  const rec = (key, value, i) => { if (value > 0 && (!B[key] || value > B[key].value)) B[key] = { value, who: who(i), date, link, fresh: Date.now() }; };
  const cm = P.arena.w / 140;
  for (const e of bk.flights) { if (e.a < 0) continue; rec('throw', e.dist / cm, e.a); rec('launch', e.height / cm, e.a); }
  for (const f of T.fighters) {
    rec('spins', f.mvStats.spins, f.idx); rec('juggle', f.mvStats.juggle, f.idx); rec('chain', f.mvStats.chain, f.idx);
    rec('warnings', T.ref.offences[f.idx], f.idx);
  }
  if (T.result && T.result.method === 'DQ') {
    const i = 1 - T.result.winner;
    B.dq = { count: ((B.dq && B.dq.count) || 0) + 1, who: who(i), date, link, fresh: Date.now() };
  }
  try { localStorage.setItem(BOOKS_KEY, JSON.stringify(B)); } catch { /* full or private: no Books */ }
  drawBooks();
}
function drawBooks() {
  let el = $('books');
  if (!S || !S.mv || setup.embed) { if (el) el.remove(); return; }
  if (!el) {
    el = Object.assign(document.createElement('section'), { id: 'books' });
    el.style.cssText = 'margin:10px 14px 24px;padding:10px 14px;background:rgba(0,0,0,0.3);border:1px solid #5a4630;border-radius:8px;font:13px Georgia,serif;color:#f0e2c0';
    document.querySelector('.corners').after(el);
  }
  const B = loadBooks(), now = Date.now();
  const row = (label, r, val) => `<div style="display:flex;gap:10px;padding:2px 0${r && now - r.fresh < 60000 ? ';color:#ffe08a;font-weight:bold' : ''}"><span style="width:190px">${label}</span>`
    + (r ? `<span style="width:150px">${val}</span><span>${esc(r.who)}, ${esc(r.date)} · <a href="${esc(r.link)}" style="color:#c9b48c">watch</a></span>` : '<span style="color:#8a7a60">nobody yet</span>') + '</div>';
  el.innerHTML = '<h4 style="margin:0 0 6px;font:800 13px sans-serif;letter-spacing:2px;color:#ffcf7a">THE BOOKS</h4>'
    + BOOK_ROWS.map(([k, label, fmt]) => row(label, B[k], B[k] && fmt(B[k].value))).join('')
    + row('Disqualifications', B.dq, B.dq && `${B.dq.count} so far · last:`);
}

// The Moves line: the three things a fighter does most (world.js topMoves, shared with the game's cards).
const movesCache = new Map();
function movesLine(def, level) {
  const key = JSON.stringify([def.species, def.seed, def.name, level]);
  if (!movesCache.has(key)) movesCache.set(key, topMoves(def, level).join(' · ') || '—');
  return movesCache.get(key);
}

function newBout() {
  setup.seed = randSeed();
  for (const c of setup.corners) { c.fseed = randSeed(); c.look = null; c.def = null; }
  startBout();
}

function togglePause() {
  paused = !paused;
  $('pause').textContent = paused ? 'Resume' : 'Pause';
  $('pause').classList.toggle('on', paused);
}

readHash();
// fp=SECONDS: write per-second state fingerprints of this bout into the page
// (for checking that two browsers or Node agree on a seed).
{
  const fp = Number(new URLSearchParams(location.hash.slice(1)).get('fp')) || 0;
  if (fp) {
    const [a, b] = defs();
    const T = createMatch(a, b, setup.seed, P, { encouragement: setup.enc, ruleset: setup.rules, ...(setup.moves !== 'off' ? { moves: setup.moves } : {}) });
    const out = [];
    while (!T.over && T.t < fp) { step(T); if (T.tick % 60 === 0) out.push(fingerprint(T)); }
    const pre = document.createElement('pre');
    pre.id = 'fingerprints';
    pre.textContent = out.join(',');
    document.body.appendChild(pre);
  }
}
renderer = new Renderer($('tank'), P);
renderer.embed = setup.embed;
renderer.grades = setup.grades && setup.grades.some(Boolean) ? setup.grades : null;
// Each fighter's looks: a lab specimen if one was brought in, else seeded from the fighter seed.
renderer.lookFor = (f) => { const c = setup.corners[f.idx]; return c.look || genomeFor(c.species, hash32('fighter-look', c.fseed)); };
// Game addition (presentation only): the page framing this one may lend the tank a stage (the hub's open-air tank, an
// experiment of 7 Dec 2026, apps/viewer/src/tankstage.ts). It only draws; without one, everything is as the tag has it.
try { const stage = setup.embed && window.parent !== window ? window.parent.__sbStage : null; if (typeof stage === 'function') stage(renderer, { canvas: $('tank'), doc: document, P }); } catch (e) { console.warn('stage', e); }
wire();
if (setup.embed) document.body.classList.add('embed');
if (setup.back && !setup.embed) {
  const a = document.createElement('a');
  a.href = setup.back; a.className = 'backlink'; a.textContent = setup.back.startsWith('basin') || setup.back.startsWith('world') ? '← Back to the Basin' : '← Back to the tournament';
  a.style.cssText = 'font:700 13px sans-serif;color:#ffcf7a;margin-right:8px';
  document.querySelector('header').prepend(a);
}
startBout();
requestAnimationFrame(frame);

// For poking at from the console.
window.shrimp = { get S() { return S; }, setup, P, startBout };
