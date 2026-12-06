// v3 destruction + effects (generated from fx2.js by scripts/make_fx3.py): terrain-aware, cannon-es chunks frozen into static rubble, GPU-shaded particles (dust, smoke,
// fire, sparks, embers, dragon fire), scorch decals, craters, shockwave rings, camera shake.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';

const MAX_DYNAMIC = 420, MAX_RUBBLE = 14000;

// One particle pool = one draw call. Per-particle colour, size, alpha; colour ramps over life.
class Particles {
  constructor(scene, max, additive, tex, gh, shared) {
    this.max = max; this.next = 0; this.gh = gh || (() => 0); this.wind = shared.wind;
    this.seed = new Float32Array(max); this.typeF = new Float32Array(max); for (let i = 0; i < max; i++) this.seed[i] = Math.random();
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.type = new Uint8Array(max); this.a0 = new Float32Array(max);
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -9999;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSeed', new THREE.BufferAttribute(this.seed, 1));
    g.setAttribute('aType', new THREE.BufferAttribute(this.typeF, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 }, uTex: { value: tex }, uTime: shared.uTime, uLight: shared.uLight, uFancy: shared.uFancy, uAmb: shared.uAmb },
      vertexShader: 'attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aSeed; attribute float aType; varying vec3 vC; varying float vA; varying float vS; varying float vT; uniform float uScale; void main(){ vC=aColor; vA=aAlpha; vS=aSeed; vT=aType; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(512.0, aSize*uScale/max(1.0,-mv.z)); gl_Position=projectionMatrix*mv; }',
      fragmentShader: `uniform sampler2D uTex; uniform float uTime, uFancy, uAmb; uniform vec3 uLight; varying vec3 vC; varying float vA; varying float vS; varying float vT;
float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return 0.5 * vn(p) + 0.27 * vn(p * 2.03 + 1.7) + 0.15 * vn(p * 4.1 + 3.1) + 0.08 * vn(p * 8.3); }
void main(){
  vec2 pc = gl_PointCoord; float t = texture2D(uTex, pc).a; vec3 col = vC;
  if (uFancy > 0.5) {
    vec2 q = pc * 2.0 - 1.0; float r2 = dot(q, q);
    if (vT < 1.5) { // dust & smoke: billowy fbm edge + fake sphere lighting from the sun
      float n = fbm(pc * 2.6 + vS * 31.0 + vec2(0.0, uTime * 0.12));
      t = smoothstep(0.0, 0.9, t * (0.55 + n * 1.1) - r2 * 0.18);
      vec3 nrm = vec3(q.x, -q.y, sqrt(max(0.0, 1.0 - r2)));
      float lit = clamp(dot(nrm, uLight) * 0.5 + 0.5, 0.0, 1.0);
      col = vC * mix(uAmb, 1.45, lit * lit) * (0.85 + 0.3 * n);
    } else if (vT < 2.5 || vT > 4.5) { // fire: turbulent licks rising through the sprite
      float n = fbm(vec2(pc.x * 2.4 + vS * 17.0, pc.y * 1.6 + uTime * 2.6 + vS * 5.0));
      t = smoothstep(0.12, 0.8, t * (0.35 + n * 1.25));
      col = vC * (0.7 + n * 0.75);
    }
  }
  if (t * vA < 0.004) discard; gl_FragColor = vec4(col, t * vA); }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 3 : 2; scene.add(this.points);
  }
  // type: 0 dust, 1 smoke, 2 fire, 3 spark, 4 ember, 5 dragonfire
  emit(type, x, y, z, vx, vy, vz, size, life, opts = {}) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.size[i] = size; this.life[i] = this.maxLife[i] = life; this.type[i] = type; this.typeF[i] = type;
    this.grow[i] = opts.grow ?? 3; this.grav[i] = opts.grav ?? 0; this.drag[i] = opts.drag ?? 0.96; this.a0[i] = opts.alpha ?? 0.6;
    const c = opts.color; if (c) { this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b; }
  }
  update(dt, scale) {
    const P = this.pos, V = this.vel, C = this.col;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i]) { this.alpha[i] = 0; P[i * 3 + 1] = -9999; } continue; }
      this.life[i] -= dt; const k = Math.max(0, this.life[i] / this.maxLife[i]); const u = 1 - k;
      const d = Math.pow(this.drag[i], dt * 60);
      V[i * 3] *= d; V[i * 3 + 1] = V[i * 3 + 1] * d - this.grav[i] * dt; V[i * 3 + 2] *= d;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      const t0 = this.type[i]; if (t0 <= 1) { P[i * 3] += this.wind.x * dt; P[i * 3 + 2] += this.wind.z * dt; }
      const fl = this.gh(P[i * 3], P[i * 3 + 2]) + 0.3; if (P[i * 3 + 1] < fl) { P[i * 3 + 1] = fl; V[i * 3 + 1] *= -0.3; }
      this.size[i] += this.grow[i] * dt;
      const t = this.type[i];
      if (t === 2 || t === 5) { // fire: white-yellow -> orange -> deep red
        const hot = t === 5 ? 0.85 : 1.0;
        C[i * 3] = hot * 1.6; C[i * 3 + 1] = hot * (1.25 - u * 1.05); C[i * 3 + 2] = hot * Math.max(0, 0.55 - u * 1.4);
        this.alpha[i] = this.a0[i] * Math.min(1, k * 2.2) * (u < 0.08 ? u / 0.08 : 1);
      } else if (t === 3 || t === 4) { C[i * 3] = 2.2; C[i * 3 + 1] = 1.3 * k + 0.3; C[i * 3 + 2] = 0.3 * k; this.alpha[i] = this.a0[i] * k; }
      else this.alpha[i] = this.a0[i] * Math.min(1, k * 1.6) * Math.min(1, u * 8);
    }
    const a = this.points.geometry.attributes; a.position.needsUpdate = a.aColor.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = a.aType.needsUpdate = true;
    this.mat.uniforms.uScale.value = scale;
  }
}

export class FX {
  constructor(scene, textures, q, terrain) {
    this.scene = scene; this.q = q; this.terrain = terrain; const gh = this.gh = terrain ? terrain.at : () => 0;
    this.shared = { uTime: { value: 0 }, uLight: { value: new THREE.Vector3(0, 1, 0) }, uFancy: { value: q.fancyFx ? 1 : 0 }, uAmb: { value: 0.55 }, wind: { x: 2.2, z: 1.1 } };
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -26, 0) });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true; this.world.solver.iterations = 5;
    this.world.defaultContactMaterial.friction = 0.6; this.world.defaultContactMaterial.restitution = 0.08;
    let ground;
    if (terrain && !terrain.flat) { // cannon heightfield: data[i][j], i -> +x, j -> -z (after rotating -90deg about X)
      const n = terrain.n, data = []; for (let i = 0; i < n; i++) { const col = []; for (let j = 0; j < n; j++) col.push(terrain.h[(n - 1 - j) * n + i]); data.push(col); }
      ground = new CANNON.Body({ mass: 0, shape: new CANNON.Heightfield(data, { elementSize: terrain.step }) });
      ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); ground.position.set(-terrain.E, 0, terrain.E);
      const floor = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() }); floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0); floor.position.y = terrain.min - 0.5; this.world.addBody(floor);
    } else { ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() }); ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); }
    this.world.addBody(ground);
    const box = new THREE.BoxGeometry(1, 1, 1);
    const chunkMat = this.chunkMat = q.standard ? new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }) : new THREE.MeshLambertMaterial();
    this.dyn = new THREE.InstancedMesh(box, chunkMat, MAX_DYNAMIC); this.dyn.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.dyn.count = 0; this.dyn.frustumCulled = false; this.dyn.setColorAt(0, new THREE.Color(1, 1, 1));
    this.rubble = new THREE.InstancedMesh(box, chunkMat, MAX_RUBBLE); this.rubble.count = 0; this.rubble.frustumCulled = false; this.rubble.setColorAt(0, new THREE.Color(1, 1, 1));
    const sh = !!q.shadows; this.dyn.castShadow = sh; this.rubble.castShadow = sh && q.id !== 'medium'; this.rubble.receiveShadow = sh;
    scene.add(this.dyn, this.rubble);
    this.pieces = []; this.rubbleNext = 0; this.rubbleTotal = 0;
    const pScale = q.particles;
    this.smoke = new Particles(scene, Math.round(2600 * pScale), false, textures.softDot, gh, this.shared);
    this.glow = new Particles(scene, Math.round(3000 * pScale), true, textures.softDot, gh, this.shared);
    this.dustCol = new THREE.Color('#cbbfa8'); this.smokeCol = new THREE.Color('#3a3634'); this.lightSmoke = new THREE.Color('#8a837c');
    // decals
    const decal = (tex, n) => { const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), n); m.count = 0; m.frustumCulled = false; m.renderOrder = 1; scene.add(m); return { m, next: 0, n }; };
    const cTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const gr = x.createRadialGradient(64, 64, 8, 64, 64, 64); gr.addColorStop(0, 'rgba(40,32,26,0.95)'); gr.addColorStop(0.55, 'rgba(70,58,46,0.8)'); gr.addColorStop(0.75, 'rgba(120,100,80,0.6)'); gr.addColorStop(1, 'rgba(120,100,80,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    this.craters = decal(cTex, 200); this.scorches = decal(textures.scorch, 400);
    // shockwave rings (additive glow)
    this.rings = [];
    for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff3d6', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); r.visible = false; r.renderOrder = 4; scene.add(r); this.rings.push({ mesh: r, t: 1, dur: 0.6, max: 1 }); }
    // dragon-fire cone glow
    this.fireCone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 16, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.45, 0.1), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    this.fireCone.visible = false; this.fireCone.renderOrder = 5; scene.add(this.fireCone);
    this.fires = []; // burning sites
    this.trauma = 0; this.dust = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._up = new THREE.Vector3(0, 1, 0);
  }
  shake(a) { this.trauma = Math.min(1, this.trauma + a); }
  setDebrisMap(albedo) { if (!this.chunkMat.isMeshStandardMaterial || !albedo) return; const t = albedo.clone(); t.repeat.set(0.5, 0.5); t.offset.set(0, 0); t.needsUpdate = true; this.chunkMat.map = t; this.chunkMat.needsUpdate = true; }
  setLight(viewDir, amb) { this.shared.uLight.value.copy(viewDir); if (amb != null) this.shared.uAmb.value = amb; }
  _decalPose(x, z, yaw) { const g = this.gh, e = 3; const nx = g(x - e, z) - g(x + e, z), nz = g(x, z - e) - g(x, z + e); this._n = this._n || new THREE.Vector3(); this._n.set(nx, 2 * e, nz).normalize(); this._q2 = this._q2 || new THREE.Quaternion(); this._q2.setFromUnitVectors(this._up, this._n); this._q.setFromAxisAngle(this._up, yaw).premultiply(this._q2); return this._q; }
  screenDust(a) { this.dust = Math.min(1, this.dust + a); }

  fracture(b, y0, y1, from, power, maxPieces, maxSize = 8) {
    const f = b.frac; const H = y1 - y0; if (H <= 0.2) return 0;
    const vol = f.w * f.d * H;
    const target = Math.max(4, Math.min(maxPieces, Math.round(Math.cbrt(vol) / 2.2)));
    const size = Math.max(0.8, Math.min(maxSize, Math.cbrt(vol / target)));
    const nx = Math.max(1, Math.round(f.w / size)), nz = Math.max(1, Math.round(f.d / size)), ny = Math.max(1, Math.round(H / size));
    const sx = f.w / nx, sz = f.d / nz, sy = H / ny; const total = nx * ny * nz; const cells = [];
    if (total <= maxPieces) for (let k = 0; k < total; k++) cells.push(k);
    else { const step = total / maxPieces; for (let k = 0; k < maxPieces; k++) cells.push(Math.min(total - 1, Math.floor(k * step + Math.random() * step))); }
    const c = Math.cos(f.ang), s = Math.sin(f.ang); let n = 0; const B = b.base || 0;
    for (const k of cells) {
      const iy = Math.floor(k / (nx * nz)), ix = Math.floor((k % (nx * nz)) / nz), iz = k % nz;
      const u = -f.w / 2 + sx * (ix + 0.5), v = -f.d / 2 + sz * (iz + 0.5);
      const x = f.cx + u * c - v * s, z = f.cz + u * s + v * c, y = B + y0 + sy * (iy + 0.5);
      const jit = 0.82 + Math.random() * 0.12; const dx = x - from.x, dz = z - from.z; const dl = Math.hypot(dx, dz) || 1; const out = power * (0.5 + Math.random() * 0.8);
      // chunks from the top layer get the roof colour, the rest the wall colour (with window-glass flecks)
      const col = iy === ny - 1 && y1 >= b.h0 - 0.1 && b.roofColor ? b.roofColor : Math.random() < 0.18 ? GLASS : b.color;
      this.spawnPiece(x, y, z, sx * jit, sy * jit, sz * jit, -f.ang, col, (dx / dl) * out + (Math.random() - 0.5) * 4, Math.random() * power * 0.6 + 2, (dz / dl) * out + (Math.random() - 0.5) * 4);
      n++;
    }
    const big = Math.max(f.w, f.d);
    this.puff(f.cx, B + y0 + H * 0.3, f.cz, Math.min(70, 12 + n * 2), big * 0.6 + 4, Math.max(6, Math.min(44, Math.cbrt(vol))));
    this.sparks(f.cx, B + y0 + H * 0.5, f.cz, Math.min(40, 8 + n));
    if (this.q.fancyFx) this.linger(f.cx, f.cz, big * 0.8 + 6, Math.max(10, Math.min(50, Math.cbrt(vol) * 1.3)));
    return n;
  }
  spawnPiece(x, y, z, sx, sy, sz, yaw, color, vx, vy, vz) {
    if (this.pieces.length >= MAX_DYNAMIC) this.freeze(this.pieces[0]);
    sx = Math.max(0.4, sx); sy = Math.max(0.4, sy); sz = Math.max(0.4, sz);
    const body = new CANNON.Body({ mass: sx * sy * sz, shape: new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)), position: new CANNON.Vec3(x, y, z), linearDamping: 0.05, angularDamping: 0.2 });
    body.quaternion.setFromEuler(0, yaw, 0); body.velocity.set(vx, vy, vz);
    body.angularVelocity.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
    body.sleepSpeedLimit = 0.6; body.sleepTimeLimit = 0.4; this.world.addBody(body);
    this.pieces.push({ body, size: new THREE.Vector3(sx, sy, sz), color: color.clone().multiplyScalar(0.8 + Math.random() * 0.25), life: 0, trail: Math.random() < 0.25 });
  }
  freeze(p) {
    const i = this.pieces.indexOf(p); if (i >= 0) this.pieces.splice(i, 1);
    this.world.removeBody(p.body); const b = p.body;
    this._p.set(b.position.x, Math.max(b.position.y, this.gh(b.position.x, b.position.z)), b.position.z); this._q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    this._m.compose(this._p, this._q, p.size);
    const k = this.rubbleNext; this.rubbleNext = (this.rubbleNext + 1) % MAX_RUBBLE; this.rubbleTotal++;
    this.rubble.setMatrixAt(k, this._m); this.rubble.setColorAt(k, p.color.clone().multiplyScalar(0.8));
    this.rubble.count = Math.min(MAX_RUBBLE, Math.max(this.rubble.count, k + 1));
    this.rubble.instanceMatrix.needsUpdate = true; this.rubble.instanceColor.needsUpdate = true;
  }
  puff(x, y, z, count, spread, size, color) {
    count = Math.round(count * this.q.particles);
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
      this.smoke.emit(0, x + Math.cos(a) * r, y + Math.random() * spread * 0.4, z + Math.sin(a) * r, Math.cos(a) * (3 + Math.random() * 9), 2 + Math.random() * 6, Math.sin(a) * (3 + Math.random() * 9), size * (0.6 + Math.random() * 0.8), 1.8 + Math.random() * 2.2, { color: color || this.dustCol, grow: size * 0.35, alpha: 0.55, drag: 0.95 });
    }
  }
  linger(x, z, spread, size) { // slow, long-lived settling dust that drifts on the wind
    const n = Math.round(10 * this.q.particles);
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, r = Math.random() * spread; const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; this.smoke.emit(0, px, this.gh(px, pz) + size * 0.3, pz, Math.cos(a) * 1.5, 0.6 + Math.random(), Math.sin(a) * 1.5, size * (0.8 + Math.random() * 0.6), 9 + Math.random() * 6, { color: this.dustCol, grow: size * 0.12, alpha: 0.22, drag: 0.99 }); }
  }
  dustRing(x, z, r, size) { // ground-hugging radial dust wave
    const n = Math.round(90 * this.q.particles); const gy = this.gh(x, z);
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + Math.random() * 0.1; const sp = r * (1.4 + Math.random() * 0.6); this.smoke.emit(0, x + Math.cos(a) * r * 0.25, gy + 1.5 + Math.random() * 2, z + Math.sin(a) * r * 0.25, Math.cos(a) * sp, 1 + Math.random() * 3, Math.sin(a) * sp, size * (0.7 + Math.random() * 0.6), 1.4 + Math.random() * 1.2, { color: this.dustCol, grow: size * 0.6, alpha: 0.6, drag: 0.93 }); }
    if (this.q.fancyFx) this.linger(x, z, r * 0.8, size * 1.4);
  }
  sparks(x, y, z, n) {
    n = Math.round(n * this.q.particles);
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, e = Math.random() * 1.2; const sp = 15 + Math.random() * 30; this.glow.emit(3, x, y, z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 8, Math.sin(a) * Math.cos(e) * sp, 0.9 + Math.random() * 0.8, 0.5 + Math.random() * 0.7, { grav: 30, drag: 0.98, grow: -0.5, alpha: 1 }); }
  }
  ignite(x, z, r, h, dur = 10) { // a burning site: emits fire, smoke and embers for `dur` seconds
    if (this.fires.length > 40) this.fires.shift();
    this.fires.push({ x, z, r: Math.max(3, r), h: Math.max(2, h), t: dur, acc: 0, y: this.gh(x, z) });
  }
  scorch(x, z, r) {
    const d = this.scorches; const i = d.next; d.next = (d.next + 1) % d.n;
    this._m.compose(this._p.set(x, this.gh(x, z) + 0.7 + (i % 20) * 0.004, z), this._decalPose(x, z, Math.random() * 6.28), this._s.set(r * 2, 1, r * 2));
    d.m.setMatrixAt(i, this._m); d.m.count = Math.min(d.n, Math.max(d.m.count, i + 1)); d.m.instanceMatrix.needsUpdate = true;
  }
  crater(x, z, r) {
    const d = this.craters; const i = d.next; d.next = (d.next + 1) % d.n;
    this._m.compose(this._p.set(x, this.gh(x, z) + 0.75 + (i % 10) * 0.01, z), this._decalPose(x, z, Math.random() * 6.28), this._s.set(r * 2, 1, r * 2));
    d.m.setMatrixAt(i, this._m); d.m.count = Math.min(d.n, Math.max(d.m.count, i + 1)); d.m.instanceMatrix.needsUpdate = true;
  }
  ring(x, z, max, dur = 0.6, color = '#fff3d6', y = 1.2) {
    const r = this.rings.find((q) => q.t >= 1) || this.rings[0];
    r.t = 0; r.dur = dur; r.max = max; r.mesh.position.set(x, this.gh(x, z) + y, z); r.mesh.material.color.set(color); r.mesh.visible = true;
  }
  // dragon fire: stream of hot particles from the mouth along dir; returns nothing (damage handled by game)
  breath(origin, dir, len, dt, on) {
    if (!on) { this.fireCone.visible = false; return; }
    const n = Math.max(1, Math.round(220 * dt * this.q.particles * 2));
    for (let k = 0; k < n; k++) {
      const sp = len * (1.4 + Math.random() * 0.5); const spread = 0.16;
      const vx = (dir.x + (Math.random() - 0.5) * spread) * sp, vy = (dir.y + (Math.random() - 0.5) * spread) * sp, vz = (dir.z + (Math.random() - 0.5) * spread) * sp;
      this.glow.emit(5, origin.x, origin.y, origin.z, vx, vy, vz, len * 0.05 + Math.random() * len * 0.04, 0.55 + Math.random() * 0.25, { grow: len * 0.22, drag: 0.94, alpha: 0.32 });
    }
    if (Math.random() < this.q.particles * 0.8) this.smoke.emit(1, origin.x + dir.x * len * 0.8, origin.y + dir.y * len * 0.8 + 4, origin.z + dir.z * len * 0.8, dir.x * 6, 8, dir.z * 6, len * 0.12, 2.5, { color: this.smokeCol, grow: len * 0.12, alpha: 0.4, drag: 0.97 });
    const c = this.fireCone; c.visible = true; c.position.copy(origin); c.scale.set(len * 0.16, len * 0.16, len * 0.9);
    this._p.copy(origin).add(dir); c.lookAt(this._p); c.material.opacity = 0.18 + Math.random() * 0.1;
  }
  update(dt, camera, viewH) {
    this.shared.uTime.value = (this.shared.uTime.value + dt) % 1000;
    this.world.step(1 / 60, dt, 3);
    const m = this._m;
    for (let i = this.pieces.length - 1; i >= 0; i--) { const p = this.pieces[i]; p.life += dt; const b = p.body; if (b.sleepState === CANNON.Body.SLEEPING || p.life > 5 || b.position.y < this.gh(b.position.x, b.position.z) - 5) this.freeze(p); }
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i], b = p.body;
      m.compose(this._p.set(b.position.x, b.position.y, b.position.z), this._q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), p.size);
      this.dyn.setMatrixAt(i, m); this.dyn.setColorAt(i, p.color);
      if (p.trail && p.life < 2 && Math.random() < 0.5 * this.q.particles) this.smoke.emit(0, b.position.x, b.position.y, b.position.z, 0, 1, 0, Math.max(p.size.x, p.size.y) * 1.4, 1.2, { color: this.dustCol, grow: 3, alpha: 0.35 });
    }
    this.dyn.count = this.pieces.length; this.dyn.instanceMatrix.needsUpdate = true; if (this.dyn.instanceColor) this.dyn.instanceColor.needsUpdate = true;
    // burning sites
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; f.t -= dt; if (f.t <= 0) { this.fires.splice(i, 1); continue; }
      f.acc += dt * this.q.particles * (8 + f.r * 0.6) * Math.min(1, f.t / 3);
      while (f.acc > 1) {
        f.acc--;
        const a = Math.random() * 6.28, r = Math.random() * f.r;
        const x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r;
        this.glow.emit(2, x, f.y + 0.8 + Math.random() * f.h * 0.3, z, (Math.random() - 0.5) * 2, 6 + Math.random() * 8, (Math.random() - 0.5) * 2, 3 + Math.random() * f.r * 0.35, 0.7 + Math.random() * 0.6, { grow: 2.5, drag: 0.97, alpha: 0.55, grav: -4 });
        if (Math.random() < 0.5) this.smoke.emit(1, x, f.y + 3 + f.h * 0.4, z, 1.5 + (Math.random() - 0.5) * 2, 7 + Math.random() * 5, (Math.random() - 0.5) * 2, 5 + f.r * 0.5, 3.5 + Math.random() * 2.5, { color: Math.random() < 0.6 ? this.smokeCol : this.lightSmoke, grow: 4 + f.r * 0.2, alpha: 0.45, drag: 0.985 });
        if (Math.random() < 0.15) this.glow.emit(4, x, f.y + 2, z, (Math.random() - 0.5) * 8, 10 + Math.random() * 12, (Math.random() - 0.5) * 8, 0.6, 1.6 + Math.random(), { grav: -1, drag: 0.98, grow: 0, alpha: 1 });
      }
    }
    const scale = window.innerHeight * 0.9;
    this.smoke.update(dt, scale); this.glow.update(dt, scale);
    for (const r of this.rings) { if (r.t >= 1) { r.mesh.visible = false; continue; } r.t = Math.min(1, r.t + dt / r.dur); const s = 1 + (1 - Math.pow(1 - r.t, 2)) * r.max; r.mesh.scale.set(s, 1, s); r.mesh.material.opacity = (1 - r.t) * 0.9; }
    this.trauma = Math.max(0, this.trauma - dt * 1.4); this.dust = Math.max(0, this.dust - dt * 0.35);
    return this.trauma * this.trauma;
  }
  get activeBodies() { return this.pieces.length; }
  get activeFires() { return this.fires.length; }
  dispose() { for (const o of [this.dyn, this.rubble, this.smoke.points, this.glow.points, this.craters.m, this.scorches.m, this.fireCone, ...this.rings.map((r) => r.mesh)]) this.scene.remove(o); }
}
const GLASS = new THREE.Color('#5d7790');
