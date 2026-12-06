// v3 dragon skin for GRUMBLOR (original design): replaces the v2 sphere-chain body with one continuous scaled hide
// swept along a spline through the animated skeleton (tail -> hips -> neck -> head) every frame, sculpted legs/jaw,
// procedural scale normal map, iridescent sheen + clearcoat, dorsal-to-belly colouring with belly plates, and
// veined wing membranes with back-lit translucency. All procedural; no downloaded assets.
import * as THREE from 'three';

function canvas(n, draw) { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d', { willReadFrequently: true }), n); return c; }
function scaleMaps() {
  const N = 512, cols = 8, rows = 8; const cw = N / cols, rh = N / rows; const H = new Float32Array(N * N), A = new Float32Array(N * N);
  let s = 7; const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const tone = []; for (let i = 0; i < (rows + 2) * (cols + 2); i++) tone.push(0.82 + rnd() * 0.3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let best = -1, bt = 1;
    for (let r = -1; r <= rows; r++) for (let c = -1; c <= cols; c++) { // overlapping rounded scales, later rows on top
      const cx = (c + (r & 1 ? 0.5 : 0)) * cw, cy = r * rh * 1.0;
      let dx = x - cx, dy = y - cy; dx -= Math.round(dx / N) * N; dy -= Math.round(dy / N) * N;
      const u = dx / (cw * 0.62), v = (dy + rh * 0.35) / (rh * 1.05);
      const d = u * u + v * v; if (d < 1 && v > -0.2) { const h = Math.sqrt(1 - d) * (0.55 + 0.45 * (1 - (v + 0.2) / 1.2)); if (h > best - 0.0) { best = h; bt = tone[(r + 1) * (cols + 2) + c + 1]; } }
    }
    H[y * N + x] = Math.max(0, best); A[y * N + x] = best > 0 ? bt * (0.75 + 0.25 * Math.min(1, best * 2)) : 0.55;
  }
  const nrm = canvas(N, (x) => { const im = x.createImageData(N, N); for (let y = 0; y < N; y++) for (let i = 0; i < N; i++) { const hx = H[y * N + ((i + 1) % N)] - H[y * N + ((i - 1 + N) % N)], hy = H[((y + 1) % N) * N + i] - H[((y - 1 + N) % N) * N + i]; const k = 3.2; let nx = -hx * k, ny = hy * k, nz = 1; const l = Math.hypot(nx, ny, nz); const o = (y * N + i) * 4; im.data[o] = (nx / l * 0.5 + 0.5) * 255; im.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; im.data[o + 2] = (nz / l * 0.5 + 0.5) * 255; im.data[o + 3] = 255; } x.putImageData(im, 0, 0); });
  const alb = canvas(N, (x) => { const im = x.createImageData(N, N); for (let i = 0; i < N * N; i++) { const v = Math.min(255, A[i] * 215); im.data[i * 4] = v; im.data[i * 4 + 1] = v; im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } x.putImageData(im, 0, 0); });
  const mk = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { normal: mk(nrm, false), albedo: mk(alb, true) };
}
function veinMap() {
  const c = canvas(512, (x, N) => {
    x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, N, N);
    let s = 3; const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},0.05)`; x.beginPath(); x.arc(rnd() * N, rnd() * N, 2 + rnd() * 10, 0, 6.3); x.fill(); }
    const tips = [[34, -2], [30, -10], [24, -16], [15, -19], [6, -17]].map(([a, b]) => [a / 34 * N, -b / 19 * N]);
    const vein = (x0, y0, x1, y1, w, depth) => { x.strokeStyle = `rgba(40,10,8,${0.5 - depth * 0.12})`; x.lineWidth = w; x.beginPath(); x.moveTo(x0, y0); const mx = (x0 + x1) / 2 + (rnd() - 0.5) * 30, my = (y0 + y1) / 2 + (rnd() - 0.5) * 30; x.quadraticCurveTo(mx, my, x1, y1); x.stroke();
      if (depth < 3) for (let k = 0; k < 3; k++) { const t = 0.3 + rnd() * 0.6; const px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t; const a = Math.atan2(y1 - y0, x1 - x0) + (rnd() < 0.5 ? 1 : -1) * (0.5 + rnd() * 0.8); const L = Math.hypot(x1 - x0, y1 - y0) * (0.2 + rnd() * 0.25); vein(px, py, px + Math.cos(a) * L, py + Math.sin(a) * L, w * 0.55, depth + 1); } };
    const sh = [22 / 34 * N, -1.5 / 19 * N];
    for (const t of tips) vein(sh[0], Math.max(4, sh[1]), t[0], t[1], 5, 0);
    for (let k = 0; k < 6; k++) vein(0, 4, (0.1 + k * 0.1) * N, (0.6 + rnd() * 0.3) * N, 3, 1);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const DORSAL = new THREE.Color('#22221e'), FLANK = new THREE.Color('#43342a'), BELLY = new THREE.Color('#9c7c55');

export class Dragon3 {
  constructor(monster) {
    this.m = monster; const P = this.P = monster.parts; this.enabled = false;
    const maps = scaleMaps();
    this.sunV = { value: new THREE.Vector3(0, 1, 0) }; this.sunCol = { value: new THREE.Color(1, 0.9, 0.8) };
    this.skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, map: maps.albedo, normalMap: maps.normal, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.62, metalness: 0.02, clearcoat: 0.14, clearcoatRoughness: 0.5, sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color('#4a3a70') });
    this.skin.onBeforeCompile = (sh) => { // belly plates: transverse ridges where the belly mask is set
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aBelly; varying vec2 vBelly;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBelly = aBelly;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBelly;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ float b = vBelly.x; if (b > 0.02) { float hg = smoothstep(0.0, 0.25, fract(vBelly.y / 1.5)) * b; vec2 dH = vec2(dFdx(hg), dFdy(hg)) * 1.2; vec3 sx = normalize(dFdx(-vViewPosition)), sy = normalize(dFdy(-vViewPosition)); vec3 R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1) * faceDirection; normal = normalize(abs(det) * normal - sign(det) * (dH.x * R1 + dH.y * R2)); } }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.62, vBelly.x);');
    };
    // ---- body: rings along a spline
    this.RINGS = 96; this.RAD = 20; const nv = (this.RINGS) * (this.RAD + 1);
    const g = new THREE.BufferGeometry(); this.pos = new Float32Array(nv * 3);
    const uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), bel = new Float32Array(nv * 2), idx = [];
    for (let r = 0; r < this.RINGS; r++) for (let k = 0; k <= this.RAD; k++) {
      const i = r * (this.RAD + 1) + k, a = (k / this.RAD) * Math.PI * 2; const sa = Math.sin(a);
      const belly = THREE.MathUtils.smoothstep(-sa, 0.55, 0.85), dors = THREE.MathUtils.smoothstep(sa, 0.1, 0.9);
      const c = FLANK.clone().lerp(DORSAL, dors).lerp(BELLY, belly); col.set([c.r, c.g, c.b], i * 3);
      bel[i * 2] = belly; uv[i * 2 + 1] = (k / this.RAD) * 22;
      if (r < this.RINGS - 1 && k < this.RAD) { const a0 = i, b0 = i + this.RAD + 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.uv = new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('uv', this.uv);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); this.bel = new THREE.BufferAttribute(bel, 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aBelly', this.bel); g.setIndex(idx);
    this.body = new THREE.Mesh(g, this.skin); this.body.castShadow = true; this.body.receiveShadow = true; this.body.frustumCulled = false; this.body.visible = false; P.root.add(this.body);
    // control points: [object, local point, radius, width, height]
    const ctl = []; const add = (o, x, y, z, r, wx = 1, wy = 1) => ctl.push({ o, p: new THREE.Vector3(x, y, z), r, wx, wy });
    add(P.tail[10], 0, 0, -5.0, 0.25); add(P.tail[10], 0, 0, -3.2, 0.55, 1, 0.8);
    for (let i = 10; i >= 0; i--) add(P.tail[i], 0, 0, -2, 4.2 * (1 - i / 12.5) * 0.92, 1, 0.92);
    add(P.hips, 0, 0.7, -9.5, 5.8, 1, 0.9); add(P.hips, 0, 0.6, -4, 6.9, 1.02, 0.9); add(P.hips, 0, 0.6, 1.5, 7.0, 1.0, 0.9); add(P.hips, 0, 1.3, 6.5, 6.3, 0.98, 0.95);
    for (let i = 0; i < 5; i++) add(P.neckSegs[i], 0, 0, 1.6, (3.6 - i * 0.32) * 1.02, 1, 1.05);
    add(P.head, 0, 0.6, -0.6, 2.9, 1.1, 0.95); add(P.head, 0, 0.9, 1.4, 3.1, 1.18, 0.82); add(P.head, 0, 0.55, 3.8, 2.4, 1.0, 0.68); add(P.head, 0, 0.3, 6.2, 1.85, 0.92, 0.6); add(P.head, 0, 0.15, 8.3, 1.3, 0.85, 0.55); add(P.head, 0, 0.05, 9.2, 0.45, 0.8, 0.5);
    this.ctl = ctl; this.cp = ctl.map(() => new THREE.Vector3());
    this.curve = new THREE.CatmullRomCurve3(this.cp, false, 'centripetal');
    // ---- static sculpted parts (legs, jaw) in their own group space
    this.extra = [];
    const tube = (parent, pts, radii, wx = 1, wy = 1) => {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))); const R = 14, S = 18; const v = [], u = [], c = [], b = [], ix = [];
      const fr = curve.computeFrenetFrames(S - 1, false);
      for (let s = 0; s < S; s++) { const t = s / (S - 1); const p = curve.getPointAt(t); const rr = radii(t); const N0 = fr.normals[s], B0 = fr.binormals[s];
        for (let k = 0; k <= R; k++) { const a = k / R * Math.PI * 2; v.push(p.x + (Math.cos(a) * N0.x * wx + Math.sin(a) * B0.x * wy) * rr, p.y + (Math.cos(a) * N0.y * wx + Math.sin(a) * B0.y * wy) * rr, p.z + (Math.cos(a) * N0.z * wx + Math.sin(a) * B0.z * wy) * rr); u.push(t * curve.getLength() / 1.6, k / R * 10); const cc = FLANK.clone().lerp(DORSAL, 0.5); c.push(cc.r, cc.g, cc.b); b.push(0, 0); if (s < S - 1 && k < R) { const i0 = s * (R + 1) + k, i1 = i0 + R + 1; ix.push(i0, i0 + 1, i1, i0 + 1, i1 + 1, i1); } } }
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); gg.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); gg.setAttribute('aBelly', new THREE.Float32BufferAttribute(b, 2)); gg.setIndex(ix); gg.computeVertexNormals();
      const mm = new THREE.Mesh(gg, this.skin); mm.castShadow = true; mm.visible = false; parent.add(mm); this.extra.push(mm); return mm;
    };
    for (const leg of P.legs) { const f = leg.userData.front; tube(leg, f ? [[0, 2.5, -0.5], [0, -1.5, 0.3], [0, -5.5, 0.9], [0, -9.6, 1.4]] : [[0, 3, 0.5], [0, -1.8, -0.6], [0, -6.2, -1.4], [0, -9.6, 0.6]], (t) => (f ? 2.9 : 3.8) * (1 - t * 0.55) * (t < 0.15 ? 0.85 + t : 1), 1, 1.15); }
    tube(P.jaw, [[0, -0.5, -0.5], [0, -0.75, 2.5], [0, -0.7, 5.2], [0, -0.55, 7.4]], (t) => 1.75 * (1 - t * 0.5), 1.05, 0.55);
    // ---- what to hide/restyle from the v2 rig
    this.hide = []; this.restyle = [];
    P.root.traverse((o) => { if (!o.isMesh || o === this.body || this.extra.includes(o)) return; const mt = o.material;
      if (mt === P.mats.SKIN) { if (Math.abs(o.position.y + 10.1) < 0.01) this.restyle.push(o); else this.hide.push(o); }
      else if (mt === P.mats.BELLY || o === P.mouthGlow) this.hide.push(o); });
    // horn/claw/spine materials: darker keratin, spines glow only with breath
    this.keratin = new THREE.MeshPhysicalMaterial({ color: '#d9cbb0', roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.3 });
    this.spine = new THREE.MeshPhysicalMaterial({ color: '#3a2c25', roughness: 0.38, clearcoat: 0.4, emissive: new THREE.Color('#ff4a10'), emissiveIntensity: 0 });
    this.footMat = new THREE.MeshPhysicalMaterial({ color: '#2b2226', map: maps.albedo, normalMap: maps.normal, roughness: 0.6 });
    this.boneMat = new THREE.MeshStandardMaterial({ color: '#2a1f1f', roughness: 0.55 });
    // ---- wings: denser membrane with uv, scalloped edge, veins, back-lit translucency
    this.membrane = new THREE.MeshStandardMaterial({ color: '#6b2c22', map: veinMap(), side: THREE.DoubleSide, roughness: 0.62, metalness: 0 });
    this.membrane.onBeforeCompile = (sh) => {
      sh.uniforms.uSunV = this.sunV; sh.uniforms.uSunCol = this.sunCol;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunV; uniform vec3 uSunCol;')
        .replace('#include <opaque_fragment>', `{ float back = max(0.0, -dot(normalize(uSunV), normal)); float thin = smoothstep(0.25, 0.8, diffuseColor.g / max(0.05, diffuseColor.r) + 0.3);
  outgoingLight += vec3(1.0, 0.32, 0.12) * uSunCol * pow(back, 1.4) * (0.35 + 0.65 * thin) * 0.9 * dot(diffuseColor.rgb, vec3(1.6)); }
#include <opaque_fragment>`);
    };
    this.wingMeshes = [];
    for (const w of P.wings) {
      const sx = w.userData.sx; const old = w.children.find((c) => c.isMesh && c.material === P.mats.WING);
      const H = [[0, 0], [12, 3], [22, 1.5], [34, -2], [30, -10], [24, -16], [15, -19], [6, -17], [0, -12]];
      const hull = []; for (let i = 0; i < H.length; i++) { hull.push(H[i]); if (i >= 3 && i < H.length - 1) { const a = H[i], b = H[i + 1]; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const l = Math.hypot(m[0] - 22, m[1] - 1.5); const k = 0.16; hull.push([m[0] + (22 - m[0]) * k * (l > 1 ? 1 : 0), m[1] + (1.5 - m[1]) * k]); } }
      const v = [], uv = []; const ROWS = 6; const O = [0, 0];
      for (let i = 1; i < hull.length - 1; i++) { const A = hull[i], B = hull[i + 1];
        for (let rI = 0; rI < ROWS; rI++) { const t0 = rI / ROWS, t1 = (rI + 1) / ROWS; const P0 = [O[0] + (A[0] - O[0]) * t0, O[1] + (A[1] - O[1]) * t0], P1 = [O[0] + (B[0] - O[0]) * t0, O[1] + (B[1] - O[1]) * t0], Q0 = [O[0] + (A[0] - O[0]) * t1, O[1] + (A[1] - O[1]) * t1], Q1 = [O[0] + (B[0] - O[0]) * t1, O[1] + (B[1] - O[1]) * t1];
          const tri = (...pts) => { for (const p of pts) { const sag = -Math.sin(Math.PI * Math.min(1, Math.hypot(p[0], p[1]) / 34)) * 0.9; v.push(sx * p[0], sag, p[1]); uv.push(p[0] / 34, -p[1] / 19); } };
          if (rI === 0) tri(O, Q0, Q1); else { tri(P0, Q0, Q1); tri(P0, Q1, P1); } } }
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); gg.computeVertexNormals();
      const mesh = new THREE.Mesh(gg, this.membrane); mesh.castShadow = true; mesh.visible = false; w.add(mesh); this.wingMeshes.push({ mesh, old });
    }
    this.origMats = new Map(); P.root.traverse((o) => { if (o.isMesh) this.origMats.set(o, o.material); });
    this._v = new THREE.Vector3(); this._inv = new THREE.Matrix4();
  }
  setEnabled(on) {
    this.enabled = on; const P = this.P;
    this.body.visible = on; for (const e of this.extra) e.visible = on;
    for (const o of this.hide) o.visible = !on;
    for (const o of this.restyle) o.material = on ? this.footMat : this.origMats.get(o);
    for (const { mesh, old } of this.wingMeshes) { mesh.visible = on; if (old) old.visible = !on; }
    P.root.traverse((o) => { if (!o.isMesh) return; const m0 = this.origMats.get(o);
      if (m0 === P.mats.CLAW) o.material = on ? this.keratin : m0; else if (m0 === P.mats.PLATE) o.material = on ? this.spine : m0; else if (m0 === P.mats.DARK) o.material = on ? this.boneMat : m0; });
    if (on) this.update();
  }
  // sunView: direction to the sun in view space (for wing translucency)
  update(sunView, sunColor) {
    if (!this.enabled) return; const P = this.P, m = this.m;
    if (sunView) this.sunV.value.copy(sunView); if (sunColor) this.sunCol.value.copy(sunColor);
    // folded wings lie swept back along the back instead of standing up like a sail
    const sp = m.wingSpread; for (const w of P.wings) { const sx = w.userData.sx; const lift = sp > 0.2 ? Math.sin(m.flap) * 0.65 * sp + 0.1 : 0; w.rotation.set(-0.12 * (1 - sp), sx * 1.35 * (1 - sp), sx * (0.42 * (1 - sp) + lift)); w.scale.set(0.3 + 0.7 * sp, 1, 0.78 + 0.22 * sp); }
    this.spine.emissiveIntensity = m.glow * m.glow * 2.4 + (m.breathing ? Math.sin(m.t * 30) * 0.2 : 0);
    P.root.updateMatrixWorld(true); this._inv.copy(P.root.matrixWorld).invert();
    for (let i = 0; i < this.ctl.length; i++) { const c = this.ctl[i]; this.cp[i].copy(c.p).applyMatrix4(c.o.matrixWorld).applyMatrix4(this._inv); }
    this.curve.updateArcLengths();
    const R = this.RINGS, K = this.RAD, pos = this.pos, uv = this.uv.array, bel = this.bel.array, L = this.curve.getLength();
    const up = this._v.set(0, 1, 0); const p = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), N = new THREE.Vector3();
    // radius/ellipse along the curve: interpolate control values by parameter (uniform in control index)
    const n = this.ctl.length;
    for (let r = 0; r < R; r++) {
      const t = r / (R - 1); this.curve.getPointAt(t, p); this.curve.getTangentAt(t, T);
      const u = this.curve.getUtoTmapping(t) * (n - 1); const i0 = Math.min(n - 2, Math.floor(u)), f = u - i0; const sm = f * f * (3 - 2 * f);
      const A = this.ctl[i0], B = this.ctl[i0 + 1]; const rad = A.r + (B.r - A.r) * sm, wx = A.wx + (B.wx - A.wx) * sm, wy = A.wy + (B.wy - A.wy) * sm;
      S.crossVectors(T, up); if (S.lengthSq() < 1e-6) S.set(1, 0, 0); S.normalize(); N.crossVectors(S, T).normalize();
      for (let k = 0; k <= K; k++) {
        const a = (k / K) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); const j = r * (K + 1) + k;
        const bellyFlat = sa < 0 ? 0.9 : 1; // slightly flatter underside
        pos[j * 3] = p.x + (S.x * ca * wx + N.x * sa * wy * bellyFlat) * rad; pos[j * 3 + 1] = p.y + (S.y * ca * wx + N.y * sa * wy * bellyFlat) * rad; pos[j * 3 + 2] = p.z + (S.z * ca * wx + N.z * sa * wy * bellyFlat) * rad;
        uv[j * 2] = t * L / 1.7; bel[j * 2 + 1] = t * L;
      }
    }
    const g = this.body.geometry; g.attributes.position.needsUpdate = true; this.uv.needsUpdate = true; this.bel.needsUpdate = true; g.computeVertexNormals();
    const nr = g.attributes.normal.array; for (let r = 0; r < R; r++) { const a = r * (K + 1) * 3, b = (r * (K + 1) + K) * 3; for (let c = 0; c < 3; c++) { const m = (nr[a + c] + nr[b + c]) / 2; nr[a + c] = nr[b + c] = m; } }
  }
}
