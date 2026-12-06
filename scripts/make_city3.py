# Generates src/city3.js from src/city.js: terrain displacement, aerial imagery, PBR wall atlas, interior-mapped windows.
import re, sys
s = open('src/city.js').read()
def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count: sys.exit(f'patch failed ({n} matches, want {count}): {old[:80]!r}')
    s = s.replace(old, new)

rep("// Turns a processed OSM city into three.js meshes plus spatial lookups.\n// v2 city builder (graphics upgrade).", "// v3 photoreal city builder (generated from city.js by scripts/make_city3.py): real terrain, aerial imagery, PBR facades.\n//")

# ---------- facade shader: PBR atlas, imagery roofs, interior-mapped windows
rep("function facadeMaterial(uniforms) {\n  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 });\n  m.onBeforeCompile = (sh) => {\n    sh.uniforms.uNight = uniforms.uNight;",
    "function facadeMaterial(uniforms) {\n  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 });\n  m.onBeforeCompile = (sh) => {\n    for (const k of ['uNight', 'uImg', 'uImgE', 'uPhoto', 'uAtlas', 'uRah', 'uPbr', 'uInterior']) sh.uniforms[k] = uniforms[k];")
rep("attribute vec4 aFac; attribute float aH; varying vec4 vFac; varying float vH; varying float vY;')\n      .replace('#include <begin_vertex>', '#include <begin_vertex>\\nvFac = aFac; vH = aH; vY = position.y;');",
    "attribute vec4 aFac; attribute float aH; attribute float aBase; attribute float aMat; varying vec4 vFac; varying float vH; varying float vY; varying float vMat; varying vec3 vW; varying vec3 vNW;')\n      .replace('#include <begin_vertex>', '#include <begin_vertex>\\nvFac = aFac; vH = aH; vY = position.y - aBase; vMat = aMat; vW = (modelMatrix * vec4(position, 1.0)).xyz; vNW = normal;');")
rep("uniform float uNight; varying vec4 vFac; varying float vH; varying float vY; float sWin = 0.0; float sLit = 0.0; float sHash = 0.0;",
    """uniform float uNight; uniform sampler2D uImg; uniform float uImgE; uniform float uPhoto; uniform sampler2D uAtlas; uniform sampler2D uRah; uniform float uPbr; uniform float uInterior;
varying vec4 vFac; varying float vH; varying float vY; varying float vMat; varying vec3 vW; varying vec3 vNW; float sWin = 0.0; float sLit = 0.0; float sHash = 0.0; float sRough = -1.0; float sHgt = 0.0; float sPbr = 0.0;
vec3 roomColor(vec2 wf, float hsh, vec3 nW, vec3 rdW) {
  vec3 tW = normalize(vec3(nW.z, 0.0, -nW.x));
  vec3 rd = vec3(dot(rdW, tW), rdW.y, max(0.05, -dot(rdW, nW)));
  vec3 ro = vec3(wf * 2.0 - 1.0, 0.0); float depth = 2.6;
  float tx = (sign(rd.x) - ro.x) / (abs(rd.x) < 1e-4 ? 1e-4 : rd.x); float ty = (sign(rd.y) - ro.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y); float tz = depth / rd.z;
  float t = min(min(tx, ty), tz); vec3 h = ro + rd * t;
  vec3 wall = mix(vec3(0.42, 0.37, 0.3), vec3(0.3, 0.34, 0.38), fract(hsh * 7.1));
  vec3 c = t == tz ? wall * (0.75 + 0.25 * step(0.0, sin(h.x * 3.0 + hsh * 20.0))) : (t == ty ? (rd.y < 0.0 ? vec3(0.2, 0.15, 0.11) : vec3(0.55, 0.53, 0.5)) : wall * 0.8);
  c *= 1.0 - 0.45 * h.z / depth;
  return c * mix(0.32, 0.55, fract(hsh * 13.7));
}""")
rep("  vec3 glass = mix(vec3(0.05, 0.07, 0.1), vec3(0.2, 0.25, 0.32), sHash * 0.7);\n  diffuseColor.rgb = mix(diffuseColor.rgb, glass, sWin);",
    """  vec3 glass = mix(vec3(0.05, 0.07, 0.1), vec3(0.2, 0.25, 0.32), sHash * 0.7);
  if (uPbr > 0.5 && isWall > 0.5 && vMat < 3.5) {
    float tile = vMat < 0.5 ? 1.8 : (vMat < 1.5 ? 2.6 : 3.2);
    vec2 tuv = vec2(vFac.x, vY) / tile; vec2 off = vec2(mod(vMat, 2.0) * 0.5, vMat < 1.5 ? 0.5 : 0.0);
    vec2 luv = off + 0.004 + fract(tuv) * 0.492; vec2 gx = dFdx(tuv) * 0.492, gy = dFdy(tuv) * 0.492;
    vec3 alb = textureGrad(uAtlas, luv, gx, gy).rgb; vec3 rah = textureGrad(uRah, luv, gx, gy).rgb;
    float lum = max(0.2, dot(diffuseColor.rgb, vec3(0.333)));
    vec3 tint = (vMat > 0.5 && vMat < 1.5) || vMat > 2.5 ? diffuseColor.rgb / lum * 0.95 : mix(vec3(1.0), diffuseColor.rgb / lum, 0.25);
    diffuseColor.rgb = alb * tint * (0.55 + 0.45 * rah.g) * 1.08; sRough = rah.r; sHgt = rah.b; sPbr = 1.0;
  }
  if (uPhoto > 0.5 && isWall < 0.5 && vNW.y > 0.3 && abs(vW.x) < uImgE && abs(vW.z) < uImgE) {
    vec3 im = texture2D(uImg, vec2((vW.x + uImgE) / (2.0 * uImgE), 1.0 - (vW.z + uImgE) / (2.0 * uImgE))).rgb;
    diffuseColor.rgb = mix(diffuseColor.rgb, im, 0.72);
  }
  if (uInterior > 0.5 && sWin > 0.01 && detail > 0.01) {
    vec2 wf = clamp((f - vec2(x0, y0)) / vec2(x1 - x0, y1 - y0), 0.0, 1.0);
    glass = mix(glass, roomColor(wf, sHash, normalize(vNW), normalize(vW - cameraPosition)), detail);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, glass, sWin);""")
rep("'#include <roughnessmap_fragment>\\nroughnessFactor = mix(roughnessFactor, 0.08, sWin);')",
    "'#include <roughnessmap_fragment>\\nif (sRough >= 0.0) roughnessFactor = sRough;\\nroughnessFactor = mix(roughnessFactor, 0.06, sWin);')\n      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nif (sPbr > 0.5) { vec2 dH = vec2(dFdx(sHgt), dFdy(sHgt)) * 1.6 * (1.0 - sWin); vec3 sx = normalize(dFdx(-vViewPosition)), sy = normalize(dFdy(-vViewPosition)); vec3 R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1) * faceDirection; normal = normalize(abs(det) * normal - sign(det) * (dH.x * R1 + dH.y * R2)); }`)")
rep("'#include <metalnessmap_fragment>\\nmetalnessFactor = mix(metalnessFactor, 0.85, sWin * (1.0 - uNight * 0.6));')",
    "'#include <metalnessmap_fragment>\\nmetalnessFactor = mix(metalnessFactor, uInterior > 0.5 ? 0.35 : 0.85, sWin * (1.0 - uNight * 0.6));')")

rep("  sLit = w * step(0.5, sHash) * uNight;", "  sLit = w * step(1.0 - 0.5 * uNight, sHash) * uNight;")
rep("waterMat = new THREE.MeshStandardMaterial({ color: '#1f5f8f', roughness: 0.06, metalness: 0.15,", "waterMat = new THREE.MeshStandardMaterial({ color: '#203c4a', roughness: 0.05, metalness: 0.2,")
# ---------- road shader: blend with imagery
rep("function roadMaterial(asphalt) {\n  const m = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, metalness: 0 });\n  m.onBeforeCompile = (sh) => {\n    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\\nattribute vec4 aRoad; varying vec4 vRoad;').replace('#include <begin_vertex>', '#include <begin_vertex>\\nvRoad = aRoad;');\n    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\\nvarying vec4 vRoad;')\n      .replace('#include <map_fragment>', `#include <map_fragment>\n{",
    "function roadMaterial(asphalt, uniforms) {\n  const m = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, metalness: 0 });\n  m.onBeforeCompile = (sh) => {\n    for (const k of ['uImg', 'uImgE', 'uPhoto']) sh.uniforms[k] = uniforms[k];\n    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\\nattribute vec4 aRoad; varying vec4 vRoad; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\\nvRoad = aRoad; vW = position;');\n    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\\nvarying vec4 vRoad; varying vec3 vW; uniform sampler2D uImg; uniform float uImgE; uniform float uPhoto;')\n      .replace('#include <map_fragment>', `#include <map_fragment>\nif (uPhoto > 0.5) { vec3 im = texture2D(uImg, vec2((vW.x + uImgE) / (2.0 * uImgE), 1.0 - (vW.z + uImgE) / (2.0 * uImgE))).rgb; float a = dot(diffuseColor.rgb, vec3(0.333)); diffuseColor.rgb = mix(im, im * (0.55 + 0.9 * a), 0.6); }\n{")

# ---------- ground shader material (imagery + detail)
rep("export function buildCity(city, scene, opts = {}) {",
    """function groundMaterial(grass, uniforms) {
  const m = new THREE.MeshStandardMaterial({ map: grass, roughness: 1 });
  m.onBeforeCompile = (sh) => {
    for (const k of ['uImg', 'uImgE', 'uPhoto']) sh.uniforms[k] = uniforms[k];
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\\nvW = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\\nvarying vec3 vW; uniform sampler2D uImg; uniform float uImgE; uniform float uPhoto;')
      .replace('#include <map_fragment>', `#include <map_fragment>
if (uPhoto > 0.5) {
  vec2 iuv = vec2((vW.x + uImgE) / (2.0 * uImgE), 1.0 - (vW.z + uImgE) / (2.0 * uImgE));
  vec3 im = texture2D(uImg, clamp(iuv, 0.001, 0.999)).rgb; float det = dot(diffuseColor.rgb, vec3(0.333));
  float edge = smoothstep(uImgE, uImgE * 0.86, max(abs(vW.x), abs(vW.z)));
  diffuseColor.rgb = mix(diffuseColor.rgb, im * (0.8 + 0.5 * det), edge);
}`);
  };
  return m;
}
const densify = (pts, maxL) => { const out = [pts[0], pts[1]]; for (let i = 2; i < pts.length; i += 2) { const ax = pts[i - 2], az = pts[i - 1], bx = pts[i], bz = pts[i + 1]; const k = Math.ceil(Math.hypot(bx - ax, bz - az) / maxL); for (let j = 1; j <= k; j++) out.push(ax + (bx - ax) * j / k, az + (bz - az) * j / k); } return out; };
// Split flat triangles (xyz triplets) until every edge is shorter than maxL, so they can follow the terrain.
const subdivTris = (arr, maxL) => {
  const out = []; const st = [];
  for (let i = 0; i < arr.length; i += 9) st.push(arr.slice(i, i + 9));
  let guard = 0;
  while (st.length && guard++ < 400000) {
    const t = st.pop(); const d = (a, b) => Math.hypot(t[a * 3] - t[b * 3], t[a * 3 + 2] - t[b * 3 + 2]);
    const e = [d(0, 1), d(1, 2), d(2, 0)]; const m = Math.max(...e);
    if (m <= maxL) { out.push(...t); continue; }
    const k = e.indexOf(m), a = k, b = (k + 1) % 3, c = (k + 2) % 3;
    const mid = [(t[a * 3] + t[b * 3]) / 2, (t[a * 3 + 1] + t[b * 3 + 1]) / 2, (t[a * 3 + 2] + t[b * 3 + 2]) / 2];
    const P = (i) => [t[i * 3], t[i * 3 + 1], t[i * 3 + 2]];
    st.push([...P(a), ...mid, ...P(c)], [...mid, ...P(b), ...P(c)]);
  }
  return out;
};

export function buildCity(city, scene, opts = {}) {
  const TER = opts.terrain || { at: () => 0, E: 1100, n: 2, h: new Float32Array(4), min: 0, max: 0 };
  const gAt = TER.at;""")
rep("  const uniforms = opts.uniforms || { uNight: { value: 0 } };",
    "  const uniforms = Object.assign({ uNight: { value: 0 }, uImg: { value: null }, uImgE: { value: 1100 }, uPhoto: { value: 0 }, uAtlas: { value: null }, uRah: { value: null }, uPbr: { value: 0 }, uInterior: { value: 0 } }, opts.uniforms || {});\n  let imagery = null, atlasOK = false;")
rep("const flatGeo = (arr, uvScale) => { const g = new THREE.BufferGeometry();",
    "const flatGeo = (arr, uvScale) => { for (let i = 0; i < arr.length; i += 3) arr[i + 1] += gAt(arr[i], arr[i + 2]); const g = new THREE.BufferGeometry();")

# ---------- ground: displaced terrain grid + low outer apron
rep("""  const gGeo = new THREE.CircleGeometry(4000, 64).rotateX(-Math.PI / 2);
  gGeo.setAttribute('uv', new THREE.BufferAttribute(worldUV(gGeo.attributes.position.array, 14), 2));
  const ground = reg(new THREE.Mesh(gGeo), new THREE.MeshLambertMaterial({ color: '#93a86e' }), new THREE.MeshStandardMaterial({ map: T.grass, roughness: 1 }));
  ground.receiveShadow = true;""",
"""  const GE = TER.E || 1100, GS = opts.groundSegs || 160;
  const gGeo = new THREE.PlaneGeometry(2 * GE, 2 * GE, GS, GS).rotateX(-Math.PI / 2);
  { const a = gGeo.attributes.position.array; for (let i = 0; i < a.length; i += 3) a[i + 1] = gAt(a[i], a[i + 2]); gGeo.computeVertexNormals(); }
  gGeo.setAttribute('uv', new THREE.BufferAttribute(worldUV(gGeo.attributes.position.array, 14), 2));
  let edgeMin = Infinity; for (let i = -GE; i <= GE; i += 50) edgeMin = Math.min(edgeMin, gAt(i, -GE), gAt(i, GE), gAt(-GE, i), gAt(GE, i));
  const aGeo = new THREE.RingGeometry(GE * 0.98, 4000, 64, 1).rotateX(-Math.PI / 2).translate(0, edgeMin - 0.6, 0);
  aGeo.setAttribute('uv', new THREE.BufferAttribute(worldUV(aGeo.attributes.position.array, 14), 2));
  const groundStd = groundMaterial(T.grass, uniforms);
  const ground = reg(new THREE.Mesh(gGeo), new THREE.MeshLambertMaterial({ color: '#93a86e' }), groundStd);
  ground.receiveShadow = true;
  const apron = reg(new THREE.Mesh(aGeo), new THREE.MeshLambertMaterial({ color: '#93a86e' }), new THREE.MeshStandardMaterial({ map: T.grass, roughness: 1 }));
  apron.receiveShadow = true;""")

# ---------- landuse: subdivide to follow terrain; hidden when photo ground is on
rep("    const m = reg(new THREE.Mesh(flatGeo(arr, scale)), new THREE.MeshLambertMaterial({ color: col }), texMat(tex, tint)); m.receiveShadow = true;",
    "    const m = reg(new THREE.Mesh(flatGeo(subdivTris(arr, 24), scale)), new THREE.MeshLambertMaterial({ color: col }), texMat(tex, tint)); m.receiveShadow = true; m.userData.landuse = true;")

# ---------- buildings: sit on terrain, material index
rep("  const P = [], N = [], C = [], FAC = [], HH = [], TOP = [], ROFF = [];", "  const P = [], N = [], C = [], FAC = [], HH = [], TOP = [], ROFF = [], BASE = [], MAT = [];")
rep("    const v0 = P.length / 3;\n    const put = (x, y, z, nx, ny, nz, c, tp, u, wall, off) => { P.push(x, y, z); N.push(nx, ny, nz); C.push(c.r, c.g, c.b); FAC.push(u, wall, seed, typ); HH.push(h); TOP.push(tp); ROFF.push(off); };",
    """    const v0 = P.length / 3;
    let base = Infinity; for (let i = 0; i < p.length; i += 2) base = Math.min(base, gAt(p[i], p[i + 1])); if (!isFinite(base)) base = 0;
    const mr = hash(bi * 4241 + 3);
    const mat = b.m === 'brick' ? 0 : b.m === 'wood' ? 1 : (b.m === 'concrete' || b.m === 'stone') ? 2 : b.m === 'plaster' ? 3 : b.m === 'glass' || b.m === 'metal' ? 4
      : h >= 30 ? (mr < 0.55 ? 4 : 2) : housey ? (mr < 0.62 ? 1 : mr < 0.82 ? 0 : 3) : SHOPPY.has(b.k) ? (mr < 0.6 ? 0 : mr < 0.8 ? 3 : 2) : (mr < 0.45 ? 2 : mr < 0.75 ? 0 : 3);
    const put = (x, y, z, nx, ny, nz, c, tp, u, wall, off) => { P.push(x, y + base, z); N.push(nx, ny, nz); C.push(c.r, c.g, c.b); FAC.push(u, wall, seed, typ); HH.push(h); TOP.push(tp); ROFF.push(off); BASE.push(base); MAT.push(mat); };""")
rep("    put(ax, 0, az, nx, 0, nz, wallC, 0, u, 1, 0); put(bx, h, bz, nx, 0, nz, wallC, 1, u1, 1, 0); put(bx, 0, bz, nx, 0, nz, wallC, 0, u1, 1, 0);\n      put(ax, 0, az, nx, 0, nz, wallC, 0, u, 1, 0);",
    "    put(ax, -1.5, az, nx, 0, nz, wallC, 0, u, 1, 0); put(bx, h, bz, nx, 0, nz, wallC, 1, u1, 1, 0); put(bx, -1.5, bz, nx, 0, nz, wallC, 0, u1, 1, 0);\n      put(ax, -1.5, az, nx, 0, nz, wallC, 0, u, 1, 0);")
rep("const rec = { idx: bi, v0, vn: P.length / 3 - v0 };", "const rec = { idx: bi, v0, vn: P.length / 3 - v0, base, mat };")
rep("  bgeo.setAttribute('aH', new THREE.BufferAttribute(hAttr, 1).setUsage(THREE.DynamicDrawUsage));",
    "  bgeo.setAttribute('aH', new THREE.BufferAttribute(hAttr, 1).setUsage(THREE.DynamicDrawUsage));\n  bgeo.setAttribute('aBase', new THREE.Float32BufferAttribute(BASE, 1));\n  bgeo.setAttribute('aMat', new THREE.Float32BufferAttribute(MAT, 1));")

# ---------- roads/sidewalks/water follow terrain
rep("  const ribbon = (pts, w, y, out, attr, kind) => {\n    const n = pts.length / 2;", "  const ribbon = (pts0, w, y, out, attr, kind) => {\n    const pts = densify(pts0, 8); const n = pts.length / 2;")
rep("roadMaterial(T.asphalt)).receiveShadow = true; }", "roadMaterial(T.asphalt, uniforms)).receiveShadow = true; }")
rep("if (SP.length) reg(new THREE.Mesh(flatGeo(SP, 3)), new THREE.MeshLambertMaterial({ color: '#a9a69e' }), texMat(T.concrete, '#ffffff')).receiveShadow = true;",
    "if (SP.length) { const sm = reg(new THREE.Mesh(flatGeo(SP, 3)), new THREE.MeshLambertMaterial({ color: '#a9a69e' }), texMat(T.concrete, '#ffffff')); sm.receiveShadow = true; sm.userData.landuse = true; }")
rep("for (let i = 0; i < a.length; i += 3) WP.push(a[i], 0.3, a[i + 2]); } catch { /* bad ring */ }",
    "const sub = subdivTris(Array.from(a), 30); for (let i = 0; i < sub.length; i += 3) WP.push(sub[i], 0.3, sub[i + 2]); } catch { /* bad ring */ }")

# ---------- trees, lamps, cars on terrain
rep("m4.compose(v3.set(t.x, 0, t.z), q, s3);", "m4.compose(v3.set(t.x, t.y ?? (t.y = gAt(t.x, t.z)), t.z), q, s3);")
rep("m4.compose(v3.set(x, 0, z), q, s3.set(1, 1, 1)); poles.setMatrixAt(i, m4);", "m4.compose(v3.set(x, gAt(x, z), z), q, s3.set(1, 1, 1)); poles.setMatrixAt(i, m4);")
rep("m4.compose(v3.set(c.x, (c.road.br ? 0.3 : 0) + 0.55, c.z), q, s3.set(1, 1, 1));", "m4.compose(v3.set(c.x, gAt(c.x, c.z) + (c.road.br ? 0.3 : 0) + 0.55, c.z), q, s3.set(1, 1, 1));")
# canopy-aware procedural fill: when imagery is known at build time, prefer tree-covered pixels
rep("for (let tries = 0; trees.length < TREE_MAX && tries < TREE_MAX * 12; tries++) { const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * (R + 60); const x = Math.cos(a) * d, z = Math.sin(a) * d; if (ok(x, z) && !nearRoad(x, z, 10, false)) addTree(x, z, 'fill'); }",
    "const canopy = opts.canopy; for (let tries = 0; trees.length < TREE_MAX && tries < TREE_MAX * 12; tries++) { const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * (R + 60); const x = Math.cos(a) * d, z = Math.sin(a) * d; if (canopy && !canopy(x, z) && tries < TREE_MAX * 10) continue; if (ok(x, z) && (canopy || !nearRoad(x, z, 10, false))) addTree(x, z, canopy ? 'canopy' : 'fill'); }")

# ---------- dynamic height edits keep base
rep("if (top[v]) pos[v * 3 + 1] = h + roff[v] * (b.pitched ? Math.min(1, h / b.h0) : 1); hAttr[v] = h; }",
    "if (top[v]) pos[v * 3 + 1] = b.base + h + roff[v] * (b.pitched ? Math.min(1, h / b.h0) : 1); hAttr[v] = h; }")
rep("pos[v * 3] = b.cx; pos[v * 3 + 1] = -5; pos[v * 3 + 2] = b.cz;", "pos[v * 3] = b.cx; pos[v * 3 + 1] = b.base - 5; pos[v * 3 + 2] = b.cz;")

# ---------- quality hooks + imagery/atlas application
rep("    for (const m of meshes) m.material = qq.standard ? m.userData.mats.std : m.userData.mats.low;",
    """    for (const m of meshes) { m.material = qq.standard ? m.userData.mats.std : m.userData.mats.low; if (m.userData.landuse) m.visible = !(imagery && qq.photo); }
    uniforms.uPhoto.value = imagery && qq.photo ? 1 : 0; uniforms.uPbr.value = atlasOK && qq.pbr ? 1 : 0; uniforms.uInterior.value = qq.interior ? 1 : 0;""")
rep("  const tick = (dt) => {",
    """  const applyImagery = (img) => { imagery = img; uniforms.uImg.value = img.texture; uniforms.uImgE.value = img.E; if (quality) setQuality(quality, opts.moodRef ? opts.moodRef() : { night: 0, lamps: 0 }); };
  const applyAtlas = (albedo, rah) => { uniforms.uAtlas.value = albedo; uniforms.uRah.value = rah; atlasOK = true; if (quality) uniforms.uPbr.value = quality.pbr ? 1 : 0; };
  const tick = (dt) => {""")
rep("nearRoad, insideBuilding, setBuildingHeight, removeBuilding, namedRoads, setQuality, setMood, tick, bmesh,",
    "nearRoad, insideBuilding, setBuildingHeight, removeBuilding, namedRoads, setQuality, setMood, tick, bmesh,\n    ground: gAt, terrain: TER, applyImagery, applyAtlas, uniforms, get imagery() { return imagery; },")

# ---------- 3D trees (ez-tree) attached after load
rep("  const setTree = (t) => { e.set(t.fall || 0, t.rot, 0);", "  let tree3 = null;\n  const setTree = (t) => { if (tree3) tree3.set(t); e.set(t.fall || 0, t.rot, 0);")
rep("  const applyImagery = (img) => {", """  const attachTrees3 = (kinds) => {
    if (tree3) return; const sets = kinds.map((k) => ({ k, list: [] }));
    const dec = sets.filter((x) => !x.k.conifer), con = sets.filter((x) => x.k.conifer);
    trees.forEach((t, i) => { const pool = t.conifer && con.length ? con : dec; const S = pool[Math.floor(hash(i * 977 + 5) * pool.length)]; t.k3 = sets.indexOf(S); t.i3 = S.list.length; S.list.push(t); });
    for (const S of sets) {
      const n = Math.max(1, S.list.length);
      S.b = new THREE.InstancedMesh(S.k.branches, S.k.bark, n); S.l = new THREE.InstancedMesh(S.k.leaves, S.k.leaf, n);
      for (const m of [S.b, S.l]) { m.castShadow = true; m.receiveShadow = true; m.visible = false; group.add(m); }
      S.l.frustumCulled = S.b.frustumCulled = false;
    }
    const mm = new THREE.Matrix4(), qq2 = new THREE.Quaternion(), ee = new THREE.Euler(), pp = new THREE.Vector3(), ss = new THREE.Vector3();
    tree3 = { sets, tris: 0, set(t) { const S = sets[t.k3]; if (!S) return; const H = S.k.h * t.s; ee.set(t.fall || 0, t.rot, 0); qq2.setFromEuler(ee); ss.set(H, t.alive ? H : H * 0.9, H); mm.compose(pp.set(t.x, (t.y ?? gAt(t.x, t.z)) - 0.2, t.z), qq2, ss); S.b.setMatrixAt(t.i3, mm); S.l.setMatrixAt(t.i3, t.alive || Math.abs(t.fall || 0) < 0.9 ? mm : mm.makeScale(0, 0, 0)); S.b.instanceMatrix.needsUpdate = S.l.instanceMatrix.needsUpdate = true; } };
    trees.forEach((t) => tree3.set(t));
    if (quality) setQuality(quality, opts.moodRef ? opts.moodRef() : { night: 0, lamps: 0 });
  };
  const applyImagery = (img) => {""")
rep("    poles.visible = bulbs.visible = qq.lamps > 0;", """    if (tree3) { const on = !!qq.trees3d; let tris = 0; for (const S of tree3.sets) { const c = Math.min(S.list.length, Math.round(S.list.length * Math.min(1, qq.trees / Math.max(1, trees.length)))); S.b.count = S.l.count = c; S.b.visible = S.l.visible = on; S.b.castShadow = S.l.castShadow = sh; tris += c * S.k.tris; } tree3.tris = on ? tris : 0; treeSets.forEach((ts) => { ts.mesh.visible = !on; }); }
    poles.visible = bulbs.visible = qq.lamps > 0;""")
rep("ground: gAt, terrain: TER, applyImagery, applyAtlas,", "ground: gAt, terrain: TER, applyImagery, applyAtlas, attachTrees3, get tree3() { return tree3; },")
open('src/city3.js', 'w').write(s)
print('city3.js written', len(s))
