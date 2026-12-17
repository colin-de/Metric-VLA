// Metric-VLA 3D rollout viewer. Replays recorded evaluation rollouts; nothing here is simulated in the browser.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/meshopt_decoder.module.js';

const BASE = new URL('../viewer3d/', import.meta.url).href;
const C = { pose: 0x58b4ea, goal: 0xe8795f, path: 0x58b4ea, act: 0x6fce7f, base: 0xb9bec6 };
const CSS = { pose: '#58b4ea', base: '#9aa1ab', goal: '#e8795f', act: '#6fce7f' };
const GROUP = { metric: ['met', 'metric'], semantic: ['sem', 'semantic'], compose: ['cmp', 'composed'] };
const FAM = { POS: 'metric', JNT: 'metric', ROT: 'metric', 'R-LR': 'compose', 'R-BT': 'semantic', 'R-ON': 'semantic', 'PT-dir': 'semantic', 'C-TWRD': 'compose' }, cap = s => s[0].toUpperCase() + s.slice(1) + '.';
const V = (a, o = 0) => new THREE.Vector3(a[o], a[o + 1], a[o + 2]);
const Q = (a, o = 0) => new THREE.Quaternion(a[o], a[o + 1], a[o + 2], a[o + 3]);
const wxyz = q => new THREE.Quaternion(q[1], q[2], q[3], q[0]);
const $ = (s, r) => r.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), tex = new THREE.TextureLoader();
const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f().catch(e => { cache.delete(k); throw e; })); return cache.get(k); };
// static hosting sometimes answers a single request with a 5xx: try again before giving up
const retry = async (f, n = 3) => { for (let k = 0; ; k++) try { return await f(); } catch (e) { if (k >= n) throw e; await new Promise(r => setTimeout(r, 400 * 2 ** k)); } };
const loadGLB = n => once('g' + n, () => retry(() => gltf.loadAsync(`${BASE}mesh/${n}.glb`)).then(g => g.scene));
const loadBin = p => once('b' + p, () => retry(() => fetch(BASE + p).then(r => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.arrayBuffer(); })));

/* ---------- objects ---------- */
async function loadObject(name) {
  return once('o' + name, async () => {
    const src = await loadGLB(name), glass = /^glass/.test(name), textured = !glass && !/fork|spoon/.test(name);
    const mat = new THREE.MeshStandardMaterial({ roughness: textured ? .62 : .32, metalness: textured ? 0 : .75, color: textured ? 0xffffff : 0xc4c9d0 });
    if (glass) { mat.metalness = 0; mat.roughness = .08; mat.color.set(0xdcebf2); mat.transparent = true; mat.opacity = .5; mat.side = THREE.DoubleSide; mat.envMapIntensity = 1.6; } // the scan has no texture
    if (textured) {
      const t = await retry(() => tex.loadAsync(`${BASE}mesh/${name}.webp`));
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; mat.map = t;
    }
    const box = new THREE.Box3().setFromObject(src);
    return { src, mat, box, size: box.getSize(new THREE.Vector3()).length() };
  });
}
function instance(o, mat, shadow = true) {
  const g = o.src.clone(true);
  g.traverse(m => { if (m.isMesh) { m.material = mat || o.mat; m.castShadow = shadow; m.receiveShadow = shadow; } });
  const w = new THREE.Group(); w.add(g); return w;
}
const ghostMat = (color, opacity) => {
  // fresnel ghost: reads as a hologram of the object, with depth pre-written so back faces stay hidden
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, uniforms: { c: { value: new THREE.Color(color) }, o: { value: opacity } },
    vertexShader: 'varying vec3 n,v; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-p.xyz); gl_Position=projectionMatrix*p; }',
    fragmentShader: 'uniform vec3 c; uniform float o; varying vec3 n,v; void main(){ float f=1.-abs(dot(normalize(n),normalize(v))); gl_FragColor=vec4(mix(c,vec3(1.),f*.35),o*(.42+.9*f*f)); \n#include <colorspace_fragment>\n}'
  });
  return m;
};

/* ---------- robot: forward kinematics on recorded joint values ---------- */
class Robot {
  constructor(tree, sources, opt = {}) {
    this.root = new THREE.Group(); this.j = []; this.body = {};
    const by = {};
    for (const s of sources) s.traverse(n => { const m = /^(.+)__([a-z])$/.exec(n.name); if (m) (by[m[1]] ||= []).push(n); });
    for (const b of tree) {
      const g = new THREE.Group(), spin = new THREE.Group();
      if (b.pos) g.position.set(...b.pos); if (b.quat) g.quaternion.copy(wxyz(b.quat));
      g.add(spin); (this.body[b.parent]?.spin || this.root).add(g); this.body[b.name] = { g, spin };
      if (b.joint) this.j.push({ spin, axis: V(b.joint.axis).normalize(), slide: b.joint.type === 'slide', q: b.joint.q });
      for (const n of by[b.name] || []) {
        const c = n.clone(true);
        c.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; if (opt.tint && m.material.name === 'w') { m.material = m.material.clone(); m.material.color.set(opt.tint); } } });
        spin.add(c);
      }
    }
  }
  set(q, grip = 0) {
    for (const j of this.j) {
      const v = j.q === 'g' ? grip : j.q === '-g' ? -grip : q[j.q];
      if (j.slide) j.spin.position.copy(j.axis).multiplyScalar(v); else j.spin.quaternion.setFromAxisAngle(j.axis, v);
    }
  }
}

/* ---------- trajectories ---------- */
class Track { // columns sampled on a regular clock, linearly interpolated
  constructor(n, hz, tEnd) { this.n = n; this.hz = hz; this.tEnd = tEnd; }
  at(t) { // the last simulated sample is the scored final state and may follow a cut
    const k = Math.min(Math.max(t * this.hz, 0), this.n - 1), a = Math.floor(k), b = Math.min(a + 1, this.n - 1);
    return [a, b, k - a];
  }
}
const lerpA = (A, w, a, b, f, out) => { for (let i = 0; i < w; i++) out[i] = A[a * w + i] * (1 - f) + A[b * w + i] * f; return out; };
const unpack = (src, off, n, w, s) => { const o = new Float32Array(n * w); for (let i = 0; i < n * w; i++) o[i] = src[off + i] / s; return o; };

async function loadSim(task) {
  const raw = new Int16Array(await loadBin(`sim/${task.id}.bin`)), n = task.n;
  const part = (off, w, trk) => {
    const r = { q: new Float32Array(n * 9), p: [], r: [] };
    const S = i => off + i * w;
    for (let o = 0; o < 4 + (trk ? 1 : 0); o++) { r.p.push(new Float32Array(n * 3)); r.r.push(new Float32Array(n * 4)); }
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 7; k++) r.q[i * 9 + k] = raw[S(i) + k] / 1e4;
      for (let k = 7; k < 9; k++) r.q[i * 9 + k] = raw[S(i) + k] / 1e5;
      for (let o = 0; o < r.p.length; o++) {
        for (let k = 0; k < 3; k++) r.p[o][i * 3 + k] = raw[S(i) + 9 + o * 7 + k] / 1e4;
        for (let k = 0; k < 4; k++) r.r[o][i * 4 + k] = raw[S(i) + 12 + o * 7 + k] / 32767;
      }
    }
    return r;
  };
  return { ours: part(0, 44, true), base: part(n * 44, 37, false), n, hz: 10 };
}
async function loadRop(run) {
  const raw = new Int16Array(await loadBin(`rop/${run.id}.bin`)), n = run.n; let o = 0;
  const take = (w, s, m = n) => { const a = unpack(raw, o, m, w, s); o += m * w; return a; };
  const q = take(7, 1e4), width = take(1, 1e5), p = take(3, 1e4), r = take(4, 32767), tcp = take(3, 1e4), act = take(3, 1e4, 50 * run.chunks.length);
  return { ours: { q, width, p: [p], r: [r] }, tcp, act, n, hz: run.hz };
}

/* ---------- viewer ---------- */
class Viewer {
  constructor(root, man) {
    this.root = root; this.man = man; this.mode = 'sim'; this.t = 0; this.playing = false; this.speed = 2; this.tour = true; this.compare = false;
    this.show = { goal: true, path: true, arrow: true, act: true, all: false, cloud: true }; this.sel = { sim: [0, 0], rop: [0, 0] };
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.dom(); this.gl();
  }
  dom() {
    const r = this.root; r.innerHTML = '';
    r.append(el('div', 'v3-head', `
      <div class="v3-seg" role="tablist" aria-label="Benchmark">
        <button type="button" role="tab" data-mode="sim">LIBERO-Pose <small>simulation</small></button>
        <button type="button" role="tab" data-mode="rop">ROP <small>real robot</small></button>
      </div><div class="v3-scenes" role="group" aria-label="Scene"></div>`));
    const main = el('div', 'v3-main'), left = el('div', 'v3-left'), st = el('div', 'v3-stage'); main.append(left);
    left.append(el('div', 'v3-top', `<div class="v3-prompt"><span class="chip"></span><p></p></div>
      <div class="v3-read"><em class="res"></em><div><b class="d"></b><span>cm</span></div><div class="rot"><b class="a"></b></div><span class="cap">to goal</span></div>`), st); r.append(main); this.stage = st;
    st.innerHTML = `<canvas class="v3-gl" tabindex="0" aria-label="Interactive 3D replay. Drag to orbit, Ctrl and scroll to zoom, space to play or pause."></canvas>
      <div class="v3-split" hidden></div>
      <div class="v3-tag l" hidden>Metric-VLA</div><div class="v3-tag r" hidden>π<sub>0.5</sub></div>
      <div class="v3-label" hidden></div>
      <div class="v3-cams" role="group" aria-label="Camera"><button type="button" data-cam="obs">Front</button><button type="button" data-cam="top">Top</button><button type="button" data-cam="grip">Gripper</button></div>
      <div class="v3-load"><i></i><span>Loading 3D scene</span></div>`;
    const tl = el('div', 'v3-time', `<button type="button" class="v3-play" aria-label="Play"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="pl" d="M7 4l13 8-13 8z"/><path class="pa" d="M6 4h4v16H6z M14 4h4v16h-4z"/></svg></button>
      <canvas class="v3-chart" role="slider" tabindex="0" aria-label="Timeline"></canvas>
      <button type="button" class="v3-speed" aria-label="Playback speed">2×</button>`); left.append(tl);
    main.append(el('div', 'v3-ins', '')); r.append(el('div', 'v3-opts', '')); r.append(el('p', 'v3-note', ''));
    this.ui = { scenes: $('.v3-scenes', r), ins: $('.v3-ins', r), opts: $('.v3-opts', r), note: $('.v3-note', r), prompt: $('.v3-prompt', r), chart: $('.v3-chart', r), play: $('.v3-play', r), speed: $('.v3-speed', r), read: $('.v3-read', r), load: $('.v3-load', r), tl: $('.v3-tag.l', r), tr: $('.v3-tag.r', r), split: $('.v3-split', r), label: $('.v3-label', r), cams: $('.v3-cams', r) };
    r.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { this.tour = false; this.setMode(b.dataset.mode); });
    r.querySelectorAll('[data-cam]').forEach(b => b.onclick = () => this.camera(b.dataset.cam));
    this.ui.play.onclick = () => this.toggle();
    this.ui.speed.onclick = () => { this.speed = { 1: 2, 2: 4, 4: 1 }[this.speed]; this.ui.speed.textContent = this.speed + '×'; };
    const key = e => { if (e.code === 'Space') { e.preventDefault(); this.toggle(); } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') { e.preventDefault(); this.seek(this.t + (e.code === 'ArrowRight' ? .5 : -.5)); } };
    $('.v3-gl', r).addEventListener('keydown', key); this.ui.chart.addEventListener('keydown', key);
    const scrub = e => { const b = this.ui.chart.getBoundingClientRect(), g = this.chartGeom; if (!g) return; this.playing = false; this.tour = false; this.icon(); this.seek((e.clientX - b.left - g.x0) / (g.x1 - g.x0) * this.T); };
    this.ui.chart.onpointerdown = e => { this.ui.chart.setPointerCapture(e.pointerId); scrub(e); this.ui.chart.onpointermove = scrub; };
    this.ui.chart.onpointerup = this.ui.chart.onpointercancel = () => { this.ui.chart.onpointermove = null; };
  }
  gl() {
    const canvas = $('.v3-gl', this.root);
    const R = this.R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.0;
    const S = this.S = new THREE.Scene(); S.background = new THREE.Color(0x14171b); S.fog = new THREE.Fog(0x14171b, 2.2, 4.2);
    this.cam = new THREE.PerspectiveCamera(38, 16 / 9, .02, 12); this.cam.up.set(0, 0, 1);
    const O = this.O = new OrbitControls(this.cam, canvas); O.enableDamping = true; O.dampingFactor = .08; O.maxPolarAngle = Math.PI * .495; O.minDistance = .25; O.maxDistance = 2.6; O.enablePan = true; O.enableZoom = false;
    // leave page scrolling alone: zoom only with ctrl/cmd + wheel or pinch
    canvas.addEventListener('wheel', e => { O.enableZoom = e.ctrlKey || e.metaKey; }, { capture: true, passive: true });
    canvas.addEventListener('touchstart', e => { O.enableZoom = e.touches.length > 1; }, { capture: true, passive: true });
    canvas.style.touchAction = 'pan-y';
    O.addEventListener('start', () => { this.fly = null; this.follow = false; this.camBtn(); });
    S.add(new THREE.HemisphereLight(0xe9f1ff, 0x3a3632, 1.7));
    const key = this.key = new THREE.DirectionalLight(0xfff4e6, 2.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -.0004; key.shadow.normalBias = .004;
    Object.assign(key.shadow.camera, { left: -.75, right: .75, top: .75, bottom: -.75, near: .2, far: 3.5 }); S.add(key, key.target);
    const rim = new THREE.DirectionalLight(0x9cc7ff, .9); rim.position.set(-1.4, -1.2, 1.2); S.add(rim); const fill = this.fill = new THREE.DirectionalLight(0xffffff, 1.0); S.add(fill, fill.target);
    this.world = new THREE.Group(); S.add(this.world);
    new ResizeObserver(() => this.size()).observe(this.stage); new ResizeObserver(() => this.chart()).observe(this.ui.chart);
    new IntersectionObserver(e => { this.visible = e.at(-1).isIntersecting; /* entries can arrive batched: the last one is current */ if (this.visible) this.loop(); }, { rootMargin: '80px' }).observe(this.stage);
    this.ray = new THREE.Raycaster();
    let down; canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) { const g = this.pick(e); if (g) { this.tour = false; this.select(g.userData.k); } } });
    canvas.addEventListener('pointermove', e => { if (e.buttons) return; const g = this.pick(e), L = this.ui.label; this.hover = g; canvas.style.cursor = g ? 'pointer' : 'grab'; L.hidden = !g; if (g) { const b = this.stage.getBoundingClientRect(); L.textContent = g.userData.text; L.style.left = Math.min(e.clientX - b.left + 14, b.width - 220) + 'px'; L.style.top = e.clientY - b.top + 14 + 'px'; } });
    canvas.addEventListener('pointerleave', () => { this.ui.label.hidden = true; this.hover = null; });
  }
  pick(e) {
    if (!this.all?.visible || this.compare) return null;
    const b = this.R.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.cam);
    const h = this.ray.intersectObject(this.all, true)[0]; let o = h?.object; while (o && o.userData.k == null) o = o.parent; return o || null;
  }
  size() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight; if (!w) return;
    this.R.setSize(w, h, false); this.w = w; this.h = h;
  }

  /* ---- content ---- */
  list() { return this.mode === 'sim' ? this.man.sim : this.man.rop.runs; }
  async setMode(m) {
    this.mode = m; if (m === 'rop') this.compare = false;
    this.root.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-selected', b.dataset.mode === m));
    this.root.classList.toggle('is-rop', m === 'rop');
    await this.setScene(this.sel[m][0]);
  }
  async setScene(i) {
    const token = this.token = {}, m = this.mode; this.sel[m][0] = i; this.playing = false; this.icon();
    this.busy(true);
    try {
      const built = m === 'sim' ? await this.buildSim(this.man.sim[i]) : await this.buildRop(this.man.rop.runs[i]);
      if (token !== this.token) return;
      this.world.clear(); Object.assign(this, { all: null, robotB: null, objB: null, refs: null }, built); this.world.add(...built.add);
      this.camera('obs', true); this.sceneUI(); await this.select(m === 'sim' ? Math.min(this.sel.sim[1] ?? 0, this.meta.tasks.length - 1) : 0);
    } catch (e) { console.error(e); if (token === this.token) this.busy(true, 'This scene could not be loaded.'); }
  }
  busy(b, msg) { this.ui.load.hidden = !b; $('span', this.ui.load).textContent = msg || 'Loading 3D scene'; this.ui.load.classList.toggle('err', !!msg); }
  floor(z, opt = {}) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Vector2(...(opt.c || [0, 0])) } },
      vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec2 c; varying vec2 p; float g(vec2 q,float s,float w){ vec2 f=abs(fract(q/s-.5)-.5)*s; vec2 d=fwidth(q); vec2 a=1.-smoothstep(vec2(w),vec2(w)+d*1.2,f); return max(a.x,a.y);} void main(){ float r=length(p-c); float k=1.-smoothstep(.55,1.5,r); float a=g(p,.1,.0005)*.20+g(p,.5,.0008)*.14; gl_FragColor=vec4(vec3(.72,.80,.90),a*k*.8); }`
    }));
    g.position.z = z + .0006; g.renderOrder = 1;
    const base = new THREE.Mesh(new THREE.CircleGeometry(3, 96), new THREE.MeshStandardMaterial({ color: opt.color ?? 0x343a42, roughness: .95 })); base.position.z = z - (opt.drop || 0); base.receiveShadow = true;
    return [base, g];
  }
  async buildSim(s) {
    const [rob, ...O] = await Promise.all([loadGLB('robot'), ...s.objects.map(loadObject)]);
    const zt = .9, add = [...this.floor(zt, { c: [-.1, 0] })];
    const robot = new Robot(this.man.robot, [rob]), robotB = new Robot(this.man.robot, [rob], { tint: 0xb3b8bf });
    const obj = O.map(o => instance(o)), objB = O.map(o => instance(o));
    const A = new THREE.Group(), B = new THREE.Group(); A.add(robot.root, ...obj); B.add(robotB.root, ...objB); add.push(A, B);
    const ghost = instance(O[0], ghostMat(C.goal, .85), false);
    const all = new THREE.Group(); all.visible = false;
    s.tasks.forEach((t, k) => { const g = instance(O[0], ghostMat(C.goal, .34), false); g.position.copy(V(t.ghost)); g.quaternion.copy(Q(t.ghost, 3)); g.userData = { k, text: t.text }; all.add(g); });
    add.push(ghost, all, ...this.marks());
    return { add, A, B, robot, robotB, obj, objB, ghost, all, meta: s, subj: O[0], zt, span: s.tasks.map(t => V(t.ghost)).concat(s.start.map(p => V(p))) };
  }
  async buildRop(run) {
    const [rob, rq, ...O] = await Promise.all([loadGLB('robot'), loadGLB('robotiq'), ...run.objects.map(o => loadObject(o.mesh))]);
    const table = await loadBin('rop/' + this.man.rop.table.file), n = this.man.rop.table.n, zt = this.man.rop.table.z;
    const cl = await once('cloud', async () => {
      const a = new Int16Array(table, 0, n * 3), c = new Uint8Array(table, n * 6, n * 3), p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = a[i] / 1e4;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3, true));
      const m = new THREE.ShaderMaterial({ uniforms: { s: { value: 1 }, reveal: { value: 0 } }, transparent: true,
        vertexShader: 'attribute vec3 color; varying vec3 k; varying float a; uniform float s,reveal; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); float r=length(position.xy-vec2(.45,0.)); k=pow(color,vec3(2.2)); a=(1.-smoothstep(.5,.82,r))*smoothstep(0.,.08,reveal-r); gl_Position=projectionMatrix*p; gl_PointSize=clamp(s*.0052/-p.z,1.4,9.); }',
        fragmentShader: 'varying vec3 k; varying float a; void main(){ vec2 q=gl_PointCoord-.5; if(dot(q,q)>.25||a<.02) discard; gl_FragColor=vec4(k*.62,a); \n#include <colorspace_fragment>\n}' });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; return pts;
    });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShadowMaterial({ opacity: .5 })); shadow.position.set(.4, 0, zt + .007); shadow.receiveShadow = true; shadow.renderOrder = 2;
    const tree = this.man.robot.filter(b => /base$|link\d$/.test(b.name)).map(b => b.name === 'robot0_base' ? { ...b, pos: [0, 0, 0] } : b);
    const f = this.man.rop.flange, rt = this.man.robotiq.map(b => b.pos ? b : { ...b, pos: [0, 0, .1065 + f.coupling], quat: [Math.cos(f.yaw / 2), 0, 0, Math.sin(f.yaw / 2)] });
    const robot = new Robot([...tree, ...rt], [rob, rq]);
    const obj = O.map(o => instance(o)); run.objects.forEach((o, i) => { if (o.pose) { obj[i].position.copy(V(o.pose)); obj[i].quaternion.copy(Q(o.pose, 3)); } });
    const A = new THREE.Group(); A.add(robot.root, ...obj);
    const ghost = instance(O[0], ghostMat(C.goal, .9), false);
    const [base, grid] = this.floor(zt - .045, { c: [.4, 0], color: 0x1b1e23 });
    this.cloud = cl; this.cloudT = performance.now(); if (this.cloudSeen) cl.material.uniforms.reveal.value = 9;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(.0165, .0165, .016, 40), new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: .5 })); col.scale.set(2.2, 1, 2.2); col.rotation.x = Math.PI / 2; col.position.z = .1065 + f.coupling / 2; robot.body.robot0_link7.spin.add(col);
    return { add: [base, grid, cl, shadow, A, ghost, ...this.marks()], A, B: null, robot, obj, ghost, meta: run, subj: O[0], zt, all: null, span: [V(run.goal), V(run.start), new THREE.Vector3(.2, .1, zt), ...run.objects.filter(o => o.pose).map(o => V(o.pose))] };
  }
  marks() {
    const line = (c, w) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: w, depthTest: false, toneMapped: false })); m.renderOrder = 6; return m; };
    this.path = line(C.path, .9); this.pathB = line(C.base, .75); this.act = line(C.act, .95); this.path.material.depthTest = this.pathB.material.depthTest = true;
    this.arrow = new THREE.Group(); const am = new THREE.MeshBasicMaterial({ color: C.pose, depthTest: false, transparent: true, toneMapped: false });
    this.shaft = new THREE.Mesh(new THREE.CylinderGeometry(.0032, .0032, 1, 16).translate(0, .5, 0), am); this.head = new THREE.Mesh(new THREE.ConeGeometry(.0105, .026, 24).translate(0, -.013, 0), am); this.arrow.add(this.shaft, this.head); this.arc = line(C.pose, 1);
    this.axes = new THREE.Group(); [[1, 0, 0, 0xe5534b], [0, 1, 0, 0x57ab5a], [0, 0, 1, 0x539bf5]].forEach(a => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.0018, .0018, .07, 10).translate(0, .035, 0), new THREE.MeshBasicMaterial({ color: a[3], depthTest: false, transparent: true, toneMapped: false })); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V(a)); m.renderOrder = 7; this.axes.add(m); });
    this.shaft.renderOrder = this.head.renderOrder = 6;
    return [this.path, this.pathB, this.act, this.arrow, this.arc, this.axes];
  }
  async select(k) {
    const token = this.token, m = this.mode; let d, info;
    if (m === 'sim') { const t = this.meta.tasks[k]; this.sel.sim[1] = k; this.ui.ins.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', i === k)); d = await loadSim(t); if (token !== this.token || this.sel.sim[1] !== k) return; info = t; this.goal = { p: V(t.goal), q: Q(t.ghost, 3) }; this.pre = t; (this.meta.tasks[(k + 1) % 6] && loadBin(`sim/${this.meta.tasks[(k + 1) % 6].id}.bin`).catch(() => {})); }
    else { d = await loadRop(this.meta); if (token !== this.token) return; info = this.meta; this.goal = { p: V(info.goal), q: Q(info.goal, 3) }; }
    this.d = d; this.info = info; this.cut = m === 'sim' && info.stop < 650; this.T = (d.n - 1) / d.hz; this.clock = new Track(d.n, d.hz);
    this.ghost.position.copy(this.goal.p); this.ghost.quaternion.copy(this.goal.q);
    // object centre in its own frame: distances and arrows are drawn at the mesh centre
    this.series(); this.buildPaths(); this.promptUI(); this.optsUI();
    this.t = 0; this.chunkShown = -1; this.hold = 0; this.busy(false); this.playing = !this.reduced; this.icon(); this.pose(); this.chart(); this.loop();
  }
  series() {
    const d = this.d, g = this.goal, f = (P, R) => { const c = new Float32Array(d.n), a = new Float32Array(d.n); for (let i = 0; i < d.n; i++) { c[i] = V(P, i * 3).distanceTo(g.p) * 100; a[i] = Q(R, i * 4).normalize().angleTo(g.q) * 180 / Math.PI; } return [c, a]; };
    this.sO = f(d.ours.p[0], d.ours.r[0]); this.sB = d.base ? f(d.base.p[0], d.base.r[0]) : null; this.rot = !!this.info.rot;
    const A = this.sO[0], B = this.sO[1]; let k = 0; while (k < d.n - 1 && Math.abs(A[k] - A[0]) < .8 && Math.abs(B[k] - B[0]) < 4) k++; this.tMove = k / d.hz;
  }
  tube(P, n, r) {
    const pts = []; for (let i = 0; i < n; i++) { const v = V(P, i * 3); if (!pts.length || v.distanceTo(pts[pts.length - 1]) > .004) pts.push(v); }
    if (pts.length < 2) return new THREE.BufferGeometry();
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(400, pts.length * 3), r, 8);
  }
  buildPaths() {
    const d = this.d; this.path.geometry.dispose(); this.path.geometry = this.tube(d.ours.p[0], d.n, .0022);
    // cumulative arc length lets the path grow with the object
    const grow = P => { const L = [0]; let last = V(P, 0), s = 0, e = last.clone(); for (let i = 1; i < d.n; i++) { const v = V(P, i * 3); if (v.distanceTo(e) > .004) { s += v.distanceTo(e); e = v; } L.push(s); } return L.map(x => s ? x / s : 0); };
    this.gO = grow(d.ours.p[0]); this.pathB.geometry.dispose();
    if (d.base) { this.pathB.geometry = this.tube(d.base.p[0], d.n, .0022); this.gB = grow(d.base.p[0]); } else this.pathB.geometry = new THREE.BufferGeometry();
  }

  /* ---- per-frame ---- */
  pose() {
    const d = this.d; if (!d) return; const [a, b, f] = this.clock.at(this.t), tmp = this.tmp ||= new Float32Array(12);
    const put = (o, P, R) => { o.position.copy(V(P, a * 3)).lerp(V(P, b * 3), f); o.quaternion.copy(Q(R, a * 4)).normalize().slerp(Q(R, b * 4).normalize(), f); };
    if (this.mode === 'sim') {
      this.robot.set(lerpA(d.ours.q, 9, a, b, f, tmp)); this.obj.forEach((o, i) => put(o, d.ours.p[i], d.ours.r[i]));
      this.robotB.set(lerpA(d.base.q, 9, a, b, f, tmp)); this.objB.forEach((o, i) => put(o, d.base.p[i], d.base.r[i]));
      put(this.axes, d.ours.p[4], d.ours.r[4]);
    } else {
      const w = d.ours.width[a] * (1 - f) + d.ours.width[b] * f; this.robot.set(lerpA(d.ours.q, 7, a, b, f, tmp), .8 * (1 - Math.min(w / .085, 1)));
      put(this.obj[0], d.ours.p[0], d.ours.r[0]); this.axes.position.copy(this.obj[0].position); this.axes.quaternion.copy(this.obj[0].quaternion);
      let c = -1; this.info.chunks.forEach((k, i) => { if (k.t <= this.t + .05) c = i; }); if (c !== this.chunkShown) { this.chunkShown = c; this.act.geometry.dispose(); const pts = d.act.subarray(c * 150, c * 150 + 150); this.act.geometry = c < 0 ? new THREE.BufferGeometry() : this.tube(pts, 50, .0026); }
    }
    const S = this.show, o = this.obj[0], g = this.goal, dist = o.position.distanceTo(g.p), ang = o.quaternion.angleTo(g.q);
    // the ghost thins out as the object reaches it, so the settled object keeps its own look
    const near = Math.min(1, Math.max(dist / .05, this.rot ? ang / .5 : 0, this.compare ? .6 : 0)); this.ghost.traverse(m => { if (m.isMesh) m.material.uniforms.o.value = .9 * (.12 + .88 * near); });
    this.ghost.visible = S.goal; this.axes.visible = S.arrow; this.act.visible = this.mode === 'rop' && S.act;
    if (this.all) { this.all.visible = S.all; this.all.children.forEach(c => { c.visible = c.userData.k !== this.sel.sim[1]; }); }
    // residual: arrow for the remaining translation, arc for the remaining rotation
    const dir = g.p.clone().sub(o.position); this.arrow.visible = S.arrow && dist > .018;
    if (dist > 1e-4) { this.arrow.position.copy(o.position); this.arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); const h = Math.min(1, dist / .05); this.head.scale.setScalar(h); this.head.position.y = dist; this.shaft.scale.set(1, Math.max(dist - .024 * h, .001), 1); }
    this.arc.visible = S.arrow && this.rot && ang > .06;
    if (this.arc.visible) {
      const dq = g.q.clone().multiply(o.quaternion.clone().invert()); if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
      const ax = new THREE.Vector3(dq.x, dq.y, dq.z).normalize(), u = new THREE.Vector3(1, 0, 0).cross(ax); if (u.length() < .2) u.set(0, 1, 0).cross(ax); u.normalize(); const v = ax.clone().cross(u), r = Math.max(.055, this.subj.size * .36), pts = [];
      const nA = Math.max(6, Math.ceil(ang * 14)); for (let i = 0; i <= nA; i++) { const th = ang * i / nA; pts.push(o.position.clone().addScaledVector(u, r * Math.cos(th)).addScaledVector(v, r * Math.sin(th))); }
      this.arc.geometry.dispose(); this.arc.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), nA * 2, .0024, 8);
    }
    const grow = (m, G) => { const i = m.geometry.index; if (i) m.geometry.setDrawRange(0, Math.floor(i.count / 48 * (G[a] * (1 - f) + G[b] * f)) * 48); }; grow(this.path, this.gO); if (this.gB) grow(this.pathB, this.gB);
    this.readout(a, b, f); this.follow && this.followCam();
  }
  readout(a, b, f) {
    const mix = s => s[a] * (1 - f) + s[b] * f, u = this.ui.read, [c, an] = this.sO; $('.d', u).textContent = mix(c).toFixed(1); $('.rot', u).hidden = !this.rot; $('.a', u).textContent = Math.round(mix(an)) + '°';
    const end = this.t >= this.T - .01, r = $('.res', u), i = this.info;
    const ok = this.mode === 'sim' ? i.ours.success : true; r.textContent = end ? (ok ? 'success' : 'failure') : ''; r.className = 'res ' + (end ? (ok ? 'ok' : 'no') : '');
    u.hidden = this.compare;
    if (this.compare) { const tag = (n, S, s2) => `${n}<span>${mix(S[0]).toFixed(1)} cm${this.rot ? ' · ' + Math.round(mix(S[1])) + '°' : ''} to goal</span>${end ? `<em class="${s2 ? 'ok' : 'no'}">${s2 ? 'success' : 'failure'}</em>` : ''}`; this.ui.tl.innerHTML = tag('Metric-VLA', this.sO, ok); this.ui.tr.innerHTML = tag('<b>π<sub>0.5</sub></b>', this.sB, i.p4.success); }
    this.ui.chart.setAttribute('aria-valuetext', `${this.t.toFixed(1)} of ${this.T.toFixed(1)} seconds`); this.ui.chart.setAttribute('aria-valuenow', this.t.toFixed(1)); this.ui.chart.setAttribute('aria-valuemax', this.T.toFixed(1));
  }
  loop() {
    if (this.raf || !this.visible) return; let last = performance.now();
    const step = now => {
      this.raf = null; if (!this.visible || document.hidden) return; const dt = Math.min((now - last) / 1000, .1); last = now;
      if (this.playing && this.d) {
        if (this.t < this.T) { this.t = Math.min(this.t + dt * this.speed, this.T); this.pose(); this.chart(); }
        else if ((this.hold += dt) > 2.2) { this.hold = 0; if (this.tour && this.mode === 'sim') { if (this.sel.sim[1] + 1 < this.meta.tasks.length) this.select(this.sel.sim[1] + 1); else { this.sel.sim[1] = 0; this.setScene((this.sel.sim[0] + 1) % this.man.sim.length); } } else if (this.tour) this.setScene((this.sel.rop[0] + 1) % this.man.rop.runs.length); else { this.playing = false; this.icon(); } }
      }
      if (this.fly) { const f = this.fly; f.u = Math.min(f.u + dt / .9, 1); const e = f.u * f.u * (3 - 2 * f.u); this.cam.position.lerpVectors(f.p0, f.p1, e); this.O.target.lerpVectors(f.t0, f.t1, e); if (f.u === 1) this.fly = null; }
      if (this.mode === 'rop' && this.cloud) { const U = this.cloud.material.uniforms; U.s.value = this.h * this.R.getPixelRatio() / (2 * Math.tan(this.cam.fov * Math.PI / 360)); if (U.reveal.value < 2) { U.reveal.value += dt * 1.1; this.cloudSeen = true; } this.cloud.visible = this.show.cloud; }
      if (!this.follow) this.O.update(); this.render(); this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  render() {
    const R = this.R, w = this.w, h = this.h; if (!w || !this.d) return;
    const draw = (x, ww, base) => {
      if (this.B) { this.A.visible = !base; this.B.visible = base; } const keep = [this.arrow.visible, this.arc.visible, this.axes.visible];
      this.path.visible = this.show.path && !base; this.pathB.visible = this.show.path && base; if (base) this.arrow.visible = this.arc.visible = this.axes.visible = false;
      this.cam.aspect = ww / h; this.cam.fov = this.fov(ww / h); this.cam.updateProjectionMatrix(); R.setViewport(x, 0, ww, h); R.setScissor(x, 0, ww, h); R.setScissorTest(ww !== w); R.render(this.S, this.cam);
      [this.arrow.visible, this.arc.visible, this.axes.visible] = keep;
    };
    this.fill.position.copy(this.cam.position); this.fill.target.position.copy(this.O.target);
    if (this.compare) { const m = Math.round(w / 2); draw(0, m, false); draw(m, w - m, true); } else draw(0, w, false);
  }

  /* ---- camera ---- */
  camera(name, jump) {
    if (!this.span) return; this.follow = name === 'grip'; this.camName = name; this.camBtn(name); const sim = this.mode === 'sim';
    const c = new THREE.Box3().setFromPoints(this.span).getCenter(new THREE.Vector3()); c.z = this.zt + .07;
    this.key.position.copy(c).add(sim ? new THREE.Vector3(.5, .8, 1.5) : new THREE.Vector3(.8, -.5, 1.5)); this.key.target.position.copy(c);
    if (this.follow) { this.fly = null; return; }
    const dir = new THREE.Vector3(...(sim ? { obs: [.80, .22, .52], top: [.02, 0, 1] } : { obs: [.12, -.84, .50], top: [0, -.02, 1] })[name]).normalize();
    // smallest distance along this direction that keeps every point inside the view, with a margin for object size
    const asp = (this.compare ? this.w / 2 : this.w) / this.h, t = Math.tan(this.fov(asp) * Math.PI / 360), f = dir.clone().negate(), rt = f.clone().cross(new THREE.Vector3(0, 0, 1)).normalize(), up = rt.clone().cross(f); let D = sim ? .72 : .92;
    for (const p of this.span) { const q = p.clone().sub(c), z = q.dot(f); D = Math.max(D, (Math.abs(q.dot(rt)) + .14) / (t * asp) - z, (Math.abs(q.dot(up)) + .12) / t - z); }
    const p1 = c.clone().addScaledVector(dir, Math.min(D, 1.9)), tg = c.clone().addScaledVector(up, .035);
    if (jump || this.reduced) { this.cam.position.copy(p1); this.O.target.copy(tg); this.O.update(); } else this.fly = { p0: this.cam.position.clone(), p1, t0: this.O.target.clone(), t1: tg, u: 0 };
  }
  fov(a) { return a < 1 ? 46 : 38; }
  camBtn(n) { this.ui.cams.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.cam === n)); }
  followCam() {
    const g = this.robot.body[this.mode === 'sim' ? 'gripper0_right_gripper' : 'rq_base'].spin; g.updateWorldMatrix(true, false);
    const p = new THREE.Vector3().setFromMatrixPosition(g.matrixWorld), e = g.matrixWorld.elements, z = new THREE.Vector3(e[8], e[9], e[10]).normalize(); // approach axis
    const tip = p.clone().addScaledVector(z, .12), back = this.mode === 'sim' ? new THREE.Vector3(.34, .10, .20) : new THREE.Vector3(.12, -.34, .22);
    this.cam.position.copy(tip).add(back); this.O.target.copy(tip); this.cam.lookAt(tip);
  }

  /* ---- panels ---- */
  sceneUI() {
    const short = { 'shoe-magenta_holes_right': 'clog', 'shoe-white_black_buckles': 'sandal', 'can-cheakpeas': 'can', 'can-monster_blue': 'tall can', 'bottle-evian_red': 'bottle', 'remote-tv_white_quelle': 'white remote', 'remote-silver': 'silver remote',
      'glass-small_4': 'glass', 'box-koala': 'box', 'teapot-white_rectangle_sprout': 'teapot', 'cutlery-spoon_1': 'spoon', 'cutlery-fork_1': 'fork', 'cup-green_actys': 'cup', 'tube-baby_nivea_comfort': 'tube' };
    const sim = this.mode === 'sim', list = sim ? this.meta.tasks : this.man.rop.runs; this.ui.scenes.hidden = !sim;
    this.ui.scenes.replaceChildren(...this.man.sim.map((x, i) => { const b = el('button', '', short[x.objects[0]] + (x.unseen ? ' <small>unseen</small>' : '')); b.type = 'button'; b.setAttribute('aria-pressed', i === this.sel.sim[0]); b.onclick = () => { this.tour = false; this.sel.sim[1] = 0; this.setScene(i); }; return b; }));
    if (sim) { const l = this.ui.scenes, b = l.children[this.sel.sim[0]]; l.scrollLeft = b.offsetLeft - l.offsetLeft - (l.clientWidth - b.offsetWidth) / 2; } // phone width: the strip scrolls sideways
    this.ui.ins.replaceChildren(...list.map((t, k) => { const g = GROUP[sim ? t.group : FAM[t.family]], b = el('button', '', `<span class="v3-tags"><span class="chip ${g[0]}">${g[1]}</span>${!sim && t.unseen ? '<small>unseen object</small>' : ''}</span><span></span>`); b.type = 'button'; b.lastChild.textContent = sim ? t.text : cap(t.text); b.setAttribute('aria-pressed', k === this.sel[this.mode][sim ? 1 : 0]); b.onclick = () => { this.tour = false; sim ? this.select(k) : this.setScene(k); }; return b; }));
    if (!sim) {
      // the real-robot list is longer than the stage: it scrolls on its own, with the photos fixed below
      const l = el('div', 'v3-list', ''); l.append(...this.ui.ins.children); this.ui.ins.append(l);
      this.ui.ins.append(el('div', 'v3-photos', ['start', 'end'].map(w => `<figure><img src="${BASE}rop/${this.meta.id}_${w}.webp" alt="External camera image at the ${w} of this rollout, with the estimated object poses outlined"><figcaption>camera at ${w}</figcaption></figure>`).join('')));
      const b = l.children[this.sel.rop[0]]; l.scrollTop = b.offsetTop - (l.clientHeight - b.offsetHeight) / 2;
    }
    this.ui.note.innerHTML = this.mode === 'sim'
      ? 'Recorded closed-loop evaluation rollouts: one initial scene, several instructions. The red ghost is the goal of the current instruction; “All goals” adds the others. These are selected successes: 74 rollouts from 14 of the 90 test scenes that end with the object released and upright, so some scenes list fewer than their six instructions; over all 540 test tasks Metric-VLA succeeds on 71.3% and π<sub>0.5</sub> on 4.4%. Both policies start from the same state. The curve is the distance between the object and Metric-VLA’s predicted goal; the axes mark the tracked pose fed to the policy.'
      : 'Recorded real-robot rollouts. These fifteen are successful cases; over all 121 test cases Metric-VLA satisfies 88 and π<sub>0.5</sub> 29. Gripper motion, action chunks (green) and goal poses come from the robot logs, the tabletop from the external RGB-D camera. Objects are scanned models placed at the measured start and end poses. While held, they follow the gripper; arm joints are solved from the recorded gripper pose. Dots on the curve are the residuals the policy read at each action chunk.'
        + (this.man.rop.runs[this.sel.rop[0]].recon ? ' <b>This run:</b> the object was never manipulated in the training demonstrations. It was recorded with an earlier checkpoint and a goal computed from the instruction by rule, before gripper poses were logged; the path shown joins the robot states at each chunk with the commanded actions, which on logged runs lies within about 5 mm (median) of the measured path.' : '');
  }
  promptUI() {
    const i = this.info, c = $('.chip', this.ui.prompt), g = GROUP[this.mode === 'sim' ? i.group : FAM[i.family]]; c.className = 'chip ' + g[0]; c.textContent = g[1];
    $('p', this.ui.prompt).textContent = this.mode === 'sim' ? i.text : cap(i.text);
  }
  optsUI() {
    const o = [], add = (k, label, get, set) => { const b = el('button', 'sw-' + k, `<i></i><span>${label}</span>`); b.type = 'button'; b.setAttribute('aria-pressed', get()); b.onclick = () => { set(!get()); b.setAttribute('aria-pressed', get()); this.pose(); }; o.push(b); };
    if (this.mode === 'sim') add('cmp', 'Compare with π<sub>0.5</sub>', () => this.compare, v => { this.compare = v; this.tags(); this.camera(this.camName === 'grip' ? 'obs' : this.camName || 'obs'); this.chart(); });
    const s = (k, l) => add(k, l, () => this.show[k], v => { this.show[k] = v; });
    s('goal', 'Goal pose'); s('arrow', 'Residual'); s('path', 'Object path'); if (this.mode === 'sim') s('all', 'All goals'); else { s('act', 'Action chunk'); s('cloud', 'RGB-D scene'); }
    this.ui.opts.replaceChildren(...o); this.tags();
  }
  tags() { const c = this.compare; this.ui.tl.hidden = this.ui.tr.hidden = this.ui.split.hidden = !c; this.stage.classList.toggle('cmp', c); }
  toggle() { if (!this.d) return; if (this.t >= this.T) { this.t = 0; this.hold = 0; this.playing = true; } else this.playing = !this.playing; if (!this.playing) this.tour = false; this.icon(); this.pose(); }
  seek(t) { if (!this.d) return; this.t = Math.min(Math.max(t, 0), this.T); this.hold = 0; this.pose(); this.chart(); }
  icon() { this.ui.play.classList.toggle('on', this.playing); this.ui.play.setAttribute('aria-label', this.playing ? 'Pause' : 'Play'); }
  chart() {
    const cv = this.ui.chart, d = this.d; if (!d || !cv.clientWidth) return; const dp = Math.min(devicePixelRatio, 2), W = cv.clientWidth, H = cv.clientHeight; if (cv.width !== W * dp || cv.height !== H * dp) { cv.width = W * dp; cv.height = H * dp; }
    const x = cv.getContext('2d'); x.setTransform(dp, 0, 0, dp, 0, 0); x.clearRect(0, 0, W, H); const x0 = 34, x1 = W - 10, rows = this.rot ? 2 : 1, gap = 19, top = 14, rh = (H - top - 6 - gap * (rows - 1)) / rows; this.chartGeom = { x0, x1 };
    x.font = '11px system-ui, sans-serif'; const X = t => x0 + (x1 - x0) * t / this.T;
    const row = (k, r, unit, title) => {
      const y0 = top + r * (rh + gap), y1 = y0 + rh, A = this.sO[k], B = this.compare && this.sB ? this.sB[k] : null; let mx = 0; for (let i = 0; i < d.n; i++) mx = Math.max(mx, A[i], B ? B[i] : 0); mx = Math.max(mx * 1.06, k ? 10 : 2); const Y = v => y1 - (y1 - y0) * v / mx;
      x.strokeStyle = 'rgba(255,255,255,.14)'; x.lineWidth = 1; x.beginPath(); x.moveTo(x0, y1 + .5); x.lineTo(x1, y1 + .5); x.stroke(); x.fillStyle = '#9aa1ab'; x.textAlign = 'right'; x.fillText(Math.round(mx / 1.06) + unit, x0 - 5, y0 + 8); x.fillText('0', x0 - 5, y1 + 3); x.textAlign = 'left'; x.fillText(title, x0 + 4, y0 - 4);
      const ln = (S, c, w, until) => { x.strokeStyle = c; x.lineWidth = w; x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i < d.n; i++) { if (until != null && i / d.hz > until) break; const a = X(i / d.hz), b = Y(S[i]); i ? x.lineTo(a, b) : x.moveTo(a, b); } x.stroke(); };
      if (B) ln(B, CSS.base, 1.6); x.globalAlpha = .32; ln(A, CSS.pose, 2); x.globalAlpha = 1; ln(A, CSS.pose, 2.2, this.t);
      const [a, b, f] = this.clock.at(this.t); x.fillStyle = CSS.pose; x.beginPath(); x.arc(X(this.t), Y(A[a] * (1 - f) + A[b] * f), 4, 0, 7); x.fill();
      if (this.mode === 'rop') { x.fillStyle = '#fff'; for (const c of this.info.chunks) { const v = k ? c.deg : Math.hypot(...c.res); if (c.t <= this.T) { x.beginPath(); x.arc(X(c.t), Y(Math.min(v, mx)), 2.4, 0, 7); x.fill(); } } }
      if (B && !r) { x.textAlign = 'right'; x.fillStyle = CSS.pose; x.fillText('Metric-VLA', x1 - 46, y0 - 4); x.fillStyle = CSS.base; x.fillText('π0.5', x1 - 8, y0 - 4); }
    };
    row(0, 0, '', 'distance to goal, cm'); if (this.rot) row(1, 1, '°', 'rotation to goal');
    x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 1; x.beginPath(); x.moveTo(X(this.t), top - 6); x.lineTo(X(this.t), H - 4); x.stroke();
  }
}

/* ---------- boot: nothing is fetched until the stage is near the viewport ---------- */
const root = document.getElementById('viewer3d');
const fail = m => { root.innerHTML = `<p class="v3-fail">${m} The recorded videos below show the same policy.</p>`; };
const io = new IntersectionObserver(async e => {
  if (!e.some(x => x.isIntersecting)) return; io.disconnect();
  try {
    const man = await fetch(BASE + 'manifest.json?v=6').then(r => r.json()); await MeshoptDecoder.ready;
    const v = window.__v3 = new Viewer(root, man); document.addEventListener('visibilitychange', () => v.loop());
    const h = new URLSearchParams(location.search).get('demo'); await v.setMode(h === 'rop' ? 'rop' : 'sim');
  } catch (err) { console.error(err); fail('The 3D viewer needs WebGL 2, which is not available in this browser.'); }
}, { rootMargin: '400px' });
if (root) io.observe(root);
