# Generates src/fx3.js from src/fx2.js: terrain-aware physics/decals/particles, noise-shaded lit smoke & fire,
# lingering wind-drifted dust, textured debris.
import sys
s = open('src/fx2.js').read()
def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count: sys.exit(f'patch failed ({n} matches, want {count}): {old[:90]!r}')
    s = s.replace(old, new)

rep("// v2 destruction + effects:", "// v3 destruction + effects (generated from fx2.js by scripts/make_fx3.py): terrain-aware,")
rep("  constructor(scene, max, additive, tex) {\n    this.max = max; this.next = 0;",
    "  constructor(scene, max, additive, tex, gh, shared) {\n    this.max = max; this.next = 0; this.gh = gh || (() => 0); this.wind = shared.wind;\n    this.seed = new Float32Array(max); this.typeF = new Float32Array(max); for (let i = 0; i < max; i++) this.seed[i] = Math.random();")
rep("    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));",
    "    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));\n    g.setAttribute('aSeed', new THREE.BufferAttribute(this.seed, 1));\n    g.setAttribute('aType', new THREE.BufferAttribute(this.typeF, 1).setUsage(THREE.DynamicDrawUsage));")
rep("""      uniforms: { uScale: { value: 600 }, uTex: { value: tex } },
      vertexShader: 'attribute vec3 aColor; attribute float aSize; attribute float aAlpha; varying vec3 vC; varying float vA; uniform float uScale; void main(){ vC=aColor; vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(512.0, aSize*uScale/max(1.0,-mv.z)); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform sampler2D uTex; varying vec3 vC; varying float vA; void main(){ float t=texture2D(uTex, gl_PointCoord).a; if(t*vA<0.004) discard; gl_FragColor=vec4(vC, t*vA); }',""",
"""      uniforms: { uScale: { value: 600 }, uTex: { value: tex }, uTime: shared.uTime, uLight: shared.uLight, uFancy: shared.uFancy, uAmb: shared.uAmb },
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
  if (t * vA < 0.004) discard; gl_FragColor = vec4(col, t * vA); }`,""")
rep("    this.size[i] = size; this.life[i] = this.maxLife[i] = life; this.type[i] = type;",
    "    this.size[i] = size; this.life[i] = this.maxLife[i] = life; this.type[i] = type; this.typeF[i] = type;")
rep("      if (P[i * 3 + 1] < 0.3) { P[i * 3 + 1] = 0.3; V[i * 3 + 1] *= -0.3; }",
    "      const t0 = this.type[i]; if (t0 <= 1) { P[i * 3] += this.wind.x * dt; P[i * 3 + 2] += this.wind.z * dt; }\n      const fl = this.gh(P[i * 3], P[i * 3 + 2]) + 0.3; if (P[i * 3 + 1] < fl) { P[i * 3 + 1] = fl; V[i * 3 + 1] *= -0.3; }")
rep("const a = this.points.geometry.attributes; a.position.needsUpdate = a.aColor.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = true;",
    "const a = this.points.geometry.attributes; a.position.needsUpdate = a.aColor.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = a.aType.needsUpdate = true;")

# FX constructor: terrain + heightfield + shared uniforms
rep("  constructor(scene, textures, q) {\n    this.scene = scene; this.q = q;",
    "  constructor(scene, textures, q, terrain) {\n    this.scene = scene; this.q = q; this.terrain = terrain; const gh = this.gh = terrain ? terrain.at : () => 0;\n    this.shared = { uTime: { value: 0 }, uLight: { value: new THREE.Vector3(0, 1, 0) }, uFancy: { value: q.fancyFx ? 1 : 0 }, uAmb: { value: 0.55 }, wind: { x: 2.2, z: 1.1 } };")
rep("    const ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() }); ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); this.world.addBody(ground);",
    """    let ground;
    if (terrain && !terrain.flat) { // cannon heightfield: data[i][j], i -> +x, j -> -z (after rotating -90deg about X)
      const n = terrain.n, data = []; for (let i = 0; i < n; i++) { const col = []; for (let j = 0; j < n; j++) col.push(terrain.h[(n - 1 - j) * n + i]); data.push(col); }
      ground = new CANNON.Body({ mass: 0, shape: new CANNON.Heightfield(data, { elementSize: terrain.step }) });
      ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); ground.position.set(-terrain.E, 0, terrain.E);
      const floor = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() }); floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0); floor.position.y = terrain.min - 0.5; this.world.addBody(floor);
    } else { ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() }); ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); }
    this.world.addBody(ground);""")
rep("    const chunkMat = q.standard ? new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }) : new THREE.MeshLambertMaterial();",
    "    const chunkMat = this.chunkMat = q.standard ? new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }) : new THREE.MeshLambertMaterial();")
rep("    this.smoke = new Particles(scene, Math.round(2600 * pScale), false, textures.softDot);\n    this.glow = new Particles(scene, Math.round(3000 * pScale), true, textures.softDot);",
    "    this.smoke = new Particles(scene, Math.round(2600 * pScale), false, textures.softDot, gh, this.shared);\n    this.glow = new Particles(scene, Math.round(3000 * pScale), true, textures.softDot, gh, this.shared);")
rep("  shake(a) { this.trauma = Math.min(1, this.trauma + a); }",
    """  shake(a) { this.trauma = Math.min(1, this.trauma + a); }
  setDebrisMap(albedo) { if (!this.chunkMat.isMeshStandardMaterial || !albedo) return; const t = albedo.clone(); t.repeat.set(0.5, 0.5); t.offset.set(0, 0); t.needsUpdate = true; this.chunkMat.map = t; this.chunkMat.needsUpdate = true; }
  setLight(viewDir, amb) { this.shared.uLight.value.copy(viewDir); if (amb != null) this.shared.uAmb.value = amb; }
  _decalPose(x, z, yaw) { const g = this.gh, e = 3; const nx = g(x - e, z) - g(x + e, z), nz = g(x, z - e) - g(x, z + e); this._n = this._n || new THREE.Vector3(); this._n.set(nx, 2 * e, nz).normalize(); this._q2 = this._q2 || new THREE.Quaternion(); this._q2.setFromUnitVectors(this._up, this._n); this._q.setFromAxisAngle(this._up, yaw).premultiply(this._q2); return this._q; }""")
# fracture: offset by the building's base elevation
rep("    const c = Math.cos(f.ang), s = Math.sin(f.ang); let n = 0;", "    const c = Math.cos(f.ang), s = Math.sin(f.ang); let n = 0; const B = b.base || 0;")
rep("const x = f.cx + u * c - v * s, z = f.cz + u * s + v * c, y = y0 + sy * (iy + 0.5);", "const x = f.cx + u * c - v * s, z = f.cz + u * s + v * c, y = B + y0 + sy * (iy + 0.5);")
rep("    this.puff(f.cx, y0 + H * 0.3, f.cz, Math.min(70, 12 + n * 2), big * 0.6 + 4, Math.max(6, Math.min(44, Math.cbrt(vol))));\n    this.sparks(f.cx, y0 + H * 0.5, f.cz, Math.min(40, 8 + n));",
    """    this.puff(f.cx, B + y0 + H * 0.3, f.cz, Math.min(70, 12 + n * 2), big * 0.6 + 4, Math.max(6, Math.min(44, Math.cbrt(vol))));
    this.sparks(f.cx, B + y0 + H * 0.5, f.cz, Math.min(40, 8 + n));
    if (this.q.fancyFx) this.linger(f.cx, f.cz, big * 0.8 + 6, Math.max(10, Math.min(50, Math.cbrt(vol) * 1.3)));""")
rep("this._p.set(b.position.x, Math.max(b.position.y, 0), b.position.z);", "this._p.set(b.position.x, Math.max(b.position.y, this.gh(b.position.x, b.position.z)), b.position.z);")
rep("  dustRing(x, z, r, size) { // ground-hugging radial dust wave\n    const n = Math.round(90 * this.q.particles);",
    """  linger(x, z, spread, size) { // slow, long-lived settling dust that drifts on the wind
    const n = Math.round(10 * this.q.particles);
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, r = Math.random() * spread; const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; this.smoke.emit(0, px, this.gh(px, pz) + size * 0.3, pz, Math.cos(a) * 1.5, 0.6 + Math.random(), Math.sin(a) * 1.5, size * (0.8 + Math.random() * 0.6), 9 + Math.random() * 6, { color: this.dustCol, grow: size * 0.12, alpha: 0.22, drag: 0.99 }); }
  }
  dustRing(x, z, r, size) { // ground-hugging radial dust wave
    const n = Math.round(90 * this.q.particles); const gy = this.gh(x, z);""")
rep("this.smoke.emit(0, x + Math.cos(a) * r * 0.25, 1.5 + Math.random() * 2, z + Math.sin(a) * r * 0.25,", "this.smoke.emit(0, x + Math.cos(a) * r * 0.25, gy + 1.5 + Math.random() * 2, z + Math.sin(a) * r * 0.25,")
rep("{ color: this.dustCol, grow: size * 0.6, alpha: 0.6, drag: 0.93 }); }\n  }",
    "{ color: this.dustCol, grow: size * 0.6, alpha: 0.6, drag: 0.93 }); }\n    if (this.q.fancyFx) this.linger(x, z, r * 0.8, size * 1.4);\n  }")
rep("this.fires.push({ x, z, r: Math.max(3, r), h: Math.max(2, h), t: dur, acc: 0 });", "this.fires.push({ x, z, r: Math.max(3, r), h: Math.max(2, h), t: dur, acc: 0, y: this.gh(x, z) });")
rep("this._m.compose(this._p.set(x, 0.7 + (i % 20) * 0.004, z), this._q.setFromAxisAngle(this._up, Math.random() * 6.28), this._s.set(r * 2, 1, r * 2));",
    "this._m.compose(this._p.set(x, this.gh(x, z) + 0.7 + (i % 20) * 0.004, z), this._decalPose(x, z, Math.random() * 6.28), this._s.set(r * 2, 1, r * 2));")
rep("this._m.compose(this._p.set(x, 0.75 + (i % 10) * 0.01, z), this._q.setFromAxisAngle(this._up, Math.random() * 6.28), this._s.set(r * 2, 1, r * 2));",
    "this._m.compose(this._p.set(x, this.gh(x, z) + 0.75 + (i % 10) * 0.01, z), this._decalPose(x, z, Math.random() * 6.28), this._s.set(r * 2, 1, r * 2));")
rep("r.mesh.position.set(x, y, z);", "r.mesh.position.set(x, this.gh(x, z) + y, z);")
rep("this.glow.emit(2, x, 0.8 + Math.random() * f.h * 0.3, z,", "this.glow.emit(2, x, f.y + 0.8 + Math.random() * f.h * 0.3, z,")
rep("if (Math.random() < 0.5) this.smoke.emit(1, x, 3 + f.h * 0.4, z,", "if (Math.random() < 0.5) this.smoke.emit(1, x, f.y + 3 + f.h * 0.4, z,")
rep("if (Math.random() < 0.15) this.glow.emit(4, x, 2, z,", "if (Math.random() < 0.15) this.glow.emit(4, x, f.y + 2, z,")
rep("  update(dt, camera, viewH) {\n    this.world.step(1 / 60, dt, 3);", "  update(dt, camera, viewH) {\n    this.shared.uTime.value = (this.shared.uTime.value + dt) % 1000;\n    this.world.step(1 / 60, dt, 3);")
rep("b.sleepState === CANNON.Body.SLEEPING || p.life > 5 || b.position.y < -5)", "b.sleepState === CANNON.Body.SLEEPING || p.life > 5 || b.position.y < this.gh(b.position.x, b.position.z) - 5)")
open('src/fx3.js', 'w').write(s); print('fx3 ok', len(s))
