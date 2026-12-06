// GRUMBLOR, the Municipal Menace: an original chunky low-poly kaiju built from primitives.
import * as THREE from 'three';

const mat = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });

export function buildMonster() {
  const BODY = mat('#5f8f4e'), BELLY = mat('#e6d9a8'), SPIKE = mat('#d24f8a'), DARK = mat('#2d4a29'), EYE = mat('#ffe14d'), PUPIL = mat('#1b1b1b'), TOOTH = mat('#ffffff'), MOUTH = mat('#7a1f3a');
  const root = new THREE.Group();         // positioned in the world; model is 30 units tall at scale 1
  const hips = new THREE.Group(); hips.position.y = 11; root.add(hips);

  const torso = new THREE.Mesh(new THREE.IcosahedronGeometry(8, 0), BODY); torso.scale.set(1, 1.25, 0.95); torso.position.set(0, 6, 0); hips.add(torso);
  const belly = new THREE.Mesh(new THREE.IcosahedronGeometry(6.2, 0), BELLY); belly.scale.set(0.95, 1.2, 0.6); belly.position.set(0, 5, 3.6); hips.add(belly);

  // head + jaw
  const neck = new THREE.Group(); neck.position.set(0, 14, 2); hips.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(8, 5.5, 8.5), BODY); head.position.set(0, 2.5, 3); neck.add(head);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3, 4), BODY); snout.position.set(0, 1.6, 8.2); neck.add(snout);
  const brow = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.2, 2), DARK); brow.position.set(0, 4.9, 5.6); brow.rotation.x = 0.25; neck.add(brow);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 0.6), EYE); eye.position.set(sx * 2.4, 3.7, 7.25); neck.add(eye);
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 0.3), PUPIL); pupil.position.set(sx * 2.2, 3.6, 7.6); neck.add(pupil);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.2, 4), SPIKE); horn.position.set(sx * 3.2, 6.2, 2); horn.rotation.z = -sx * 0.5; neck.add(horn);
  }
  for (let i = 0; i < 5; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 4), TOOTH); t.rotation.x = Math.PI; t.position.set(-2.4 + i * 1.2, 0.0, 9.9); neck.add(t); }
  const jaw = new THREE.Group(); jaw.position.set(0, 0.3, 2); neck.add(jaw);
  const jawM = new THREE.Mesh(new THREE.BoxGeometry(6.6, 1.6, 9.5), BODY); jawM.position.set(0, -0.9, 4.2); jaw.add(jawM);
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.4, 7), MOUTH); tongue.position.set(0, -0.05, 4); jaw.add(tongue);
  for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 4), TOOTH); t.position.set(-1.8 + i * 1.2, 0.4, 8.4); jaw.add(t); }

  // tiny arms (comedic)
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(sx * 6.5, 9.5, 3.5); hips.add(arm);
    const up = new THREE.Mesh(new THREE.BoxGeometry(1.8, 4, 1.8), BODY); up.position.y = -1.6; up.rotation.x = -0.6; arm.add(up);
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 4), BELLY); claw.position.set(0, -3.6, 1.9); claw.rotation.x = -1.9; arm.add(claw);
    arms.push(arm);
  }
  // legs
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(sx * 4.6, 1, 0); hips.add(leg);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(5, 7, 5.6), BODY); thigh.position.y = -3.5; leg.add(thigh);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.6, 7.6), DARK); foot.position.set(0, -10.7, 1.3); leg.add(foot);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(3.8, 4, 4), BODY); shin.position.y = -8; leg.add(shin);
    for (let k = -1; k <= 1; k++) { const toe = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.6, 4), BELLY); toe.rotation.x = Math.PI / 2; toe.position.set(k * 1.6, -11.4, 5.5); leg.add(toe); }
    legs.push(leg);
  }
  // tail: chain of segments
  const tail = []; let parent = hips; let off = new THREE.Vector3(0, 3, -6);
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Group(); seg.position.copy(off); parent.add(seg);
    const s = 4.2 - i * 0.7;
    const m = new THREE.Mesh(new THREE.BoxGeometry(s * 1.4, s * 1.2, 5.6), BODY); m.position.z = -2.6; seg.add(m);
    const sp = new THREE.Mesh(new THREE.ConeGeometry(s * 0.35, s * 0.9, 4), SPIKE); sp.position.set(0, s * 0.9, -2.6); seg.add(sp);
    tail.push(seg); parent = seg; off = new THREE.Vector3(0, -0.3, -5.2);
  }
  // dorsal spikes
  for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(1.3 - i * 0.12, 4 - i * 0.3, 4), SPIKE); sp.position.set(0, 13 - i * 2.6, -4.5 - i * 0.9); sp.rotation.x = -0.5; hips.add(sp); }

  // blob shadow
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(9, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
  shadow.position.y = 0.7; root.add(shadow);

  return { root, hips, neck, jaw, legs, arms, tail, torso, shadow };
}

// Animation state machine
export class Monster {
  constructor(scale) {
    this.parts = buildMonster();
    this.root = this.parts.root;
    this.scale = scale; this.root.scale.setScalar(scale);
    this.height = 30 * scale; this.radius = 9 * scale;
    this.pos = new THREE.Vector3(); this.yaw = 0; this.vel = new THREE.Vector2();
    this.walkPhase = 0; this.action = null; this.t = 0; this.cool = { stomp: 0, tail: 0, roar: 0 };
    this.speed = 26 * Math.sqrt(scale);
  }
  start(kind) {
    if (this.action || this.cool[kind] > 0) return false;
    this.action = { kind, t: 0, fired: false, dur: { stomp: 0.85, tail: 0.75, roar: 1.3 }[kind] };
    this.cool[kind] = { stomp: 0.95, tail: 1.1, roar: 2.6 }[kind];
    return true;
  }
  // returns event name when an attack lands this frame
  update(dt, moveX, moveZ) {
    for (const k in this.cool) this.cool[k] = Math.max(0, this.cool[k] - dt);
    const P = this.parts; let event = null;
    const moving = Math.hypot(moveX, moveZ) > 0.08 && !(this.action && this.action.kind !== 'roar');
    const mv = Math.min(1, Math.hypot(moveX, moveZ));
    if (moving) {
      const targetYaw = Math.atan2(moveX, moveZ);
      let d = targetYaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 7);
      this.vel.set(Math.sin(this.yaw), Math.cos(this.yaw)).multiplyScalar(this.speed * mv);
      this.walkPhase += dt * 6 * mv;
    } else { this.vel.multiplyScalar(Math.max(0, 1 - dt * 10)); }
    // walk cycle
    const sw = moving ? Math.sin(this.walkPhase) : 0;
    P.legs[0].rotation.x = sw * 0.55; P.legs[1].rotation.x = -sw * 0.55;
    P.arms[0].rotation.x = -sw * 0.4; P.arms[1].rotation.x = sw * 0.4;
    let bob = moving ? Math.abs(Math.cos(this.walkPhase)) * 0.8 : Math.sin(performance.now() / 600) * 0.15;
    let hipsRotY = 0, neckX = 0, jawX = 0.08, jumpY = 0, crouch = 0, tailCurl = moving ? sw * 0.15 : Math.sin(this.t * 1.3) * 0.08;
    this.t += dt;
    const a = this.action;
    if (a) {
      a.t += dt; const u = a.t / a.dur;
      if (a.kind === 'stomp') {
        if (u < 0.3) crouch = Math.sin(u / 0.3 * Math.PI / 2) * 2.2;
        else if (u < 0.62) { const k = (u - 0.3) / 0.32; jumpY = Math.sin(k * Math.PI) * 9; crouch = 0; P.legs[0].rotation.x = -0.5; P.legs[1].rotation.x = -0.5; }
        else { if (!a.fired) { a.fired = true; event = 'stomp'; } crouch = (1 - (u - 0.62) / 0.38) * 2.5; }
      } else if (a.kind === 'tail') {
        const k = Math.min(1, u / 0.8); hipsRotY = -Math.sin(k * Math.PI) * 0.4 + k * Math.PI * 2; tailCurl = -0.25 * Math.sin(k * Math.PI);
        if (!a.fired && u > 0.35) { a.fired = true; event = 'tail'; }
      } else if (a.kind === 'roar') {
        const k = u < 0.2 ? u / 0.2 : u > 0.85 ? (1 - u) / 0.15 : 1;
        neckX = -0.55 * k; jawX = 0.08 + 0.75 * k; P.arms[0].rotation.x = P.arms[1].rotation.x = -1.2 * k;
        if (!a.fired && u > 0.22) { a.fired = true; event = 'roar'; }
      }
      if (a.t >= a.dur) this.action = null;
    }
    P.hips.position.y = 11 + bob - crouch + jumpY;
    P.hips.rotation.y = hipsRotY;
    P.neck.rotation.x = neckX + (moving ? Math.sin(this.walkPhase * 2) * 0.04 : 0);
    P.jaw.rotation.x = jawX;
    P.tail.forEach((s, i) => { s.rotation.y = tailCurl * (1 + i * 0.3) + (moving ? Math.sin(this.walkPhase + i * 0.6) * 0.12 : 0); s.rotation.x = 0.08; });
    P.shadow.scale.setScalar(1 - jumpY / 30);
    P.shadow.position.y = (0.7 - P.hips.position.y + 11) ;
    P.shadow.position.y = 0.7;
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    return event;
  }
  mouthWorld(out) { return this.parts.jaw.getWorldPosition(out); }
}
