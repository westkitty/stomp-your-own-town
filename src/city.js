// Turns a processed OSM city into three.js meshes plus spatial lookups.
// v2 city builder (graphics upgrade). Turns a processed OSM city into three.js meshes plus spatial lookups.
import * as THREE from 'three';
import { makeTextures } from './textures.js';
// OSM colour tags are free text: accept #hex or a CSS name THREE knows, else null (avoids console warnings).
const osmColor = (v) => { if (!v) return null; v = String(v).trim().toLowerCase().replace(/[\s_-]/g, ''); if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(v)) return v; if (/^([0-9a-f]{3}|[0-9a-f]{6})$/.test(v)) return '#' + v; return THREE.Color.NAMES[v] !== undefined ? v : null; };

const KIND_COLORS = {
  house: ['#e8d8b8', '#cfdcc0', '#c9d8e6', '#f0c9b0', '#e6e0cf', '#d8c3a5'],
  shop: ['#c97b5a', '#d9a066', '#b8a48c', '#e0c9a6', '#a8846a'],
  tall: ['#8fa3b8', '#a7b6c4', '#7d8fa3', '#b9c3cc', '#95a0aa'],
  other: ['#cfc6b8', '#bfb6a8', '#d9cbb0', '#c4b9a3', '#ddd5c4'],
};
const HOUSEY = new Set(['house', 'detached', 'semidetached_house', 'residential', 'terrace', 'bungalow', 'garage', 'garages', 'shed', 'hut', 'cabin']);
const SHOPPY = new Set(['commercial', 'retail', 'shop', 'supermarket', 'church', 'school', 'civic', 'public', 'industrial', 'warehouse', 'hotel']);

function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; }
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

export function pointInPoly(x, z, p) {
  let inside = false;
  for (let i = 0, n = p.length / 2, j = n - 1; i < n; j = i++) {
    const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function distToPoly(x, z, p) {
  let best = Infinity;
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n; best = Math.min(best, segDist(x, z, p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1]));
  }
  return pointInPoly(x, z, p) ? -best : best;
}
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az; const l2 = dx * dx + dz * dz;
  let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}

class Grid {
  constructor(cell) { this.cell = cell; this.map = new Map(); }
  key(i, j) { return i * 73856093 ^ j * 19349663; }
  add(item, minx, minz, maxx, maxz) {
    const c = this.cell;
    for (let i = Math.floor(minx / c); i <= Math.floor(maxx / c); i++)
      for (let j = Math.floor(minz / c); j <= Math.floor(maxz / c); j++) {
        const k = this.key(i, j); let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(item);
      }
  }
  query(x, z, r, out = new Set()) {
    const c = this.cell;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++)
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
        const a = this.map.get(this.key(i, j)); if (a) for (const it of a) out.add(it);
      }
    return out;
  }
}

// Oriented bounding box: align to the longest edge, used for pre-fracturing.
function obb(p) {
  let best = 0, ang = 0;
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n; const dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1];
    const l = dx * dx + dz * dz; if (l > best) { best = l; ang = Math.atan2(dz, dx); }
  }
  const c = Math.cos(-ang), s = Math.sin(-ang);
  let minu = Infinity, maxu = -Infinity, minv = Infinity, maxv = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const u = p[i] * c - p[i + 1] * s, v = p[i] * s + p[i + 1] * c;
    minu = Math.min(minu, u); maxu = Math.max(maxu, u); minv = Math.min(minv, v); maxv = Math.max(maxv, v);
  }
  const cu = (minu + maxu) / 2, cv = (minv + maxv) / 2;
  const ci = Math.cos(ang), si = Math.sin(ang);
  return { cx: cu * ci - cv * si, cz: cu * si + cv * ci, w: maxu - minu, d: maxv - minv, ang };
}

const ROOF_COLORS = ['#6b4a3a', '#4a4f57', '#8a3b2e', '#3f4f3a', '#5b5048', '#7a6a5a', '#33373d'];
const MATERIAL_COLORS = { brick: ['#9c4f3a', '#a85d45', '#8a4434'], stone: ['#b8ad98', '#a39a88'], wood: ['#a07850', '#c49a6c', '#8c6a4a'], glass: ['#7f97ad', '#6f8aa3'], concrete: ['#b5b2aa', '#a9a69e'], plaster: ['#e8dcc4', '#efe4cf'], metal: ['#9aa3ab'] };

// Facade shader: windows, storefronts, cornices, plinths and night-lit windows, all procedural.
function facadeMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uniforms.uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFac; attribute float aH; varying vec4 vFac; varying float vH; varying float vY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFac = aFac; vH = aH; vY = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uNight; varying vec4 vFac; varying float vH; varying float vY; float sWin = 0.0; float sLit = 0.0; float sHash = 0.0;
float fhash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float isWall = vFac.y, seed = vFac.z, typ = vFac.w;
  float floorH = typ > 1.5 ? 3.8 : (typ > 0.5 ? 3.6 : 3.0);
  float spacing = typ > 1.5 ? 2.2 : (typ > 0.5 ? 3.4 : 3.2);
  vec2 g = vec2(vFac.x / spacing, vY / floorH);
  vec2 cell = floor(g); vec2 f = fract(g); vec2 fw = fwidth(g);
  float detail = 1.0 - smoothstep(0.3, 0.75, max(fw.x, fw.y));
  float x0 = typ > 1.5 ? 0.07 : 0.22, x1 = 1.0 - x0, y0 = typ > 1.5 ? 0.12 : 0.32, y1 = typ > 1.5 ? 0.9 : 0.84;
  if (typ > 0.5 && typ < 1.5 && cell.y < 0.5) { x0 = 0.06; x1 = 0.94; y0 = 0.08; y1 = 0.78; }
  float wx = smoothstep(x0, x0 + fw.x, f.x) - smoothstep(x1 - fw.x, x1, f.x);
  float wy = smoothstep(y0, y0 + fw.y, f.y) - smoothstep(y1 - fw.y, y1, f.y);
  float inside = step(0.9, vY) * step(vY, vH - 0.9);
  float w = isWall * wx * wy * inside;
  sHash = fhash(cell + seed * 37.0);
  sWin = mix(isWall * inside * 0.3, w, detail);
  vec3 glass = mix(vec3(0.05, 0.07, 0.1), vec3(0.2, 0.25, 0.32), sHash * 0.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, glass, sWin);
  diffuseColor.rgb *= 1.0 - isWall * (typ > 1.5 ? 0.08 * step(0.92, f.y) * detail : 0.0);
  diffuseColor.rgb *= 1.0 - isWall * 0.28 * smoothstep(vH - 0.9, vH - 0.6, vY);
  diffuseColor.rgb *= mix(1.0, 0.68, isWall * (1.0 - smoothstep(0.0, 1.1, vY)));
  sLit = w * step(0.5, sHash) * uNight;
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.08, sWin);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.85, sWin * (1.0 - uNight * 0.6));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sLit * mix(vec3(1.0, 0.7, 0.38), vec3(0.7, 0.85, 1.0), step(0.86, sHash)) * 2.2;');
  };
  return m;
}

// Road shader: asphalt texture in world space + lane markings from OSM highway class.
function roadMaterial(asphalt) {
  const m = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRoad; varying vec4 vRoad;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vRoad;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  float across = vRoad.x, along = vRoad.y, wid = vRoad.z, kind = vRoad.w;
  float d = abs(across - 0.5) * wid; float aa = fwidth(across) * wid + 0.02;
  float dash = step(fract(along / 9.0), 0.5);
  float mk = 0.0; vec3 mc = vec3(0.95);
  if (kind > 0.5) {
    float edge = smoothstep(0.18 + aa, 0.18, abs(d - (wid * 0.5 - 0.6)));
    mk = max(mk, edge * step(1.5, kind));
    float c = smoothstep(0.14 + aa, 0.14, abs(d - (kind > 1.5 ? 0.25 : 0.0))) * (kind > 1.5 ? 1.0 : dash);
    if (c > mk) { mk = c; mc = vec3(0.95, 0.78, 0.2); }
    if (kind > 1.5) { float lanes = max(1.0, floor((wid * 0.5) / 3.4)); for (float i = 1.0; i < 4.0; i++) { if (i >= lanes) break; mk = max(mk, smoothstep(0.12 + aa, 0.12, abs(d - i * 3.4)) * dash); } }
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, mc, mk * 0.92);
}`);
  };
  return m;
}

export function buildCity(city, scene, opts = {}) {
  const T = opts.textures || makeTextures();
  const uniforms = opts.uniforms || { uNight: { value: 0 } };
  const group = new THREE.Group(); scene.add(group);
  const R = city.radius || 600;
  const meshes = [];
  const reg = (mesh, low, std) => { mesh.userData.mats = { low, std }; meshes.push(mesh); group.add(mesh); return mesh; };
  const worldUV = (pos, scale) => { const uv = new Float32Array((pos.length / 3) * 2); for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) { uv[j] = pos[i] / scale; uv[j + 1] = pos[i + 2] / scale; } return uv; };
  const texMat = (t, color) => new THREE.MeshStandardMaterial({ map: t, color, roughness: 0.95 });
  const flatGeo = (arr, uvScale) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); const nn = new Float32Array(arr.length); for (let i = 1; i < nn.length; i += 3) nn[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); if (uvScale) g.setAttribute('uv', new THREE.BufferAttribute(worldUV(arr, uvScale), 2)); return g; };

  // ---- ground
  const gGeo = new THREE.CircleGeometry(4000, 64).rotateX(-Math.PI / 2);
  gGeo.setAttribute('uv', new THREE.BufferAttribute(worldUV(gGeo.attributes.position.array, 14), 2));
  const ground = reg(new THREE.Mesh(gGeo), new THREE.MeshLambertMaterial({ color: '#93a86e' }), new THREE.MeshStandardMaterial({ map: T.grass, roughness: 1 }));
  ground.receiveShadow = true;

  // ---- OSM landuse
  const GREEN = { park: ['#86a861', T.grass, 10, '#c8e09a'], forest: ['#4f7038', T.forest, 6, '#ffffff'], pitch: ['#6fae4f', T.grass, 6, '#a8ea80'], beach: ['#e3d3a5', T.sand, 8, '#ffffff'], parking: ['#7a7d80', T.parking, 7, '#ffffff'], cemetery: ['#7f9a63', T.grass, 10, '#d0dcae'] };
  const byKind = {};
  for (const gr of city.green || []) {
    const shape = new THREE.Shape(); for (let i = 0; i < gr.p.length; i += 2) (i ? shape.lineTo(gr.p[i], -gr.p[i + 1]) : shape.moveTo(gr.p[i], -gr.p[i + 1]));
    try { const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).toNonIndexed(); (byKind[gr.k] = byKind[gr.k] || []).push(...g.attributes.position.array); } catch { /* bad ring */ }
  }
  let gy = 0.12;
  for (const [k, arr] of Object.entries(byKind)) {
    const [col, tex, scale, tint] = GREEN[k] || GREEN.park;
    for (let i = 1; i < arr.length; i += 3) arr[i] = gy; gy += 0.025;
    const m = reg(new THREE.Mesh(flatGeo(arr, scale)), new THREE.MeshLambertMaterial({ color: col }), texMat(tex, tint)); m.receiveShadow = true;
  }

  // ---- buildings
  const buildings = [];
  const P = [], N = [], C = [], FAC = [], HH = [], TOP = [], ROFF = [];
  const grid = new Grid(40);
  const tmpC = new THREE.Color(), roofC = new THREE.Color(), wallC = new THREE.Color();
  let maxH = 0; const hs = [];
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vn = new THREE.Vector3(), vt = new THREE.Vector3();
  for (let bi = 0; bi < city.buildings.length; bi++) {
    const b = city.buildings[bi]; const p = b.p, h = b.h, n = p.length / 2;
    const r = hash(bi * 7919 + 13), seed = hash(bi * 104729 + 7) * 100;
    const housey = HOUSEY.has(b.k) || (h < 9 && !SHOPPY.has(b.k));
    const typ = h >= 20 ? 2 : housey ? 0 : 1;
    const pal = (b.m && MATERIAL_COLORS[b.m]) || (h > 30 ? KIND_COLORS.tall : housey ? KIND_COLORS.house : SHOPPY.has(b.k) ? KIND_COLORS.shop : KIND_COLORS.other);
    try { tmpC.set(osmColor(b.c) || pal[Math.floor(r * pal.length)]); } catch { tmpC.set(pal[0]); }
    let area = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; } area = Math.abs(area / 2);
    const frac = obb(p);
    const shape = (b.rs || '').toLowerCase();
    const pitched = ['gabled', 'hipped', 'pyramidal', 'half-hipped', 'gambrel', 'mansard'].includes(shape) || (housey && !shape && n <= 10 && area < 500 && frac.d > 3 && h < 14);
    try { roofC.set(osmColor(b.rc) || (pitched ? ROOF_COLORS[Math.floor(hash(bi * 31) * ROOF_COLORS.length)] : '#8e8c86')); } catch { roofC.set('#8e8c86'); }
    if (!pitched) roofC.lerp(tmpC, 0.25);
    const v0 = P.length / 3;
    const put = (x, y, z, nx, ny, nz, c, tp, u, wall, off) => { P.push(x, y, z); N.push(nx, ny, nz); C.push(c.r, c.g, c.b); FAC.push(u, wall, seed, typ); HH.push(h); TOP.push(tp); ROFF.push(off); };
    let u = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n; const ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1];
      let nx = bz - az, nz = -(bx - ax); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      wallC.copy(tmpC).multiplyScalar(0.94 + 0.06 * Math.abs(nx));
      const u1 = u + l;
      put(ax, 0, az, nx, 0, nz, wallC, 0, u, 1, 0); put(bx, h, bz, nx, 0, nz, wallC, 1, u1, 1, 0); put(bx, 0, bz, nx, 0, nz, wallC, 0, u1, 1, 0);
      put(ax, 0, az, nx, 0, nz, wallC, 0, u, 1, 0); put(ax, h, az, nx, 0, nz, wallC, 1, u, 1, 0); put(bx, h, bz, nx, 0, nz, wallC, 1, u1, 1, 0);
      u = u1;
    }
    const tri = (A, B, Cc, col) => {
      va.set(A[0], A[1], A[2]); vb.set(B[0], B[1], B[2]); vc.set(Cc[0], Cc[1], Cc[2]);
      vn.subVectors(vb, va).cross(vt.subVectors(vc, va)).normalize();
      const mx = (A[0] + B[0] + Cc[0]) / 3 - frac.cx, mz = (A[2] + B[2] + Cc[2]) / 3 - frac.cz;
      if (vn.y < -0.01 || (Math.abs(vn.y) < 0.05 && vn.x * mx + vn.z * mz < 0)) { vn.negate(); const t = B; B = Cc; Cc = t; }
      for (const V of [A, B, Cc]) put(V[0], h + V[1], V[2], vn.x, vn.y, vn.z, col, 1, V[0] + V[2], 0, V[1]);
    };
    if (pitched) {
      const c = Math.cos(frac.ang), s = Math.sin(frac.ang), ov = 0.45;
      const L = (uu, vv, y) => [frac.cx + uu * c - vv * s, y, frac.cz + uu * s + vv * c];
      const hw = frac.w / 2 + ov, hd = frac.d / 2 + ov, rh = Math.min(frac.d * 0.42, 5.5);
      const e1 = L(-hw, -hd, 0), e2 = L(hw, -hd, 0), e3 = L(hw, hd, 0), e4 = L(-hw, hd, 0);
      const rc2 = roofC.clone().multiplyScalar(0.8);
      if (shape === 'pyramidal') { const ap = L(0, 0, rh); tri(e1, e2, ap, roofC); tri(e2, e3, ap, rc2); tri(e3, e4, ap, roofC); tri(e4, e1, ap, rc2); }
      else {
        const hip = shape === 'gabled' || (shape === '' && hash(bi * 13) < 0.55) ? 0 : Math.min(hd, hw * 0.45);
        const r1 = L(-hw + hip, 0, rh), r2 = L(hw - hip, 0, rh);
        tri(e1, e2, r2, roofC); tri(e1, r2, r1, roofC);
        tri(e3, e4, r1, rc2); tri(e3, r1, r2, rc2);
        if (hip > 0) { tri(e2, e3, r2, roofC); tri(e4, e1, r1, rc2); }
        else { const g1 = L(-frac.w / 2, -frac.d / 2, 0), g2 = L(-frac.w / 2, frac.d / 2, 0), g3 = L(frac.w / 2, -frac.d / 2, 0), g4 = L(frac.w / 2, frac.d / 2, 0); const ra = L(-frac.w / 2, 0, rh), rb = L(frac.w / 2, 0, rh); tri(g1, g2, ra, tmpC); tri(g3, g4, rb, tmpC); }
      }
    } else {
      const contour = []; for (let i = 0; i < p.length; i += 2) contour.push(new THREE.Vector2(p[i], p[i + 1]));
      let roof; try { roof = THREE.ShapeUtils.triangulateShape(contour, []); } catch { roof = []; }
      for (const t of roof) tri([p[t[0] * 2], 0, p[t[0] * 2 + 1]], [p[t[1] * 2], 0, p[t[1] * 2 + 1]], [p[t[2] * 2], 0, p[t[2] * 2 + 1]], roofC);
      if (area > 300 && h > 8) { // rooftop HVAC box
        const bw = Math.min(6, frac.w * 0.25), bd = Math.min(4, frac.d * 0.25), c = Math.cos(frac.ang), s = Math.sin(frac.ang);
        const Lb = (uu, vv, y) => [frac.cx + uu * c - vv * s, y, frac.cz + uu * s + vv * c]; const hc = new THREE.Color('#9aa0a6');
        const qd = [Lb(-bw, -bd, 0), Lb(bw, -bd, 0), Lb(bw, bd, 0), Lb(-bw, bd, 0)]; const qt = qd.map((v) => [v[0], 2.2, v[2]]);
        tri(qt[0], qt[1], qt[2], hc); tri(qt[0], qt[2], qt[3], hc);
        for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; tri(qd[k], qd[k2], qt[k2], hc); tri(qd[k], qt[k2], qt[k], hc); }
      }
    }
    const rec = { idx: bi, v0, vn: P.length / 3 - v0 };
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity, cx = 0, cz = 0;
    for (let i = 0; i < p.length; i += 2) { minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]); minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]); cx += p[i]; cz += p[i + 1]; }
    Object.assign(rec, { p, h0: h, h, cx: cx / n, cz: cz / n, minx, minz, maxx, maxz, area, color: tmpC.clone(), roofColor: roofC.clone(), street: b.s || null, name: b.n || null, kind: b.k, alive: true, frac, pitched });
    rec.r = Math.hypot(maxx - minx, maxz - minz) / 2;
    grid.add(rec, minx, minz, maxx, maxz); buildings.push(rec);
    maxH = Math.max(maxH, h); hs.push(h);
  }
  const pos = new Float32Array(P); const top = new Uint8Array(TOP); const roff = new Float32Array(ROFF); const hAttr = new Float32Array(HH);
  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  bgeo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  bgeo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  bgeo.setAttribute('aFac', new THREE.Float32BufferAttribute(FAC, 4));
  bgeo.setAttribute('aH', new THREE.BufferAttribute(hAttr, 1).setUsage(THREE.DynamicDrawUsage));
  bgeo.computeBoundingSphere();
  const bmesh = reg(new THREE.Mesh(bgeo), new THREE.MeshLambertMaterial({ vertexColors: true }), facadeMaterial(uniforms));

  // ---- roads + sidewalks
  const roadGrid = new Grid(50);
  const RP = [], RA = [], SP = [];
  const rankY = (k) => ({ motorway: 0.62, trunk: 0.6, primary: 0.58, secondary: 0.56, tertiary: 0.54 }[k] || 0.5);
  const ribbon = (pts, w, y, out, attr, kind) => {
    const n = pts.length / 2; if (n < 2) return;
    const Lp = [], Rp = [], along = [0];
    for (let i = 1; i < n; i++) along.push(along[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]));
    for (let i = 0; i < n; i++) {
      const pi = Math.max(0, i - 1), ni = Math.min(n - 1, i + 1);
      let dx = pts[ni * 2] - pts[pi * 2], dz = pts[ni * 2 + 1] - pts[pi * 2 + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      Lp.push(pts[i * 2] - dz * w / 2, pts[i * 2 + 1] + dx * w / 2); Rp.push(pts[i * 2] + dz * w / 2, pts[i * 2 + 1] - dx * w / 2);
    }
    for (let i = 0; i < n - 1; i++) {
      const q4 = [[Lp[i * 2], Lp[i * 2 + 1], 0, along[i]], [Rp[i * 2], Rp[i * 2 + 1], 1, along[i]], [Lp[i * 2 + 2], Lp[i * 2 + 3], 0, along[i + 1]], [Rp[i * 2 + 2], Rp[i * 2 + 3], 1, along[i + 1]]];
      for (const [a, b, cc] of [[0, 1, 2], [2, 1, 3]]) {
        let A = q4[a], B = q4[b], Cq = q4[cc];
        if ((B[1] - A[1]) * (Cq[0] - A[0]) - (B[0] - A[0]) * (Cq[1] - A[1]) < 0) { const t = B; B = Cq; Cq = t; }
        for (const V of [A, B, Cq]) { out.push(V[0], y, V[1]); if (attr) attr.push(V[2], V[3], w, kind); }
      }
    }
  };
  const namedRoads = [];
  const SIDEWALK = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'pedestrian']);
  for (const r of city.roads) {
    const kind = !r.car ? 0 : r.w >= 11 ? 2 : r.k === 'residential' && r.w < 8 ? 0 : 1;
    const y = rankY(r.k) + (r.br ? 0.3 : 0);
    ribbon(r.p, r.w, y, RP, RA, kind);
    if (SIDEWALK.has(r.k)) ribbon(r.p, r.w + 4.2, y - 0.08, SP, null, 0);
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const seg = { ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], road: r };
      roadGrid.add(seg, Math.min(seg.ax, seg.bx) - r.w, Math.min(seg.az, seg.bz) - r.w, Math.max(seg.ax, seg.bx) + r.w, Math.max(seg.az, seg.bz) + r.w);
    }
    if (r.n) namedRoads.push(r);
  }
  if (SP.length) reg(new THREE.Mesh(flatGeo(SP, 3)), new THREE.MeshLambertMaterial({ color: '#a9a69e' }), texMat(T.concrete, '#ffffff')).receiveShadow = true;
  if (RP.length) { const g = flatGeo(RP, 7); g.setAttribute('aRoad', new THREE.Float32BufferAttribute(RA, 4)); reg(new THREE.Mesh(g), new THREE.MeshLambertMaterial({ color: '#5a5d61' }), roadMaterial(T.asphalt)).receiveShadow = true; }

  // ---- water
  const WP = [];
  for (const wl of city.waterLines || []) ribbon(wl.p, wl.w, 0.35, WP, null, 0);
  for (const w of city.water || []) {
    const shape = new THREE.Shape(); for (let i = 0; i < w.p.length; i += 2) (i ? shape.lineTo(w.p[i], -w.p[i + 1]) : shape.moveTo(w.p[i], -w.p[i + 1]));
    for (const h of w.holes || []) { const path = new THREE.Path(); for (let i = 0; i < h.length; i += 2) (i ? path.lineTo(h[i], -h[i + 1]) : path.moveTo(h[i], -h[i + 1])); shape.holes.push(path); }
    try { const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).toNonIndexed(); const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) WP.push(a[i], 0.3, a[i + 2]); } catch { /* bad ring */ }
  }
  for (const c of city.coast || []) {
    const p = c.p; const D = 2500;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
      let nx = -(bz - az), nz = bx - ax; const l = Math.hypot(nx, nz) || 1; nx = nx / l * D; nz = nz / l * D;
      const quad = [[ax, az], [bx, bz], [bx + nx, bz + nz], [ax + nx, az + nz]];
      for (const [a, b, cc] of [[0, 1, 2], [0, 2, 3]]) {
        let A = quad[a], B = quad[b], Cq = quad[cc];
        if ((B[1] - A[1]) * (Cq[0] - A[0]) - (B[0] - A[0]) * (Cq[1] - A[1]) < 0) { const t = B; B = Cq; Cq = t; }
        for (const V of [A, B, Cq]) WP.push(V[0], 0.28, V[1]);
      }
    }
  }
  let waterMat = null;
  if (WP.length) {
    waterMat = new THREE.MeshStandardMaterial({ color: '#1f5f8f', roughness: 0.06, metalness: 0.15, normalMap: T.waterN, normalScale: new THREE.Vector2(0.55, 0.55) });
    reg(new THREE.Mesh(flatGeo(WP, 30)), new THREE.MeshLambertMaterial({ color: '#4f8fc0' }), waterMat).receiveShadow = true;
  }

  const nearRoad = (x, z, maxD = 60, namedOnly = true) => {
    let best = null, bd = maxD;
    for (const s of roadGrid.query(x, z, maxD)) { if (namedOnly && !s.road.n) continue; const d = segDist(x, z, s.ax, s.az, s.bx, s.bz) - s.road.w / 2; if (d < bd) { bd = d; best = s.road; } }
    return best;
  };
  const insideBuilding = (x, z, pad = 0) => {
    for (const b of grid.query(x, z, pad + 1)) if (b.alive && x > b.minx - pad && x < b.maxx + pad && z > b.minz - pad && z < b.maxz + pad && (pad ? distToPoly(x, z, b.p) < pad : pointInPoly(x, z, b.p))) return b;
    return null;
  };
  const inWater = (x, z) => (city.water || []).some((w) => pointInPoly(x, z, w.p));

  // ---- trees: OSM nodes, then forests/parks, then procedural fill
  const rand = rng(Math.floor(Math.abs(city.lat * 1e5 + city.lon * 1e3)) + 7);
  const mkTreeGeo = (conifer) => {
    const parts = conifer
      ? [[new THREE.ConeGeometry(2.8, 4.5, 7).translate(0, 4.2, 0), '#ffffff'], [new THREE.ConeGeometry(2.2, 3.8, 7).translate(0, 6.6, 0), '#ffffff'], [new THREE.ConeGeometry(1.4, 3.0, 7).translate(0, 8.7, 0), '#ffffff'], [new THREE.CylinderGeometry(0.35, 0.5, 2.6, 5).translate(0, 1.3, 0), '#6b4a2f']]
      : [[new THREE.IcosahedronGeometry(2.9, 0).scale(1, 0.85, 1).translate(0, 5.4, 0), '#ffffff'], [new THREE.IcosahedronGeometry(2.0, 0).translate(1.4, 6.6, 0.6), '#ffffff'], [new THREE.IcosahedronGeometry(1.8, 0).translate(-1.2, 6.2, -0.8), '#ffffff'], [new THREE.CylinderGeometry(0.35, 0.55, 3.6, 5).translate(0, 1.8, 0), '#6b4a2f']];
    const Pp = [], Nn = [], Cc = [];
    for (const [pg0, cs] of parts) { const pg = pg0.index ? pg0.toNonIndexed() : pg0; pg.computeVertexNormals(); const c = new THREE.Color(cs); Pp.push(...pg.attributes.position.array); Nn.push(...pg.attributes.normal.array); for (let i = 0; i < pg.attributes.position.count; i++) Cc.push(c.r, c.g, c.b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); return g;
  };
  const trees = []; const TREE_MAX = 1400;
  const ok = (x, z) => Math.hypot(x, z) < R + 120 && !insideBuilding(x, z, 2.5) && !nearRoad(x, z, 5, false) && !inWater(x, z);
  const addTree = (x, z, hint) => trees.push({ x, z, s: 0.75 + rand() * 0.7, rot: rand() * 6.28, alive: true, conifer: hint === 'forest' ? rand() < 0.6 : rand() < 0.25 });
  const osmT = city.treesOSM || [];
  for (let i = 0; i < osmT.length && trees.length < TREE_MAX * 0.5; i += 2) if (!insideBuilding(osmT[i], osmT[i + 1], 1)) addTree(osmT[i], osmT[i + 1], 'osm');
  for (const gr of city.green || []) {
    if (!(gr.k === 'forest' || gr.k === 'park' || gr.k === 'cemetery')) continue;
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity; for (let i = 0; i < gr.p.length; i += 2) { minx = Math.min(minx, gr.p[i]); maxx = Math.max(maxx, gr.p[i]); minz = Math.min(minz, gr.p[i + 1]); maxz = Math.max(maxz, gr.p[i + 1]); }
    const want = Math.min(160, ((maxx - minx) * (maxz - minz)) / (gr.k === 'forest' ? 90 : 450));
    for (let k = 0, tries = 0; k < want && tries < want * 4 && trees.length < TREE_MAX * 0.85; tries++) { const x = minx + rand() * (maxx - minx), z = minz + rand() * (maxz - minz); if (pointInPoly(x, z, gr.p) && ok(x, z)) { addTree(x, z, gr.k); k++; } }
  }
  for (let tries = 0; trees.length < TREE_MAX && tries < TREE_MAX * 12; tries++) { const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * (R + 60); const x = Math.cos(a) * d, z = Math.sin(a) * d; if (ok(x, z) && !nearRoad(x, z, 10, false)) addTree(x, z, 'fill'); }
  const leafLow = new THREE.MeshLambertMaterial({ vertexColors: true }), leafStd = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
  const treeSets = [false, true].map((conifer, si) => {
    const list = trees.filter((t) => t.conifer === conifer);
    const mesh = new THREE.InstancedMesh(mkTreeGeo(conifer), leafLow, Math.max(1, list.length));
    list.forEach((t, i) => { t.set = si; t.i = i; mesh.setColorAt(i, new THREE.Color(conifer ? '#2f5d34' : '#4f8a3a').offsetHSL((rand() - 0.5) * 0.05, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.08)); });
    reg(mesh, leafLow, leafStd); mesh.receiveShadow = true;
    return { mesh, list };
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const setTree = (t) => { e.set(t.fall || 0, t.rot, 0); q.setFromEuler(e); s3.set(t.s, t.alive ? t.s : t.s * 0.3, t.s); m4.compose(v3.set(t.x, 0, t.z), q, s3); treeSets[t.set].mesh.setMatrixAt(t.i, m4); treeSets[t.set].mesh.instanceMatrix.needsUpdate = true; };
  trees.forEach(setTree);

  // ---- street lamps
  const lampPts = [];
  const osmL = city.lamps || [];
  for (let i = 0; i < osmL.length; i += 2) lampPts.push([osmL[i], osmL[i + 1], rand() * 6.28]);
  for (const r of city.roads) {
    if (!r.n || !r.car) continue;
    let acc = rand() * 30;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3]; const l = Math.hypot(bx - ax, bz - az); const dx = (bx - ax) / (l || 1), dz = (bz - az) / (l || 1);
      for (; acc < l; acc += 34) { const side = lampPts.length % 2 ? 1 : -1; const off = r.w / 2 + 1.2; const x = ax + dx * acc - dz * off * side, z = az + dz * acc + dx * off * side; if (Math.hypot(x, z) < R + 40 && !insideBuilding(x, z, 0.5)) lampPts.push([x, z, Math.atan2(dz * side, -dx * side)]); }
      acc -= l;
    }
  }
  // spread: shuffle so a lower lamp cap still covers the whole town
  for (let i = lampPts.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [lampPts[i], lampPts[j]] = [lampPts[j], lampPts[i]]; }
  if (lampPts.length > 320) lampPts.length = 320;
  const poleGeo = (() => { const a = new THREE.CylinderGeometry(0.12, 0.18, 7, 5).translate(0, 3.5, 0).toNonIndexed(); const b = new THREE.BoxGeometry(0.15, 0.15, 1.8).translate(0, 6.9, 0.8).toNonIndexed(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a.attributes.position.array, ...b.attributes.position.array], 3)); g.computeVertexNormals(); return g; })();
  const bulbMat = new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: new THREE.Color('#ffcf7a'), emissiveIntensity: 0 });
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: '#3b3f44', roughness: 0.5, metalness: 0.6 }), Math.max(1, lampPts.length));
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 6, 4).translate(0, 6.75, 1.6), bulbMat, Math.max(1, lampPts.length));
  const lamps = lampPts.map(([x, z, yaw], i) => { e.set(0, yaw, 0); q.setFromEuler(e); m4.compose(v3.set(x, 0, z), q, s3.set(1, 1, 1)); poles.setMatrixAt(i, m4); bulbs.setMatrixAt(i, m4); return { x, z, alive: true, i }; });
  group.add(poles, bulbs);
  const knockLamp = (L) => { L.alive = false; m4.makeScale(0, 0, 0); poles.setMatrixAt(L.i, m4); bulbs.setMatrixAt(L.i, m4); poles.instanceMatrix.needsUpdate = bulbs.instanceMatrix.needsUpdate = true; };

  // ---- cars
  const carGeo = (() => {
    const parts = [[new THREE.BoxGeometry(4.4, 1.0, 2).translate(0, 0.85, 0), [1, 1, 1]], [new THREE.BoxGeometry(2.3, 0.85, 1.8).translate(-0.25, 1.75, 0), [0.25, 0.32, 0.4]]];
    for (const [x, z] of [[-1.4, -1], [1.4, -1], [-1.4, 1], [1.4, 1]]) parts.push([new THREE.CylinderGeometry(0.45, 0.45, 0.4, 8).rotateX(Math.PI / 2).translate(x, 0.45, z * 0.95), [0.08, 0.08, 0.08]]);
    const Pp = [], Nn = [], Cc = [];
    for (const [g0, c] of parts) { const g = g0.index ? g0.toNonIndexed() : g0; Pp.push(...g.attributes.position.array); Nn.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) Cc.push(...c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); return g;
  })();
  const drivable = city.roads.filter((r) => r.car && r.p.length >= 4);
  const cars = []; const CAR_N = Math.min(55, drivable.length * 2);
  const carColors = ['#d64545', '#3c6fd6', '#f2c230', '#f5f5f5', '#2f2f2f', '#4caf50', '#ff8a3d', '#8e5cd6', '#9aa3ab'];
  for (let i = 0; i < CAR_N; i++) { const road = drivable[Math.floor(rand() * drivable.length)]; cars.push({ road, seg: Math.floor(rand() * (road.p.length / 2 - 1)), t: rand(), dir: rand() < 0.5 ? 1 : -1, speed: 7 + rand() * 7, alive: true, color: new THREE.Color(carColors[i % carColors.length]), x: 0, z: 0, yaw: 0 }); }
  const carLow = new THREE.MeshLambertMaterial({ vertexColors: true }), carStd = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.45 });
  const carMesh = new THREE.InstancedMesh(carGeo, carLow, Math.max(1, cars.length));
  cars.forEach((c, i) => carMesh.setColorAt(i, c.color));
  reg(carMesh, carLow, carStd);
  const updateCars = (dt, scare) => {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.alive) {
        const p = c.road.p; const n = p.length / 2;
        let ax = p[c.seg * 2], az = p[c.seg * 2 + 1], bx = p[c.seg * 2 + 2], bz = p[c.seg * 2 + 3];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        c.t += ((c.speed * (scare ? 2.2 : 1)) * dt / len) * c.dir;
        if (c.t > 1) { c.seg++; c.t = 0; if (c.seg >= n - 1) { c.seg = n - 2; c.t = 1; c.dir = -1; } }
        if (c.t < 0) { c.seg--; c.t = 1; if (c.seg < 0) { c.seg = 0; c.t = 0; c.dir = 1; } }
        ax = p[c.seg * 2]; az = p[c.seg * 2 + 1]; bx = p[c.seg * 2 + 2]; bz = p[c.seg * 2 + 3];
        let dx = bx - ax, dz = bz - az; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const lane = 1.6 * c.dir;
        c.x = ax + (bx - ax) * c.t - dz * lane; c.z = az + (bz - az) * c.t + dx * lane; c.yaw = Math.atan2(-dz * c.dir, dx * c.dir);
        e.set(0, c.yaw, 0); q.setFromEuler(e); m4.compose(v3.set(c.x, (c.road.br ? 0.3 : 0) + 0.55, c.z), q, s3.set(1, 1, 1));
      } else m4.makeScale(0, 0, 0);
      carMesh.setMatrixAt(i, m4);
    }
    carMesh.instanceMatrix.needsUpdate = true;
  };
  updateCars(0);

  const posAttr = bgeo.attributes.position, hAttrB = bgeo.attributes.aH;
  const setBuildingHeight = (b, h) => {
    for (let v = b.v0; v < b.v0 + b.vn; v++) { if (top[v]) pos[v * 3 + 1] = h + roff[v] * (b.pitched ? Math.min(1, h / b.h0) : 1); hAttr[v] = h; }
    b.h = h; posAttr.needsUpdate = true; hAttrB.needsUpdate = true;
  };
  const removeBuilding = (b) => { for (let v = b.v0; v < b.v0 + b.vn; v++) { pos[v * 3] = b.cx; pos[v * 3 + 1] = -5; pos[v * 3 + 2] = b.cz; } b.alive = false; b.h = 0; posAttr.needsUpdate = true; };

  let quality = null;
  const setMood = (mood) => { uniforms.uNight.value = quality && quality.facade ? mood.night : 0; bulbMat.emissiveIntensity = mood.lamps * 6; };
  const setQuality = (qq, mood) => {
    quality = qq; const sh = !!qq.shadows;
    for (const m of meshes) m.material = qq.standard ? m.userData.mats.std : m.userData.mats.low;
    bmesh.castShadow = sh; bmesh.receiveShadow = sh; carMesh.castShadow = sh;
    treeSets.forEach((ts) => { ts.mesh.count = Math.min(ts.list.length, Math.round(ts.list.length * Math.min(1, qq.trees / Math.max(1, trees.length)))); ts.mesh.castShadow = sh && qq.id !== 'medium'; });
    poles.visible = bulbs.visible = qq.lamps > 0; poles.count = bulbs.count = Math.min(lamps.length, qq.lamps || 0); poles.castShadow = sh && qq.id === 'ultra';
    setMood(mood);
  };
  const tick = (dt) => { if (waterMat) { waterMat.normalMap.offset.x += dt * 0.012; waterMat.normalMap.offset.y += dt * 0.007; } };
  hs.sort((a, b) => a - b);
  return {
    group, buildings, grid, roadGrid, trees, treeSets, setTree, cars, carMesh, updateCars, lamps, knockLamp,
    nearRoad, insideBuilding, setBuildingHeight, removeBuilding, namedRoads, setQuality, setMood, tick, bmesh,
    stats: { maxH, p75: hs[Math.floor(hs.length * 0.75)] || 8, p90: hs[Math.floor(hs.length * 0.9)] || 10, triangles: Math.round(pos.length / 9 + RP.length / 9 + SP.length / 9), trees: trees.length, lamps: lamps.length },
    dispose() { scene.remove(group); group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); },
  };
}
