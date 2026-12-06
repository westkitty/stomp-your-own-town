// Turns a processed OSM city into three.js meshes plus spatial lookups.
import * as THREE from 'three';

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

export function buildWorld(city, scene) {
  const group = new THREE.Group(); scene.add(group);
  const R = city.radius || 600;

  // ---- ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(4000, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#93a86e' }));
  group.add(ground);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(R + 80, 64).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#a9b48a' }));
  plaza.position.y = 0.05; group.add(plaza);

  // ---- buildings: one merged geometry, one draw call. Each building owns a vertex range.
  const buildings = [];
  let vcount = 0;
  const tris = [];
  for (let bi = 0; bi < city.buildings.length; bi++) {
    const b = city.buildings[bi];
    const contour = []; for (let i = 0; i < b.p.length; i += 2) contour.push(new THREE.Vector2(b.p[i], b.p[i + 1]));
    let roof; try { roof = THREE.ShapeUtils.triangulateShape(contour, []); } catch { roof = []; }
    const n = contour.length; const verts = n * 6 + roof.length * 3;
    tris.push(roof); buildings.push({ idx: bi, v0: vcount, vn: verts, roofTris: roof }); vcount += verts;
  }
  const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), col = new Float32Array(vcount * 3);
  const top = new Uint8Array(vcount);
  const grid = new Grid(40);
  const tmpC = new THREE.Color(), roofC = new THREE.Color();
  let maxH = 0; const hs = [];
  for (const rec of buildings) {
    const b = city.buildings[rec.idx]; const p = b.p, h = b.h, n = p.length / 2;
    const r = hash(rec.idx * 7919 + 13);
    const pal = h > 30 ? KIND_COLORS.tall : HOUSEY.has(b.k) ? KIND_COLORS.house : SHOPPY.has(b.k) ? KIND_COLORS.shop : KIND_COLORS.other;
    try { tmpC.set(b.c && /^#?[0-9a-f]{3,6}$|^[a-z]+$/i.test(b.c) ? b.c : pal[Math.floor(r * pal.length)]); } catch { tmpC.set(pal[0]); }
    roofC.copy(tmpC).multiplyScalar(0.72);
    let v = rec.v0;
    const put = (x, y, z, nx, ny, nz, c, isTop) => { pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz; col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b; top[v] = isTop; v++; };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n; const ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1];
      let nx = bz - az, nz = -(bx - ax); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const shade = 0.92 + 0.08 * Math.abs(nx);
      const wc = tmpC.clone().multiplyScalar(shade);
      // (a0, b1, b0) and (a0, a1, b1): outward facing
      put(ax, 0, az, nx, 0, nz, wc, 0); put(bx, h, bz, nx, 0, nz, wc, 1); put(bx, 0, bz, nx, 0, nz, wc, 0);
      put(ax, 0, az, nx, 0, nz, wc, 0); put(ax, h, az, nx, 0, nz, wc, 1); put(bx, h, bz, nx, 0, nz, wc, 1);
    }
    for (const t of rec.roofTris) {
      let [a, bb, c] = t;
      const ux = p[bb * 2] - p[a * 2], uz = p[bb * 2 + 1] - p[a * 2 + 1], wx = p[c * 2] - p[a * 2], wz = p[c * 2 + 1] - p[a * 2 + 1];
      if (uz * wx - ux * wz < 0) { const tt = bb; bb = c; c = tt; }
      for (const k of [a, bb, c]) put(p[k * 2], h, p[k * 2 + 1], 0, 1, 0, roofC, 1);
    }
    rec.vn = v - rec.v0; delete rec.roofTris;
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity, cx = 0, cz = 0;
    for (let i = 0; i < p.length; i += 2) { minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]); minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]); cx += p[i]; cz += p[i + 1]; }
    let area = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
    Object.assign(rec, {
      p, h0: h, h, cx: cx / n, cz: cz / n, minx, minz, maxx, maxz, area: Math.abs(area / 2),
      color: tmpC.clone(), street: b.s || null, name: b.n || null, kind: b.k, alive: true,
      frac: obb(p), // pre-fractured: oriented box + grid computed at load
    });
    rec.r = Math.hypot(maxx - minx, maxz - minz) / 2;
    grid.add(rec, minx, minz, maxx, maxz);
    maxH = Math.max(maxH, h); hs.push(h);
  }
  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  bgeo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  bgeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  bgeo.computeBoundingSphere();
  const bmesh = new THREE.Mesh(bgeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  group.add(bmesh);

  // ---- roads (ribbons) + street lookup grid
  const roadGrid = new Grid(50);
  const roadPos = []; const rankY = (k) => ({ motorway: 0.62, trunk: 0.6, primary: 0.58, secondary: 0.56, tertiary: 0.54 }[k] || 0.5);
  const roadCol = []; const cMajor = new THREE.Color('#4a4d52'), cMinor = new THREE.Color('#62666b'), cService = new THREE.Color('#7b7e80'), cLine = new THREE.Color('#e8d36a');
  const ribbon = (pts, w, y, c, posArr, colArr) => {
    const n = pts.length / 2; if (n < 2) return;
    const L = [], Rr = [];
    for (let i = 0; i < n; i++) {
      const pi = Math.max(0, i - 1), ni = Math.min(n - 1, i + 1);
      let dx = pts[ni * 2] - pts[pi * 2], dz = pts[ni * 2 + 1] - pts[pi * 2 + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const ox = -dz * w / 2, oz = dx * w / 2;
      L.push(pts[i * 2] + ox, pts[i * 2 + 1] + oz); Rr.push(pts[i * 2] - ox, pts[i * 2 + 1] - oz);
    }
    for (let i = 0; i < n - 1; i++) {
      const q = [[L[i * 2], L[i * 2 + 1]], [Rr[i * 2], Rr[i * 2 + 1]], [L[i * 2 + 2], L[i * 2 + 3]], [Rr[i * 2 + 2], Rr[i * 2 + 3]]];
      for (const [a, b, cc] of [[0, 1, 2], [2, 1, 3]]) {
        let A = q[a], B = q[b], C = q[cc];
        if ((B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]) < 0) { const t = B; B = C; C = t; }
        for (const P of [A, B, C]) { posArr.push(P[0], y, P[1]); colArr.push(c.r, c.g, c.b); }
      }
    }
  };
  const namedRoads = [];
  for (const r of city.roads) {
    const c = r.w >= 9 ? cMajor : r.k === 'service' || r.k === 'track' ? cService : cMinor;
    ribbon(r.p, r.w, rankY(r.k) + (r.br ? 0.3 : 0), c, roadPos, roadCol);
    if (r.w >= 10 && r.car) ribbon(r.p, 0.35, rankY(r.k) + 0.03 + (r.br ? 0.3 : 0), cLine, roadPos, roadCol);
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const seg = { ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], road: r };
      roadGrid.add(seg, Math.min(seg.ax, seg.bx) - r.w, Math.min(seg.az, seg.bz) - r.w, Math.max(seg.ax, seg.bx) + r.w, Math.max(seg.az, seg.bz) + r.w);
    }
    if (r.n) namedRoads.push(r);
  }
  // ---- water
  const waterMat = new THREE.MeshLambertMaterial({ color: '#4f8fc0' });
  const wPos = [], wCol = []; const cWater = new THREE.Color('#4f8fc0');
  for (const wl of city.waterLines || []) ribbon(wl.p, wl.w, 0.35, cWater, wPos, wCol);
  const waterGroup = new THREE.Group(); group.add(waterGroup);
  for (const w of city.water || []) {
    const shape = new THREE.Shape(); for (let i = 0; i < w.p.length; i += 2) (i ? shape.lineTo(w.p[i], -w.p[i + 1]) : shape.moveTo(w.p[i], -w.p[i + 1]));
    for (const h of w.holes || []) { const path = new THREE.Path(); for (let i = 0; i < h.length; i += 2) (i ? path.lineTo(h[i], -h[i + 1]) : path.moveTo(h[i], -h[i + 1])); shape.holes.push(path); }
    const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, waterMat); m.position.y = 0.3; waterGroup.add(m);
  }
  // Coastline: OSM convention puts the sea on the right of the way direction. Extrude a wide strip there.
  for (const c of city.coast || []) {
    const p = c.p; const D = 2500;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
      let nx = -(bz - az), nz = bx - ax; const l = Math.hypot(nx, nz) || 1; nx = nx / l * D; nz = nz / l * D;
      const quad = [[ax, az], [bx, bz], [bx + nx, bz + nz], [ax + nx, az + nz]];
      for (const [a, b, cc] of [[0, 1, 2], [0, 2, 3]]) {
        let A = quad[a], B = quad[b], C = quad[cc];
        if ((B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]) < 0) { const t = B; B = C; C = t; }
        for (const P of [A, B, C]) { wPos.push(P[0], 0.28, P[1]); wCol.push(cWater.r, cWater.g, cWater.b); }
      }
    }
  }
  const flatMesh = (posArr, colArr) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
    const nn = new Float32Array(posArr.length); for (let i = 1; i < nn.length; i += 3) nn[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
    return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  };
  if (roadPos.length) group.add(flatMesh(roadPos, roadCol));
  if (wPos.length) group.add(flatMesh(wPos, wCol));

  const nearRoad = (x, z, maxD = 60, namedOnly = true) => {
    let best = null, bd = maxD;
    for (const s of roadGrid.query(x, z, maxD)) {
      if (namedOnly && !s.road.n) continue;
      const d = segDist(x, z, s.ax, s.az, s.bx, s.bz) - s.road.w / 2; if (d < bd) { bd = d; best = s.road; }
    }
    return best;
  };
  const insideBuilding = (x, z, pad = 0) => {
    for (const b of grid.query(x, z, pad + 1)) if (b.alive && x > b.minx - pad && x < b.maxx + pad && z > b.minz - pad && z < b.maxz + pad && (pad ? distToPoly(x, z, b.p) < pad : pointInPoly(x, z, b.p))) return b;
    return null;
  };
  const inWater = (x, z) => (city.water || []).some((w) => pointInPoly(x, z, w.p));

  // ---- procedural trees (instanced)
  const rand = rng(Math.floor(Math.abs(city.lat * 1e5 + city.lon * 1e3)) + 7);
  const treeGeo = (() => {
    const crown = new THREE.ConeGeometry(2.6, 6.5, 6).translate(0, 5.2, 0).toNonIndexed();
    const trunk = new THREE.CylinderGeometry(0.35, 0.45, 2.2, 5).translate(0, 1.1, 0).toNonIndexed();
    const g = new THREE.BufferGeometry(); const parts = [[crown, '#3f7d3a'], [trunk, '#6b4a2f']];
    const P = [], N = [], C = [];
    for (const [pg, cs] of parts) { const c = new THREE.Color(cs); P.push(...pg.attributes.position.array); N.push(...pg.attributes.normal.array); for (let i = 0; i < pg.attributes.position.count; i++) C.push(c.r, c.g, c.b); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    return g;
  })();
  const trees = []; const TREE_N = 260;
  for (let tries = 0; trees.length < TREE_N && tries < TREE_N * 25; tries++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * (R + 60); const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (insideBuilding(x, z, 3)) continue;
    const nr = nearRoad(x, z, 14, false); if (nr) continue;
    if (inWater(x, z)) continue;
    trees.push({ x, z, s: 0.8 + rand() * 0.7, rot: rand() * 6.28, alive: true });
  }
  const treeMesh = new THREE.InstancedMesh(treeGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), Math.max(1, trees.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const setTree = (i) => { const t = trees[i]; e.set(t.fall || 0, t.rot, 0); q.setFromEuler(e); s3.set(t.s, t.alive ? t.s : t.s * 0.25, t.s); m4.compose(v3.set(t.x, 0, t.z), q, s3); treeMesh.setMatrixAt(i, m4); };
  trees.forEach((_, i) => setTree(i)); treeMesh.count = trees.length; treeMesh.instanceMatrix.needsUpdate = true;
  group.add(treeMesh);

  // ---- cars on drivable roads (instanced, low-poly)
  const carGeo = (() => {
    const body = new THREE.BoxGeometry(4.4, 1.1, 2).translate(0, 0.85, 0).toNonIndexed();
    const cab = new THREE.BoxGeometry(2.4, 0.9, 1.8).translate(-0.2, 1.85, 0).toNonIndexed();
    const g = new THREE.BufferGeometry(); const P = [...body.attributes.position.array, ...cab.attributes.position.array]; const N = [...body.attributes.normal.array, ...cab.attributes.normal.array];
    const C = []; for (let i = 0; i < body.attributes.position.count; i++) C.push(1, 1, 1); for (let i = 0; i < cab.attributes.position.count; i++) C.push(0.55, 0.65, 0.75);
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    return g;
  })();
  const drivable = city.roads.filter((r) => r.car && r.p.length >= 4);
  const cars = []; const CAR_N = Math.min(45, drivable.length * 2);
  const carColors = ['#d64545', '#3c6fd6', '#f2c230', '#f5f5f5', '#2f2f2f', '#4caf50', '#ff8a3d', '#8e5cd6'];
  for (let i = 0; i < CAR_N; i++) {
    const road = drivable[Math.floor(rand() * drivable.length)];
    cars.push({ road, seg: Math.floor(rand() * (road.p.length / 2 - 1)), t: rand(), dir: rand() < 0.5 ? 1 : -1, speed: 7 + rand() * 7, alive: true, color: new THREE.Color(carColors[i % carColors.length]), x: 0, z: 0, yaw: 0 });
  }
  const carMesh = new THREE.InstancedMesh(carGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), Math.max(1, cars.length));
  cars.forEach((c, i) => carMesh.setColorAt(i, c.color));
  group.add(carMesh);
  const updateCars = (dt, scare) => {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.alive) {
        const p = c.road.p; const n = p.length / 2;
        let ax = p[c.seg * 2], az = p[c.seg * 2 + 1], bx = p[c.seg * 2 + 2], bz = p[c.seg * 2 + 3];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        const sp = c.speed * (scare ? 2.2 : 1);
        c.t += (sp * dt / len) * c.dir;
        if (c.t > 1) { c.seg++; c.t = 0; if (c.seg >= n - 1) { c.seg = n - 2; c.t = 1; c.dir = -1; } }
        if (c.t < 0) { c.seg--; c.t = 1; if (c.seg < 0) { c.seg = 0; c.t = 0; c.dir = 1; } }
        ax = p[c.seg * 2]; az = p[c.seg * 2 + 1]; bx = p[c.seg * 2 + 2]; bz = p[c.seg * 2 + 3];
        let dx = bx - ax, dz = bz - az; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const lane = 1.6 * c.dir;
        c.x = ax + (bx - ax) * c.t - dz * lane; c.z = az + (bz - az) * c.t + dx * lane;
        c.yaw = Math.atan2(-dz * c.dir, dx * c.dir);
        e.set(0, c.yaw, 0); q.setFromEuler(e); m4.compose(v3.set(c.x, (c.road.br ? 0.3 : 0) + 0.5, c.z), q, s3.set(1, 1, 1));
      } else { m4.makeScale(0, 0, 0); }
      carMesh.setMatrixAt(i, m4);
    }
    carMesh.instanceMatrix.needsUpdate = true;
  };
  updateCars(0);

  // ---- mutation helpers
  const posAttr = bgeo.attributes.position;
  const setBuildingHeight = (b, h) => {
    for (let v = b.v0; v < b.v0 + b.vn; v++) if (top[v]) pos[v * 3 + 1] = h;
    b.h = h; posAttr.needsUpdate = true;
  };
  const removeBuilding = (b) => {
    for (let v = b.v0; v < b.v0 + b.vn; v++) { pos[v * 3] = b.cx; pos[v * 3 + 1] = -5; pos[v * 3 + 2] = b.cz; }
    b.alive = false; b.h = 0; posAttr.needsUpdate = true;
  };
  hs.sort((a, b) => a - b);
  return {
    group, buildings, grid, roadGrid, trees, treeMesh, setTree, cars, carMesh, updateCars,
    nearRoad, insideBuilding, setBuildingHeight, removeBuilding, namedRoads,
    stats: { maxH, p75: hs[Math.floor(hs.length * 0.75)] || 8, p90: hs[Math.floor(hs.length * 0.9)] || 10, triangles: vcount / 3 + roadPos.length / 9 },
    dispose() { scene.remove(group); group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); },
  };
}
