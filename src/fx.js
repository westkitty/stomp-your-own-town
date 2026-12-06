// Destruction effects: pre-fractured chunks with cannon-es physics, static rubble baking, dust, craters, shockwaves.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';

const MAX_DYNAMIC = 420;     // live physics bodies
const MAX_RUBBLE = 14000;    // settled pieces (static instanced, 1 draw call)
const MAX_DUST = 2200;

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -26, 0) });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    this.world.solver.iterations = 5;
    this.world.defaultContactMaterial.friction = 0.6;
    this.world.defaultContactMaterial.restitution = 0.08;
    const ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
    ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); this.world.addBody(ground);

    const box = new THREE.BoxGeometry(1, 1, 1);
    this.dyn = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), MAX_DYNAMIC);
    this.dyn.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.dyn.count = 0; this.dyn.frustumCulled = false;
    this.dyn.setColorAt(0, new THREE.Color(1, 1, 1));
    this.rubble = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), MAX_RUBBLE);
    this.rubble.count = 0; this.rubble.frustumCulled = false; this.rubble.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(this.dyn, this.rubble);
    this.pieces = []; // {body, size:Vector3, color, life}
    this.rubbleNext = 0; this.rubbleTotal = 0;

    // dust (custom points shader: per-particle size + alpha)
    const g = new THREE.BufferGeometry();
    this.dPos = new Float32Array(MAX_DUST * 3); this.dVel = new Float32Array(MAX_DUST * 3); this.dLife = new Float32Array(MAX_DUST); this.dMax = new Float32Array(MAX_DUST);
    this.dSize = new Float32Array(MAX_DUST); this.dAlpha = new Float32Array(MAX_DUST);
    for (let i = 0; i < MAX_DUST; i++) this.dPos[i * 3 + 1] = -999;
    g.setAttribute('position', new THREE.BufferAttribute(this.dPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.dSize, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.dAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color('#cbbfa8') }, uScale: { value: 600 } },
      vertexShader: 'attribute float aSize; attribute float aAlpha; varying float vA; uniform float uScale; void main(){ vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*uScale/max(1.0,-mv.z); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float d=dot(c,c); if(d>0.25) discard; gl_FragColor=vec4(uColor, vA*(1.0-d*4.0)); }',
      transparent: true, depthWrite: false,
    });
    this.dust = new THREE.Points(g, m); this.dust.frustumCulled = false; scene.add(this.dust);
    this.dNext = 0;

    // craters
    const cTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const gr = x.createRadialGradient(64, 64, 8, 64, 64, 64); gr.addColorStop(0, 'rgba(40,32,26,0.95)'); gr.addColorStop(0.55, 'rgba(70,58,46,0.8)'); gr.addColorStop(0.75, 'rgba(120,100,80,0.6)'); gr.addColorStop(1, 'rgba(120,100,80,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
    this.craters = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: cTex, transparent: true, depthWrite: false }), 160);
    this.craters.count = 0; this.craters.frustumCulled = false; this.craters.renderOrder = 1; scene.add(this.craters); this.cNext = 0;
    // shockwave rings
    this.rings = [];
    for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff3d6', transparent: true, opacity: 0, depthWrite: false })); r.visible = false; scene.add(r); this.rings.push({ mesh: r, t: 1, dur: 0.6, max: 1 }); }
    this.trauma = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
  }

  shake(a) { this.trauma = Math.min(1, this.trauma + a); }

  // Spawn chunks filling a slab [y0,y1] of a building's pre-computed oriented box.
  fracture(b, y0, y1, from, power, maxPieces, maxSize = 8) {
    const f = b.frac; const H = y1 - y0; if (H <= 0.2) return 0;
    const vol = f.w * f.d * H;
    const target = Math.max(4, Math.min(maxPieces, Math.round(Math.cbrt(vol) / 2.2)));
    const size = Math.max(0.8, Math.min(maxSize, Math.cbrt(vol / target)));
    const nx = Math.max(1, Math.round(f.w / size)), nz = Math.max(1, Math.round(f.d / size)), ny = Math.max(1, Math.round(H / size));
    const sx = f.w / nx, sz = f.d / nz, sy = H / ny;
    const total = nx * ny * nz;
    // pre-fractured grid; if it has more cells than the budget, sample cells spread through the volume
    const cells = [];
    if (total <= maxPieces) for (let k = 0; k < total; k++) cells.push(k);
    else { const step = total / maxPieces; for (let k = 0; k < maxPieces; k++) cells.push(Math.min(total - 1, Math.floor(k * step + Math.random() * step))); }
    const c = Math.cos(f.ang), s = Math.sin(f.ang);
    let n = 0;
    for (const k of cells) {
      const iy = Math.floor(k / (nx * nz)), ix = Math.floor((k % (nx * nz)) / nz), iz = k % nz;
      const u = -f.w / 2 + sx * (ix + 0.5), v = -f.d / 2 + sz * (iz + 0.5);
      const x = f.cx + u * c - v * s, z = f.cz + u * s + v * c, y = y0 + sy * (iy + 0.5);
      const jit = 0.82 + Math.random() * 0.12;
      const dx = x - from.x, dz = z - from.z; const dl = Math.hypot(dx, dz) || 1;
      const out = power * (0.5 + Math.random() * 0.8);
      this.spawnPiece(x, y, z, sx * jit, sy * jit, sz * jit, -f.ang, b.color, (dx / dl) * out + (Math.random() - 0.5) * 4, Math.random() * power * 0.6 + 2, (dz / dl) * out + (Math.random() - 0.5) * 4);
      n++;
    }
    this.puff(f.cx, y0 + H * 0.3, f.cz, Math.min(60, 10 + n * 2), Math.max(f.w, f.d) * 0.6 + 4, Math.max(6, Math.min(40, Math.cbrt(vol))));
    return n;
  }

  spawnPiece(x, y, z, sx, sy, sz, yaw, color, vx, vy, vz) {
    if (this.pieces.length >= MAX_DYNAMIC) this.freeze(this.pieces[0]);
    sx = Math.max(0.4, sx); sy = Math.max(0.4, sy); sz = Math.max(0.4, sz);
    const body = new CANNON.Body({ mass: sx * sy * sz, shape: new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)), position: new CANNON.Vec3(x, y, z), linearDamping: 0.05, angularDamping: 0.2 });
    body.quaternion.setFromEuler(0, yaw, 0);
    body.velocity.set(vx, vy, vz);
    body.angularVelocity.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
    body.sleepSpeedLimit = 0.6; body.sleepTimeLimit = 0.4;
    this.world.addBody(body);
    this.pieces.push({ body, size: new THREE.Vector3(sx, sy, sz), color: color.clone().multiplyScalar(0.8 + Math.random() * 0.25), life: 0 });
  }

  // Bake a settled chunk into the static rubble instanced mesh and drop its physics body.
  freeze(p) {
    const i = this.pieces.indexOf(p); if (i >= 0) this.pieces.splice(i, 1);
    this.world.removeBody(p.body);
    const b = p.body;
    this._p.set(b.position.x, Math.max(b.position.y, 0), b.position.z); this._q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    this._m.compose(this._p, this._q, p.size);
    const k = this.rubbleNext; this.rubbleNext = (this.rubbleNext + 1) % MAX_RUBBLE; this.rubbleTotal++;
    this.rubble.setMatrixAt(k, this._m); this.rubble.setColorAt(k, p.color);
    this.rubble.count = Math.min(MAX_RUBBLE, Math.max(this.rubble.count, k + 1));
    this.rubble.instanceMatrix.needsUpdate = true; this.rubble.instanceColor.needsUpdate = true;
  }

  puff(x, y, z, count, spread, size) {
    for (let k = 0; k < count; k++) {
      const i = this.dNext; this.dNext = (this.dNext + 1) % MAX_DUST;
      const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
      this.dPos[i * 3] = x + Math.cos(a) * r; this.dPos[i * 3 + 1] = y + Math.random() * spread * 0.4; this.dPos[i * 3 + 2] = z + Math.sin(a) * r;
      this.dVel[i * 3] = Math.cos(a) * (3 + Math.random() * 8); this.dVel[i * 3 + 1] = 2 + Math.random() * 6; this.dVel[i * 3 + 2] = Math.sin(a) * (3 + Math.random() * 8);
      this.dMax[i] = this.dLife[i] = 1.6 + Math.random() * 1.8; this.dSize[i] = size * (0.6 + Math.random() * 0.8);
    }
  }

  crater(x, z, r) {
    const i = this.cNext; this.cNext = (this.cNext + 1) % 160;
    this._m.compose(this._p.set(x, 0.75 + (i % 10) * 0.01, z), this._q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.28), this._s.set(r * 2, 1, r * 2));
    this.craters.setMatrixAt(i, this._m); this.craters.count = Math.min(160, Math.max(this.craters.count, i + 1)); this.craters.instanceMatrix.needsUpdate = true;
  }

  ring(x, z, max, dur = 0.6, color = '#fff3d6') {
    const r = this.rings.find((q) => q.t >= 1) || this.rings[0];
    r.t = 0; r.dur = dur; r.max = max; r.mesh.position.set(x, 1.2, z); r.mesh.material.color.set(color); r.mesh.visible = true;
  }

  update(dt, camera) {
    // physics: fixed steps
    this.world.step(1 / 60, dt, 3);
    const m = this._m;
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i]; p.life += dt;
      const b = p.body;
      if (b.sleepState === CANNON.Body.SLEEPING || p.life > 5 || b.position.y < -5) this.freeze(p);
    }
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i], b = p.body;
      m.compose(this._p.set(b.position.x, b.position.y, b.position.z), this._q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), p.size);
      this.dyn.setMatrixAt(i, m); this.dyn.setColorAt(i, p.color);
    }
    this.dyn.count = this.pieces.length; this.dyn.instanceMatrix.needsUpdate = true; if (this.dyn.instanceColor) this.dyn.instanceColor.needsUpdate = true;
    // dust
    for (let i = 0; i < MAX_DUST; i++) {
      if (this.dLife[i] <= 0) { this.dAlpha[i] = 0; continue; }
      this.dLife[i] -= dt; const k = this.dLife[i] / this.dMax[i];
      this.dPos[i * 3] += this.dVel[i * 3] * dt; this.dPos[i * 3 + 1] += this.dVel[i * 3 + 1] * dt; this.dPos[i * 3 + 2] += this.dVel[i * 3 + 2] * dt;
      this.dVel[i * 3] *= 0.96; this.dVel[i * 3 + 1] *= 0.97; this.dVel[i * 3 + 2] *= 0.96;
      this.dSize[i] += dt * 4; this.dAlpha[i] = Math.max(0, k) * 0.55;
    }
    const ga = this.dust.geometry.attributes; ga.position.needsUpdate = true; ga.aSize.needsUpdate = true; ga.aAlpha.needsUpdate = true;
    this.dust.material.uniforms.uScale.value = window.innerHeight * 0.9;
    for (const r of this.rings) {
      if (r.t >= 1) { r.mesh.visible = false; continue; }
      r.t = Math.min(1, r.t + dt / r.dur); const s = 1 + r.t * r.max; r.mesh.scale.set(s, 1, s); r.mesh.material.opacity = (1 - r.t) * 0.8;
    }
    // camera shake
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
    const sh = this.trauma * this.trauma;
    return sh;
  }
  get activeBodies() { return this.pieces.length; }
}
