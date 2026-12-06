import * as THREE from 'three';
import { loadCity } from './osm.js';
import { buildWorld, distToPoly, pointInPoly } from './world.js';
import { Monster } from './monster.js';
import { FX } from './fx.js';
import { Sfx } from './audio.js';

const params = new URLSearchParams(location.search);
const CAPTURE = params.has('capture');
const ROUND_SECONDS = +(params.get('round') || 120);
const $ = (id) => document.getElementById(id);
const BASE = import.meta.env.BASE_URL;

// ---------- renderer ----------
const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
let pixelRatio = params.get('pr') ? +params.get('pr') : dpr;
const renderer = new THREE.WebGLRenderer({ antialias: dpr <= 1, powerPreference: 'high-performance', preserveDrawingBuffer: CAPTURE });
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('app').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#bcd6e8');
scene.fog = new THREE.Fog('#bcd6e8', 500, 1500);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 2, 5000);
scene.add(new THREE.HemisphereLight('#eef0ff', '#5b6a3a', 1.15));
const sun = new THREE.DirectionalLight('#fff1d6', 2.0); sun.position.set(300, 500, 200); scene.add(sun);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

const sfx = new Sfx();
if (CAPTURE) document.getElementById('fps').style.display = 'none';
let world = null, fx = null, monster = null, city = null;
let state = 'menu';
let camYaw = Math.PI, camPitch = 0.42, camZoom = 1, lastDrag = -10;
let roundT = 0, simTime = 0;
const stats = { buildings: 0, volume: 0, floors: 0, cars: 0, trees: 0, craters: 0, streets: new Set(), hits: 0 };
const perf = { frames: 0, acc: 0, fps: 0, samples: [], loadMs: 0, startedAt: 0 };
const headlinesLog = [];
const pending = { stomp: false, tail: false, roar: false };
const keys = new Set();
const joy = { x: 0, z: 0, id: null, ox: 0, oy: 0 };

// ---------- ticker ----------
const tickerInner = $('tickerInner'); let tickerX = 0; const recentLines = new Map();
const FILLER = ['Local weather: 100% chance of monster', 'Rubble futures up 400% in early trading', 'Mayor urges residents to "maybe go somewhere else for a bit"', 'Experts: "It is, technically, a very large lizard"', 'Traffic advisory: everything', 'Insurance adjusters seen weeping openly'];
function headline(text, key) {
  if (key) { const t = recentLines.get(key); if (t && simTime - t < 4) return; recentLines.set(key, simTime); }
  headlinesLog.push({ t: +simTime.toFixed(2), text });
  const s = document.createElement('span'); s.textContent = text; tickerInner.appendChild(s);
  while (tickerInner.children.length > 14) { tickerX += tickerInner.firstChild.offsetWidth; tickerInner.firstChild.remove(); }
}
function tickTicker(dt) {
  const trackW = tickerInner.parentElement.offsetWidth;
  if (!tickerInner.children.length || tickerInner.offsetWidth + tickerX < trackW) headline(FILLER[Math.floor(Math.random() * FILLER.length)]);
  tickerX -= dt * (110 + Math.max(0, tickerInner.offsetWidth + tickerX - trackW * 2) * 0.15);
  const first = tickerInner.firstChild;
  if (first && tickerX < -first.offsetWidth) { tickerX += first.offsetWidth; first.remove(); }
  tickerInner.style.transform = `translateX(${Math.round(tickerX)}px)`;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function streetAt(x, z, b) {
  if (b && b.street) return b.street;
  const r = world.nearRoad(x, z, 90, true); return r ? r.n : null;
}
const T = {
  crater: ['BREAKING: {s} is now a crater', '{s} officially reclassified as "a hole"', 'Potholes on {s} now visible from space', 'City confirms {s} is "mostly downward now"'],
  building: ['{s} loses another building, residents "frankly unsurprised"', 'Property values on {s} hit new low (ground level)', '{s}: open floor plans now available, no walls', 'Realtors rebrand {s} as "airy"'],
  named: ['{n} on {s} downgraded to gravel', '{n} on {s} now a very flat {n}', 'Witnesses say {n} on {s} "went sideways, then down"'],
  tail: ['{s} swept clean by tail; sanitation dept. thrilled', 'Tail incident on {s}: "it just kept going"'],
  roar: ['Noise complaint filed on {s}', '{s} residents report "a rather loud opinion"', 'Windows on {s} rattle, then leave'],
  car: ['Car on {s} achieves brief flight', 'Parking finally available on {s}', 'Commuter on {s}: "I was only going to the store"'],
  tower: ['Skyline of {t} now 1 building shorter', '{n} on {s} retires early'],
};
const fill = (tpl, o) => tpl.replace(/\{s\}/g, o.s).replace(/\{n\}/g, o.n || 'building').replace(/\{t\}/g, o.t || 'town');

// ---------- loading ----------
function setStatus(msg, err) { $('status').textContent = msg; $('status').classList.toggle('err', !!err); }
async function loadDemo(id) {
  const t0 = performance.now();
  setStatus('Loading demo town…');
  const res = await fetch(BASE + 'towns/' + id + '.json');
  if (!res.ok) throw new Error('Demo town missing (' + res.status + ')');
  startGame(await res.json(), t0);
}
async function loadQuery(q) {
  const t0 = performance.now();
  const c = await loadCity(q, (m) => setStatus(m));
  startGame(c, t0);
}
function guard(p) { sfx.unlock(); p.catch((e) => { console.warn(e); setStatus(e.message || String(e), true); state = 'menu'; showMenu(); }); }
document.querySelectorAll('.pick').forEach((b) => b.addEventListener('click', () => { if (state === 'loading') return; state = 'loading'; guard(loadDemo(b.dataset.town)); }));
$('search').addEventListener('submit', (e) => { e.preventDefault(); const q = $('q').value.trim(); if (!q || state === 'loading') return; state = 'loading'; guard(loadQuery(q)); });

function showMenu() { $('menu').classList.remove('hidden'); $('hud').classList.add('hidden'); $('claim').classList.add('hidden'); }

function startGame(c, t0) {
  if (world) world.dispose();
  if (fx) { scene.remove(fx.dyn, fx.rubble, fx.dust, fx.craters, ...fx.rings.map((r) => r.mesh)); }
  if (monster) scene.remove(monster.root);
  city = c;
  world = buildWorld(city, scene);
  fx = new FX(scene);
  const targetH = Math.max(30, Math.min(75, world.stats.p75 * 3.2));
  monster = new Monster(targetH / 30);
  scene.add(monster.root);
  // spawn on the nearest open spot to the centre
  const sp = findSpawn(); monster.pos.set(sp.x, 0, sp.z); monster.yaw = Math.atan2(-sp.x, -sp.z) || 0;
  camYaw = monster.yaw; camZoom = 1;
  scene.fog.near = monster.height * 6; scene.fog.far = monster.height * 6 + 1200;
  Object.assign(stats, { buildings: 0, volume: 0, floors: 0, cars: 0, trees: 0, craters: 0, streets: new Set(), hits: 0 });
  roundT = ROUND_SECONDS; simTime = 0; headlinesLog.length = 0; tickerInner.innerHTML = ''; tickerX = Math.min(innerWidth * 0.5, 500); recentLines.clear();
  const short = city.name.split(',').slice(0, 2).join(',');
  $('townName').textContent = short + ' · ' + world.buildings.length + ' real buildings';
  headline(`LIVE: Giant monster spotted in ${short}`);
  headline(`Officials in ${short} advise residents to stay calm, then to run`);
  $('menu').classList.add('hidden'); $('claim').classList.add('hidden'); $('hud').classList.remove('hidden');
  setStatus('');
  state = 'playing';
  updateCamera(0);
  renderer.render(scene, camera);
  perf.loadMs = Math.round(performance.now() - t0); perf.samples = []; perf.startedAt = performance.now();
  window.__stomp.ready = true;
}
function findSpawn() {
  const big = (x, z) => { for (const b of world.grid.query(x, z, monster.radius)) if (b.alive && b.h > monster.height * 0.35 && distToPoly(x, z, b.p) < monster.radius * 0.8) return true; return false; };
  for (let r = 0; r < 400; r += 10) for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) { const x = Math.cos(a) * r, z = Math.sin(a) * r; if (!big(x, z)) return { x, z }; if (r === 0) break; }
  return { x: 0, z: 0 };
}

// ---------- damage ----------
function damageBuilding(b, dmg, from, kind) {
  if (!b.alive) return;
  if (b.maxHp == null) { const unit = Math.pow(monster.height, 3) * 0.08; b.maxHp = Math.max(1, Math.min(8, (b.area * b.h0) / unit)); b.hp = b.maxHp; }
  b.hp -= dmg; stats.hits++;
  const s = streetAt(b.cx, b.cz, b);
  const oldH = b.h;
  if (b.hp <= 0) {
    const n = fx.fracture(b, 0, oldH, from, 9 + Math.min(dmg, 3) * 5, oldH > 40 ? 48 : 30, monster.height * 0.13);
    world.removeBuilding(b);
    stats.buildings++; stats.volume += b.area * oldH; stats.floors += Math.max(1, Math.round(oldH / 3.2));
    if (s) stats.streets.add(s);
    sfx.crash(Math.min(2, oldH / 30)); fx.shake(Math.min(0.5, 0.12 + oldH / 200));
    if (s) {
      if (b.name && Math.random() < 0.8) headline(fill(pick(T.named), { s, n: b.name }), 'n' + b.name);
      else if (oldH > 60) headline(fill(pick(T.tower), { s, n: b.name || 'A tower', t: city.name.split(',')[0] }), 'tw' + s);
      else headline(fill(pick(kind === 'tail' ? T.tail : T.building), { s }), 'b' + s);
    }
    return n;
  }
  const newH = Math.max(2, b.h0 * (b.hp / b.maxHp));
  if (newH < oldH - 0.5) {
    fx.fracture(b, newH, oldH, from, 6 + Math.min(dmg, 3) * 4, 16, monster.height * 0.13);
    world.setBuildingHeight(b, newH);
    stats.volume += b.area * (oldH - newH); stats.floors += Math.max(1, Math.round((oldH - newH) / 3.2));
    sfx.crash(0.5); fx.shake(0.15);
  }
}
function areaAttack(x, z, radius, dmg, kind, filter) {
  const from = { x, z };
  for (const b of world.grid.query(x, z, radius)) {
    if (!b.alive) continue;
    const d = distToPoly(x, z, b.p); if (d > radius) continue;
    if (filter && !filter(b.cx, b.cz)) continue;
    damageBuilding(b, dmg * (d <= radius * 0.5 ? 1 : 0.6), from, kind);
  }
  world.trees.forEach((t, i) => { if (t.alive && Math.hypot(t.x - x, t.z - z) < radius && (!filter || filter(t.x, t.z))) { t.alive = false; t.fall = (Math.random() - 0.5) * 2.4; world.setTree(i); stats.trees++; } });
  world.treeMesh.instanceMatrix.needsUpdate = true;
  for (const c of world.cars) {
    if (!c.alive || Math.hypot(c.x - x, c.z - z) > radius * 1.1 || (filter && !filter(c.x, c.z))) continue;
    c.alive = false; stats.cars++;
    const dx = c.x - x, dz = c.z - z, l = Math.hypot(dx, dz) || 1;
    fx.spawnPiece(c.x, 1.5, c.z, 4.4, 1.6, 2, c.yaw, c.color, dx / l * 25, 22 + Math.random() * 14, dz / l * 25);
    const s = c.road.n; if (s && Math.random() < 0.6) headline(fill(pick(T.car), { s }), 'car' + s);
  }
}
function doStomp() {
  const H = monster.height; const fw = monster.radius * 0.6;
  const x = monster.pos.x + Math.sin(monster.yaw) * fw, z = monster.pos.z + Math.cos(monster.yaw) * fw;
  sfx.stomp(); fx.shake(0.55); fx.ring(x, z, H * 0.9, 0.55); fx.crater(x, z, H * 0.32); fx.puff(x, 2, z, 40, H * 0.4, H * 0.25);
  stats.craters++;
  const road = world.nearRoad(x, z, H * 0.5, true);
  if (road) { stats.streets.add(road.n); headline(fill(pick(T.crater), { s: road.n }), 'c' + road.n); }
  areaAttack(x, z, H * 0.75, 2.4, 'stomp');
}
function doTail() {
  const H = monster.height; sfx.whoosh(); fx.ring(monster.pos.x, monster.pos.z, H * 1.15, 0.5, '#ffe7a8'); fx.shake(0.25);
  areaAttack(monster.pos.x, monster.pos.z, H * 1.15, 1.7, 'tail');
}
function doRoar() {
  const H = monster.height; sfx.roar(); fx.shake(0.45);
  const fx0 = Math.sin(monster.yaw), fz0 = Math.cos(monster.yaw);
  const ox = monster.pos.x + fx0 * H * 0.3, oz = monster.pos.z + fz0 * H * 0.3;
  fx.ring(ox, oz, H * 2.4, 1.0, '#ffd0e0');
  const L = H * 3.2;
  const cone = (x, z) => { const dx = x - ox, dz = z - oz; const d = Math.hypot(dx, dz) || 1; return d < L && (dx * fx0 + dz * fz0) / d > 0.55; };
  areaAttack(ox + fx0 * L / 2, oz + fz0 * L / 2, L / 2 + H * 0.4, 0.9, 'roar', cone);
  const road = world.nearRoad(ox + fx0 * H, oz + fz0 * H, H * 1.5, true);
  if (road) headline(fill(pick(T.roar), { s: road.n }), 'r' + road.n);
}

// ---------- collisions ----------
function collide(dt) {
  const r = monster.radius;
  for (const b of world.grid.query(monster.pos.x, monster.pos.z, r + 2)) {
    if (!b.alive) continue;
    const d = distToPoly(monster.pos.x, monster.pos.z, b.p);
    if (d >= r) continue;
    if (b.h < monster.height * 0.38) { damageBuilding(b, 99, { x: monster.pos.x - Math.sin(monster.yaw) * 5, z: monster.pos.z - Math.cos(monster.yaw) * 5 }, 'trample'); continue; }
    // push out along the nearest edge normal
    let best = Infinity, px = 0, pz = 0; const p = b.p, n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1; let t = ((monster.pos.x - ax) * dx + (monster.pos.z - az) * dz) / l2; t = Math.max(0, Math.min(1, t));
      const qx = ax + dx * t, qz = az + dz * t, dd = Math.hypot(monster.pos.x - qx, monster.pos.z - qz); if (dd < best) { best = dd; px = qx; pz = qz; }
    }
    let nx = monster.pos.x - px, nz = monster.pos.z - pz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    if (d < 0) { nx = -nx; nz = -nz; }
    monster.pos.x = px + nx * r; monster.pos.z = pz + nz * r;
    b.contact = (b.contact || 0) + dt;
    if (b.contact > 0.7) { b.contact = 0; damageBuilding(b, 0.6, { x: monster.pos.x, z: monster.pos.z }, 'shove'); }
  }
  // trample trees and cars underfoot
  for (let i = 0; i < world.trees.length; i++) { const t = world.trees[i]; if (t.alive && Math.hypot(t.x - monster.pos.x, t.z - monster.pos.z) < r * 0.8) { t.alive = false; t.fall = 1.3; world.setTree(i); world.treeMesh.instanceMatrix.needsUpdate = true; stats.trees++; } }
  for (const c of world.cars) if (c.alive && Math.hypot(c.x - monster.pos.x, c.z - monster.pos.z) < r * 0.8) { c.alive = false; stats.cars++; fx.spawnPiece(c.x, 1, c.z, 4.4, 0.6, 2, c.yaw, c.color, 0, 2, 0); }
  const R = (city.radius || 600) + 60; const dc = Math.hypot(monster.pos.x, monster.pos.z);
  if (dc > R) { monster.pos.x *= R / dc; monster.pos.z *= R / dc; }
}

// ---------- input ----------
addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (state !== 'playing') return;
  sfx.unlock();
  if (k === ' ') { pending.stomp = true; e.preventDefault(); }
  if (k === 'f') pending.tail = true;
  if (k === 'r') pending.roar = true;
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
document.querySelectorAll('.act').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); sfx.unlock(); pending[b.dataset.act] = true; }));
const joyEl = $('joy'), joyBase = $('joyBase'), joyKnob = $('joyKnob');
joyEl.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return; // mouse users: keyboard + drag-look
  joy.id = e.pointerId; joyEl.setPointerCapture(e.pointerId);
  const r = joyEl.getBoundingClientRect(); joy.ox = e.clientX; joy.oy = e.clientY;
  joyBase.style.left = (e.clientX - r.left - 75) + 'px'; joyBase.style.bottom = (r.bottom - e.clientY - 75) + 'px'; sfx.unlock();
});
joyEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joy.id) return;
  let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const l = Math.hypot(dx, dy); const m = 60;
  if (l > m) { dx = dx / l * m; dy = dy / l * m; }
  joy.x = dx / m; joy.z = -dy / m; joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
});
const joyEnd = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.z = 0; joyKnob.style.transform = ''; };
joyEl.addEventListener('pointerup', joyEnd); joyEl.addEventListener('pointercancel', joyEnd);
// drag-to-look + pinch zoom on the canvas
const pointers = new Map(); let pinch0 = 0, zoom0 = 1;
renderer.domElement.addEventListener('pointerdown', (e) => { pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); renderer.domElement.setPointerCapture(e.pointerId); if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = camZoom; } });
renderer.domElement.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId); if (!p) return;
  if (pointers.size === 2) { p.x = e.clientX; p.y = e.clientY; const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) camZoom = Math.max(0.5, Math.min(2.5, zoom0 * pinch0 / d)); return; }
  camYaw -= (e.clientX - p.x) * 0.006; camPitch = Math.max(0.12, Math.min(1.25, camPitch + (e.clientY - p.y) * 0.004)); p.x = e.clientX; p.y = e.clientY; lastDrag = simTime;
});
const pEnd = (e) => { pointers.delete(e.pointerId); pinch0 = 0; };
renderer.domElement.addEventListener('pointerup', pEnd); renderer.domElement.addEventListener('pointercancel', pEnd);
renderer.domElement.addEventListener('wheel', (e) => { camZoom = Math.max(0.5, Math.min(2.5, camZoom * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); }, { passive: false });
$('muteBtn').addEventListener('click', () => { sfx.unlock(); sfx.muted = !sfx.muted; $('muteBtn').textContent = sfx.muted ? '🔇' : '🔊'; });
$('endBtn').addEventListener('click', () => endRound());
$('againBtn').addEventListener('click', () => { state = 'loading'; startGame(city, performance.now()); });
$('newTownBtn').addEventListener('click', () => { state = 'menu'; showMenu(); });

// ---------- insurance claim ----------
const money = (v) => '$' + Math.round(v).toLocaleString('en-US');
const big = (v) => v >= 1e6 ? (v / 1e6).toFixed(v >= 1e8 ? 0 : 1) + ' million' : Math.round(v).toLocaleString('en-US');
function claimTotals() {
  const structural = stats.volume * 420, cars = stats.cars * 27500, trees = stats.trees * 850, craters = stats.craters * 18000, emotional = 1999.99;
  return { structural, cars, trees, craters, emotional, total: structural + cars + trees + craters + emotional };
}
function endRound() {
  if (state !== 'playing') return;
  state = 'claim';
  const c = claimTotals();
  $('claimNo').textContent = 'Claim #KJ-' + (Math.abs(Math.round(city.lat * 1000 + city.lon * 100 + stats.buildings * 7)) % 1e6).toString().padStart(6, '0');
  $('claimTown').textContent = city.name.split(',').slice(0, 3).join(',');
  const rows = [
    ['Buildings flattened', stats.buildings], ['Floors converted to "ground floor"', stats.floors],
    ['Structural damage (' + big(stats.volume) + ' m³ @ $420)', money(c.structural)], ['Cars relocated vertically (' + stats.cars + ')', money(c.cars)],
    ['Trees horizontalized (' + stats.trees + ')', money(c.trees)], ['Craters installed (' + stats.craters + ')', money(c.craters)],
    ['Emotional damages (municipal)', money(c.emotional)],
  ];
  $('claimTable').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
  $('claimTotal').textContent = money(c.total);
  const giraffes = (stats.floors * 3.2) / 5.5;
  $('claimUnits').innerHTML = [
    `${big(c.total / 9.5)} avocado toasts`,
    `${(stats.volume / 2500).toFixed(1)} Olympic swimming pools of drywall`,
    `${big(giraffes)} giraffes, stacked, of building height removed`,
    `${big(c.total / 1.25)} rubber ducks (bulk rate)`,
    `${(stats.volume * 1.6 / 6000).toFixed(1)} blue whales of rubble, by weight`,
  ].map((s) => `<div>${s}</div>`).join('');
  const st = [...stats.streets]; $('claimStreets').textContent = st.length ? st.slice(0, 8).join(', ') + (st.length > 8 ? ` and ${st.length - 8} more` : '') : 'none (impressively)';
  $('claim').classList.remove('hidden');
  window.__stomp.claim = { ...c, buildings: stats.buildings, streets: st };
}

// ---------- camera + loop ----------
const tmpV = new THREE.Vector3(), look = new THREE.Vector3();
function updateCamera(shake) {
  const H = monster.height; const dist = H * 2.5 * camZoom;
  const hd = Math.cos(camPitch) * dist, vd = Math.sin(camPitch) * dist;
  tmpV.set(monster.pos.x - Math.sin(camYaw) * hd, vd + H * 0.35, monster.pos.z - Math.cos(camYaw) * hd);
  camera.position.lerp(tmpV, CAPTURE ? 0.15 : 0.2);
  if (camera.position.distanceTo(tmpV) > H * 6) camera.position.copy(tmpV);
  look.set(monster.pos.x, H * 0.7, monster.pos.z);
  camera.lookAt(look);
  if (shake) { const s = shake * H * 0.08; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.rotation.z += (Math.random() - 0.5) * shake * 0.05; }
}
function inputVector() {
  let ix = joy.x, iz = joy.z;
  if (keys.has('w') || keys.has('arrowup')) iz += 1; if (keys.has('s') || keys.has('arrowdown')) iz -= 1;
  if (keys.has('d') || keys.has('arrowright')) ix += 1; if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
  const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; }
  // camera-relative: forward = away from camera
  const fx_ = Math.sin(camYaw), fz_ = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
  return { x: fx_ * iz + rx * ix, z: fz_ * iz + rz * ix, mag: l };
}
function update(dt) {
  if (state !== 'playing') return;
  simTime += dt; roundT -= dt;
  if (keys.has('q')) { camYaw += dt * 1.8; lastDrag = simTime; } if (keys.has('e')) { camYaw -= dt * 1.8; lastDrag = simTime; }
  for (const k of ['stomp', 'tail', 'roar']) if (pending[k]) { pending[k] = false; monster.start(k); }
  const mv = inputVector();
  const ev = monster.update(dt, mv.x, mv.z);
  monster.pos.x += monster.vel.x * dt; monster.pos.z += monster.vel.y * dt;
  collide(dt);
  if (ev === 'stomp') doStomp(); else if (ev === 'tail') doTail(); else if (ev === 'roar') doRoar();
  // camera drifts behind the monster while walking (unless the player is steering the camera)
  if (mv.mag > 0.1 && simTime - lastDrag > 1.5 && Math.abs(mv.z) >= 0) { let d = monster.yaw - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw += d * Math.min(1, dt * 0.9); }
  world.updateCars(dt, monster.action && monster.action.kind === 'roar');
  const shake = fx.update(dt, camera);
  updateCamera(shake);
  tickTicker(dt);
  for (const k of ['stomp', 'tail', 'roar']) $('btn' + k[0].toUpperCase() + k.slice(1)).classList.toggle('cool', monster.cool[k] > 0);
  const c = claimTotals();
  const secs = Math.max(0, Math.ceil(roundT));
  $('timer').textContent = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
  $('damage').textContent = money(c.total);
  $('count').textContent = stats.buildings + (stats.buildings === 1 ? ' building' : ' buildings');
  if (roundT <= 0) endRound();
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt);
  if (world) renderer.render(scene, camera);
  perf.frames++; perf.acc += dt;
  if (perf.acc >= 0.5) {
    perf.fps = perf.frames / perf.acc; perf.frames = 0; perf.acc = 0; $('fps').textContent = Math.round(perf.fps) + ' fps';
    if (state === 'playing') {
      perf.samples.push(perf.fps);
      // adaptive resolution: keep >= 30 fps on modest GPUs
      if (params.get('adaptive') !== '0' && perf.samples.length > 4 && perf.fps < 32 && pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); }
    }
  }
  if (!CAPTURE) requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- test/automation hooks ----------
window.__stomp = {
  ready: false, perf, headlines: headlinesLog, stats,
  get pixelRatio() { return pixelRatio; },
  info: () => ({ town: city && city.name, buildings: world ? world.buildings.length : 0, alive: world ? world.buildings.filter((b) => b.alive).length : 0, destroyed: stats.buildings, bodies: fx ? fx.activeBodies : 0, rubble: fx ? fx.rubbleTotal : 0, triangles: world ? Math.round(world.stats.triangles) : 0, monsterH: monster ? monster.height : 0, loadMs: perf.loadMs, state }),
  // Capture mode: advance n fixed frames, then render (used to record smooth video on slow CI machines)
  step(n = 1, dt = 1 / 30) { for (let i = 0; i < n; i++) { update(dt); } renderer.render(scene, camera); },
  press(k) { pending[k] = true; },
  setKeys(list) { keys.clear(); for (const k of list) keys.add(k); },
  setCam(yaw, pitch, zoom) { if (yaw != null) camYaw = yaw; if (pitch != null) camPitch = pitch; if (zoom != null) camZoom = zoom; lastDrag = simTime; },
  monster: () => monster && { x: monster.pos.x, z: monster.pos.z, yaw: monster.yaw },
  nearestBuildingDir() { // for scripted tests: unit vector toward the nearest standing building
    let best = null, bd = Infinity; for (const b of world.buildings) if (b.alive) { const d = Math.hypot(b.cx - monster.pos.x, b.cz - monster.pos.z); if (d < bd) { bd = d; best = b; } }
    return best ? { x: best.cx - monster.pos.x, z: best.cz - monster.pos.z, d: bd } : null;
  },
  endRound,
};
if (params.get('town')) { state = 'loading'; guard(loadDemo(params.get('town'))); }
else if (params.get('q')) { $('q').value = params.get('q'); state = 'loading'; guard(loadQuery(params.get('q'))); }
