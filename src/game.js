// Stomp Your Own Town v3: photoreal edition (real terrain + aerial imagery, HDRI lighting, PBR, 3D trees, sculpted dragon).
import * as THREE from 'three';
import { loadCity } from './osm.js';
import { buildCity, distToPoly } from './city3.js';
import { Monster } from './monster.js';
import { FX } from './fx3.js';
import { loadTerrain, loadImagery, ATTR } from './geo.js';
import { Dragon3 } from './dragon3.js';
import { Sfx } from './audio.js';
import { PRESETS, ORDER, detectQuality, gpuName, shortGpu } from './quality.js';
import { SkySystem, MOODS } from './sky.js';
import { Post } from './post3.js';
import { makeTextures } from './textures.js';

const params = new URLSearchParams(location.search);
const CAPTURE = params.has('capture');
const ROUND_SECONDS = +(params.get('round') || 120);
const $ = (id) => document.getElementById(id);
const BASE = import.meta.env.BASE_URL;
const EXPM = +(params.get('exp') || 1), EXPM_AGX = 1.0; const TONE = params.get('tone'), VSM = params.get('vsm');
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

const DPR = window.devicePixelRatio || 1;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: CAPTURE });
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFShadowMap;
$('app').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#bcd6e8', 500, 1500);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 2, 30000);
const hemi = new THREE.HemisphereLight('#eef0ff', '#5b6a3a', 1.15); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff1d6', 2.0); sun.position.set(300, 500, 200); scene.add(sun, sun.target);
const sky = new SkySystem(renderer, scene);
const post = new Post(renderer, scene, camera);
const textures = makeTextures();
const uniforms = { uNight: { value: 0 } };
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); post.resize(); });

const auto = detectQuality(renderer);
let qualitySetting = params.get('quality') || ls.get('syot:quality') || 'auto';
let moodId = params.get('mood') || ls.get('syot:mood') || 'golden';
if (!MOODS[moodId]) moodId = 'golden';
let Q = PRESETS[qualitySetting === 'auto' ? auto.id : qualitySetting] || PRESETS.low;
let mood = MOODS[moodId];
let pixelRatio = 1;
let world = null, fx = null, monster = null, city = null;
function applyQuality(id) {
  Q = PRESETS[id] || PRESETS.low;
  pixelRatio = params.get('pr') ? +params.get('pr') : Math.min(DPR, Q.prCap);
  renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = Q.shadows > 0; sun.castShadow = Q.shadows > 0; renderer.shadowMap.type = useVsm() ? THREE.VSMShadowMap : THREE.PCFShadowMap;
  if (Q.shadows) { sun.shadow.mapSize.set(Q.shadows, Q.shadows); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } sun.shadow.bias = useVsm() ? -0.0002 : -0.0004; sun.shadow.normalBias = 0.6; sun.shadow.radius = useVsm() ? 7 : 3; sun.shadow.blurSamples = 12; }
  renderer.toneMapping = !Q.standard ? THREE.NoToneMapping : tone() === 'agx' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
  applyMood(moodId);
  post.build(Q, mood);
  if (world) world.setQuality(Q, mood);
  if (fx) { fx.q = Q; fx.shared.uFancy.value = Q.fancyFx ? 1 : 0; }
  if (monster && monster.d3) { monster.d3.setEnabled(!!Q.dragon3); monster.parts.shadow.visible = !Q.shadows; }
  if (Q.hdri) ensureHdri(); if (Q.trees3d) ensureTrees3();
  scene.traverse((o) => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); } });
  $('qualityLabel').textContent = (qualitySetting === 'auto' ? 'Auto: ' : '') + Q.label;
}
const tone = () => TONE || Q.tone; const useVsm = () => (VSM != null ? VSM === '1' : !!Q.vsm);
function applyMood(id) {
  moodId = MOODS[id] ? id : 'golden'; mood = MOODS[moodId];
  if (Q.standard) { sky.apply(moodId, Q.sky, sun, hemi); renderer.toneMappingExposure = mood.exposure * (tone() === 'agx' ? EXPM_AGX : 1) * EXPM; if (Q.hdri) applyHdri(); else if (Q.photo) { hemi.intensity *= 0.4; scene.environmentIntensity *= 0.55; renderer.toneMappingExposure *= 0.85; } }
  else {
    sky.apply(moodId, false, sun, hemi); hemi.color.set('#eef0ff'); hemi.groundColor.set('#5b6a3a'); hemi.intensity = 1.15; sun.color.set('#fff1d6'); sun.intensity = 2.0;
    scene.background = new THREE.Color(moodId === 'dusk' ? '#8a7fa0' : '#bcd6e8'); scene.fog.color.copy(scene.background);
    if (moodId === 'dusk') { hemi.intensity = 0.8; sun.intensity = 1.2; sun.color.set('#ffb08a'); }
  }
  post.setMood(mood);
  if (world) world.setMood(mood);
}

// ---- v3 lazy HD assets: Poly Haven HDRI sky/IBL (High/Ultra), ez-tree 3D trees (High/Ultra)
const hdri = { cache: {}, loading: {} };
const loadBar = { jobs: new Map() };
function setLoad(key, frac, label) {
  if (frac == null || frac >= 1) loadBar.jobs.delete(key); else loadBar.jobs.set(key, { frac, label });
  const el = $('loadbar'); if (!loadBar.jobs.size) { el.classList.add('hidden'); return; }
  const js = [...loadBar.jobs.values()]; const f = js.reduce((a, j) => a + j.frac, 0) / js.length;
  el.classList.remove('hidden'); $('loadbarFill').style.width = Math.round(f * 100) + '%'; $('loadbarText').textContent = js.map((j) => j.label).join(' · ') + ' ' + Math.round(f * 100) + '%';
}
async function ensureHdri(id = moodId) {
  if (hdri.cache[id] || hdri.loading[id]) return hdri.loading[id];
  hdri.loading[id] = (async () => {
    const { HDRLoader } = await import('three/examples/jsm/loaders/HDRLoader.js');
    const L = new HDRLoader(); L.setDataType(THREE.FloatType);
    const tex = await new Promise((res, rej) => L.load(BASE + 'assets/sky_' + id + '.hdr', res, (e) => { if (e.total) setLoad('hdri' + id, e.loaded / e.total, 'HDR sky'); }, rej));
    setLoad('hdri' + id, 1);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    // find the sun (brightest texel) so the shadow-casting light matches the photo sky; sample horizon colour for fog
    const { width: W, height: H, data } = tex.image; let best = -1, bi = 0; const hz = [0, 0, 0]; let hn = 0; const hr = Math.floor(H * 0.49);
    for (let y = 0; y < H * 0.55; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; const l = data[o] * 0.2126 + data[o + 1] * 0.7152 + data[o + 2] * 0.0722; if (l > best) { best = l; bi = y * W + x; } if (y === hr) { hz[0] += data[o]; hz[1] += data[o + 1]; hz[2] += data[o + 2]; hn++; } }
    const u = (bi % W) / W, v = Math.floor(bi / W) / H; const phi = v * Math.PI, theta = u * Math.PI * 2;
    const dir = new THREE.Vector3(-Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)).normalize();
    // clamp the sun disc: raw texels reach ~1e5, which overflows half-float bloom targets (Inf -> NaN black squares); the directional light carries the sun instead
    for (let i = 0; i < data.length; i++) if (!(data[i] < 400)) data[i] = data[i] > 0 ? 400 : 0;
    tex.needsUpdate = true;
    const env = sky.pmrem.fromEquirectangular(tex).texture;
    hdri.cache[id] = { tex, env, sun: dir, sunL: best, fog: new THREE.Color(hz[0] / hn, hz[1] / hn, hz[2] / hn) };
    if (Q.hdri && moodId === id) applyHdri();
  })().catch((e) => { console.warn('HDRI unavailable, keeping procedural sky:', e.message); setLoad('hdri' + id, 1); });
  return hdri.loading[id];
}
function applyHdri() {
  const h = hdri.cache[moodId]; if (!h) { ensureHdri(); return; }
  scene.background = h.tex; scene.environment = h.env; sky.sky.visible = false;
  scene.environmentIntensity = moodId === 'dusk' ? 0.45 : 0.42; scene.backgroundIntensity = moodId === 'dusk' ? 0.8 : 1.0; hemi.intensity = 0.12;
  if (h.sun.y > 0.03) sky.sunDir.copy(h.sun);
  scene.fog.color.copy(h.fog).multiplyScalar(scene.backgroundIntensity); // fog fades to the photographed horizon
}
let trees3State = null;
async function ensureTrees3() {
  if (trees3State) return trees3State;
  trees3State = (async () => {
    setLoad('trees', 0.05, '3D trees');
    const { makeTreeKinds } = await import('./trees3.js');
    const kinds = await makeTreeKinds((f) => setLoad('trees', 0.1 + f * 0.9, '3D trees'));
    setLoad('trees', 1); return kinds;
  })().catch((e) => { console.warn('3D trees unavailable:', e.message); setLoad('trees', 1); return null; });
  const kinds = await trees3State; if (kinds && world) { world.attachTrees3(kinds); world.setQuality(Q, mood); }
  return trees3State;
}
const texLoader = new THREE.TextureLoader();
const atlasP = Promise.all(['walls_albedo.jpg', 'walls_rah.jpg'].map((f, i) => texLoader.loadAsync(BASE + 'assets/' + f).then((t) => { t.colorSpace = i ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8; return t; }))).catch((e) => { console.warn('facade atlas unavailable:', e.message); return null; });

const sfx = new Sfx();
if (CAPTURE) $('fps').style.display = 'none';
let state = 'menu';
let camYaw = Math.PI, camPitch = 0.38, camZoom = 1, lastDrag = -10;
let roundT = 0, simTime = 0, breathTick = 0;
const stats = { buildings: 0, volume: 0, floors: 0, cars: 0, trees: 0, craters: 0, fires: 0, streets: new Set(), hits: 0, moves: {} };
const perf = { frames: 0, acc: 0, fps: 0, samples: [], loadMs: 0, lastQChange: 0 };
const headlinesLog = [];
const pending = { stomp: false, tail: false, roar: false, jump: false, slam: false, fly: false };
const held = { breath: false, up: false, down: false };
const keys = new Set();
const joy = { x: 0, z: 0, id: null, ox: 0, oy: 0 };
const pad = { x: 0, z: 0, prev: [] };
const countMove = (k) => { stats.moves[k] = (stats.moves[k] || 0) + 1; };

const tickerInner = $('tickerInner'); let tickerX = 0; const recentLines = new Map();
const FILLER = ['Local weather: 100% chance of dragon', 'Rubble futures up 400% in early trading', 'Mayor urges residents to "maybe go somewhere else for a bit"', 'Experts confirm: "It is, technically, a very large lizard with opinions"', 'Fire department requests "a much bigger hose"', 'Insurance adjusters seen weeping openly', 'Pigeons report sudden competition for airspace'];
function headline(text, key) {
  if (key) { const t = recentLines.get(key); if (t !== undefined && simTime - t < 4) return; recentLines.set(key, simTime); }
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
const streetAt = (x, z, b) => (b && b.street) || (world.nearRoad(x, z, 90, true) || {}).n || null;
const TPL = {
  crater: ['BREAKING: {s} is now a crater', '{s} officially reclassified as "a hole"', 'Potholes on {s} now visible from space', 'City confirms {s} is "mostly downward now"'],
  building: ['{s} loses another building, residents "frankly unsurprised"', 'Property values on {s} hit new low (ground level)', '{s}: open floor plans now available, no walls', 'Realtors rebrand {s} as "airy"'],
  named: ['{n} on {s} downgraded to gravel', '{n} on {s} now a very flat {n}', 'Witnesses say {n} on {s} "went sideways, then down"'],
  tail: ['{s} swept clean by tail; sanitation dept. thrilled', 'Tail incident on {s}: "it just kept going"'],
  roar: ['Noise complaint filed on {s}', '{s} residents report "a rather loud opinion"', 'Windows on {s} rattle, then leave'],
  car: ['Car on {s} achieves brief flight', 'Parking finally available on {s}', 'Commuter on {s}: "I was only going to the store"'],
  tower: ['Skyline of {t} now 1 building shorter', '{n} on {s} retires early'],
  fire: ['Dragon fire reported on {s}; firefighters "would like a word"', '{s} now available extra crispy', 'Barbecue season starts early on {s}', 'Heat advisory issued for {s} (it is on fire)'],
  fly: ['GRUMBLOR now airborne over {s}; air traffic control "not thrilled"', 'Shadow of a dragon passes over {s}, then comes back'],
  slam: ['Dive-bomb flattens {s}; seismologists "impressed"', '{s} hit by dragon from a great height', 'Ground pound on {s} registers on local scales'],
};
const fill = (tpl, o) => tpl.replace(/\{s\}/g, o.s).replace(/\{n\}/g, o.n || 'building').replace(/\{t\}/g, o.t || 'town');

function setStatus(msg, err) { $('status').textContent = msg; $('status').classList.toggle('err', !!err); }
const BAKED_NAIP = new Set(['niles', 'chicago', 'santamonica']);
async function loadGround(c, townId) {
  setLoad('ground', 0.1, 'Terrain & aerial imagery');
  let done = 0; const tick = () => setLoad('ground', 0.1 + (++done) * 0.45, 'Terrain & aerial imagery');
  const [terrain, imagery] = await Promise.all([loadTerrain(c, townId).then((t) => { tick(); return t; }), loadImagery(c, townId, townId && BAKED_NAIP.has(townId)).then((i) => { tick(); return i; })]);
  setLoad('ground', 1); return { terrain, imagery };
}
async function loadDemo(id) { const t0 = performance.now(); setStatus('Loading demo town…'); const res = await fetch(BASE + 'towns/' + id + '.json'); if (!res.ok) throw new Error('Demo town missing (' + res.status + ')'); const c = await res.json(); setStatus('Loading terrain & aerial imagery…'); const g = await loadGround(c, id); startGame(c, t0, g); }
async function loadQuery(q) { const t0 = performance.now(); const c = await loadCity(q, (m) => setStatus(m)); setStatus('Loading terrain & aerial imagery…'); const g = await loadGround(c, null); startGame(c, t0, g); }
function guard(p) { sfx.unlock(); p.catch((e) => { console.warn(e); setStatus(e.message || String(e), true); state = 'menu'; showMenu(); }); }
document.querySelectorAll('.pick').forEach((b) => b.addEventListener('click', () => { if (state === 'loading') return; state = 'loading'; guard(loadDemo(b.dataset.town)); }));
$('search').addEventListener('submit', (e) => { e.preventDefault(); const q = $('q').value.trim(); if (!q || state === 'loading') return; state = 'loading'; guard(loadQuery(q)); });
function showMenu() { $('menu').classList.remove('hidden'); $('hud').classList.add('hidden'); $('claim').classList.add('hidden'); }

let ground = null;
const gAt = (x, z) => (world ? world.ground(x, z) : 0);
function startGame(c, t0, g) {
  if (g) ground = g; else if (!ground) ground = { terrain: null, imagery: null };
  if (world) world.dispose();
  if (fx) fx.dispose();
  if (monster) scene.remove(monster.root);
  city = c;
  world = buildCity(city, scene, { textures, uniforms, terrain: ground.terrain, canopy: ground.imagery && ground.imagery.canopy, moodRef: () => mood });
  if (ground.imagery) world.applyImagery(ground.imagery);
  atlasP.then((a) => { if (a && world) { world.applyAtlas(a[0], a[1]); if (fx) fx.setDebrisMap(a[0]); } });
  fx = new FX(scene, textures, Q, world.terrain);
  if (trees3State) trees3State.then((k) => { if (k && world) { world.attachTrees3(k); world.setQuality(Q, mood); } });
  $('attribExtra').innerHTML = (ground.imagery ? ' · ' + ground.imagery.attribution : '') + (ground.terrain && ground.terrain.src !== 'flat' ? ' · ' + ATTR.terrain : '');
  const targetH = Math.max(30, Math.min(75, world.stats.p75 * 3.2));
  monster = new Monster(targetH / 30, true);
  monster.d3 = new Dragon3(monster);
  scene.add(monster.root);
  world.setQuality(Q, mood);
  const sp = findSpawn(); monster.pos.set(sp.x, 0, sp.z); monster.groundY = world.ground(sp.x, sp.z); monster.root.position.set(sp.x, monster.groundY, sp.z); monster.yaw = Math.atan2(-sp.x, -sp.z) || 0;
  camYaw = monster.yaw; camZoom = 1;
  scene.fog.near = monster.height * 6; scene.fog.far = monster.height * 6 + 1400; if (Q.photo) { scene.fog.near = 500; scene.fog.far = 9000; }
  Object.assign(stats, { buildings: 0, volume: 0, floors: 0, cars: 0, trees: 0, craters: 0, fires: 0, streets: new Set(), hits: 0, moves: {} });
  roundT = ROUND_SECONDS; simTime = 0; headlinesLog.length = 0; tickerInner.innerHTML = ''; tickerX = Math.min(innerWidth * 0.5, 500); recentLines.clear();
  const short = city.name.split(',').slice(0, 2).join(',');
  $('townName').textContent = short + ' · ' + world.buildings.length + ' real buildings';
  headline(`LIVE: Dragon spotted in ${short}`);
  headline(`Officials in ${short} advise residents to stay calm, then to run`);
  $('menu').classList.add('hidden'); $('claim').classList.add('hidden'); $('hud').classList.remove('hidden');
  setStatus(''); state = 'playing';
  applyQuality(Q.id);
  updateCamera(0); render(0);
  perf.loadMs = Math.round(performance.now() - t0); perf.samples = []; perf.lastQChange = performance.now();
  window.__stomp.ready = true;
}
function findSpawn() {
  const hit = (x, z, any) => { for (const b of world.grid.query(x, z, monster.radius * 1.3)) if (b.alive && (any || b.h > monster.height * 0.35) && distToPoly(x, z, b.p) < monster.radius * (any ? 1.15 : 0.8)) return true; return false; };
  for (const any of [true, false]) for (let r = 0; r < 400; r += 10) for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) { const x = Math.cos(a) * r, z = Math.sin(a) * r; if (!hit(x, z, any)) return { x, z }; if (r === 0) break; }
  return { x: 0, z: 0 };
}

function damageBuilding(b, dmg, from, kind) {
  if (!b.alive) return;
  if (b.maxHp == null) { const unit = Math.pow(monster.height, 3) * 0.08; b.maxHp = Math.max(1, Math.min(8, (b.area * b.h0) / unit)); b.hp = b.maxHp; }
  b.hp -= dmg; stats.hits++;
  const s = streetAt(b.cx, b.cz, b); const oldH = b.h; const H = monster.height;
  if (b.hp <= 0) {
    fx.fracture(b, 0, oldH, from, 9 + Math.min(dmg, 3) * 5, oldH > 40 ? 48 : 30, H * 0.13);
    world.removeBuilding(b);
    fx.scorch(b.cx, b.cz, b.r * 0.9 + 3);
    if (kind === 'fire' || kind === 'slam' || Math.random() < 0.35) { fx.ignite(b.cx, b.cz, b.r * 0.7, oldH, 8 + Math.random() * 8); stats.fires++; }
    stats.buildings++; stats.volume += b.area * oldH; stats.floors += Math.max(1, Math.round(oldH / 3.2));
    if (s) stats.streets.add(s);
    sfx.crash(Math.min(2, oldH / 30)); fx.shake(Math.min(0.5, 0.12 + oldH / 200)); fx.screenDust(Math.min(0.35, 0.05 + oldH / 150));
    if (s) {
      if (b.name && Math.random() < 0.8) headline(fill(pick(TPL.named), { s, n: b.name }), 'n' + b.name);
      else if (oldH > 60) headline(fill(pick(TPL.tower), { s, n: b.name || 'A tower', t: city.name.split(',')[0] }), 'tw' + s);
      else headline(fill(pick(kind === 'tail' ? TPL.tail : kind === 'fire' ? TPL.fire : kind === 'slam' ? TPL.slam : TPL.building), { s }), 'b' + kind + s);
    }
    return;
  }
  const newH = Math.max(2, b.h0 * (b.hp / b.maxHp));
  if (newH < oldH - 0.5) {
    fx.fracture(b, newH, oldH, from, 6 + Math.min(dmg, 3) * 4, 16, H * 0.13);
    world.setBuildingHeight(b, newH);
    stats.volume += b.area * (oldH - newH); stats.floors += Math.max(1, Math.round((oldH - newH) / 3.2));
    if (kind === 'fire' && Math.random() < 0.5) fx.ignite(b.cx, b.cz, b.r * 0.5, newH, 6);
    sfx.crash(0.5); fx.shake(0.15);
  }
}
function areaAttack(x, z, radius, dmg, kind, filter) {
  const from = { x, z };
  for (const b of world.grid.query(x, z, radius)) {
    if (!b.alive) continue; const d = distToPoly(x, z, b.p); if (d > radius) continue;
    if (filter && !filter(b.cx, b.cz)) continue;
    damageBuilding(b, dmg * (d <= radius * 0.5 ? 1 : 0.6), from, kind);
  }
  for (const t of world.trees) if (t.alive && Math.hypot(t.x - x, t.z - z) < radius && (!filter || filter(t.x, t.z))) { t.alive = false; t.fall = (Math.random() - 0.5) * 2.4; world.setTree(t); stats.trees++; if (kind === 'fire' && Math.random() < 0.3) fx.ignite(t.x, t.z, 3, 6, 5); }
  for (const L of world.lamps) if (L.alive && Math.hypot(L.x - x, L.z - z) < radius) world.knockLamp(L);
  for (const c of world.cars) {
    if (!c.alive || Math.hypot(c.x - x, c.z - z) > radius * 1.1 || (filter && !filter(c.x, c.z))) continue;
    c.alive = false; stats.cars++;
    const dx = c.x - x, dz = c.z - z, l = Math.hypot(dx, dz) || 1;
    fx.spawnPiece(c.x, gAt(c.x, c.z) + 1.5, c.z, 4.4, 1.6, 2, c.yaw, c.color, dx / l * 25, 22 + Math.random() * 14, dz / l * 25);
    if (kind === 'fire') { fx.ignite(c.x, c.z, 3, 3, 6); fx.sparks(c.x, 2, c.z, 20); }
    const s = c.road.n; if (s && Math.random() < 0.6) headline(fill(pick(TPL.car), { s }), 'car' + s);
  }
}
const fwd = () => ({ x: Math.sin(monster.yaw), z: Math.cos(monster.yaw) });
function doStomp() {
  const H = monster.height; const f = fwd(); const x = monster.pos.x + f.x * monster.radius * 1.3, z = monster.pos.z + f.z * monster.radius * 1.3;
  sfx.stomp(); fx.shake(0.55); fx.ring(x, z, H * 0.9, 0.55); fx.crater(x, z, H * 0.32); fx.dustRing(x, z, H * 0.5, H * 0.18); fx.screenDust(0.15);
  stats.craters++; countMove('stomp');
  const road = world.nearRoad(x, z, H * 0.5, true);
  if (road) { stats.streets.add(road.n); headline(fill(pick(TPL.crater), { s: road.n }), 'c' + road.n); }
  areaAttack(x, z, H * 0.75, 2.4, 'stomp');
}
function doTail() {
  const H = monster.height; sfx.whoosh(); fx.ring(monster.pos.x, monster.pos.z, H * 1.5, 0.5, '#ffe7a8'); fx.shake(0.25); countMove('tail');
  areaAttack(monster.pos.x, monster.pos.z, H * 1.5, 1.7, 'tail');
}
function doRoar() {
  const H = monster.height; sfx.roar(); fx.shake(0.45); countMove('roar');
  const f = fwd(); const ox = monster.pos.x + f.x * H * 0.6, oz = monster.pos.z + f.z * H * 0.6;
  fx.ring(ox, oz, H * 2.4, 1.0, '#ffd0a0');
  const L = H * 3.2;
  const cone = (x, z) => { const dx = x - ox, dz = z - oz; const d = Math.hypot(dx, dz) || 1; return d < L && (dx * f.x + dz * f.z) / d > 0.55; };
  areaAttack(ox + f.x * L / 2, oz + f.z * L / 2, L / 2 + H * 0.4, 0.9, 'roar', cone);
  const road = world.nearRoad(ox + f.x * H, oz + f.z * H, H * 1.5, true);
  if (road) headline(fill(pick(TPL.roar), { s: road.n }), 'r' + road.n);
}
function doSlam(fall) {
  const H = monster.height; const k = Math.min(2.2, fall / H);
  const radius = H * (0.9 + k * 0.8), dmg = 2.5 + k * 1.6;
  const x = monster.pos.x, z = monster.pos.z;
  sfx.stomp(); sfx.crash(2); fx.shake(0.6 + k * 0.2); fx.screenDust(0.35 + k * 0.2);
  fx.ring(x, z, radius * 1.1, 0.7, '#fff0c0'); fx.ring(x, z, radius * 0.6, 0.45, '#ffb070');
  fx.dustRing(x, z, radius * 0.7, H * 0.28); fx.crater(x, z, H * (0.4 + k * 0.15)); fx.sparks(x, 3, z, 40);
  stats.craters++; countMove('slam');
  const road = world.nearRoad(x, z, radius, true);
  if (road) { stats.streets.add(road.n); headline(fill(pick(TPL.slam), { s: road.n }), 'sl' + road.n); }
  areaAttack(x, z, radius, dmg, 'slam');
}
const mouthV = new THREE.Vector3(), dirV = new THREE.Vector3(), tgtV = new THREE.Vector3();
function doBreath(dt) {
  if (!monster.breathing) { fx.breath(null, null, 0, dt, false); return; }
  const H = monster.height; const f = fwd();
  monster.mouth(mouthV);
  const reach = H * (monster.airborne ? 2.0 : 2.4);
  tgtV.set(monster.pos.x + f.x * reach, 0, monster.pos.z + f.z * reach); tgtV.y = gAt(tgtV.x, tgtV.z);
  dirV.subVectors(tgtV, mouthV); const len = dirV.length(); dirV.normalize();
  fx.breath(mouthV, dirV, len, dt, true);
  breathTick -= dt;
  if (breathTick <= 0) {
    breathTick = 0.12; countMove('breathTick');
    for (let i = 2; i <= 5; i++) {
      const t = i / 5; const px = mouthV.x + dirV.x * len * t, pz = mouthV.z + dirV.z * len * t, py = mouthV.y + dirV.y * len * t;
      const rr = H * (0.15 + 0.25 * t);
      for (const b of world.grid.query(px, pz, rr)) if (b.alive && b.base + b.h > py - rr && distToPoly(px, pz, b.p) < rr) damageBuilding(b, 0.32, { x: mouthV.x, z: mouthV.z }, 'fire');
    }
    areaAttack(tgtV.x, tgtV.z, H * 0.45, 0.25, 'fire');
    if (Math.random() < 0.6) fx.scorch(tgtV.x + (Math.random() - 0.5) * H * 0.3, tgtV.z + (Math.random() - 0.5) * H * 0.3, H * (0.25 + Math.random() * 0.2));
    if (Math.random() < 0.25) fx.ignite(tgtV.x, tgtV.z, H * 0.2, 4, 4);
    const road = world.nearRoad(tgtV.x, tgtV.z, H, true);
    if (road && Math.random() < 0.3) headline(fill(pick(TPL.fire), { s: road.n }), 'f' + road.n);
  }
}

function collide(dt) {
  const r = monster.radius; const my = monster.pos.y + gAt(monster.pos.x, monster.pos.z);
  for (const b of world.grid.query(monster.pos.x, monster.pos.z, r + 2)) {
    if (!b.alive || my > b.base + b.h) continue;
    const d = distToPoly(monster.pos.x, monster.pos.z, b.p);
    if (d >= r) continue;
    if (b.base + b.h < monster.height * 0.38 + my) { damageBuilding(b, 99, { x: monster.pos.x - Math.sin(monster.yaw) * 5, z: monster.pos.z - Math.cos(monster.yaw) * 5 }, 'trample'); continue; }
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
  if (!monster.airborne) {
    for (const t of world.trees) if (t.alive && Math.hypot(t.x - monster.pos.x, t.z - monster.pos.z) < r * 0.9) { t.alive = false; t.fall = 1.3; world.setTree(t); stats.trees++; }
    for (const c of world.cars) if (c.alive && Math.hypot(c.x - monster.pos.x, c.z - monster.pos.z) < r * 0.8) { c.alive = false; stats.cars++; fx.spawnPiece(c.x, gAt(c.x, c.z) + 1, c.z, 4.4, 0.6, 2, c.yaw, c.color, 0, 2, 0); }
    for (const L of world.lamps) if (L.alive && Math.hypot(L.x - monster.pos.x, L.z - monster.pos.z) < r) world.knockLamp(L);
  }
  const R = (city.radius || 600) + 80; const dc = Math.hypot(monster.pos.x, monster.pos.z);
  if (dc > R) { monster.pos.x *= R / dc; monster.pos.z *= R / dc; }
}

const KEYMAP = { ' ': 'jump', f: 'stomp', t: 'tail', r: 'roar', x: 'slam', v: 'fly' };
addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (state !== 'playing') return;
  sfx.unlock();
  if (KEYMAP[k] && !e.repeat) { pending[KEYMAP[k]] = true; e.preventDefault(); }
  if (k === 'h' || k === '?') $('legend').classList.toggle('hidden');
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
document.querySelectorAll('.act').forEach((b) => {
  const act = b.dataset.act;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); sfx.unlock(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    if (act === 'breath') held.breath = true;
    else if (act === 'jump') { if (monster && monster.flying) held.up = true; else pending.jump = true; }
    else if (act === 'down') held.down = true;
    else pending[act] = true;
  });
  const up = () => { if (act === 'breath') held.breath = false; if (act === 'jump') held.up = false; if (act === 'down') held.down = false; };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
});
const joyEl = $('joy'), joyBase = $('joyBase'), joyKnob = $('joyKnob');
joyEl.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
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
const pointers = new Map(); let pinch0 = 0, zoom0 = 1;
renderer.domElement.addEventListener('pointerdown', (e) => { pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); renderer.domElement.setPointerCapture(e.pointerId); if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = camZoom; } });
renderer.domElement.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId); if (!p) return;
  if (pointers.size === 2) { p.x = e.clientX; p.y = e.clientY; const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) camZoom = Math.max(0.5, Math.min(2.5, zoom0 * pinch0 / d)); return; }
  camYaw -= (e.clientX - p.x) * 0.006; camPitch = Math.max(0.05, Math.min(1.25, camPitch + (e.clientY - p.y) * 0.004)); p.x = e.clientX; p.y = e.clientY; lastDrag = simTime;
});
const pEnd = (e) => { pointers.delete(e.pointerId); pinch0 = 0; };
renderer.domElement.addEventListener('pointerup', pEnd); renderer.domElement.addEventListener('pointercancel', pEnd);
renderer.domElement.addEventListener('wheel', (e) => { camZoom = Math.max(0.5, Math.min(2.5, camZoom * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); }, { passive: false });
function pollGamepad() {
  const gp = (navigator.getGamepads ? [...navigator.getGamepads()] : []).find((g) => g && g.connected);
  if (!gp) { pad.x = pad.z = 0; return; }
  const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
  pad.x = dz(gp.axes[0] || 0); pad.z = -dz(gp.axes[1] || 0);
  const rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0); if (rx || ry) { camYaw -= rx * 0.04; camPitch = Math.max(0.05, Math.min(1.25, camPitch + ry * 0.02)); lastDrag = simTime; }
  const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed); const edge = (i) => b(i) && !pad.prev[i];
  if (edge(0) && !monster.flying) pending.jump = true;
  if (edge(1)) pending.slam = true; if (edge(2)) pending.stomp = true; if (edge(3)) pending.roar = true; if (edge(4)) pending.fly = true; if (edge(5)) pending.tail = true;
  held.padUp = b(0); held.padDown = b(6); held.padBreath = b(7);
  pad.prev = gp.buttons.map((x) => x.pressed);
}
$('muteBtn').addEventListener('click', () => { sfx.unlock(); sfx.muted = !sfx.muted; $('muteBtn').textContent = sfx.muted ? '🔇' : '🔊'; });
$('endBtn').addEventListener('click', () => endRound());
$('helpBtn').addEventListener('click', () => $('legend').classList.toggle('hidden'));
$('legendClose').addEventListener('click', () => $('legend').classList.add('hidden'));
$('gearBtn').addEventListener('click', () => $('settings').classList.toggle('hidden'));
$('againBtn').addEventListener('click', () => { state = 'loading'; startGame(city, performance.now()); });
$('newTownBtn').addEventListener('click', () => { state = 'menu'; showMenu(); });
for (const id of ['qualitySel', 'qualitySel2']) { const el = $(id); el.value = qualitySetting; el.addEventListener('change', () => setQualitySetting(el.value)); }
for (const id of ['moodSel', 'moodSel2']) { const el = $(id); el.value = moodId; el.addEventListener('change', () => setMoodSetting(el.value)); }
function setQualitySetting(v) { qualitySetting = v; ls.set('syot:quality', v); ['qualitySel', 'qualitySel2'].forEach((i) => { $(i).value = v; }); applyQuality(v === 'auto' ? auto.id : v); perf.samples = []; perf.lastQChange = performance.now(); }
function setMoodSetting(v) { ls.set('syot:mood', v); ['moodSel', 'moodSel2'].forEach((i) => { $(i).value = v; }); applyMood(v); }
$('autoInfo').textContent = 'Auto picks ' + PRESETS[auto.id].label + ' · ' + auto.why + ': ' + shortGpu(auto.gpu);
$('creditsLink').addEventListener('click', (e) => { e.preventDefault(); $('credits').classList.toggle('hidden'); });
$('creditsClose').addEventListener('click', () => $('credits').classList.add('hidden'));

const money = (v) => '$' + Math.round(v).toLocaleString('en-US');
const big = (v) => v >= 1e6 ? (v / 1e6).toFixed(v >= 1e8 ? 0 : 1) + ' million' : Math.round(v).toLocaleString('en-US');
function claimTotals() { const structural = stats.volume * 420, cars = stats.cars * 27500, trees = stats.trees * 850, craters = stats.craters * 18000, fires = stats.fires * 9500, emotional = 1999.99; return { structural, cars, trees, craters, fires, emotional, total: structural + cars + trees + craters + fires + emotional }; }
function endRound() {
  if (state !== 'playing') return; state = 'claim';
  const c = claimTotals();
  $('claimNo').textContent = 'Claim #DR-' + (Math.abs(Math.round(city.lat * 1000 + city.lon * 100 + stats.buildings * 7)) % 1e6).toString().padStart(6, '0');
  $('claimTown').textContent = city.name.split(',').slice(0, 3).join(',');
  const rows = [['Buildings flattened', stats.buildings], ['Floors converted to "ground floor"', stats.floors], ['Structural damage (' + big(stats.volume) + ' m³ @ $420)', money(c.structural)], ['Cars relocated vertically (' + stats.cars + ')', money(c.cars)], ['Trees horizontalized (' + stats.trees + ')', money(c.trees)], ['Craters installed (' + stats.craters + ')', money(c.craters)], ['Fires started by dragon (' + stats.fires + ')', money(c.fires)], ['Emotional damages (municipal)', money(c.emotional)]];
  $('claimTable').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
  $('claimTotal').textContent = money(c.total);
  const giraffes = (stats.floors * 3.2) / 5.5;
  $('claimUnits').innerHTML = [`${big(c.total / 9.5)} avocado toasts`, `${(stats.volume / 2500).toFixed(1)} Olympic swimming pools of drywall`, `${big(giraffes)} giraffes, stacked, of building height removed`, `${big(stats.fires * 1200)} marshmallows toasted (estimated)`, `${(stats.volume * 1.6 / 6000).toFixed(1)} blue whales of rubble, by weight`].map((s) => `<div>${s}</div>`).join('');
  const st = [...stats.streets]; $('claimStreets').textContent = st.length ? st.slice(0, 8).join(', ') + (st.length > 8 ? ` and ${st.length - 8} more` : '') : 'none (impressively)';
  $('claim').classList.remove('hidden');
  window.__stomp.claim = { ...c, buildings: stats.buildings, streets: st };
}

const tmpV = new THREE.Vector3(), look = new THREE.Vector3(), sunFallback = new THREE.Vector3(0.4, 0.6, 0.3).normalize();
function updateCamera(shake) {
  const H = monster.height; const fly = monster.airborne ? 1.25 : 1;
  const dist = H * 2.9 * camZoom * fly;
  const pitch = camPitch + (monster.flying ? 0.08 : 0);
  const hd = Math.cos(pitch) * dist, vd = Math.sin(pitch) * dist;
  const gy = monster.root.position.y - monster.pos.y;
  tmpV.set(monster.pos.x - Math.sin(camYaw) * hd, gy + monster.pos.y + vd + H * 0.35, monster.pos.z - Math.cos(camYaw) * hd);
  camera.position.lerp(tmpV, CAPTURE ? 0.15 : 0.2);
  if (camera.position.distanceTo(tmpV) > H * 7) camera.position.copy(tmpV);
  const cg = gAt(camera.position.x, camera.position.z) + 3; if (camera.position.y < cg) camera.position.y = cg;
  look.set(monster.pos.x, gy + monster.pos.y + H * 0.6, monster.pos.z);
  camera.lookAt(look);
  if (shake) { const s = shake * H * 0.08; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.rotation.z += (Math.random() - 0.5) * shake * 0.05; }
  if (Q.shadows) {
    const span = H * 7; const c = sun.shadow.camera; c.left = -span; c.right = span; c.top = span; c.bottom = -span; c.near = 10; c.far = 3000; c.updateProjectionMatrix();
    sun.target.position.set(monster.pos.x, gy, monster.pos.z); sun.position.copy(sun.target.position).addScaledVector(sky.sunDir.y > 0.08 ? sky.sunDir : sunFallback, 1200);
  }
}
function inputVector() {
  let ix = joy.x + pad.x, iz = joy.z + pad.z;
  if (keys.has('w') || keys.has('arrowup')) iz += 1; if (keys.has('s') || keys.has('arrowdown')) iz -= 1;
  if (keys.has('d') || keys.has('arrowright')) ix += 1; if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
  const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; }
  const fx_ = Math.sin(camYaw), fz_ = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
  return { x: fx_ * iz + rx * ix, z: fz_ * iz + rz * ix, mag: l };
}
const BTN = { stomp: 'btnStomp', tail: 'btnTail', roar: 'btnRoar', slam: 'btnSlam' };
function hud() {
  for (const [k, id] of Object.entries(BTN)) { const el = $(id); const f = monster.cool[k] / monster.coolMax[k]; el.style.setProperty('--cd', (f * 360).toFixed(0) + 'deg'); el.classList.toggle('cool', f > 0); }
  $('btnBreath').classList.toggle('on', monster.breathing);
  $('btnFly').classList.toggle('on', monster.flying);
  $('btnJump').textContent = monster.flying ? '▲ UP' : monster.jumps === 1 ? 'JUMP ×2' : 'JUMP';
  $('btnDown').classList.toggle('hidden', !monster.flying);
  $('btnTail').classList.toggle('hidden', monster.flying);
  $('stamina').style.width = monster.stamina.toFixed(1) + '%';
  $('staminaWrap').classList.toggle('low', monster.stamina < 15 || monster.breathLock > 0);
  $('altitude').textContent = monster.airborne ? 'ALT ' + Math.round(monster.pos.y) + ' m' : '';
  const c = claimTotals(); const secs = Math.max(0, Math.ceil(roundT));
  $('timer').textContent = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
  $('damage').textContent = money(c.total);
  $('count').textContent = stats.buildings + (stats.buildings === 1 ? ' building' : ' buildings');
}
function update(dt) {
  if (state !== 'playing') return;
  simTime += dt; roundT -= dt;
  pollGamepad();
  if (keys.has('q')) { camYaw += dt * 1.8; lastDrag = simTime; } if (keys.has('e')) { camYaw -= dt * 1.8; lastDrag = simTime; }
  for (const k of ['stomp', 'tail', 'roar']) if (pending[k]) { pending[k] = false; monster.start(k); }
  const mv = inputVector();
  const ctl = { jump: pending.jump, fly: pending.fly, slam: pending.slam, up: held.up || held.padUp || keys.has(' '), down: held.down || held.padDown || keys.has('c') || keys.has('control'), breath: held.breath || held.padBreath || keys.has('b') };
  pending.jump = pending.fly = pending.slam = false;
  const events = monster.update(dt, mv.x, mv.z, ctl);
  monster.pos.x += monster.vel.x * dt; monster.pos.z += monster.vel.y * dt;
  collide(dt);
  { const tg = gAt(monster.pos.x, monster.pos.z); monster.groundY = monster.groundY == null || Math.abs(monster.groundY - tg) > 30 ? tg : monster.groundY + (tg - monster.groundY) * Math.min(1, dt * 8); monster.root.position.y = monster.pos.y + monster.groundY; }
  const H = monster.height; const street = () => (world.nearRoad(monster.pos.x, monster.pos.z, H * 2, true) || {}).n;
  for (const e of events) {
    if (e.type === 'stomp') doStomp(); else if (e.type === 'tail') doTail(); else if (e.type === 'roar') doRoar();
    else if (e.type === 'jump') { countMove('jump'); fx.dustRing(monster.pos.x, monster.pos.z, H * 0.35, H * 0.12); sfx.whoosh(); }
    else if (e.type === 'doublejump') { countMove('doublejump'); fx.dustRing(monster.pos.x, monster.pos.z, H * 0.6, H * 0.16); fx.ring(monster.pos.x, monster.pos.z, H * 0.8, 0.4, '#e8f0ff', Math.max(1.2, monster.pos.y - 2)); sfx.whoosh(); }
    else if (e.type === 'takeoff') { countMove('fly'); fx.dustRing(monster.pos.x, monster.pos.z, H * 0.9, H * 0.22); fx.shake(0.2); fx.screenDust(0.2); sfx.whoosh(); const s = street(); if (s) headline(fill(pick(TPL.fly), { s }), 'fly' + s); for (const t of world.trees) if (t.alive && Math.hypot(t.x - monster.pos.x, t.z - monster.pos.z) < H * 0.9) { t.fall = (Math.random() - 0.5) * 0.8; world.setTree(t); } }
    else if (e.type === 'flap') { countMove('flap'); if (monster.pos.y < H * 1.6) fx.dustRing(monster.pos.x, monster.pos.z, H * 0.5, H * 0.14); sfx.whoosh(); }
    else if (e.type === 'slamstart') countMove('slamStart');
    else if (e.type === 'slam') doSlam(e.fall);
    else if (e.type === 'land') { countMove('land'); fx.dustRing(monster.pos.x, monster.pos.z, H * 0.45, H * 0.15); fx.shake(0.25 + Math.min(0.3, e.fall / H * 0.2)); sfx.stomp(); if (e.fall > H * 0.4) areaAttack(monster.pos.x, monster.pos.z, H * 0.55, 1.2, 'stomp'); }
  }
  if (monster.breathing) countMove('breathFrame');
  doBreath(dt);
  if (mv.mag > 0.1 && simTime - lastDrag > 1.5) { let d = monster.yaw - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw += d * Math.min(1, dt * 0.9); }
  world.updateCars(dt, (monster.action && monster.action.kind === 'roar') || monster.breathing);
  world.tick(dt);
  const shake = fx.update(dt, camera);
  updateCamera(shake);
  frameHooks();
  tickTicker(dt);
  hud();
  if (roundT <= 0) endRound();
}
const _sv = new THREE.Vector3(), _sc = new THREE.Color(), _hp = new THREE.Vector3();
function frameHooks() {
  camera.updateMatrixWorld(); const sd = sky.sunDir.y > 0.02 ? sky.sunDir : sunFallback;
  _sv.copy(sd).transformDirection(camera.matrixWorldInverse);
  fx.setLight(_sv, moodId === 'dusk' ? 0.35 : 0.55);
  if (monster.d3) monster.d3.update(_sv, _sc.copy(sun.color).multiplyScalar(Math.min(1.5, sun.intensity / 2)));
  if (!post.enabled) return;
  // heat haze sources (screen space), sun position for lens dirt, focus distance for DOF
  const heat = []; const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const addHeat = (x, y, z, r, s) => { _hp.set(x, y, z); const d = _hp.distanceTo(camera.position); _hp.project(camera); if (_hp.z > 1 || Math.abs(_hp.x) > 1.3 || Math.abs(_hp.y) > 1.3) return; heat.push({ x: _hp.x * 0.5 + 0.5, y: _hp.y * 0.5 + 0.5, r: Math.min(0.5, r / (d * tanH) * 0.5), s, d }); };
  if (Q.heat) {
    for (const f of fx.fires) addHeat(f.x, f.y + f.h * 0.6, f.z, f.r * 1.6 + 6, Math.min(1, f.t / 3));
    if (monster.breathing) { monster.mouth(mouthV); const fw = fwd(); addHeat(mouthV.x + fw.x * monster.height * 1.2, mouthV.y - monster.height * 0.3, mouthV.z + fw.z * monster.height * 1.2, monster.height * 0.6, 1); }
    heat.sort((a, b) => a.d - b.d);
  }
  _hp.copy(camera.position).addScaledVector(sd, 5000).project(camera);
  const vis = _hp.z < 1 ? Math.max(0, 1 - Math.max(0, Math.max(Math.abs(_hp.x), Math.abs(_hp.y)) - 0.9) / 0.6) : 0;
  post.setFrame(heat.slice(0, 8), new THREE.Vector3(_hp.x * 0.5 + 0.5, _hp.y * 0.5 + 0.5, vis * (moodId === 'dusk' ? 0.6 : 1)), camera.position.distanceTo(look));
}
function render(dt) { post.render(dt, Q.dust && fx ? fx.dust : 0); }
let last = performance.now();
function frame(now) {
  const raw = (now - last) / 1000; const dt = Math.min(0.05, raw); last = now;
  update(dt);
  if (world) render(dt);
  perf.frames++; perf.acc += raw;
  if (perf.acc >= 0.5) {
    perf.fps = perf.frames / perf.acc; perf.frames = 0; perf.acc = 0; $('fps').textContent = Math.round(perf.fps) + ' fps';
    if (state === 'playing') {
      perf.samples.push(perf.fps);
      const recent = perf.samples.slice(-6); const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
      if (qualitySetting === 'auto' && params.get('adaptive') !== '0' && recent.length >= 6 && avg < 28 && performance.now() - perf.lastQChange > 4000) {
        const i = ORDER.indexOf(Q.id);
        if (i > 0) { applyQuality(ORDER[i - 1]); perf.lastQChange = performance.now(); perf.samples = []; }
        else if (pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); post.resize(); perf.lastQChange = performance.now(); }
      }
    }
  }
  if (!CAPTURE) requestAnimationFrame(frame);
}
applyQuality(Q.id);
requestAnimationFrame(frame);

window.__stomp = {
  ready: false, perf, headlines: headlinesLog, stats,
  get pixelRatio() { return pixelRatio; },
  get quality() { return Q.id; },
  gpu: gpuName(renderer), auto,
  info: () => ({ town: city && city.name, quality: Q.id, mood: moodId, buildings: world ? world.buildings.length : 0, alive: world ? world.buildings.filter((b) => b.alive).length : 0, destroyed: stats.buildings, bodies: fx ? fx.activeBodies : 0, rubble: fx ? fx.rubbleTotal : 0, fires: fx ? fx.activeFires : 0, firesStarted: stats.fires, triangles: world ? world.stats.triangles : 0, trees: world ? world.stats.trees : 0, lamps: world ? world.stats.lamps : 0, monsterH: monster ? monster.height : 0, imagery: ground && ground.imagery ? ground.imagery.src : 'none', terrain: world ? { src: world.terrain.src, min: +world.terrain.min.toFixed(1), max: +world.terrain.max.toFixed(1) } : null, hdri: !!hdri.cache[moodId] && !!Q.hdri, sun: sky.sunDir.toArray().map((v) => +v.toFixed(2)), exposure: +renderer.toneMappingExposure.toFixed(2), trees3d: !!(world && world.tree3 && Q.trees3d), tree3Tris: world && world.tree3 ? world.tree3.tris : 0, tree3Kinds: world && world.tree3 ? world.tree3.sets.map((S) => [S.k.preset, S.list.length, S.k.btris, S.k.ltris]) : null, dragon3: !!(monster && monster.d3 && monster.d3.enabled), loading: [...loadBar.jobs.keys()], flying: monster ? monster.flying : false, alt: monster ? Math.round(monster.pos.y) : 0, stamina: monster ? Math.round(monster.stamina) : 0, moves: { ...stats.moves }, loadMs: perf.loadMs, drawCalls: renderer.info.render.calls, state }),
  step(n = 1, dt = 1 / 30) { for (let i = 0; i < n; i++) update(dt); render(dt); },
  press(k) { pending[k] = true; },
  hold(k, v) { held[k] = !!v; },
  setKeys(list) { keys.clear(); for (const k of list) keys.add(k); },
  setCam(yaw, pitch, zoom) { if (yaw != null) camYaw = yaw; if (pitch != null) camPitch = pitch; if (zoom != null) camZoom = zoom; lastDrag = simTime; },
  setQuality: (v) => setQualitySetting(v), setMood: (v) => setMoodSetting(v),
  monster: () => monster && { x: monster.pos.x, y: monster.pos.y, z: monster.pos.z, yaw: monster.yaw, flying: monster.flying, ground: monster.groundY },
  setYaw(y) { if (monster) { monster.yaw = y; monster.root.rotation.y = y; } },
  sunDir: () => sky.sunDir.toArray(),
  assetsReady: async () => { const ps = []; if (Q.hdri) ps.push(ensureHdri()); if (Q.trees3d) ps.push(ensureTrees3()); ps.push(atlasP); await Promise.all(ps); return true; },
  nearestBuildingDir() { let best = null, bd = Infinity; for (const b of world.buildings) if (b.alive) { const d = Math.hypot(b.cx - monster.pos.x, b.cz - monster.pos.z); if (d < bd) { bd = d; best = b; } } return best ? { x: best.cx - monster.pos.x, z: best.cz - monster.pos.z, d: bd } : null; },
  endRound,
};
if (params.get('town')) { state = 'loading'; guard(loadDemo(params.get('town'))); }
else if (params.get('q')) { $('q').value = params.get('q'); state = 'loading'; guard(loadQuery(params.get('q'))); }
