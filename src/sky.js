// Procedural sun-and-sky (three.js Sky, Preetham model) + PMREM environment for image-based lighting.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export const MOODS = {
  golden: { label: 'Golden hour', elev: 9, azim: 215, turbidity: 6, rayleigh: 2.2, mie: 0.006, mieG: 0.86, sun: '#ffc98a', sunI: 3.2, hemiSky: '#ffd9b0', hemiGround: '#5a4a3a', hemiI: 0.7, fog: '#e9c9a8', exposure: 0.62, night: 0.25, lamps: 0.4, bloom: 0.55 },
  day:    { label: 'Midday',      elev: 55, azim: 160, turbidity: 3, rayleigh: 1.0, mie: 0.004, mieG: 0.8, sun: '#fff4e6', sunI: 3.0, hemiSky: '#cfe2ff', hemiGround: '#6b7a4a', hemiI: 0.9, fog: '#c4d8ea', exposure: 0.55, night: 0.0, lamps: 0.0, bloom: 0.35 },
  dusk:   { label: 'Dusk',        elev: 1.2, azim: 250, turbidity: 9, rayleigh: 3.0, mie: 0.01, mieG: 0.92, sun: '#ff8a5c', sunI: 1.4, hemiSky: '#7d7fbf', hemiGround: '#2c2633', hemiI: 0.55, fog: '#6e5f7c', exposure: 0.85, night: 1.0, lamps: 1.0, bloom: 0.95, bloomT: 1.5 },
};

export class SkySystem {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    this.sky = new Sky(); this.sky.scale.setScalar(20000); this.sky.visible = false; scene.add(this.sky);
    this.sunDir = new THREE.Vector3();
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null; this.mood = MOODS.golden;
  }
  apply(moodId, enabled, sun, hemi) {
    const m = this.mood = MOODS[moodId] || MOODS.golden;
    const phi = THREE.MathUtils.degToRad(90 - m.elev), theta = THREE.MathUtils.degToRad(m.azim);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    const u = this.sky.material.uniforms;
    u.turbidity.value = m.turbidity; u.rayleigh.value = m.rayleigh; u.mieCoefficient.value = m.mie; u.mieDirectionalG.value = m.mieG; u.sunPosition.value.copy(this.sunDir);
    sun.color.set(m.sun); sun.intensity = m.sunI; hemi.color.set(m.hemiSky); hemi.groundColor.set(m.hemiGround); hemi.intensity = m.hemiI;
    this.sky.visible = enabled;
    if (this.envRT) { this.envRT.dispose(); this.envRT = null; }
    if (enabled) {
      const envScene = new THREE.Scene(); const s2 = new Sky(); s2.scale.setScalar(1000); s2.material.uniforms.turbidity.value = m.turbidity; s2.material.uniforms.rayleigh.value = m.rayleigh; s2.material.uniforms.mieCoefficient.value = m.mie; s2.material.uniforms.mieDirectionalG.value = m.mieG; s2.material.uniforms.sunPosition.value.copy(this.sunDir);
      envScene.add(s2);
      this.envRT = this.pmrem.fromScene(envScene, 0, 1, 2000);
      this.scene.environment = this.envRT.texture; this.scene.environmentIntensity = moodId === 'dusk' ? 0.5 : 0.8;
      this.scene.background = null;
      s2.geometry.dispose(); s2.material.dispose();
    } else {
      this.scene.environment = null; this.scene.background = new THREE.Color(m.fog);
    }
    this.scene.fog.color.set(m.fog);
    return m;
  }
}
