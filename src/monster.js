// GRUMBLOR, the Municipal Menace (v2): an original procedural kaiju. Faceted, vertex-coloured, glowing dorsal
// crystals, emissive eyes and mouth, fold-out wings. Model is ~30 units tall at scale 1.
import * as THREE from 'three';

function gradient(geo, top, bottom, axis = 1) {
  geo = geo.index ? geo.toNonIndexed() : geo; geo.computeBoundingBox();
  const a = new THREE.Color(top), b = new THREE.Color(bottom), c = new THREE.Color();
  const p = geo.attributes.position, min = geo.boundingBox.min.getComponent(axis), max = geo.boundingBox.max.getComponent(axis);
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const t = (p.getComponent(i, axis) - min) / (max - min || 1); c.copy(b).lerp(a, t); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals(); return geo;
}

let scaleTex = null;
function scaleBump() {
  if (scaleTex || typeof document === 'undefined') return scaleTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 128, 128);
  for (let row = -1; row < 9; row++) for (let col = -1; col < 9; col++) {
    const cx = col * 16 + (row % 2 ? 8 : 0), cy = row * 14;
    const g = x.createRadialGradient(cx, cy - 4, 1, cx, cy, 11); g.addColorStop(0, '#fff'); g.addColorStop(0.8, '#777'); g.addColorStop(1, '#000');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 10, 0, Math.PI); x.fill();
  }
  scaleTex = new THREE.CanvasTexture(c); scaleTex.wrapS = scaleTex.wrapT = THREE.RepeatWrapping; scaleTex.repeat.set(6, 6);
  return scaleTex;
}

// GRUMBLOR the Municipal Dragon: original procedural western dragon. ~30 units tall (head height) at scale 1.
export function buildMonster(standard = true) {
  const bump = standard ? scaleBump() : null;
  const M = (opts) => standard ? new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.62, metalness: 0.12, ...opts }) : new THREE.MeshLambertMaterial({ flatShading: true, ...opts });
  const SKIN = M({ vertexColors: true, ...(bump ? { bumpMap: bump, bumpScale: 1.6 } : {}) });
  const DARK = M({ color: '#24122f' });
  const BELLY = M({ color: '#e7b25a', roughness: 0.5 });
  const CLAW = M({ color: '#f3ead2', roughness: 0.3 });
  const PLATE = M({ color: '#ffb03a', emissive: new THREE.Color('#ff6a00'), emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.3 });
  const EYE = M({ color: '#fff27a', emissive: new THREE.Color('#ffc21f'), emissiveIntensity: 3.0 });
  const MOUTH = M({ color: '#5a1408', emissive: new THREE.Color('#ff5a10'), emissiveIntensity: 0.5 });
  const WING = standard
    ? new THREE.MeshStandardMaterial({ color: '#a8322a', emissive: new THREE.Color('#5a0f08'), emissiveIntensity: 0.35, roughness: 0.55, side: THREE.DoubleSide, transparent: true, opacity: 0.9, flatShading: true })
    : new THREE.MeshLambertMaterial({ color: '#a8322a', side: THREE.DoubleSide, flatShading: true });
  const mats = { SKIN, DARK, BELLY, CLAW, PLATE, EYE, MOUTH, WING };
  const top = '#3b1d55', bot = '#c0612f';
  const mesh = (g, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const skin = (g, t = top, b = bot, axis = 1) => gradient(g, t, b, axis);

  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 12; root.add(hips);
  const torso = mesh(skin(new THREE.SphereGeometry(7, 14, 10)), SKIN, hips, 0, 0.5, 0); torso.scale.set(1, 0.9, 1.85);
  const chest = mesh(skin(new THREE.SphereGeometry(6.2, 12, 9)), SKIN, hips, 0, 1.6, 7.5); chest.scale.set(1, 1, 1.1);
  for (let i = 0; i < 8; i++) { const pl = mesh(new THREE.BoxGeometry(6 - Math.abs(i - 4) * 0.5, 0.9, 2.2), BELLY, hips, 0, -5.4 + Math.abs(i - 4) * 0.25, -8 + i * 2.4); pl.rotation.x = (i - 4) * 0.05; }

  // legs: [backL, backR, frontL, frontR]
  const legs = [];
  for (const [sx, z, front] of [[-1, -7, 0], [1, -7, 0], [-1, 8, 1], [1, 8, 1]]) {
    const leg = new THREE.Group(); leg.position.set(sx * (front ? 4.6 : 5.6), -1, z); hips.add(leg);
    const r = front ? 2.6 : 3.4;
    mesh(skin(new THREE.SphereGeometry(r, 9, 7)), SKIN, leg, 0, -1.6, 0).scale.set(1, 1.5, 1.2);
    const shin = mesh(skin(new THREE.CylinderGeometry(front ? 1.3 : 1.7, front ? 1.7 : 2.2, 6, 8)), SKIN, leg, 0, -6.4, front ? 0.6 : -1); shin.rotation.x = front ? 0.12 : -0.18;
    mesh(new THREE.ConeGeometry(0.7, 2.4, 4), PLATE, leg, sx * 1.6, -2.4, -2.2).rotation.set(-1.2, 0, sx * 0.5);
    mesh(skin(new THREE.BoxGeometry(front ? 3.6 : 4.4, 1.8, front ? 4.4 : 5.4, 2, 1, 2), '#2a1438', '#5a2f4a'), SKIN, leg, 0, -10.1, front ? 1.6 : 1.0);
    for (let k = -1; k <= 1; k++) { const toe = mesh(new THREE.ConeGeometry(0.55, 2.0, 4), CLAW, leg, k * (front ? 1.1 : 1.4), -10.6, front ? 4.4 : 4.4); toe.rotation.x = Math.PI / 2; }
    leg.userData.front = front; legs.push(leg);
  }
  const arms = [legs[2], legs[3]];

  // neck: segmented chain curving up and forward
  const neckSegs = []; let par = hips; let o = new THREE.Vector3(0, 3, 11.5);
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Group(); seg.position.copy(o); seg.rotation.x = i === 0 ? -0.75 : 0.12; par.add(seg);
    const r = 3.6 - i * 0.32;
    mesh(skin(new THREE.SphereGeometry(r, 9, 7)), SKIN, seg, 0, 0, 1.6).scale.set(1, 1, 1.5);
    mesh(new THREE.ConeGeometry(0.55, 2.4 - i * 0.2, 4), PLATE, seg, 0, r * 0.95, 1.2).rotation.x = -0.6;
    mesh(new THREE.BoxGeometry(r * 1.2, 0.6, 2.4), BELLY, seg, 0, -r * 0.85, 1.6);
    neckSegs.push(seg); par = seg; o = new THREE.Vector3(0, 0, 3.4);
  }
  const neck = neckSegs[0];
  const head = new THREE.Group(); head.position.set(0, 0, 3.6); head.rotation.x = 0.6; neckSegs[4].add(head);
  const skull = mesh(skin(new THREE.SphereGeometry(3.6, 10, 8)), SKIN, head, 0, 0.8, 0.6); skull.scale.set(1.05, 0.85, 1.25);
  const snout = mesh(skin(new THREE.BoxGeometry(3.6, 2.2, 6.4, 2, 1, 3)), SKIN, head, 0, 0.1, 5.4); snout.rotation.x = 0.05;
  for (const sx of [-1, 1]) {
    mesh(new THREE.BoxGeometry(1.8, 0.7, 3.4), DARK, head, sx * 1.6, 2.6, 2.6).rotation.set(0.3, sx * -0.3, sx * 0.25);
    const eye = mesh(new THREE.OctahedronGeometry(0.75, 0), EYE, head, sx * 1.85, 1.7, 3.2); eye.scale.set(1.4, 0.65, 0.6);
    // big swept-back horns (two-piece)
    const h1 = mesh(new THREE.ConeGeometry(0.9, 5.2, 6), CLAW, head, sx * 2.0, 3.0, -1.6); h1.rotation.set(-1.9, 0, -sx * 0.35);
    const h2 = mesh(new THREE.ConeGeometry(0.5, 3.2, 5), CLAW, head, sx * 2.6, 1.6, -3.4); h2.rotation.set(-2.2, 0, -sx * 0.6);
    for (let k = 0; k < 3; k++) { const fr = mesh(new THREE.ConeGeometry(0.35, 2.0, 4), PLATE, head, sx * 3.0, 0.2 - k * 0.7, -0.4 - k * 0.9); fr.rotation.set(-1.4, 0, -sx * 1.2); }
    for (let k = 0; k < 3; k++) { const t = mesh(new THREE.ConeGeometry(0.32, 1.1, 4), CLAW, head, sx * 1.45, -1.05, 4.2 + k * 1.3); t.rotation.x = Math.PI; }
    mesh(new THREE.SphereGeometry(0.35, 5, 4), MOUTH, head, sx * 0.9, 1.0, 8.5);
  }
  const mouthGlow = mesh(new THREE.BoxGeometry(2.8, 0.4, 5.6), MOUTH, head, 0, -0.95, 5.0);
  const jaw = new THREE.Group(); jaw.position.set(0, -0.8, 1.6); head.add(jaw);
  mesh(skin(new THREE.BoxGeometry(3.3, 1.2, 7.2, 2, 1, 3), '#4a2560', '#e7b25a'), SKIN, jaw, 0, -0.6, 3.8);
  for (let k = 0; k < 4; k++) { const t = mesh(new THREE.ConeGeometry(0.3, 1.0, 4), CLAW, jaw, (k % 2 ? 1 : -1) * 1.2, 0.2, 4.4 + Math.floor(k / 2) * 2); }
  const mouthTip = new THREE.Object3D(); mouthTip.position.set(0, -0.6, 8.8); head.add(mouthTip);

  // tail: 11 tapering segments with spines and a spade tip
  const tail = []; let parent = hips; let off = new THREE.Vector3(0, 0.8, -12);
  for (let i = 0; i < 11; i++) {
    const seg = new THREE.Group(); seg.position.copy(off); parent.add(seg);
    const r = 4.2 * (1 - i / 12.5);
    mesh(skin(new THREE.SphereGeometry(r, 8, 6)), SKIN, seg, 0, 0, -2).scale.set(1, 0.9, 1.5);
    const sp = mesh(new THREE.ConeGeometry(r * 0.28, r * 0.9 + 0.6, 4), PLATE, seg, 0, r * 0.9, -2); sp.rotation.x = -0.5;
    tail.push(seg); parent = seg; off = new THREE.Vector3(0, -0.15, -3.9 * (1 - i / 16));
  }
  const spade = mesh(new THREE.OctahedronGeometry(2.4, 0), PLATE, tail[10], 0, 0, -3.6); spade.scale.set(1.5, 0.3, 1.3);

  // dorsal spines on the back
  const plates = [];
  for (let i = 0; i < 6; i++) { const pl = mesh(new THREE.ConeGeometry(1.1 - i * 0.06, 3.4 - i * 0.2, 4), PLATE, hips, 0, 6.6 - Math.abs(i - 2) * 0.3, 7 - i * 3.2); pl.rotation.x = -0.45; plates.push(pl); }

  // wings: arm + forearm + 4 finger bones + membrane, in the wing's local XZ plane (x outward, z forward)
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(sx * 4.4, 5.4, 6); hips.add(w);
    const P = [[0, 0], [sx * 12, 3], [sx * 22, 1.5], [sx * 34, -2], [sx * 30, -10], [sx * 24, -16], [sx * 15, -19], [sx * 6, -17], [0, -12]];
    const g = new THREE.BufferGeometry(); const v = [];
    // scalloped trailing edge: fan from the shoulder
    for (let i = 1; i < P.length - 1; i++) v.push(0, 0, 0, P[i][0], 0, P[i][1], P[i + 1][0], 0, P[i + 1][1]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    const memb = new THREE.Mesh(g, WING); memb.castShadow = true; w.add(memb);
    w.updateMatrixWorld();
    const bones = [[0, 0, sx * 12, 3, 0.9], [sx * 12, 3, sx * 22, 1.5, 0.7], [sx * 22, 1.5, sx * 34, -2, 0.45], [sx * 22, 1.5, sx * 30, -10, 0.4], [sx * 22, 1.5, sx * 24, -16, 0.4], [sx * 22, 1.5, sx * 15, -19, 0.35]];
    w.userData.bones = bones;
    w.userData.sx = sx; wings.push(w);
    const claw = mesh(new THREE.ConeGeometry(0.4, 1.8, 4), CLAW, w, sx * 22, 1.2, 2.4); claw.rotation.x = Math.PI / 2;
  }
  // bones need world matrices: build after root exists
  for (const w of wings) for (const [ax, az, bx, bz, r] of w.userData.bones) {
    const len = Math.hypot(bx - ax, bz - az); const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r, len, 5), DARK);
    b.position.set((ax + bx) / 2, 0.15, (az + bz) / 2); b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(bx - ax, 0, bz - az).normalize()); b.castShadow = true; w.add(b);
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(10, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
  shadow.scale.set(1, 1, 2.2); shadow.position.y = 0.9; root.add(shadow);
  return { root, hips, neck, neckSegs, head, jaw, legs, arms, tail, torso, plates, wings, shadow, mouthTip, mats, mouthGlow };
}

const COOL = { stomp: 0.95, tail: 1.1, roar: 2.6, slam: 1.6, jump: 0.15 };
export class Monster {
  constructor(scale, standard = true) {
    this.parts = buildMonster(standard); this.root = this.parts.root;
    this.scale = scale; this.root.scale.setScalar(scale);
    this.height = 30 * scale; this.radius = 9 * scale; this.length = 40 * scale;
    this.pos = new THREE.Vector3(); this.yaw = 0; this.vel = new THREE.Vector2(); this.vy = 0;
    this.walkPhase = 0; this.action = null; this.t = 0;
    this.cool = { stomp: 0, tail: 0, roar: 0, slam: 0, jump: 0 }; this.coolMax = COOL;
    this.speed = 26 * Math.sqrt(scale);
    this.g = 70 * Math.sqrt(scale);
    this.jumps = 0; this.flying = false; this.peakY = 0; this.slamming = false;
    this.stamina = 100; this.breathing = false; this.breathLock = 0; this.wingSpread = 0; this.flap = 0; this.glow = 0;
  }
  get airborne() { return this.pos.y > 0.05 || this.vy > 0; }
  start(kind) {
    if (this.action || this.cool[kind] > 0) return false;
    if ((kind === 'stomp' || kind === 'tail') && this.airborne) return false;
    this.action = { kind, t: 0, fired: false, dur: { stomp: 0.85, tail: 0.75, roar: 1.3 }[kind] };
    this.cool[kind] = COOL[kind];
    return true;
  }
  // ctl: { jump, up, down, fly, slam, breath } -> events: [{type, fall}]
  update(dt, moveX, moveZ, ctl = {}) {
    const ev = [];
    for (const k in this.cool) this.cool[k] = Math.max(0, this.cool[k] - dt);
    const P = this.parts, H = this.height;
    // ---- flight toggle / jumps / slam
    if (ctl.fly) { this.flying = !this.flying; if (this.flying) { this.vy = Math.max(this.vy, H * 0.9); this.jumps = 2; ev.push({ type: 'takeoff' }); } }
    if (ctl.jump && !this.flying && this.cool.jump <= 0 && !this.slamming) {
      if (!this.airborne) { this.vy = Math.sqrt(2 * this.g * H * 0.55); this.jumps = 1; this.cool.jump = COOL.jump; ev.push({ type: 'jump' }); }
      else if (this.jumps === 1) { this.vy = Math.sqrt(2 * this.g * H * 0.6); this.jumps = 2; this.cool.jump = COOL.jump; ev.push({ type: 'doublejump' }); }
    }
    if (ctl.slam && this.cool.slam <= 0 && !this.slamming) {
      this.cool.slam = COOL.slam; this.slamming = true; this.flying = false; this.peakY = Math.max(this.pos.y, 0);
      if (!this.airborne) { this.vy = Math.sqrt(2 * this.g * H * 0.25); } else this.vy = -H * 2.2;
      ev.push({ type: 'slamstart' });
    }
    // ---- breath (held), stamina meter
    const wantBreath = ctl.breath && !this.slamming;
    if (wantBreath && !this.breathing && this.stamina > 15 && this.breathLock <= 0) this.breathing = true;
    if (!wantBreath || this.stamina <= 0) { if (this.breathing && this.stamina <= 0) this.breathLock = 1.0; this.breathing = false; }
    this.breathLock = Math.max(0, this.breathLock - dt);
    if (this.breathing) this.stamina = Math.max(0, this.stamina - dt * 32); else this.stamina = Math.min(100, this.stamina + dt * 18);

    // ---- horizontal
    const busy = this.action && this.action.kind !== 'roar';
    const mv = Math.min(1, Math.hypot(moveX, moveZ));
    const moving = mv > 0.08 && !busy;
    if (moving) {
      const targetYaw = Math.atan2(moveX, moveZ);
      let d = targetYaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * (this.breathing ? 2.5 : 7));
      const sp = this.speed * mv * (this.flying ? 1.7 : this.airborne ? 1.15 : 1) * (this.breathing ? 0.35 : 1);
      this.vel.set(Math.sin(this.yaw), Math.cos(this.yaw)).multiplyScalar(sp);
      if (!this.airborne) this.walkPhase += dt * 6 * mv;
    } else this.vel.multiplyScalar(Math.max(0, 1 - dt * (this.airborne ? 2 : 10)));

    // ---- vertical
    if (this.flying) {
      const target = ctl.up ? 1 : ctl.down ? -1 : 0;
      this.vy += (target * H * 1.1 - this.vy) * Math.min(1, dt * 3);
      this.vy += Math.sin(this.t * 3) * H * 0.02 * dt * 10;
      if (this.pos.y > H * 3.2 && this.vy > 0) this.vy = 0;
      if (this.pos.y <= 0 && target < 0) { this.flying = false; }
    } else this.vy -= this.g * dt * (this.slamming && this.vy < 0 ? 2.2 : 1);
    if (this.airborne) this.peakY = Math.max(this.peakY, this.pos.y);
    this.pos.y += this.vy * dt;
    if (this.pos.y <= 0) {
      if (this.vy < -2 || this.slamming) {
        const fall = this.peakY;
        if (this.slamming) ev.push({ type: 'slam', fall }); else if (fall > H * 0.08) ev.push({ type: 'land', fall });
      }
      this.pos.y = 0; if (this.vy < 0) this.vy = 0; this.jumps = 0; this.slamming = false; this.peakY = 0;
      if (this.flying && ctl.down) this.flying = false;
    }

    // ---- animation (quadruped gait: diagonal pairs)
    this.t += dt;
    const grounded = !this.airborne;
    const sw = moving && grounded ? Math.sin(this.walkPhase) : 0;
    const L = P.legs;
    let legA = sw * 0.5, legB = -sw * 0.5;
    let bob = moving && grounded ? Math.abs(Math.cos(this.walkPhase)) * 0.6 : Math.sin(this.t * 1.7) * 0.12;
    let pitch = 0, roll = moving && grounded ? Math.sin(this.walkPhase) * 0.03 : 0, hipsRotY = 0, neckX = 0, headX = 0, jawX = 0.06, crouch = 0;
    let tailCurl = moving ? sw * 0.12 : Math.sin(this.t * 1.1) * 0.1, tailLift = 0;
    let frontLift = 0;
    if (!grounded) {
      legA = legB = 0.9; // tuck legs back
      pitch = this.flying ? -0.12 + 0.25 * mv : this.slamming && this.vy < 0 ? 0.5 : -0.1;
      tailLift = this.flying ? 0.05 : 0; tailCurl = Math.sin(this.t * 3) * 0.1;
    }
    const a = this.action;
    if (a) {
      a.t += dt; const u = a.t / a.dur;
      if (a.kind === 'stomp') { // rear up on hind legs, then slam the front feet down
        if (u < 0.55) { const k = Math.sin((u / 0.55) * Math.PI / 2); pitch = -0.55 * k; frontLift = k; crouch = -2 * k; }
        else { if (!a.fired) { a.fired = true; ev.push({ type: 'stomp' }); } const k = 1 - (u - 0.55) / 0.45; pitch = 0.12 * k; crouch = 1.5 * k; }
      } else if (a.kind === 'tail') {
        const k = Math.min(1, u / 0.8); hipsRotY = -Math.sin(k * Math.PI) * 0.4 + k * Math.PI * 2; tailCurl = -0.35 * Math.sin(k * Math.PI);
        if (!a.fired && u > 0.35) { a.fired = true; ev.push({ type: 'tail' }); }
      } else if (a.kind === 'roar') {
        const k = u < 0.2 ? u / 0.2 : u > 0.85 ? (1 - u) / 0.15 : 1;
        neckX = -0.45 * k; headX = -0.3 * k; jawX = 0.06 + 0.8 * k; pitch = -0.15 * k;
        if (!a.fired && u > 0.22) { a.fired = true; ev.push({ type: 'roar' }); }
      }
      if (a.t >= a.dur) this.action = null;
    }
    if (this.breathing) { jawX = 0.75; neckX = 0.25; headX = 0.25 + Math.sin(this.t * 9) * 0.04; }
    if (this.slamming && this.vy < 0) { neckX = 0.35; headX = 0.3; }
    L[0].rotation.x = legA; L[3].rotation.x = legA * (frontLift ? 0 : 1) - frontLift * 1.1;
    L[1].rotation.x = legB; L[2].rotation.x = legB * (frontLift ? 0 : 1) - frontLift * 1.1;
    P.hips.position.y = 12 + bob - crouch;
    P.hips.rotation.set(pitch, hipsRotY, roll);
    P.neckSegs[0].rotation.x = -0.75 + neckX + (moving && grounded ? Math.sin(this.walkPhase * 2) * 0.04 : 0);
    for (let i = 1; i < P.neckSegs.length; i++) P.neckSegs[i].rotation.y = Math.sin(this.t * 1.3 + i * 0.5) * 0.03;
    P.head.rotation.x = 0.6 + headX;
    P.jaw.rotation.x = jawX;
    P.tail.forEach((s, i) => { s.rotation.y = tailCurl * (1 + i * 0.25) + Math.sin(this.t * (moving ? 3 : 1.4) + i * 0.55) * (0.05 + i * 0.008); s.rotation.x = 0.05 - tailLift + (grounded ? 0.02 : 0); });
    // wings: folded on the back when walking, spread + flapping in the air
    const wantSpread = this.flying ? 1 : this.slamming && this.vy < 0 ? 0.15 : !grounded ? 0.85 : 0;
    this.wingSpread += (wantSpread - this.wingSpread) * Math.min(1, dt * 5);
    const prevFlap = Math.sin(this.flap);
    this.flap += dt * (this.flying ? 5.5 + Math.abs(this.vy) / H * 3 : !grounded ? 8 : 0);
    if (this.flying && prevFlap > 0 && Math.sin(this.flap) <= 0) ev.push({ type: 'flap' });
    const sp = this.wingSpread;
    for (const w of P.wings) {
      const sx = w.userData.sx;
      const lift = sp > 0.2 ? Math.sin(this.flap) * 0.65 * sp + 0.1 : 0;
      w.rotation.set(0, sx * (0.95 * (1 - sp)), sx * (1.3 * (1 - sp) + lift));
      w.scale.set(0.42 + 0.58 * sp, 1, 0.7 + 0.3 * sp);
    }
    const targetGlow = this.breathing ? 1 : a && a.kind === 'roar' ? 0.8 : this.flying ? 0.45 : 0.15;
    this.glow += (targetGlow - this.glow) * Math.min(1, dt * 6);
    P.mats.PLATE.emissiveIntensity = 0.3 + this.glow * 2.6 + (this.breathing ? Math.sin(this.t * 30) * 0.3 : 0);
    if (P.mats.MOUTH.emissiveIntensity !== undefined) P.mats.MOUTH.emissiveIntensity = 0.5 + this.glow * 5;
    P.shadow.position.y = 0.9 - this.pos.y / this.scale;
    P.shadow.scale.set(Math.max(0.3, 1 - this.pos.y / (H * 3)) * (1 + sp * 2.5), 1, Math.max(0.3, 1 - this.pos.y / (H * 3)) * 2.2);
    P.shadow.material.opacity = 0.3 * Math.max(0.2, 1 - this.pos.y / (H * 3));
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    return ev;
  }
  mouth(out) { return this.parts.mouthTip.getWorldPosition(out); }
}
