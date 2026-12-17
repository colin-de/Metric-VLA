// Interactive slides: steps, synced clips, explorable figures, and the shared 3D viewer.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
const svg = (t, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) String(a[k]).startsWith('var(') ? e.style.setProperty(k, a[k]) : e.setAttribute(k, a[k]); return e; };
const slides = $$('.slide'), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let cur = -1, step = 0, popup = null; const t0 = Date.now();

/* ---------- charts ---------- */
const SIM = { // success rate, %: all, metric, semantic, composed, unseen
  'Metric-VLA': ['', 71.3, 67.8, 78.3, 67.8, 60.6, '0.72 cm', '4.1°'], 'Cosmos Policy': ['', 17.4, 3.0, 39.4, 16.7, 7.2, '6.00 cm', '21.2°'], 'π<sub>0.5</sub>': ['', 4.4, 1.1, 10.0, 3.3, .6, '6.00 cm', '24.4°'],
  SpatialVLA: ['RGB-D', 3.9, .7, 10.0, 1.1, 2.2, '6.58 cm', '31.7°'], GeoVLA: ['RGB-D', 3.5, .7, 8.3, 2.2, 1.7, '7.99 cm', '38.9°'], 'OpenVLA-OFT': ['', 1.3, .7, 2.8, 0, 0, '6.08 cm', '24.0°'], 'Fast-WAM': ['', 1.3, .4, 3.3, 0, 0, '6.96 cm', '31.9°'], PointACT: ['RGB-D', .4, 0, 1.1, 0, .6, '8.00 cm', '39.9°'] };
const ROP = [['Translation', 30, 1, 22], ['Rotation and joint', 24, 5, 16], ['Spatial relations', 35, 20, 27], ['Part orientation', 9, 0, 5], ['Composed', 23, 3, 18]];
const ABL = [['Metric-VLA', '', 80.7, 64.4, 'Current pose and residual updated after every chunk, with layer modulation.'], ['No modulation', '', 79.8, 57.8, 'Both tokens updated, without modulating the normalization layers.'], ['Frozen at start', '', 26.7, 12.2, 'Pose and residual are given once and never updated.'], ['Start residual only', '', 11.7, 5.6, 'Only the start residual, without a current pose.'], ['No residual', '', 8.1, 5.0, 'Current pose updated, residual removed.']];
const CELLS = [['Simulator poses', 'at every step', 80.7], ['+ our tracker', 'from the true start pose', 76.7], ['+ estimated start pose', 'and predicted goal', 72.6], ['+ predicted mask', 'the full system', 71.3]];
const chart = {};
const tip = (box, row, html) => {
  const T = box.tip ||= box.appendChild(el('div', 's-tip')); T.hidden = true;
  row.addEventListener('pointermove', e => { T.innerHTML = html(); T.hidden = false; const b = box.getBoundingClientRect(); T.style.left = Math.min(e.clientX - b.left + 14, b.width - T.offsetWidth - 4) + 'px'; T.style.top = Math.min(e.clientY - b.top + 22, b.height - T.offsetHeight) + 'px'; });
  row.addEventListener('pointerleave', () => { T.hidden = true; });
};
const bar = (me, k) => `<div class="s-bar"><i class="${me ? 'me' : ''}" data-k="${k}"></i><b class="${me ? 'me' : ''}"></b></div>`;
const grow = (box, vals, scale, txt) => requestAnimationFrame(() => requestAnimationFrame(() => $$('.s-bar i', box).forEach((i, k) => { i.style.width = vals[k] * scale + '%'; i.nextElementSibling.textContent = txt(k); })));
const tabs = (names, on) => { const t = el('div', 's-tabs'); t.setAttribute('role', 'group'); names.forEach((n, i) => { const b = el('button', '', n); b.type = 'button'; b.onclick = () => { [...t.children].forEach((c, j) => c.setAttribute('aria-pressed', i === j)); on(i); }; t.append(b); }); return t; };

chart.sim = box => {
  const N = ['All 540 tasks', 'Metric', 'Semantic', 'Composed', 'Unseen objects'], names = Object.keys(SIM), note = el('p', 's-note');
  const say = ['Success means that the final object pose satisfies the command. The strongest learned baseline reaches 17.4%.', '270 tasks that command a distance, an angle, or both. No baseline exceeds 3.0%.', '180 tasks with a spatial relation or a part orientation. Baselines do best here.', '90 tasks that combine a metric value with a spatial relation.', '180 tasks on 10 objects that are absent from training.'];
  const draw = v => { grow(box, names.map(n => SIM[n][v + 1]), .9, k => SIM[names[k]][v + 1].toFixed(1) + '%'); note.textContent = say[v]; };
  const T = tabs(N, draw); box.append(T);
  names.forEach((n, i) => { const r = el('div', 's-row', `<span class="${i ? '' : 'me'}">${n}${SIM[n][0] ? `<small>${SIM[n][0]}</small>` : ''}</span>${bar(!i, i)}`); box.append(r); tip(box, r, () => `<b>${n}</b><br>All ${SIM[n][1].toFixed(1)}%, metric ${SIM[n][2].toFixed(1)}%, semantic ${SIM[n][3].toFixed(1)}%, composed ${SIM[n][4].toFixed(1)}%, unseen ${SIM[n][5].toFixed(1)}%<br>Median error on metric tasks: ${SIM[n][6]}, ${SIM[n][7]}`); });
  box.append(note); return () => T.children[0].click();
};
chart.rop = box => {
  let pct = false; const draw = () => grow(box, ROP.flatMap(r => pct ? [r[3] / r[1] * 100, r[2] / r[1] * 100] : [r[3], r[2]]), pct ? .86 : 100 / 35 * .86, k => { const r = ROP[k >> 1], v = r[k % 2 ? 2 : 3]; return pct ? Math.round(v / r[1] * 100) + '%' : `${v} of ${r[1]}`; });
  const T = tabs(['Successful cases', 'Success rate'], i => { pct = !!i; draw(); }); box.append(T, el('div', 's-key', '<span><i class="me"></i>Metric-VLA</span><span><i></i>π<sub>0.5</sub></span>'));
  ROP.forEach((r, i) => { const R = el('div', 's-row s-pair', `<span>${r[0]}</span><div>${bar(1, i)}${bar(0, i)}</div>`); box.append(R); tip(box, R, () => `<b>${r[0]}</b>, ${r[1]} cases<br>Metric-VLA ${r[3]}, π<sub>0.5</sub> ${r[2]}`); });
  box.append(el('p', 's-note', 'Median error on metric cases: 1.52\u00a0cm and 9.6° for Metric-VLA, 5.99\u00a0cm and 79.1° for π<sub>0.5</sub>. On the 20 cases with unseen objects: 14 against 2.')); return () => T.children[0].click();
};
chart.abl = box => {
  box.append(el('h3', '', 'LIBERO-Pose success with ground-truth poses'));
  ABL.forEach((a, i) => { const r = el('div', 's-row', `<span class="${i ? '' : 'me'}">${a[0]}</span>${bar(!i, i)}`); box.append(r); tip(box, r, () => `<b>${a[0]}</b><br>${a[4]}<br>All ${a[2].toFixed(1)}%, unseen objects ${a[3].toFixed(1)}%`); });
  box.append(el('p', 's-note', 'The difference between the first two rows is not statistically significant.')); return () => grow(box, ABL.map(a => a[2]), .78, k => ABL[k][2].toFixed(1) + '%');
};
chart.cells = box => {
  const g = el('div', 's-cells'); CELLS.forEach((c, i) => g.append(el('div', 's-cell', `<div class="col"><b>${c[2].toFixed(1)}%</b><i style="height:${c[2] * .3}rem"></i></div><p>${c[0]}<small>${c[1]}</small>${i ? `<small>−${(CELLS[i - 1][2] - c[2]).toFixed(1)} points</small>` : ''}</p>`)));
  box.append(g, el('p', 's-note', 'Success on the 540 LIBERO-Pose tasks. Each column replaces one more ground-truth input. Median translation error stays between 0.66 and 0.73 cm.')); return () => {};
};

/* ---------- explorable table, seen from above ---------- */
const DIR = { 'to the right': [1, 0], 'to the left': [-1, 0], 'farther from you': [0, 1], 'closer to you': [0, -1] };
class Toy {
  constructor(box, kind) {
    this.kind = kind; this.cm = 10; this.dir = 'to the right'; this.pose = false; this.start = [0, 0]; this.p = [0, 0]; const see = kind === 'see';
    const S = this.svg = svg('svg', { viewBox: '-30 -19 60 38', role: 'img', 'aria-label': 'Table seen from above, with a bottle that can be dragged' }), g = svg('g', { stroke: 'var(--grid)', 'stroke-width': .08 });
    S.append(svg('rect', { x: -30, y: -19, width: 60, height: 38, rx: 1, fill: 'var(--board)' }));
    for (let x = -25; x < 30; x += 5) g.append(svg('line', { x1: x, x2: x, y1: -19, y2: 19 })); for (let y = -15; y < 19; y += 5) g.append(svg('line', { x1: -30, x2: 30, y1: y, y2: y })); S.append(g);
    const k = svg('g', { stroke: 'var(--dim)', 'stroke-width': .15, fill: 'var(--dim)' }); k.append(svg('path', { d: 'M-28 16.6h5M-28 16.1v1M-23 16.1v1', fill: 'none' })); const kt = svg('text', { x: -25.5, y: 15.7, 'font-size': 1.25, 'text-anchor': 'middle', stroke: 'none' }); kt.textContent = '5 cm'; const ob = svg('text', { x: 28.6, y: 17.6, 'font-size': 1.25, 'text-anchor': 'end', stroke: 'none' }); ob.textContent = 'you stand on this side ↓'; k.append(kt, ob); S.append(k);
    const D = svg('defs', {}); for (const [id, c] of [['r', 'var(--res)'], ['m', 'var(--mov)']]) { const m = svg('marker', { id: `ah-${kind}-${id}`, viewBox: '0 0 10 10', refX: 8.5, refY: 5, markerWidth: 4.2, markerHeight: 4.2, orient: 'auto-start-reverse' }); m.append(svg('path', { d: 'M0 0L10 5L0 10z', fill: c })); D.append(m); } S.append(D);
    this.ghost = svg('circle', { r: 2.6, fill: 'none', stroke: 'var(--ghost)', 'stroke-width': .2, 'stroke-dasharray': '.6 .5' }); this.goal = svg('g', {}); this.goal.append(svg('circle', { r: 2.6, fill: 'rgba(201,87,63,.16)', stroke: 'var(--goal)', 'stroke-width': .28, 'stroke-dasharray': '.9 .5' })); const gt = svg('text', { y: 4.4, 'font-size': 1.5, 'text-anchor': 'middle', fill: 'var(--goal)' }); gt.textContent = 'goal'; this.goal.append(gt);
    this.mov = svg('line', { stroke: 'var(--mov)', 'stroke-width': .42, 'marker-end': `url(#ah-${kind}-m)` }); this.res = svg('line', { stroke: 'var(--res)', 'stroke-width': .55, 'marker-end': `url(#ah-${kind}-r)` }); this.end = svg('circle', { r: 2.6, fill: 'none', stroke: 'var(--res)', 'stroke-width': .2, 'stroke-dasharray': '.5 .4' });
    const o = this.obj = svg('g', { class: 't-obj', tabindex: 0, role: 'button', 'aria-label': 'Bottle. Drag it, or move it with W A S D.' }); o.append(svg('circle', { r: 4.6, fill: 'transparent' }), svg('circle', { class: 't-ring', r: 2.6, fill: '#5f9ea0', stroke: '#3f7678', 'stroke-width': .3 }), svg('circle', { r: 1.25, fill: '#f3f5f7', stroke: '#b9c3c8', 'stroke-width': .15 }));
    S.append(this.ghost, this.goal, this.end, o, this.mov, this.res); this.mov.style.pointerEvents = this.res.style.pointerEvents = this.end.style.pointerEvents = 'none';
    const ui = el('div', 't-ui', see ? `<p class="t-cmd">“Move the bottle <b class="c-res n"></b> <span class="d"></span>.”</p><label class="t-range"><input type="range" min="1" max="25" value="10" aria-label="Distance in cm"><span>1 to 25 cm</span></label><div class="t-dirs" role="group" aria-label="Direction">${Object.keys(DIR).map(d => `<button type="button">${d}</button>`).join('')}</div><br><div class="t-modes"></div><dl class="t-read"><dt>moved</dt><dd class="c-mov mv"></dd><dt>remains</dt><dd class="c-res rm"></dd></dl><p class="t-say"></p><button type="button" class="t-play">Run to the goal</button>`
      : `<div class="t-modes"></div><p class="t-say"></p><button type="button" class="t-play">Nudge the bottle</button>`);
    this.M = tabs(see ? ['Image only', 'Image + object pose'] : ['Residual updated', 'Residual frozen at start'], i => { this.on = i; this.say(); this.draw(); }); $('.t-modes', ui).append(this.M); box.append(S, ui); this.ui = ui;
    if (see) { const r = $('input', ui); r.oninput = () => { this.cm = +r.value; this.place(); }; $$('.t-dirs button', ui).forEach(b => b.onclick = () => { this.dir = b.textContent; this.place(); }); }
    $('.t-play', ui).onclick = () => see ? this.run(this.target(), 1600) : this.nudge();
    const at = e => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(S.getScreenCTM().inverse()); return [q.x, -q.y]; }; let off = null;
    o.addEventListener('pointerdown', e => { const a = at(e); off = [a[0] - this.p[0], a[1] - this.p[1]]; o.setPointerCapture(e.pointerId); this.anim = 0; });
    o.addEventListener('pointermove', e => { if (off) { const a = at(e); this.move([a[0] - off[0], a[1] - off[1]]); } }); for (const n of ['pointerup', 'pointercancel']) o.addEventListener(n, () => { off = null; });
    o.addEventListener('keydown', e => { const d = { KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1] }[e.code]; if (d) { e.preventDefault(); e.stopPropagation(); this.move([this.p[0] + d[0], this.p[1] + d[1]]); } });
  }
  target() { const d = DIR[this.dir]; return [this.start[0] + d[0] * this.cm, this.start[1] + d[1] * this.cm]; }
  place() { const d = DIR[this.dir], c = this.cm; this.anim = 0; this.start = [-d[0] * c / 2, -d[1] * c / 2]; this.move([this.start[0] + d[0] * c * .4, this.start[1] + d[1] * c * .4]); }
  move(p) { this.p = [Math.max(-27, Math.min(27, p[0])), Math.max(-16, Math.min(16, p[1]))]; this.draw(); }
  run(to, ms) { const a = this.p, t = performance.now(), id = this.anim = Math.random(); if (reduced) return this.move(to); const f = n => { if (this.anim !== id) return; const u = Math.min((n - t) / ms, 1), e = u * u * (3 - 2 * u); this.move([a[0] + (to[0] - a[0]) * e, a[1] + (to[1] - a[1]) * e]); if (u < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
  nudge() { const K = [[6, 5], [-2, -6], [9, -4], [2, 8]]; this.ki = ((this.ki ?? -1) + 1) % K.length; this.run([this.start[0] + K[this.ki][0], this.start[1] + K[this.ki][1]], 450); }
  reset(m) { this.anim = 0; this.ki = -1; this.start = [-12, 0]; this.cm = this.kind === 'see' ? 10 : 18; this.dir = 'to the right'; const r = $('input', this.ui); if (r) r.value = this.cm; if (this.kind === 'see') this.place(); this.M.children[m].click(); if (this.kind !== 'see') this.move([this.start[0] + 6, this.start[1] + 5]); }
  say() {
    $('.t-say', this.ui).textContent = this.kind === 'see' ? (this.on ? 'The pose fixes the start and the goal, so the same frame now comes with the motion that remains.' : 'Drag the bottle. No image shows where it started, so a pending command and a finished one look alike.')
      : this.on ? 'The arrow was computed once. After a nudge it points past the goal, and the policy cannot know.' : 'Drag or nudge the bottle. The arrow is recomputed from the tracked pose and still ends at the goal.';
  }
  draw() {
    const G = this.target(), p = this.p, see = this.kind === 'see', show = !see || this.on, L = (l, a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); l.style.display = show && d > .7 ? '' : 'none'; l.setAttribute('x1', a[0]); l.setAttribute('y1', -a[1]); l.setAttribute('x2', b[0]); l.setAttribute('y2', -b[1]); };
    const put = (n, q) => n.setAttribute('transform', `translate(${q[0]} ${-q[1]})`), fz = !see && this.on, e = fz ? [p[0] + G[0] - this.start[0], p[1] + G[1] - this.start[1]] : G, rm = Math.hypot(G[0] - p[0], G[1] - p[1]), mv = Math.hypot(p[0] - this.start[0], p[1] - this.start[1]);
    put(this.ghost, this.start); put(this.goal, G); put(this.obj, p); put(this.end, e); this.ghost.style.display = this.goal.style.display = show ? '' : 'none'; this.end.style.display = fz && Math.hypot(e[0] - G[0], e[1] - G[1]) > .3 ? '' : 'none'; L(this.mov, this.start, p); L(this.res, p, e);
    if (see) { $('.n', this.ui).textContent = this.cm + ' cm'; $('.d', this.ui).textContent = this.dir; $$('.t-dirs button', this.ui).forEach(b => b.setAttribute('aria-pressed', b.textContent === this.dir)); $('.mv', this.ui).textContent = show ? mv.toFixed(1) + ' cm' : '?'; $('.rm', this.ui).textContent = show ? rm.toFixed(1) + ' cm' : '?'; }
    else if (fz) $('.t-say', this.ui).textContent = mv < .3 ? 'The arrow was computed once, at the start. Nudge the bottle.' : `The arrow was computed once, at the start. After this nudge it ends ${mv.toFixed(1)} cm away from the goal.`;
  }
}

/* ---------- build ---------- */
const enter = new Map(), toys = new Map();
$$('[data-chart]').forEach(n => { const box = n.classList.contains('s-chart') ? n : $('.s-chart', n), s = n.closest('.slide'); enter.set(s, chart[n.dataset.chart](box)); });
$$('[data-toy]').forEach(s => toys.set(s, new Toy($('.s-toy', s), s.dataset.toy)));
$$('.s-clips video').forEach(v => { v.onclick = () => v.classList.toggle('big'); v.onkeydown = e => { if (e.key === 'Enter') v.click(); }; });
const cues = s => s.dataset.cues ? s.dataset.cues.split(',').map(Number) : null, steps = s => s.dataset.cues ? cues(s).length : +(s.dataset.steps || 0);

/* ---------- clips that pause at cues ---------- */
let watch = 0;
// Clips are held in memory, so stepping back works on any server, also one without range requests.
const fetchClip = async v => {
  const u = v.dataset.src; if (!u || v.asked === u) return; v.asked = u; const B = v.blobs ||= {};
  try { if (!B[u]) { const r = await fetch(u); if (!r.ok) throw 0; B[u] = URL.createObjectURL(await r.blob()); } } catch { B[u] = u; }
  if (v.dataset.src === u) v.src = B[u]; // the theme may have changed while loading
};
const clip = (s, k, from) => { // play until cue k, starting at cue `from` (null: stay paused at cue k)
  const v = $('video', s), c = cues(s), end = k < c.length ? c[k] : Infinity, id = ++watch, stop = () => { v.pause(); if (Math.abs(v.currentTime - end) > .04) v.currentTime = end; };
  const go = () => {
    if (id !== watch) return; if (from == null || reduced) { v.pause(); v.currentTime = end === Infinity ? v.duration - .05 : end; return; }
    if (from >= 0 ? Math.abs(v.currentTime - c[from]) > .06 : v.currentTime > .06) v.currentTime = from >= 0 ? c[from] : 0;
    v.play().catch(() => {}); const f = () => { if (id !== watch) return; if (v.currentTime >= end - .012) return stop(); requestAnimationFrame(f); }; f();
  };
  fetchClip(v); v.readyState ? go() : v.addEventListener('loadedmetadata', go, { once: true });
};

/* ---------- the one 3D viewer, shared by two slides ---------- */
const root = $('#viewer3d'), PRE = { sim: 0, rop: 0 };
const viewer = async s => {
  const m = s.dataset.viewer, host = $('.s-host', s); if (root.parentNode !== host) host.append(root);
  while (!window.__v3) { if (slides[cur] !== s || $('.v3-fail', root)) return; await new Promise(r => setTimeout(r, 80)); }
  const v = window.__v3; v.tour = false; if (v.mode !== m || !v.d) { if (m === 'rop') v.sel.rop = [PRE.rop, 0]; await v.setMode(m); } if (slides[cur] !== s) { v.playing = false; v.icon(); return; }
  v.playing = !reduced; v.icon(); v.loop?.();
};

/* ---------- theme: light by default, the choice is remembered ---------- */
const KEY = 'metric-vla-slides-theme', dark = () => document.documentElement.dataset.theme === 'dark';
const paint = () => { // clips and the method figure have a dark version next to the light one
  const on = dark(), name = u => u.replace(/(_dark)?(\.\w+)$/, on ? '_dark$2' : '$2'); $('[data-do=theme]').textContent = on ? 'Light' : 'Dark';
  $$('img[data-dark]').forEach(m => { if (on || m.src.includes('_dark')) m.src = name(m.getAttribute('src')); });
  $$('video[data-dark]').forEach(v => { const u = name(v.dataset.src); if (u === v.dataset.src) return; v.dataset.src = u; v.poster = name(v.getAttribute('poster')); if (v.asked) { v.asked = null; v.pause(); v.removeAttribute('src'); v.load(); fetchClip(v); } });
};
const theme = () => {
  if (dark()) delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = 'dark';
  try { dark() ? localStorage.setItem(KEY, 'dark') : localStorage.removeItem(KEY); } catch {}
  paint(); const s = slides[cur]; if (s.dataset.cues && $('video[data-dark]', s)) clip(s, step, null); speaker();
};

/* ---------- navigation ---------- */
const bg = s => s.classList.contains('s-dark');
function show(i, k = 0, dir = 1) {
  i = Math.max(0, Math.min(slides.length - 1, i)); const s = slides[i], same = i === cur, old = slides[cur], prev = step; k = Math.max(0, Math.min(steps(s), k)); cur = i; step = k;
  if (!same) {
    watch++; if (old) { old.classList.remove('on'); $$('video', old).forEach(v => { v.pause(); v.classList.remove('big'); }); if (old.dataset.viewer && window.__v3) { window.__v3.playing = false; window.__v3.icon(); } }
    s.classList.add('on'); document.body.classList.toggle('dark', bg(s)); document.activeElement?.blur?.();
    $$('video[data-loop]', s).forEach(v => { v.loop = true; if (!reduced) v.play().catch(() => {}); }); enter.get(s)?.(); if (s.dataset.viewer) viewer(s);
    for (const n of slides.slice(i + 1, i + 3)) $$('video', n).forEach(v => { if (v.dataset.src) fetchClip(v); else if (v.preload === 'none') v.preload = 'metadata'; });
  }
  s.dataset.step = k;
  if (s.dataset.cues) clip(s, k, dir > 0 && (same ? k === prev + 1 : k === 0) ? (same ? prev : -1) : null);
  if (toys.has(s) && (!same || k !== prev)) toys.get(s).reset(k);
  if (s.dataset.chart === 'cells') $$('.s-cell', s).forEach((c, j) => c.classList.toggle('off', j > k));
  $('.s-num').textContent = `${i + 1} / ${slides.length}`; $('.s-prog i').style.width = (i + (steps(s) ? k / (steps(s) + 1) : 0)) / (slides.length - 1) * 100 + '%';
  const h = `#/${i + 1}${k ? '.' + k : ''}`; if (location.hash !== h) history.replaceState(null, '', h); document.title = `${i + 1}. ${s.dataset.name} | Metric-VLA slides`; speaker();
}
const next = () => step < steps(slides[cur]) ? show(cur, step + 1) : cur < slides.length - 1 && show(cur + 1, 0);
const back = () => step > 0 ? show(cur, step - 1, -1) : cur > 0 && show(cur - 1, steps(slides[cur - 1]), -1);
const full = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
const fromHash = () => { const m = /^#\/(\d+)(?:\.(\d+))?/.exec(location.hash); show(m ? m[1] - 1 : 0, m && m[2] ? +m[2] : 0, m && m[2] ? -1 : 1); };

const menu = $('.s-menu');
const toggleMenu = on => {
  if (!on) { menu.hidden = true; return; } menu.replaceChildren(); let part, box;
  slides.forEach((s, i) => { if (s.dataset.part !== part) { part = s.dataset.part; box = el('div', '', `<h3>${part}</h3>`); menu.append(box); } const b = el('button', '', `<small>${i + 1}</small>${s.dataset.name}`); b.type = 'button'; if (i === cur) b.setAttribute('aria-current', 'true'); b.onclick = () => { toggleMenu(false); if (i !== cur) show(i); }; box.append(b); });
  menu.append(el('p', '', 'Arrow keys, space or a clicker: step. F: full screen. T: light or dark theme. S: speaker view. O or Esc: this list. Home and End: first and last slide.')); menu.hidden = false; $('[aria-current]', menu).focus();
};

/* ---------- speaker view ---------- */
function notes() {
  if (popup && !popup.closed) return popup.focus(); popup = open('', 'metric-vla-notes', 'width=900,height=640'); if (!popup) return alert('Please allow pop-ups to open the speaker view.');
  popup.document.write(`<!DOCTYPE html><title>Speaker view</title><style>:root{--a:#20222e;--b:#f4f5f8;--c:#666a78;--d:#8b909c;--e:#d9dce4}:root[data-theme=dark]{--a:#e6ebf2;--b:#151a22;--c:#a3afbe;--d:#75839a;--e:#394759;color-scheme:dark}body{margin:0;padding:28px 34px;font:17px/1.5 system-ui,sans-serif;color:var(--a);background:var(--b)}header{display:flex;justify-content:space-between;color:var(--c)}#t{font-size:34px;color:var(--a);font-variant-numeric:tabular-nums}h1{font-size:24px;margin:14px 0}#n p{font-size:22px;line-height:1.5;margin:0 0 14px;color:var(--d)}#n p.on{color:var(--a)}footer{border-top:1px solid var(--e);margin-top:22px;padding-top:14px;color:var(--c)}button{font:inherit;padding:8px 18px;margin-right:8px;cursor:pointer}</style><header><span id="k"></span><span><span id="t"></span> <button id="r">Reset timer</button></span></header><h1></h1><div id="n"></div><footer><p id="x"></p><button id="b">Back</button><button id="f">Next</button></footer>`); popup.document.close();
  const d = popup.document; let st = Date.now(); $('#r', d).onclick = () => { st = Date.now(); }; $('#b', d).onclick = back; $('#f', d).onclick = next; d.addEventListener('keydown', keys);
  const iv = setInterval(() => { if (!popup || popup.closed) return clearInterval(iv); const q = Math.floor((Date.now() - st) / 1000); $('#t', d).textContent = `${Math.floor(q / 60)}:${String(q % 60).padStart(2, '0')}`; }, 250); speaker();
}
function speaker() {
  if (!popup || popup.closed) return; const d = popup.document, s = slides[cur], N = $('.notes', s).innerHTML.split('||'); if (!$('h1', d)) return; d.documentElement.dataset.theme = dark() ? 'dark' : 'light';
  $('#k', d).textContent = `Slide ${cur + 1} of ${slides.length}${steps(s) ? `, step ${step + 1} of ${steps(s) + 1}` : ''}`; $('h1', d).textContent = s.dataset.name; $('#n', d).innerHTML = N.map((n, i) => `<p class="${N.length === 1 || i === Math.min(step, N.length - 1) ? 'on' : ''}">${n.trim()}</p>`).join(''); $('#x', d).textContent = slides[cur + 1] ? `Next: ${slides[cur + 1].dataset.name}` : 'Last slide';
}

/* ---------- input ---------- */
function keys(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const t = e.target, c = e.code, stop = f => { e.preventDefault(); e.stopPropagation(); f(); };
  if (!menu.hidden) { if (c === 'Escape' || c === 'KeyO') stop(() => toggleMenu(false)); return; }
  if (t.matches?.('input') && c.startsWith('Arrow')) return;
  if (c === 'ArrowRight' || c === 'ArrowDown' || c === 'PageDown') return stop(next); if (c === 'ArrowLeft' || c === 'ArrowUp' || c === 'PageUp') return stop(back);
  if (c === 'Space' && !t.closest?.('button, a, .v3-gl, .v3-chart')) return stop(e.shiftKey ? back : next);
  if (c === 'Home') return stop(() => show(0)); if (c === 'End') return stop(() => show(slides.length - 1)); if (c === 'KeyF') return stop(full); if (c === 'KeyS' && !t.closest?.('.t-obj')) return stop(notes);
  if (c === 'KeyT') return stop(theme); if (c === 'KeyO') return stop(() => toggleMenu(true)); if (c === 'Escape') { const b = $('video.big'); b ? b.click() : stop(() => toggleMenu(true)); }
}
addEventListener('keydown', keys, true); addEventListener('hashchange', fromHash); addEventListener('pagehide', () => popup?.close());
$('.s-nav').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ({ prev: back, next, menu: () => toggleMenu(true), notes, theme, full })[b.dataset.do](); if (b.dataset.do !== 'menu') b.blur(); });
$$('.s-video').forEach(s => s.addEventListener('click', next));
let sx = null; addEventListener('touchstart', e => { sx = e.touches.length === 1 && !e.target.closest('#viewer3d, svg, input, .s-menu') ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
addEventListener('touchend', e => { if (!sx) return; const dx = e.changedTouches[0].clientX - sx[0], dy = e.changedTouches[0].clientY - sx[1]; sx = null; if (Math.abs(dx) > 50 && Math.abs(dx) > 1.6 * Math.abs(dy)) dx < 0 ? next() : back(); });
let idle; const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 3500); }; addEventListener('pointermove', wake); addEventListener('keydown', wake); wake();
window.__deck = { show, next, back, get at() { return [cur, step]; } }; paint(); fromHash();
