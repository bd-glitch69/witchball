// UI glue: fighter selection, the loop, speed, pause, rematch, encouragement,
// the commentary feed and shareable seeds. The simulation knows none of this.

import { PARAMS } from './params.js';
import { createMatch, step, fingerprint } from './sim.js';
import { generateFighter, rating, ATTRS, TENDS } from './fighters.js';
import { Renderer } from './render.js';
import { Commentary, VOICES } from './commentary.js';
import { genomeFor, encodeLook, decodeLook } from './art/appearance.js';
import { hash32 } from './rng.js';

const P = PARAMS;
const DT = 1 / P.tick;
const SPECIES = ['shrimp', 'crayfish', 'lobster'];
const $ = (id) => document.getElementById(id);

const randSeed = () => Math.floor(Math.random() * 99999) + 1;

const setup = {
  seed: randSeed(),
  enc: 'both',          // which corners may shout: both | red | blue | off
  rules: 'standard',    // standard (ring-outs) | enclosed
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
  const extra = (setup.enc !== 'both' ? `&enc=${setup.enc}` : '') + (setup.rules !== 'standard' ? `&rules=${setup.rules}` : '');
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
  S = createMatch(a, b, setup.seed, P, { encouragement: setup.enc, ruleset: setup.rules });
  comm = new Commentary(S, ...(setup.occ && typeof setup.occ.venue === 'string' && setup.occ.venue ? [setup.occ.venue] : []));
  renderer.reset();
  acc = 0;
  pending.length = 0;
  $('feed').innerHTML = '';
  $('seed').value = setup.seed;
  $('enc').value = setup.enc;
  $('rules').value = setup.rules;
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
    while (!S.over && S.t < setup.skip) { step(S); lines.push(...comm.process(S)); }
    feed(lines.slice(-12));
    setup.skip = 0;
  }
  renderCards();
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
    const tendRows = TENDS.map((k) => statRow(k[0].toUpperCase() + k.slice(1), d.tend[k], 't')).join('');
    const keys = i === 0 ? ['W', 'A', 'S', 'D'] : ['↑', '←', '↓', '→'];
    el.innerHTML = `
      <h3>${esc(d.name)}${d.epithet ? ` <small style="font:italic 13px Georgia;color:#c9b48c">${esc(d.epithet)}</small>` : ''}</h3>
      <div class="sub">${i ? 'West' : 'East'} corner · ${sp.label}, ${sp.weightClass} · of ${esc(d.origin)} · record ${d.record.w}-${d.record.l} ·
        size ${(d.attrs.size * 100).toFixed(0)}% · ${f.mass.toFixed(2)} units of mass${d.world ? ` · age ${d.world.age} yrs` : ` · fighter #${c.fseed}`}</div>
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
  if (!paused && now >= hold) {
    if (renderer.hitstop > 0) renderer.hitstop -= realDt;
    else {
      acc += realDt * speed;
      let n = 0;
      while (acc >= DT && n < 80) {
        step(S, pending.splice(0));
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
    const T = createMatch(a, b, setup.seed, P, { encouragement: setup.enc, ruleset: setup.rules });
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
