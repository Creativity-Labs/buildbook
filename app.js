/* Buildbook — data-driven assembly planner.
   A project = builds/<id>/build.json + STL + schematics.
   No build step: native ES modules, vendored three.js. */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { STLLoader } from 'three/addons/STLLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const $ = s => document.querySelector(s);
const BUILD_ID = new URLSearchParams(location.search).get('build') || 'dialbox-sgi';
const BASE = `builds/${BUILD_ID}/`;
const LS_KEY = `buildbook:${BUILD_ID}`;

const ZERO = new THREE.Vector3();
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

const state = {
  build: null, nodes: [], steps: [], step: 0,
  xray: false, explode: 0, tween: null,
  overview: true, exf: 0,
  intro: { active: false, t: 0, theta: 0, ex: 0, radius: 500, center: new THREE.Vector3() },
  selected: null, pickables: [],
  lidQ: new THREE.Quaternion(), lidP: new THREE.Vector3(), lidPivot: new THREE.Vector3(),
  errors: [], loaded: 0, total: 0, ready: false
};

/* ---------------------------------------------------------------- storage */
const store = {
  read() { try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch { return {}; } },
  write(o) { try { localStorage.setItem(LS_KEY, JSON.stringify(o)); } catch {} }
};
let marks = store.read();          // { checks: {...}, bom: {...} }

/* The 360°/explode overview is this app's showcase, so it runs even when the OS
   asks for reduced motion; the operator gets an explicit motion toggle (the
   choice is remembered). */
const MOTION_KEY = 'buildbook:motion';
/* One-time reset: the first motion button showed the state ("motion: on") so
   clicking it looked like "turn on" but actually turned the animation off.
   Drop that stored value once, then let the clear toggle govern. */
try {
  if (!localStorage.getItem('buildbook:motion2')) {
    localStorage.removeItem(MOTION_KEY);
    localStorage.setItem('buildbook:motion2', '1');
  }
} catch {}
const motionOn = () => { try { return localStorage.getItem(MOTION_KEY) !== 'off'; } catch { return true; } };
function setMotion(on) {
  try { localStorage.setItem(MOTION_KEY, on ? 'on' : 'off'); } catch {}
  syncMotionUI();
}
function syncMotionUI() {
  const b = $('#btn-motion');
  if (!b) return;
  const on = motionOn();
  b.classList.toggle('on', on);
  b.innerHTML = `<span class="mdot"></span> motion ${on ? 'on' : 'off'}`;
  b.title = on ? 'Pause the 360° overview' : 'Play the 360° overview';
}

/* ---------------------------------------------------------------- three */
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(34, 1, 1, 6000);
camera.up.set(0, 0, 1);
camera.position.set(400, -360, 300);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 70;
controls.maxDistance = 1800;
controls.maxPolarAngle = Math.PI * 0.495;
controls.target.set(132, 18, 34);

/* luci */
scene.add(new THREE.HemisphereLight(0xd8ffe6, 0x16241b, 1.15));
const key = new THREE.DirectionalLight(0xfff6e8, 2.1);
key.position.set(330, -420, 560);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -320; key.shadow.camera.right = 320;
key.shadow.camera.top = 320; key.shadow.camera.bottom = -320;
key.shadow.camera.near = 1; key.shadow.camera.far = 2000;
key.shadow.bias = -0.0012;
scene.add(key);
const fill = new THREE.DirectionalLight(0xdfe6ff, 0.85);
fill.position.set(-380, -140, 220);
scene.add(fill);
const rim = new THREE.DirectionalLight(0xffffff, 0.5);
rim.position.set(60, 420, 300);
scene.add(rim);

/* piano */
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(1600, 1600),
  new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.5 })
);
floor.position.z = -3;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(700, 28, 0x2a5a3c, 0x16301f);
grid.rotation.x = Math.PI / 2;
grid.position.z = -2.98;
grid.material.transparent = true;
grid.material.opacity = 0.9;
scene.add(grid);

/* ---------------------------------------------------------------- helpers */
function stdMat(color, o = {}) {
  return new THREE.MeshStandardMaterial({
    color, roughness: o.roughness ?? 0.82, metalness: o.metalness ?? 0,
    side: THREE.DoubleSide, ...o
  });
}

function cyl(rt, rb, h, seg = 20, axis = 'y') {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  return g;
}

function orientTo(obj, dir) {
  if (!dir) return;
  const d = new THREE.Vector3(...dir).normalize();
  obj.quaternion.setFromUnitVectors(Y_AXIS, d);
}

/* ---------------------------------------------------------------- proxies */
const STEEL = () => stdMat('#aeb6c0', { metalness: 0.75, roughness: 0.34 });
const BRASS = () => stdMat('#c9a227', { metalness: 0.6, roughness: 0.34 });

function proxy(kind, o = {}, idx = 0) {
  const g = new THREE.Group();
  if (kind === 'insert') {
    g.add(new THREE.Mesh(cyl(2.1, 2.1, 5, 22), BRASS()));
  } else if (kind === 'screw') {
    const r = o.r ?? 1.5, h = o.h ?? 12, hd = o.head ?? 3.3;
    g.add(new THREE.Mesh(cyl(r, r, h, 14), STEEL()));
    const head = new THREE.Mesh(cyl(hd, hd, 1.4, 20), STEEL());
    head.position.y = h / 2 - 0.7;
    g.add(head);
    const socket = new THREE.Mesh(cyl(1.15, 1.15, 0.5, 6), stdMat('#3a3f47', { metalness: 0.5, roughness: 0.5 }));
    socket.position.y = h / 2 + 0.05;
    g.add(socket);
  } else if (kind === 'grub') {
    g.add(new THREE.Mesh(cyl(1.5, 1.5, 4.5, 12), STEEL()));
  } else if (kind === 'led') {
    const hue = (idx / 8) * 0.82;
    const c = new THREE.Color().setHSL(hue, 0.85, 0.55);
    const m = stdMat(c, { roughness: 0.25, emissive: c.clone().multiplyScalar(0.55) });
    g.add(new THREE.Mesh(cyl(2.35, 2.35, 1.6, 22, 'z'), m));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.35, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), m);
    dome.rotation.x = -Math.PI / 2;
    dome.scale.set(1, 1, 0.75);
    dome.position.z = -0.8;
    g.add(dome);
  } else if (kind === 'encoder') {
    /* local +Z points into the panel; encoder proxies are oriented by the lid block */
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(25, 20, 1.6), stdMat('#1b5c8f', { roughness: 0.65 }));
    pcb.position.z = 7;
    g.add(pcb);
    const bush = new THREE.Mesh(cyl(3.55, 3.55, 3, 18, 'z'), stdMat('#c8ccd2', { metalness: 0.65, roughness: 0.3 }));
    bush.position.z = 1.2;
    g.add(bush);
    const shaft = new THREE.Mesh(cyl(3, 3, 7, 18, 'z'), stdMat('#2b2f36', { metalness: 0.4, roughness: 0.4 }));
    shaft.position.z = -2.2;
    g.add(shaft);
    const nut = new THREE.Mesh(cyl(4.6, 4.6, 1.8, 6, 'z'), STEEL());
    nut.position.z = 4.3;
    g.add(nut);
  } else if (kind === 'board') {
    const w = o.w ?? 30, l = o.l ?? 40, h = o.h ?? 1.6;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(w, l, h), stdMat(o.color ?? '#1c4b36', { roughness: 0.6 })));
    if (o.usb) {
      const usb = new THREE.Mesh(new THREE.BoxGeometry(9, 11, 4), stdMat('#c3c8cf', { metalness: 0.8, roughness: 0.3 }));
      usb.position.set(0, l / 2 - 1, h / 2 + 2);
      g.add(usb);
      const chip = new THREE.Mesh(new THREE.BoxGeometry(12, 12, 1.2), stdMat('#20242a', { roughness: 0.5 }));
      chip.position.set(0, 0, h / 2 + 0.7);
      g.add(chip);
    }
  } else if (kind === 'de9') {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(31, 5, 12.5), stdMat('#3a3f47', { metalness: 0.5, roughness: 0.45 })));
    const flange = new THREE.Mesh(new THREE.BoxGeometry(38, 1.6, 16), stdMat('#676d76', { metalness: 0.7, roughness: 0.35 }));
    flange.position.y = 2.2;
    g.add(flange);
  } else if (kind === 'foot') {
    g.add(new THREE.Mesh(cyl(5, 5, 3, 18, 'z'), stdMat('#26282c', { roughness: 0.95 })));
  }
  return g;
}

/* ---------------------------------------------------------------- build */
async function boot() {
  setDiag('loading build.json…');
  const res = await fetch(BASE + 'build.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`build.json: HTTP ${res.status}`);
  const build = await res.json();
  state.build = build;
  state.steps = build.steps;

  document.title = `Buildbook — ${build.title}`;
  $('#h-title').textContent = build.title;
  $('#h-blurb').textContent = build.blurb || '';
  $('#h-rev').textContent = build.rev || '';
  $('#h-source').textContent = build.source || '';

  if (build.lid) {
    state.lidP.set(...build.lid.position);
    if (build.lid.pivot) state.lidPivot.set(...build.lid.pivot);
    state.lidQ.setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(build.lid.rx), 0, 0));
  }

  controls.target.set(...build.view.target);
  camera.position.set(...build.view.pos);

  await addParts(build);
  addHardware(build);
  computeExplode();

  state.total = state.nodes.length;
  $('#loading').classList.add('gone');
  state.ready = true;

  renderRail();
  renderChain();
  initProjectPicker();
  state.models = await loadModels();
  renderBom();
  syncLayoutTab();
  renderSchematics();
  renderPrint();
  if (/step=\d+/.test(location.hash)) setStep(parseStepFromHash(), { instant: true });
  else startIntro();
  updateProgress();

  setDiag('ready');
  requestAnimationFrame(loop);
  initSpacemouse();
  resize();
}

function parseStepFromHash() {
  const m = /step=(\d+)/.exec(location.hash);
  return m ? Math.max(0, Math.min(state.steps.length - 1, parseInt(m[1], 10) - 1)) : 0;
}

async function addParts(build) {
  const loader = new STLLoader();
  const cache = new Map();
  const jobs = [];
  for (const p of build.parts) {
    jobs.push((async () => {
      let geo = cache.get(p.file);
      if (!geo) {
        geo = await loader.loadAsync(BASE + p.file);
        geo.computeVertexNormals();
        cache.set(p.file, geo);
      }
      const positions = p.instances || null;
      const objs = [], bases = [], mats = [];
      const mat = stdMat(p.color, { roughness: 0.88, metalness: 0.02 });
      const count = positions ? positions.length : 1;
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = true; m.receiveShadow = true;
        if (p.transform === 'lid') {
          m.quaternion.copy(state.lidQ);
          if (positions) m.position.set(...positions[i]);
          else m.position.copy(state.lidP);
        } else if (positions) {
          m.position.set(...positions[i]);
        } else if (p.position) {
          m.position.set(...p.position);
        }
        scene.add(m);
        objs.push(m); bases.push(m.position.clone()); mats.push(mat);
        state.pickables.push(m);
      }
      const node = {
        id: p.id, name: p.name, info: p.info || '', group: p.group || p.id, file: p.file || '',
        from: p.from ?? 1, to: p.to ?? 999,
        objs, base: bases, mats,
        cur: ZERO.clone(), tgt: ZERO.clone(), enter: new THREE.Vector3(...(p.enter || [0, 0, 0])),
        ex: ZERO.clone(), explode: new THREE.Vector3(),
        explodeOverride: p.explode ? new THREE.Vector3(...p.explode) : null,
        alpha: 0, visTarget: 0, wasVis: false, isShell: !positions,
        ...spinFields(objs, p.group)
      };
      objs.forEach(o => { o.userData.node = node; });
      state.nodes.push(node);
      state.loaded++;
      setDiag(`loading models ${state.loaded}/${build.parts.length}`);
    })());
  }
  await Promise.all(jobs);
}

function addHardware(build) {
  for (const h of build.hardware) {
    const objs = [], bases = [], mats = [];
    if (h.proxy?.kind === 'wire' && h.links) {
      const g = new THREE.Group();
      const palette = ['#d9c46a', '#a8b3bd', '#8fbf8a', '#c98b7a', '#7f9dca', '#c1a3c8'];
      h.links.forEach((pts, i) => {
        const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
        const m = stdMat(palette[i % palette.length], { roughness: 0.55 });
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.9, 6, false), m);
        tube.castShadow = false;
        g.add(tube);
        mats.push(m);
      });
      scene.add(g);
      objs.push(g); bases.push(new THREE.Vector3());
    } else {
      const list = h.instances || [];
      list.forEach((inst, i) => {
        const o = h.proxy || {};
        const g = proxy(o.kind, o, i);
        const p = Array.isArray(inst) ? inst : inst.p;
        g.position.set(...p);
        if (h.orient === 'lid') g.quaternion.copy(state.lidQ);
        else if (!Array.isArray(inst) && inst.axis) orientTo(g, inst.axis);
        else if (h.instancesAxis) orientTo(g, h.instancesAxis);
        g.traverse(x => {
          if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; state.pickables.push(x); }
        });
        scene.add(g);
        objs.push(g); bases.push(g.position.clone());
        g.traverse(x => { if (x.isMesh) mats.push(x.material); });
      });
    }
    const node = {
      id: h.id, name: h.name, info: h.spec || '', group: h.group || h.id,
      from: h.from ?? 1, to: h.to ?? 999,
      objs, base: bases, mats,
      cur: ZERO.clone(), tgt: ZERO.clone(), enter: new THREE.Vector3(...(h.enter || [0, 0, 0])),
      ex: ZERO.clone(), explode: new THREE.Vector3(),
      explodeOverride: h.explode ? new THREE.Vector3(...h.explode) : null,
      alpha: 0, visTarget: 0, wasVis: false, isShell: false,
      ...spinFields(objs, h.group)
    };
    for (const g of objs) g.traverse(x => { if (x.isMesh) x.userData.node = node; });
    state.nodes.push(node);
  }
}

function spinFields(objs, group) {
  const q0 = objs.map(o => o.quaternion.clone());
  return {
    q0, q0inv: q0.map(q => q.clone().invert()),
    q: q0.map(q => q.clone()), qT: q0.map(q => q.clone()),
    pivot: group === 'lid' ? state.lidPivot.clone() : null
  };
}

/* ---------------------------------------------------------------- steps */
function setStep(i, opts = {}) {
  leaveOverview();
  const n = Math.max(0, Math.min(state.steps.length - 1, i));
  state.step = n;
  const step = state.steps[n];
  const no = n + 1;
  const go = new Map(Object.entries(step.offsets || {}).map(([k, v]) => [k, new THREE.Vector3(...v)]));

  for (const node of state.nodes) {
    const vis = no >= node.from && no <= node.to;
    if (vis && !node.wasVis) node.cur.copy(node.enter);
    node.wasVis = vis;
    node.tgt.copy(go.get(node.group) || ZERO);
    node.visTarget = vis ? 1 : 0;

    const deg = (step.rot || {})[node.group] || 0;
    if (deg && node.pivot) {
      const R = new THREE.Quaternion().setFromAxisAngle(X_AXIS, THREE.MathUtils.degToRad(deg));
      for (let i = 0; i < node.qT.length; i++) node.qT[i].copy(R).multiply(node.q0[i]);
    } else {
      for (let i = 0; i < node.qT.length; i++) node.qT[i].copy(node.q0[i]);
    }
  }

  if (opts.instant) {
    for (const node of state.nodes) {
      node.cur.copy(node.tgt); node.alpha = node.visTarget;
      for (let i = 0; i < node.q.length; i++) node.q[i].copy(node.qT[i]);
    }
    camera.position.set(...(step.camera || state.build.view).pos);
    controls.target.set(...(step.camera || state.build.view).target);
    controls.update();
  } else {
    flyTo(step.camera || state.build.view);
  }

  history.replaceState(null, '', `#step=${no}`);
  renderRail();
  updateProgress();
  $('#hud-step').textContent = `Step ${no} / ${state.steps.length}`;
  railHead(false, no);
  $('#rail-tag').textContent = step.tag || '';
  $('#btn-next').disabled = n === state.steps.length - 1;
  updateDiag();
  const shown = state.nodes.filter(x => no >= x.from && no <= x.to).map(x => x.name);
  $('#hud-parts').textContent = shown.slice(0, 3).join(' · ') + (shown.length > 3 ? ` +${shown.length - 3}` : '');
}

function railHead(overview, no) {
  $('#rail-count').innerHTML = overview
    ? `overview · <b>${state.steps.length}</b> steps`
    : `step <b>${no}</b> of <b>${state.steps.length}</b>`;
}

function flyTo(cam) {
  state.tween = {
    t: 0, dur: 0.85,
    p0: camera.position.clone(), p1: new THREE.Vector3(...cam.pos),
    t0: controls.target.clone(), t1: new THREE.Vector3(...cam.target)
  };
  controls.enabled = false;
}

/* ---------------------------------------------------------------- overview */
const INTRO = { phi: 64, speed: 0.65 };
/* One full 360° is one complete cycle: 0% → 50% → 100% → 50% → 0%, with the
   value interpolated *continuously* across each 90° quarter (no steps). */
const INTRO_STEP = Math.PI / 2;
const INTRO_LEVELS = [0, 0.5, 1, 0.5];
/* Shell transparency follows the same quarters: opaque, half, see-through, half. */
const INTRO_XRAY = [0, 0.6, 1, 0.6];
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

function introLevelAt(angle, levels) {
  const n = levels.length;
  const q = angle / INTRO_STEP;            /* quarter turn, fractional */
  const i = Math.floor(q);
  const u = q - i;                          /* 0..1 inside this quarter */
  const from = levels[((i % n) + n) % n];
  const to = levels[(((i + 1) % n) + n) % n];
  return from + (to - from) * u;            /* constant speed, fully progressive */
}

const introExplodeAt = angle => introLevelAt(angle, INTRO_LEVELS);
const introXrayAt = angle => introLevelAt(angle, INTRO_XRAY);

/* Distance that keeps every bounding-box corner inside the frustum for any
   azimuth at the overview elevation: no cropping while it turns. */
function introFitAt(corners, th, aspect, fov) {
  const vhalf = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const hhalf = vhalf * Math.max(aspect, 0.6);
  const phi = THREE.MathUtils.degToRad(INTRO.phi);
  const up0 = new THREE.Vector3(0, 0, 1);
  const dir = new THREE.Vector3(
    Math.sin(phi) * Math.cos(th),
    Math.sin(phi) * Math.sin(th),
    Math.cos(phi)
  );
  const fwd = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(fwd, up0).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  let dist = 0;
  for (const p of corners) {
    const need = Math.max(Math.abs(p.dot(right)) / hhalf, Math.abs(p.dot(up)) / vhalf) + p.dot(dir);
    if (need > dist) dist = need;
  }
  return dist * 1.12;
}

function introFit(corners, aspect, fov) {
  let dist = 0;
  for (let k = 0; k < 24; k++) {
    dist = Math.max(dist, introFitAt(corners, (k / 24) * Math.PI * 2, aspect, fov));
  }
  return dist;
}

/* Overview: whole product, all parts, camera orbiting, exploded view that
   builds itself back up, on a loop. Ends as soon as a step is chosen. */
function startIntro(force) {
  if (force) setMotion(true);
  const box = new THREE.Box3();
  for (const n of state.nodes) {
    const inFinal = n.from <= state.steps.length && n.to >= state.steps.length && n.group !== 'fit';
    n.wasVis = inFinal;
    n.visTarget = inFinal ? 1 : 0;
    n.alpha = inFinal ? 1 : 0;
    n.cur.set(0, 0, 0);
    n.tgt.set(0, 0, 0);
    for (let i = 0; i < n.q.length; i++) n.q[i].copy(n.q0[i]);
    for (let i = 0; i < n.qT.length; i++) n.qT[i].copy(n.q0[i]);
    if (inFinal) {
      const b = nodeBox(n).translate(n.explode);
      box.union(b);
    }
  }
  state.intro.center.copy(box.getCenter(new THREE.Vector3()));
  state.intro.corners = [];
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z])
        state.intro.corners.push(new THREE.Vector3(x, y, z).sub(state.intro.center));
  state.intro.radius = introFit(state.intro.corners, camera.aspect, camera.fov);
  state.intro.theta = -0.95;
  state.intro.theta0 = state.intro.theta;
  state.intro.t = 0;
  state.intro.ex = 0;
  state.intro.active = true;
  state.overview = true;
  state.exf = 0;
  state.tween = null;

  controls.target.copy(state.intro.center);
  controls.enabled = false;

  if (!motionOn()) settleOverview();

  $('#intro').hidden = false;
  $('#intro small').textContent = `overview · ${state.steps.length} steps`;
  $('#btn-next').textContent = 'Start building →';
  $('#btn-next').disabled = false;
  $('#btn-next').style.display = 'none';
  $('#tools').classList.toggle('dim', motionOn());
  $('#hud-step').textContent = 'Overview';
  $('#hud-parts').textContent = state.build.subtitle || '';
  $('#rail-tag').textContent = 'overview';
  railHead(true);
  renderChain();
  renderRail();
}

/* Static overview: assembled model framed like the build view, no animation. */
function settleOverview() {
  state.intro.active = false;
  state.intro.ex = 0;
  state.exf = 0;
  $('#explode').value = 0;
  $('#hud-parts').textContent = 'motion off — click Overview to replay';
  camera.position.set(...state.build.view.pos);
  controls.target.set(...state.build.view.target);
  controls.update();
  controls.enabled = true;
  $('#tools').classList.remove('dim');
}

function stopIntro() {
  if (!state.intro.active) return;
  state.intro.active = false;
  $('#tools').classList.remove('dim');
  controls.enabled = true;
}

function leaveOverview() {
  state.overview = false;
  $('#intro').hidden = true;
  $('#btn-next').textContent = 'Next step →';
  $('#btn-next').style.display = '';
  stopIntro();
}

/* ---------------------------------------------------------------- loop */
const clock = new THREE.Clock();
let fpsAcc = 0, fpsFrames = 0, fps = 0;

function loop() {
  const raw = clock.getDelta();
  const dt = Math.min(raw, 0.1);
  requestAnimationFrame(loop);

  const damp = 1 - Math.exp(-dt * 9);
  const tq = new THREE.Quaternion(), tv = new THREE.Vector3();

  if (state.intro.active) {
    const it = Math.min(raw, 0.25);
    state.intro.theta += it * INTRO.speed;
    const angle = state.intro.theta - state.intro.theta0;
    state.intro.ex = introExplodeAt(angle);
    state.intro.xray = introXrayAt(angle);
    /* live feedback: slider + HUD follow the overview */
    const exPct = Math.round(state.intro.ex * 100);
    const xrPct = Math.round(state.intro.xray * 100);
    if (exPct !== state.intro.exPct) {
      state.intro.exPct = exPct;
      $('#explode').value = exPct;
      $('#hud-parts').textContent = `explode ${exPct}% · x-ray ${xrPct}%`;
      $('#btn-xray').classList.toggle('on', xrPct > 50);
    }
    /* Fixed distance: the camera never zooms while the model turns and explodes. */
    const r = state.intro.radius;
    const phi = THREE.MathUtils.degToRad(INTRO.phi);
    const th = state.intro.theta;
    const c = state.intro.center;
    camera.position.set(
      c.x + r * Math.sin(phi) * Math.cos(th),
      c.y + r * Math.sin(phi) * Math.sin(th),
      c.z + r * Math.cos(phi)
    );
    camera.lookAt(c);
    controls.target.copy(c);
  }

  const exTarget = state.intro.active ? state.intro.ex : state.explode;
  state.exf += (exTarget - state.exf) * (1 - Math.exp(-dt * (state.intro.active ? 7 : 12)));

  for (const node of state.nodes) {
    node.cur.lerp(node.tgt, damp);
    node.alpha += (node.visTarget - node.alpha) * damp;
    node.ex.copy(node.explode).multiplyScalar(state.exf);

    const a = node.alpha;
    const fade = a < 0.995;
    const xf = node.isShell ? (state.intro.active ? (state.intro.xray || 0) : (state.xray ? 1 : 0)) : 0;
    const xrayOn = xf > 0.002;
    const trans = fade || xrayOn;
    const op = a * (1 - 0.8 * xf);

    for (const m of node.mats) {
      if (m.opacity !== op) m.opacity = op;
      if (m.transparent !== trans) { m.transparent = trans; m.needsUpdate = true; }
      if (m.depthWrite === xrayOn) m.depthWrite = !xrayOn;
    }
    const show = a > 0.004;
    for (let i = 0; i < node.objs.length; i++) {
      const o = node.objs[i];
      o.visible = show;
      if (show) {
        node.q[i].slerp(node.qT[i], damp);
        o.quaternion.copy(node.q[i]);
        o.position.copy(node.base[i]);
        if (node.pivot) {
          tq.copy(node.q[i]).multiply(node.q0inv[i]);
          tv.copy(node.base[i]).sub(node.pivot).applyQuaternion(tq).add(node.pivot);
          o.position.copy(tv);
        }
        o.position.add(node.cur).add(node.ex);
        if (node.isShell) o.castShadow = !xrayOn;
      }
    }
  }

  if (state.intro.active) {
    /* camera driven by the overview */
  } else if (state.tween) {
    const tw = state.tween;
    tw.t += dt / tw.dur;
    const k = tw.t >= 1 ? 1 : 1 - Math.pow(1 - tw.t, 3);
    camera.position.lerpVectors(tw.p0, tw.p1, k);
    controls.target.lerpVectors(tw.t0, tw.t1, k);
    camera.lookAt(controls.target);
    if (tw.t >= 1) { state.tween = null; controls.enabled = true; }
  } else {
    controls.update();
  }

  renderer.render(scene, camera);

  fpsAcc += Math.min(raw, 1); fpsFrames++;
  if (fpsAcc > 0.5) { fps = Math.round(fpsFrames / fpsAcc); fpsAcc = 0; fpsFrames = 0; updateDiag(); }
}

function resize() {
  const el = $('#stage');
  const w = el.clientWidth, h = el.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  /* su schermi stretti allarga il FOV verticale per non tagliare il modello */
  const baseFov = 34, baseAspect = 1.55;
  const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(baseFov / 2)) * Math.min(1, baseAspect / camera.aspect));
  camera.fov = Math.min(76, THREE.MathUtils.radToDeg(half * 2));
  camera.updateProjectionMatrix();
  if (state.intro.active && state.intro.corners) {
    state.intro.radius = introFit(state.intro.corners, camera.aspect, camera.fov);
  }
}

/* ---------------------------------------------------------------- rail */
function renderRail() {
  const ol = $('#steps');
  ol.innerHTML = '';

  /* Step 0: overview (360° + explode), click to replay. */
  const li0 = document.createElement('li');
  li0.className = 'step overview' + (state.overview ? ' on' : '');
  const h0 = document.createElement('button');
  h0.className = 'step-head';
  h0.innerHTML = `<span class="num"><span>00</span></span>
    <span class="step-title">Overview — explode cycle</span>
    <span class="tag">${state.overview && state.intro.active ? 'playing' : 'replay'}</span>`;
  h0.onclick = () => startIntro(true);
  li0.appendChild(h0);
  ol.appendChild(li0);

  state.steps.forEach((s, i) => {
    const li = document.createElement('li');
    li.className = 'step' + (i === state.step && !state.overview ? ' on' : '') + (isDone(i) ? ' done' : '');
    const head = document.createElement('button');
    head.className = 'step-head';
    head.innerHTML = `<span class="num"><span>${String(i + 1).padStart(2, '0')}</span></span>
      <span class="step-title">${esc(s.title)}</span>
      <span class="tag">${esc(s.tag || '')}</span>`;
    head.onclick = () => setStep(i);
    li.appendChild(head);

    const body = document.createElement('div');
    body.className = 'step-body';
    const ul = (s.check || []).map((c, j) => {
      const key = `s${i}-${j}`;
      const on = !!marks.checks?.[key];
      return `<li class="${on ? 'ok' : ''}"><input type="checkbox" data-key="${key}" ${on ? 'checked' : ''}><span>${esc(c)}</span></li>`;
    }).join('');
    body.innerHTML = `<p>${esc(s.text)}</p>
      ${s.tip ? `<p class="tip">${esc(s.tip)}</p>` : ''}
      ${ul ? `<ul class="checks">${ul}</ul>` : ''}
      <div class="navrow">
        <button class="ghost" data-nav="prev" ${i === 0 ? 'disabled' : ''}>← Back</button>
        <button class="primary" data-nav="next" ${i === state.steps.length - 1 ? 'disabled' : ''}>Next →</button>
      </div>`;
    body.querySelectorAll('input[type=checkbox]').forEach(cb => {
      cb.onchange = () => {
        marks.checks = marks.checks || {};
        marks.checks[cb.dataset.key] = cb.checked;
        store.write(marks);
        cb.closest('li').classList.toggle('ok', cb.checked);
        li.classList.toggle('done', isDone(i));
        updateProgress();
      };
    });
    body.querySelectorAll('[data-nav]').forEach(b => {
      b.onclick = () => setStep(i + (b.dataset.nav === 'next' ? 1 : -1));
    });
    li.appendChild(body);
    ol.appendChild(li);
  });
}

function isDone(i) {
  const s = state.steps[i];
  const checks = s.check || [];
  if (!checks.length) return false;
  return checks.every((_, j) => marks.checks?.[`s${i}-${j}`]);
}

function updateProgress() {
  renderChain();
}

function renderChain() {
  const el = $('#chain');
  if (!el || !state.steps.length) return;
  el.innerHTML = '';

  /* Step 0: the overview (360° + explode). Always available. */
  const home = document.createElement('button');
  home.className = 'node home' + (state.overview ? ' cur' : '');
  home.textContent = '⟳';
  home.title = 'Overview: explode cycle';
  home.onclick = () => startIntro(true);
  el.appendChild(home);

  state.steps.forEach((s, i) => {
    if (i >= 0) {
      const lnk = document.createElement('i');
      lnk.className = 'lnk' + (i <= state.step && !state.overview ? ' past' : '');
      el.appendChild(lnk);
    }
    const b = document.createElement('button');
    b.className = 'node'
      + (i === state.step && !state.overview ? ' cur' : '')
      + (i < state.step && !state.overview ? ' past' : '')
      + (isDone(i) ? ' done' : '');
    b.textContent = String(i + 1);
    b.title = `${i + 1}. ${s.title}`;
    b.onclick = () => setStep(i);
    el.appendChild(b);
  });
}

async function initProjectPicker() {
  const sel = $('#proj-select');
  if (!sel) return;
  sel.innerHTML = '';
  const cur = document.createElement('option');
  cur.value = BUILD_ID;
  cur.textContent = state.build?.title || BUILD_ID;
  cur.selected = true;
  sel.appendChild(cur);
  sel.addEventListener('change', () => {
    if (sel.value && sel.value !== BUILD_ID) {
      location.href = `planner.html?build=${encodeURIComponent(sel.value)}`;
    }
  });
  try {
    const r = await fetch('builds/index.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const idx = await r.json();
    const list = (idx.projects || []).map(p => typeof p === 'string' ? { id: p } : p);
    for (const p of list) {
      if (p.id === BUILD_ID) continue;
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.title || p.id;
      sel.appendChild(o);
    }
  } catch { /* current project only */ }
}

/* Bounding box of a node in world space (geometry, not just its origin). */
function nodeBox(n) {
  const b = new THREE.Box3();
  for (const o of n.objs) {
    o.updateMatrixWorld(true);
    b.expandByObject(o);
  }
  return b;
}

/* Exploded view vectors: every part moves away from the assembly centre,
   computed from its own geometry so it works at any scale or orientation.
   A part can override it in build.json with "explode": [x,y,z]. */
function computeExplode() {
  const finals = state.nodes.filter(n => n.to >= state.steps.length && n.group !== 'fit');
  if (!finals.length) return;
  const box = new THREE.Box3();
  for (const n of finals) box.union(nodeBox(n));
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  const k = maxDim * 0.12;
  for (const n of finals) {
    if (n.explodeOverride) { n.explode.copy(n.explodeOverride); continue; }
    const c = nodeBox(n).getCenter(new THREE.Vector3());
    const dir = c.sub(center);
    if (dir.length() < maxDim * 0.02) dir.set(0, 0, 1);
    n.explode.copy(dir.normalize().multiplyScalar(k));
  }
}

/* ---------------------------------------------------------------- BOM */
/* Optional 3D models for BOM rows: builds/<id>/models/index.json */
async function loadModels() {
  try {
    const r = await fetch(`${BASE}models/index.json`, { cache: 'no-cache' });
    if (!r.ok) return {};
    return (await r.json()).models || {};
  } catch { return {}; }
}

function renderBom() {
  const wrap = $('#bom');
  wrap.innerHTML = '';
  const dls = state.build.downloads || [];
  if (dls.length) {
    const p = document.createElement('p');
    p.className = 'downloads';
    p.innerHTML = dls.map(d =>
      `<a class="dl" href="${BASE}${encodeURI(d.href)}" download>⬇ ${esc(d.label)}</a>`).join(' ');
    wrap.appendChild(p);
  }
  state.build.bom.forEach((sec, si) => {
    const d = document.createElement('div');
    d.className = 'bom-sec';
    const rows = sec.items.map((it, ii) => {
      const key = `b${si}-${ii}`;
      const on = !!marks.bom?.[key];
      return `<tr class="${on ? 'done' : ''}">
        <td class="c"><input type="checkbox" data-key="${key}" ${on ? 'checked' : ''}></td>
        <td class="q">${it.qty}×</td>
        <td class="n">${it.name.endsWith('.stl')
          ? `<a href="${BASE}stl/${encodeURIComponent(it.name)}" download>${esc(it.name)}</a>` +
            ` <button class="bom-view" data-name="${esc(it.name)}" title="View in 3D">3D</button>` +
            ` <button class="bom-view bom-3dfx" data-name="${esc(it.name)}" title="Open in 3dfx">3dfx</button>`
          : esc(it.name) +
            (state.models?.[it.name]
              ? ` <button class="bom-view bom-model" data-name="${esc(it.name)}" data-file="${esc(state.models[it.name].file)}" title="${esc(state.models[it.name].label || '3D model')}">3D</button>`
              : '')}</td>
        <td class="note">${esc(it.note || '')}</td>
      </tr>`;
    }).join('');
    d.innerHTML = `<h3>${esc(sec.section)}</h3>
      <table class="bom-table">${rows}</table>`;
    d.querySelectorAll('.bom-view').forEach(b => {
      b.onclick = () => {
        if (b.classList.contains('bom-model')) return stlView.show(`models/${b.dataset.file}`, b.dataset.name);
        if (b.classList.contains('bom-3dfx')) return openIn3dfx(`stl/${b.dataset.name}`, b.dataset.name);
        stlView.show(`stl/${b.dataset.name}`, b.dataset.name);
      };
    });
    d.querySelectorAll('input[type=checkbox]').forEach(cb => {
      cb.onchange = () => {
        marks.bom = marks.bom || {};
        marks.bom[cb.dataset.key] = cb.checked;
        store.write(marks);
        cb.closest('tr').classList.toggle('done', cb.checked);
      };
    });
    wrap.appendChild(d);
  });
}

/* ---------------------------------------------------------- schematics */
function renderSchematics() {
  const wrap = $('#schematics');
  wrap.innerHTML = '';
  for (const s of state.build.schematics || []) {
    const card = document.createElement('div');
    card.className = 'sch';
    const src = /^https?:\/\//.test(s.src) ? s.src : BASE + s.src;
    card.innerHTML = `<div class="thumb"><img src="${src}" alt="${esc(s.title)}" loading="lazy"></div>
      <div class="cap"><b>${esc(s.title)}</b><span>${esc(s.note || '')}</span></div>`;
    card.onclick = () => {
      const lb = $('#lightbox');
      $('#lb-img').src = src;
      lb.showModal();
    };
    wrap.appendChild(card);
  }
  $('#lb-x').onclick = () => $('#lightbox').close();
  $('#lightbox').onclick = e => { if (e.target.id === 'lightbox') e.currentTarget.close(); };
}

/* ---------------------------------------------------------------- KiCad */
/* KiCad sources live in builds/<id>/kicad/ with an index.json manifest.
   The manifest keeps build.json untouched and lets a project ship just a
   schematic, or schematic + board. */
let kcAll = null, kcSch = [], kcReady = false;
let layFiles = [], layReady = false;

async function kicadFiles() {
  if (kcAll) return kcAll;
  try {
    const r = await fetch(`${BASE}kicad/index.json`, { cache: 'no-cache' });
    kcAll = r.ok ? ((await r.json()).files || []) : [];
  } catch { kcAll = []; }
  return kcAll;
}

/* KiCanvas reads src when the element connects and fits the drawing to the box
   it finds: mount a fresh node into a plain, already-sized holder. */
async function mountKicanvas(holderSel, src) {
  await customElements.whenDefined('kicanvas-embed');
  const holder = $(holderSel);
  if (!holder) return;
  void holder.getBoundingClientRect();
  holder.replaceChildren();
  const el = document.createElement('kicanvas-embed');
  el.setAttribute('controls', 'full');
  el.setAttribute('src', src);
  holder.appendChild(el);
}

async function initKicad() {
  if (kcReady) return;
  kcReady = true;
  kcSch = (await kicadFiles()).filter(f => f.type !== 'board');
  if (!kcSch.length) {
    $('#kc-hint').textContent = 'no KiCad schematic for this project';
    setSchMode('images');
    return;
  }
  const sel = $('#kc-file');
  sel.innerHTML = kcSch.map((f, i) => `<option value="${i}">${esc(f.name)}</option>`).join('');
  sel.onchange = () => showKicad(+sel.value);
  showKicad(0);
}

async function showKicad(i) {
  const f = kcSch[i];
  if (!f) return;
  const src = new URL(`${BASE}kicad/${f.src}`, location.href).href;
  const dl = $('#kc-dl');
  dl.href = src;
  dl.setAttribute('download', f.src.split('/').pop());
  $('#kc-hint').textContent = f.note || 'zoom · pan · click a part';
  mountKicanvas('#kc-holder', src);
}

/* Layout tab: the .kicad_pcb files (copper, silkscreen, drills). */
async function initLayout() {
  if (layReady) return;
  layReady = true;
  layFiles = (await kicadFiles()).filter(f => f.type === 'board');
  if (!layFiles.length) return;
  const sel = $('#lay-file');
  sel.innerHTML = layFiles.map((f, i) => `<option value="${i}">${esc(f.name)}</option>`).join('');
  sel.onchange = () => showLayout(+sel.value);
  showLayout(0);
}

function showLayout(i) {
  const f = layFiles[i];
  if (!f) return;
  const src = new URL(`${BASE}kicad/${f.src}`, location.href).href;
  const dl = $('#lay-dl');
  dl.href = src;
  dl.setAttribute('download', f.src.split('/').pop());
  $('#lay-hint').textContent = f.note || 'layers on the right';
  mountKicanvas('#lay-holder', src);
}

/* The Layout tab only exists when the project ships a board file. */
async function syncLayoutTab() {
  const files = await kicadFiles();
  const tab = $('#tabs [data-tab="layout"]');
  if (tab) tab.hidden = !files.some(f => f.type === 'board');
}

function setSchMode(mode) {
  document.querySelectorAll('#sch-mode button')
    .forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  $('#kicad-pane').hidden = mode !== 'kicad';
  $('#schematics').hidden = mode === 'kicad';
  if (mode === 'kicad') initKicad();
}

/* ---------------------------------------------------------------- print */
function renderPrint() {
  const b = state.build;
  const steps = b.steps.map((s, i) => `<div class="pstep">
      <b>${i + 1}. ${esc(s.title)}</b>
      <div>${esc(s.text)}</div>
      ${s.tip ? `<div><i>${esc(s.tip)}</i></div>` : ''}
      ${s.check?.length ? `<ul>${s.check.map(c => `<li>☐ ${esc(c)}</li>`).join('')}</ul>` : ''}
    </div>`).join('');
  const bom = b.bom.map(sec => `<h2>${esc(sec.section)}</h2>
      <table>${sec.items.map(it => `<tr><td>${it.qty}×</td><td>${esc(it.name)}</td><td>${esc(it.note || '')}</td></tr>`).join('')}</table>`).join('');
  $('#print').innerHTML = `<h1>${esc(b.title)} — ${esc(b.rev || '')}</h1>
    <div class="meta">${esc(b.subtitle || '')} · sheet generated by Buildbook · ${new Date().toLocaleDateString('en-GB')}</div>
    <h2>Assembly</h2>${steps}${bom}`;
}

/* ---------------------------------------------------------------- diag */
function setDiag(t) { $('#diag-txt').textContent = t; }

function updateDiag() {
  const info = renderer.info.render;
  $('#d-fps').textContent = fps;
  $('#d-draw').textContent = info.calls;
  $('#d-tris').textContent = (info.triangles / 1000).toFixed(1) + 'k';
  $('#d-mesh').textContent = state.nodes.filter(n => n.alpha > 0.05).length;
  const errs = window.__errs || [];
  $('#d-err').textContent = errs.length;
  $('#d-log').textContent = errs.slice(-6).join('\n');
  const d = $('#diag');
  d.classList.toggle('bad', errs.length > 0);
  d.classList.toggle('ok', errs.length === 0 && state.ready);
  d.title = errs.length ? errs[errs.length - 1] : 'Runtime diagnostics';
  setDiag(state.overview ? `${fps} fps · overview` : `${fps} fps · step ${state.step + 1}/${state.steps.length}`);
}

/* ---------------------------------------------------------------- pick */
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let down = null;

function pickAt(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(state.pickables.filter(o => o.visible && o.userData.node?.alpha > 0.5), false)[0];
  return hit ? hit.object.userData.node : null;
}

function select(node) {
  if (state.selected === node) return;
  if (state.selected) for (const m of state.selected.mats) { m.emissive?.setHex(0x000000); m.emissiveIntensity = 1; }
  state.selected = node;
  const card = $('#pick');
  if (!node) { card.hidden = true; return; }
  for (const m of node.mats) { m.emissive?.setHex(0x4b3bd6); m.emissiveIntensity = 0.35; }
  $('#pick-name').textContent = node.name;
  $('#pick-info').textContent = node.info || '';
  $('#pick-actions').hidden = !node.file;
  card.hidden = false;
}

/* ------------------------------------------------------------ STL viewer */
/* Single-part viewer derived from 3dfx: same Z-up world, orbit controls,
   wireframe, spin, mm dimensions. Loads the STL that the assembly already uses. */
const stlView = {
  renderer: null, scene: null, camera: null, controls: null, grid: null,
  mesh: null, mat: null, file: '', name: '',
  ensure() {
    if (this.renderer) return;
    const cv = $('#stl-canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b08);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, cv);
    this.controls.enableDamping = true;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.4;
    this.scene.add(new THREE.HemisphereLight(0xd7ffe0, 0x0d1a12, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(320, -420, 520);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x39ff14, 0.35);
    rim.position.set(-420, 320, -220);
    this.scene.add(rim);
    this.grid = new THREE.GridHelper(400, 40, 0x1f5a2e, 0x123322);
    this.grid.rotation.x = Math.PI / 2;
    this.scene.add(this.grid);
    const tick = () => {
      requestAnimationFrame(tick);
      if (!$('#stl-dlg').open) return;
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  },
  resize() {
    const cv = $('#stl-canvas');
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  },
  clear() {
    if (!this.obj) return;
    this.scene.remove(this.obj);
    this.obj.traverse(o => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m && m.dispose());
    });
    this.obj = null;
    this.mat = null;
  },
  setWireframe(on) {
    if (this.mat) { this.mat.wireframe = on; return; }
    this.obj && this.obj.traverse(o => {
      if (!o.isMesh) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m) m.wireframe = on; });
    });
  },
  async load(file, name) {
    this.ensure();
    const token = (this.token = (this.token || 0) + 1);
    this.file = file; this.name = name;
    const url = `${BASE}${file}`;
    const dl = $('#stl-dl');
    dl.href = url; dl.setAttribute('download', file.split('/').pop());
    $('#stl-title').textContent = name;
    $('#stl-meta').textContent = 'loading…';
    let buf;
    try { buf = await (await fetch(url)).arrayBuffer(); }
    catch (err) { $('#stl-meta').textContent = 'load failed'; throw err; }
    if (token !== this.token) return;            /* another part opened meanwhile */

    this.clear();
    let obj, tris = 0;
    if (/\.(glb|gltf)$/i.test(file)) {
      const gltf = await new GLTFLoader().parseAsync(buf, '');
      obj = gltf.scene;
      obj.traverse(o => {
        if (!o.isMesh) return;
        tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
        if (o.material) o.material.side = THREE.DoubleSide;
      });
      /* glTF is metres, KiCad is millimetres: cascadio divides by 1000. Bring
         the model back to mm so it matches the STL parts and the grid. */
      let bb0 = new THREE.Box3().setFromObject(obj);
      const m0 = Math.max(...bb0.getSize(new THREE.Vector3()).toArray());
      if (m0 > 0 && m0 < 5) { obj.scale.multiplyScalar(1000); bb0 = new THREE.Box3().setFromObject(obj); }
      obj.position.sub(bb0.getCenter(new THREE.Vector3()));   /* centre on origin */
    } else {
      const geo = new STLLoader().parse(buf);
      geo.center();
      geo.computeVertexNormals();
      this.mat = new THREE.MeshStandardMaterial({ color: 0xb9c7bd, metalness: 0.22, roughness: 0.55 });
      obj = new THREE.Mesh(geo, this.mat);
      tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    }
    this.obj = obj;
    this.scene.add(obj);
    const bb = new THREE.Box3().setFromObject(obj);
    const s = bb.getSize(new THREE.Vector3());
    const max = Math.max(s.x, s.y, s.z) || 100;
    this.grid.scale.setScalar((max * 1.5) / 400);
    this.grid.position.set(0, 0, bb.min.z);
    $('#stl-meta').textContent =
      `${s.x.toFixed(1)} × ${s.y.toFixed(1)} × ${s.z.toFixed(1)} mm · ` +
      `${Math.round(tris).toLocaleString()} triangles · ${(buf.byteLength / 1024).toFixed(0)} KB`;
  },
  fit() {
    if (!this.obj) return;
    const s = new THREE.Box3().setFromObject(this.obj).getSize(new THREE.Vector3());
    const max = Math.max(s.x, s.y, s.z) || 100;
    const d = (max / 2) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * 1.35;
    this.camera.position.set(d * 0.72, -d * 0.88, d * 0.55);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  },
  async show(file, name) {
    if (!file) return;
    this.ensure();
    const dlg = $('#stl-dlg');
    if (!dlg.open) dlg.showModal();
    this.resize();
    try { await this.load(file, name); this.fit(); } catch (err) { console.error(err); }
  }
};

/* Open a part in 3dfx.drkz.org. The STL is handed over with postMessage, so it
   works from localhost too (the 3dfx server cannot reach this machine). */
const DFX_ORIGIN = 'https://3dfx.drkz.org';
function openIn3dfx(file, name) {
  if (!file) return;
  const url = new URL(`${BASE}${file}`, location.href).href;
  const fallback = () => window.open(`${DFX_ORIGIN}/?url=${encodeURIComponent(url)}`, '_blank');
  let w = null;
  try { w = window.open(`${DFX_ORIGIN}/?src=buildbook`, '_blank'); } catch (e) { w = null; }
  if (!w) return fallback();
  let done = false;
  const onMsg = async ev => {
    if (ev.source !== w || ev.origin !== DFX_ORIGIN) return;
    if (!ev.data || ev.data.type !== '3dfx:ready' || done) return;
    done = true;
    window.removeEventListener('message', onMsg);
    try {
      const buf = await (await fetch(url)).arrayBuffer();
      w.postMessage({ type: 'buildbook:load', name, buffer: buf }, DFX_ORIGIN, [buf]);
    } catch (err) {
      try { w.location.href = `${DFX_ORIGIN}/?url=${encodeURIComponent(url)}`; } catch (e2) { fallback(); }
    }
  };
  window.addEventListener('message', onMsg);
  setTimeout(() => window.removeEventListener('message', onMsg), 20000);
}

/* ---------------------------------------------------------------- spacemouse */
let smState = 'non inizializzato';
async function initSpacemouse() {
  if (!window.DrkzSpacemouse) { smState = 'kit missing'; return; }
  /* l'hub esiste solo dietro il proxy same-origin di nginx (drkz.org).
     Su GitHub Pages non c'è: si salta senza avviare il polling. */
  let hub = false;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2000);
    const r = await fetch('/api/spacemouse/status', { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(t);
    hub = r.ok;
  } catch {}
  if (!hub) {
    smState = 'static host';
    const el = $('#d-sm');
    if (el) el.textContent = smState;
    return;
  }
  const sm = new window.DrkzSpacemouse({ page: 'buildbook' });
  sm.onGain(() => smState = 'active');
  sm.onLose(() => smState = 'idle');
  sm.onFrame(f => {
    const t = f.t || [0, 0, 0], r = f.r || [0, 0, 0];
    stopIntro();
    state.tween = null;
    const R = 300;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
    const k = R * 0.008;
    controls.target.addScaledVector(right, t[0] * k).addScaledVector(up, -t[1] * k);
    camera.position.addScaledVector(right, t[0] * k).addScaledVector(up, -t[1] * k);
    const zoom = 1 + t[2] * 0.02;
    camera.position.sub(controls.target).multiplyScalar(THREE.MathUtils.clamp(zoom, 0.9, 1.1)).add(controls.target);
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    sph.theta -= r[1] * 0.004;
    sph.phi = THREE.MathUtils.clamp(sph.phi - r[0] * 0.004, 0.08, Math.PI * 0.49);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
    controls.update();
  });
  sm.onSteps(s => {
    if (s.dy) setStep(state.overview ? 0 : state.step + (s.dy > 0 ? 1 : -1));
    if (s.btnSel) flyTo(state.steps[state.step].camera || state.build.view);
  });
  smState = 'waiting';
  const el = $('#d-sm');
  if (el) el.textContent = smState;
}

/* ---------------------------------------------------------------- events */
function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function bindUI() {
  $('#tabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tabview').forEach(v => v.classList.toggle('on', v.id === 'tab-' + b.dataset.tab));
    if (b.dataset.tab === 'assembly') requestAnimationFrame(resize);
    if (b.dataset.tab === 'schematics' && !$('#kicad-pane').hidden) initKicad();
    if (b.dataset.tab === 'layout') initLayout();
  });

  $('#sch-mode').addEventListener('click', e => {
    const b = e.target.closest('button[data-mode]');
    if (b) setSchMode(b.dataset.mode);
  });

  $('#btn-next').onclick = () => setStep(state.overview ? 0 : state.step + 1);
  $('#btn-fit').onclick = () => { if (!state.overview) flyTo(state.steps[state.step].camera || state.build.view); };
  $('#btn-start').onclick = () => setStep(0);

  $('#btn-motion').onclick = e => {
    e.stopPropagation();
    const on = !motionOn();
    setMotion(on);
    startIntro(on);
  };
  syncMotionUI();
  $('#btn-xray').onclick = e => {
    state.xray = !state.xray;
    e.currentTarget.classList.toggle('on', state.xray);
  };
  $('#explode').oninput = e => { stopIntro(); state.explode = e.target.value / 100; };

  $('#btn-print').onclick = () => window.print();

  $('#diag').onclick = () => { const p = $('#diag-panel'); p.hidden = !p.hidden; };

  $('#pick-x').onclick = () => select(null);
  $('#pick-view').onclick = () => state.selected?.file && stlView.show(state.selected.file, state.selected.name);
  $('#pick-3dfx').onclick = () => state.selected?.file && openIn3dfx(state.selected.file, state.selected.name);

  $('#stl-x').onclick = () => $('#stl-dlg').close();
  /* click on the backdrop (outside the preview) closes it */
  $('#stl-dlg').addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.close();
  });
  $('#stl-fit').onclick = () => stlView.fit();
  $('#stl-wire').onclick = e => {
    if (!stlView.obj) return;
    const on = !e.currentTarget.classList.contains('on');
    stlView.setWireframe(on);
    e.currentTarget.classList.toggle('on', on);
  };
  $('#stl-spin').onclick = e => {
    if (!stlView.controls) return;
    stlView.controls.autoRotate = !stlView.controls.autoRotate;
    e.currentTarget.classList.toggle('on', stlView.controls.autoRotate);
  };
  $('#stl-3dfx').onclick = e => { e.preventDefault(); openIn3dfx(stlView.file, stlView.name); };
  new ResizeObserver(() => { if (stlView.renderer) stlView.resize(); }).observe($('#stl-canvas'));

  canvas.addEventListener('pointerdown', e => {
    down = { x: e.clientX, y: e.clientY };
    stopIntro();
    if (state.tween) { state.tween = null; controls.enabled = true; }
  }, true);
  canvas.addEventListener('pointerup', e => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 5 || !state.ready) return;
    select(pickAt(e));
  });

  window.addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (e.key === 'Enter' && state.overview) { e.preventDefault(); setStep(0); return; }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); setStep(state.overview ? 0 : state.step + 1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); if (!state.overview) setStep(state.step - 1); }
    if (e.key === '0' || e.key === 'Home') { e.preventDefault(); startIntro(true); return; }
    if (e.key === 'x' || e.key === 'X') $('#btn-xray').click();
    if (e.key === 'e' || e.key === 'E') { const s = $('#explode'); s.value = s.value === '0' ? '100' : '0'; s.dispatchEvent(new Event('input')); }
  });

  window.addEventListener('hashchange', () => {
    const i = parseStepFromHash();
    if (i !== state.step) setStep(i);
  });

  new ResizeObserver(() => resize()).observe($('#stage'));
}

/* ---------------------------------------------------------------- go */
window.__bb = state;
window.__bb3 = { scene, camera, renderer, controls, THREE };
bindUI();
resize();
boot().catch(err => {
  window.__errs.push(String(err));
  $('#loading').innerHTML = '<b style="color:#b23b3b">Error: ' + esc(err.message) + '</b>';
  console.error(err);
});
