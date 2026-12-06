# Applies the v3 photoreal integration to src/game.js (input: the committed v2 game.js from git, so it is re-runnable).
import subprocess, sys
s = subprocess.run(['git', 'show', '7d11786:src/game.js'], capture_output=True, text=True, check=True).stdout
def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count: sys.exit(f'patch failed ({n} matches, want {count}): {old[:100]!r}')
    s = s.replace(old, new)

rep("// Stomp Your Own Town v2: dragon edition + graphics presets.", "// Stomp Your Own Town v3: photoreal edition (real terrain + aerial imagery, HDRI lighting, PBR, 3D trees, sculpted dragon).")
rep("import { buildCity, distToPoly } from './city.js';", "import { buildCity, distToPoly } from './city3.js';")
rep("import { FX } from './fx2.js';", "import { FX } from './fx3.js';\nimport { loadTerrain, loadImagery, ATTR } from './geo.js';\nimport { Dragon3 } from './dragon3.js';")
rep("import { PRESETS, ORDER, detectQuality, gpuName } from './quality.js';", "import { PRESETS, ORDER, detectQuality, gpuName, shortGpu } from './quality.js';")
rep("import { Post } from './post.js';", "import { Post } from './post3.js';")

# ---- renderer: tone mapping, VSM shadows
rep("  renderer.shadowMap.enabled = Q.shadows > 0; sun.castShadow = Q.shadows > 0;",
    "  renderer.shadowMap.enabled = Q.shadows > 0; sun.castShadow = Q.shadows > 0; renderer.shadowMap.type = useVsm() ? THREE.VSMShadowMap : THREE.PCFShadowMap;")
rep("sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6; sun.shadow.radius = 3; }",
    "sun.shadow.bias = useVsm() ? -0.0002 : -0.0004; sun.shadow.normalBias = 0.6; sun.shadow.radius = useVsm() ? 7 : 3; sun.shadow.blurSamples = 12; }")
rep("  renderer.toneMapping = Q.standard ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;",
    "  renderer.toneMapping = !Q.standard ? THREE.NoToneMapping : tone() === 'agx' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;")
rep("  if (fx) fx.q = Q;", "  if (fx) { fx.q = Q; fx.shared.uFancy.value = Q.fancyFx ? 1 : 0; }\n  if (monster && monster.d3) { monster.d3.setEnabled(!!Q.dragon3); monster.parts.shadow.visible = !Q.shadows; }\n  if (Q.hdri) ensureHdri(); if (Q.trees3d) ensureTrees3();")
# exposure: AgX needs a brighter exposure than ACES for the same scene
rep("  if (Q.standard) { sky.apply(moodId, Q.sky, sun, hemi); renderer.toneMappingExposure = mood.exposure; }",
    "  if (Q.standard) { sky.apply(moodId, Q.sky, sun, hemi); renderer.toneMappingExposure = mood.exposure * (tone() === 'agx' ? EXPM_AGX : 1) * EXPM; if (Q.hdri) applyHdri(); else if (Q.photo) { hemi.intensity *= 0.4; scene.environmentIntensity *= 0.55; renderer.toneMappingExposure *= 0.85; } }")

# ---- HDRI + lazy HD assets
rep("const sfx = new Sfx();", r"""// ---- v3 lazy HD assets: Poly Haven HDRI sky/IBL (High/Ultra), ez-tree 3D trees (High/Ultra)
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

const sfx = new Sfx();""")
rep("function applyMood(id) {", "const tone = () => TONE || Q.tone; const useVsm = () => (VSM != null ? VSM === '1' : !!Q.vsm);\nfunction applyMood(id) {")
rep("const BASE = import.meta.env.BASE_URL;", "const BASE = import.meta.env.BASE_URL;\nconst EXPM = +(params.get('exp') || 1), EXPM_AGX = 1.0; const TONE = params.get('tone'), VSM = params.get('vsm');")

# ---- loading: terrain + imagery before building the city
rep("async function loadDemo(id) { const t0 = performance.now(); setStatus('Loading demo town…'); const res = await fetch(BASE + 'towns/' + id + '.json'); if (!res.ok) throw new Error('Demo town missing (' + res.status + ')'); startGame(await res.json(), t0); }\nasync function loadQuery(q) { const t0 = performance.now(); const c = await loadCity(q, (m) => setStatus(m)); startGame(c, t0); }",
"""const BAKED_NAIP = new Set(['niles', 'chicago', 'santamonica']);
async function loadGround(c, townId) {
  setLoad('ground', 0.1, 'Terrain & aerial imagery');
  let done = 0; const tick = () => setLoad('ground', 0.1 + (++done) * 0.45, 'Terrain & aerial imagery');
  const [terrain, imagery] = await Promise.all([loadTerrain(c, townId).then((t) => { tick(); return t; }), loadImagery(c, townId, townId && BAKED_NAIP.has(townId)).then((i) => { tick(); return i; })]);
  setLoad('ground', 1); return { terrain, imagery };
}
async function loadDemo(id) { const t0 = performance.now(); setStatus('Loading demo town…'); const res = await fetch(BASE + 'towns/' + id + '.json'); if (!res.ok) throw new Error('Demo town missing (' + res.status + ')'); const c = await res.json(); setStatus('Loading terrain & aerial imagery…'); const g = await loadGround(c, id); startGame(c, t0, g); }
async function loadQuery(q) { const t0 = performance.now(); const c = await loadCity(q, (m) => setStatus(m)); setStatus('Loading terrain & aerial imagery…'); const g = await loadGround(c, null); startGame(c, t0, g); }""")
rep("function startGame(c, t0) {", "let ground = null;\nconst gAt = (x, z) => (world ? world.ground(x, z) : 0);\nfunction startGame(c, t0, g) {\n  if (g) ground = g; else if (!ground) ground = { terrain: null, imagery: null };")
rep("  world = buildCity(city, scene, { textures, uniforms });\n  fx = new FX(scene, textures, Q);",
"""  world = buildCity(city, scene, { textures, uniforms, terrain: ground.terrain, canopy: ground.imagery && ground.imagery.canopy, moodRef: () => mood });
  if (ground.imagery) world.applyImagery(ground.imagery);
  atlasP.then((a) => { if (a && world) { world.applyAtlas(a[0], a[1]); if (fx) fx.setDebrisMap(a[0]); } });
  fx = new FX(scene, textures, Q, world.terrain);
  if (trees3State) trees3State.then((k) => { if (k && world) { world.attachTrees3(k); world.setQuality(Q, mood); } });
  $('attribExtra').innerHTML = (ground.imagery ? ' · ' + ground.imagery.attribution : '') + (ground.terrain && ground.terrain.src !== 'flat' ? ' · ' + ATTR.terrain : '');""")
rep("  monster = new Monster(targetH / 30, true);\n  scene.add(monster.root);", "  monster = new Monster(targetH / 30, true);\n  monster.d3 = new Dragon3(monster);\n  scene.add(monster.root);")
rep("  scene.fog.near = monster.height * 6; scene.fog.far = monster.height * 6 + 1400;", "  scene.fog.near = monster.height * 6; scene.fog.far = monster.height * 6 + 1400; if (Q.photo) { scene.fog.near = 500; scene.fog.far = 9000; }")

# ---- terrain-aware gameplay
rep("fx.spawnPiece(c.x, 1.5, c.z, 4.4, 1.6, 2, c.yaw, c.color,", "fx.spawnPiece(c.x, gAt(c.x, c.z) + 1.5, c.z, 4.4, 1.6, 2, c.yaw, c.color,")
rep("fx.spawnPiece(c.x, 1, c.z, 4.4, 0.6, 2, c.yaw, c.color, 0, 2, 0);", "fx.spawnPiece(c.x, gAt(c.x, c.z) + 1, c.z, 4.4, 0.6, 2, c.yaw, c.color, 0, 2, 0);")
rep("  tgtV.set(monster.pos.x + f.x * reach, 0, monster.pos.z + f.z * reach);", "  tgtV.set(monster.pos.x + f.x * reach, 0, monster.pos.z + f.z * reach); tgtV.y = gAt(tgtV.x, tgtV.z);")
rep("if (b.alive && b.h > py - rr && distToPoly(px, pz, b.p) < rr)", "if (b.alive && b.base + b.h > py - rr && distToPoly(px, pz, b.p) < rr)")
rep("  const r = monster.radius;\n  for (const b of world.grid.query(monster.pos.x, monster.pos.z, r + 2)) {\n    if (!b.alive || monster.pos.y > b.h) continue;",
    "  const r = monster.radius; const my = monster.pos.y + gAt(monster.pos.x, monster.pos.z);\n  for (const b of world.grid.query(monster.pos.x, monster.pos.z, r + 2)) {\n    if (!b.alive || my > b.base + b.h) continue;")
rep("if (b.h < monster.height * 0.38 + monster.pos.y) {", "if (b.base + b.h < monster.height * 0.38 + my) {")
# camera
rep("  tmpV.set(monster.pos.x - Math.sin(camYaw) * hd, monster.pos.y + vd + H * 0.35, monster.pos.z - Math.cos(camYaw) * hd);",
    "  const gy = monster.root.position.y - monster.pos.y;\n  tmpV.set(monster.pos.x - Math.sin(camYaw) * hd, gy + monster.pos.y + vd + H * 0.35, monster.pos.z - Math.cos(camYaw) * hd);")
rep("  if (camera.position.y < 3) camera.position.y = 3;\n  look.set(monster.pos.x, monster.pos.y + H * 0.6, monster.pos.z);",
    "  const cg = gAt(camera.position.x, camera.position.z) + 3; if (camera.position.y < cg) camera.position.y = cg;\n  look.set(monster.pos.x, gy + monster.pos.y + H * 0.6, monster.pos.z);")
rep("sun.target.position.set(monster.pos.x, 0, monster.pos.z);", "sun.target.position.set(monster.pos.x, gy, monster.pos.z);")
# monster root follows terrain (smoothed), dragon skin update, per-frame lighting hooks
rep("  monster.pos.x += monster.vel.x * dt; monster.pos.z += monster.vel.y * dt;\n  collide(dt);",
    "  monster.pos.x += monster.vel.x * dt; monster.pos.z += monster.vel.y * dt;\n  collide(dt);\n  { const tg = gAt(monster.pos.x, monster.pos.z); monster.groundY = monster.groundY == null || Math.abs(monster.groundY - tg) > 30 ? tg : monster.groundY + (tg - monster.groundY) * Math.min(1, dt * 8); monster.root.position.y = monster.pos.y + monster.groundY; }")
rep("  const shake = fx.update(dt, camera);\n  updateCamera(shake);",
    "  const shake = fx.update(dt, camera);\n  updateCamera(shake);\n  frameHooks();")
rep("function render(dt) {", r"""const _sv = new THREE.Vector3(), _sc = new THREE.Color(), _hp = new THREE.Vector3();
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
function render(dt) {""")
# ---- UI: auto hint (bracket fix), credits, debug info
rep("$('autoInfo').textContent = 'Auto picks ' + PRESETS[auto.id].label + ' (' + String(auto.why).replace(/\\s*\\(0x[0-9A-F]+\\)|ANGLE \\(|Google, |Vulkan [\\d.]+ /gi, '').slice(0, 48) + ')';",
    "$('autoInfo').textContent = 'Auto picks ' + PRESETS[auto.id].label + ' · ' + auto.why + ': ' + shortGpu(auto.gpu);\n$('creditsLink').addEventListener('click', (e) => { e.preventDefault(); $('credits').classList.toggle('hidden'); });\n$('creditsClose').addEventListener('click', () => $('credits').classList.add('hidden'));")
rep("monsterH: monster ? monster.height : 0,", "monsterH: monster ? monster.height : 0, imagery: ground && ground.imagery ? ground.imagery.src : 'none', terrain: world ? { src: world.terrain.src, min: +world.terrain.min.toFixed(1), max: +world.terrain.max.toFixed(1) } : null, hdri: !!hdri.cache[moodId] && !!Q.hdri, sun: sky.sunDir.toArray().map((v) => +v.toFixed(2)), exposure: +renderer.toneMappingExposure.toFixed(2), trees3d: !!(world && world.tree3 && Q.trees3d), tree3Tris: world && world.tree3 ? world.tree3.tris : 0, tree3Kinds: world && world.tree3 ? world.tree3.sets.map((S) => [S.k.preset, S.list.length, S.k.btris, S.k.ltris]) : null, dragon3: !!(monster && monster.d3 && monster.d3.enabled), loading: [...loadBar.jobs.keys()],")
rep("  monster: () => monster && { x: monster.pos.x, y: monster.pos.y, z: monster.pos.z, yaw: monster.yaw, flying: monster.flying },",
    "  monster: () => monster && { x: monster.pos.x, y: monster.pos.y, z: monster.pos.z, yaw: monster.yaw, flying: monster.flying, ground: monster.groundY },\n  setYaw(y) { if (monster) { monster.yaw = y; monster.root.rotation.y = y; } },\n  sunDir: () => sky.sunDir.toArray(),\n  assetsReady: async () => { const ps = []; if (Q.hdri) ps.push(ensureHdri()); if (Q.trees3d) ps.push(ensureTrees3()); ps.push(atlasP); await Promise.all(ps); return true; },")
rep("const sp = findSpawn(); monster.pos.set(sp.x, 0, sp.z);", "const sp = findSpawn(); monster.pos.set(sp.x, 0, sp.z); monster.groundY = world.ground(sp.x, sp.z); monster.root.position.set(sp.x, monster.groundY, sp.z);")
rep("  const big = (x, z) => { for (const b of world.grid.query(x, z, monster.radius)) if (b.alive && b.h > monster.height * 0.35 && distToPoly(x, z, b.p) < monster.radius * 0.8) return true; return false; };\n  for (let r = 0; r < 400; r += 10) for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) { const x = Math.cos(a) * r, z = Math.sin(a) * r; if (!big(x, z)) return { x, z }; if (r === 0) break; }",
"  const hit = (x, z, any) => { for (const b of world.grid.query(x, z, monster.radius * 1.3)) if (b.alive && (any || b.h > monster.height * 0.35) && distToPoly(x, z, b.p) < monster.radius * (any ? 1.15 : 0.8)) return true; return false; };\n  for (const any of [true, false]) for (let r = 0; r < 400; r += 10) for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) { const x = Math.cos(a) * r, z = Math.sin(a) * r; if (!hit(x, z, any)) return { x, z }; if (r === 0) break; }")
open('src/game.js', 'w').write(s); print('game.js patched', len(s))
