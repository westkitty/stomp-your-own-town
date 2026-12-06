// v3 post chain: Render -> (GTAO) -> (Bloom) -> (Bokeh DOF, Ultra) -> Output (AgX/ACES, sRGB)
// -> Lens pass (grade, heat haze over fires, sun/bright-area lens dirt, chromatic aberration, film grain) -> FXAA.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

const MAX_HEAT = 8;
function dirtTexture() { // procedural smudges + specks (no downloaded asset)
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  let s = 99; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 70; i++) { const px = r() * 512, py = r() * 512, rad = 10 + r() * 60; const g = x.createRadialGradient(px, py, 0, px, py, rad); const a = 0.05 + r() * 0.16; g.addColorStop(0, `rgba(255,240,220,${a})`); g.addColorStop(0.7, `rgba(255,240,220,${a * 0.5})`); g.addColorStop(1, 'rgba(255,240,220,0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, rad, 0, 6.29); x.fill(); }
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(255,255,255,${0.1 + r() * 0.3})`; x.beginPath(); x.arc(r() * 512, r() * 512, 0.5 + r() * 2, 0, 6.29); x.fill(); }
  for (let i = 0; i < 8; i++) { x.strokeStyle = `rgba(255,250,240,${0.05 + r() * 0.08})`; x.lineWidth = 2 + r() * 6; x.beginPath(); const px = r() * 512, py = r() * 512; x.moveTo(px, py); x.bezierCurveTo(px + r() * 200 - 100, py + r() * 200 - 100, px + r() * 200 - 100, py + r() * 200 - 100, px + r() * 300 - 150, py + r() * 300 - 150); x.stroke(); }
  const t = new THREE.CanvasTexture(c); return t;
}

const LensShader = {
  uniforms: {
    tDiffuse: { value: null }, tDirt: { value: null }, uVignette: { value: 0.35 }, uSat: { value: 1.08 }, uContrast: { value: 1.04 }, uTint: { value: new THREE.Color(1.02, 1.0, 0.97) },
    uDust: { value: 0 }, uTime: { value: 0 }, uGrain: { value: 0.025 }, uCA: { value: 0 }, uDirt: { value: 0 }, uSun: { value: new THREE.Vector3(0.5, 0.5, 0) }, uAspect: { value: 1 },
    uHeat: { value: Array.from({ length: MAX_HEAT }, () => new THREE.Vector4()) }, uHeatN: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse, tDirt; uniform float uVignette, uSat, uContrast, uDust, uTime, uGrain, uCA, uDirt, uAspect; uniform vec3 uTint, uSun; uniform vec4 uHeat[${MAX_HEAT}]; uniform int uHeatN; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
    void main(){
      vec2 uv = vUv;
      for (int i = 0; i < ${MAX_HEAT}; i++) { if (i >= uHeatN) break; vec4 H = uHeat[i]; vec2 d = (uv - H.xy) * vec2(uAspect, 1.0);
        float fall = smoothstep(H.z, 0.0, length(d * vec2(1.0, 0.6))) * smoothstep(-H.z * 0.2, H.z * 0.4, uv.y - H.y);
        if (fall > 0.0) { vec2 q = uv * vec2(uAspect, 1.0) * 55.0; uv += (vec2(vn(q + vec2(0.0, -uTime * 4.0)), vn(q * 1.3 + vec2(7.0, -uTime * 5.0))) - 0.5) * 0.009 * H.w * fall; } }
      vec3 col;
      if (uCA > 0.0) { vec2 o = (uv - 0.5) * uCA; col = vec3(texture2D(tDiffuse, uv + o).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - o).b); }
      else col = texture2D(tDiffuse, uv).rgb;
      col *= uTint;
      if (uDirt > 0.0) {
        vec3 dirt = texture2D(tDirt, vUv).rgb;
        float b = 0.0; for (int k = 0; k < 6; k++) { float a = float(k) * 1.047; vec3 s = texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * 0.06).rgb; b += smoothstep(0.82, 1.0, dot(s, vec3(0.333))); } b /= 6.0;
        float sunG = uSun.z * smoothstep(0.75, 0.0, length((vUv - uSun.xy) * vec2(uAspect, 1.0)));
        col += dirt * (b * 0.55 + sunG * 0.9) * uDirt * vec3(1.0, 0.92, 0.8);
      }
      float l = dot(col, vec3(0.299,0.587,0.114));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      float g = h(vUv * 800.0 + uTime) - 0.5; float gl = 1.0 - smoothstep(0.1, 0.9, l) * 0.6;
      col = mix(col, vec3(0.74,0.64,0.5), uDust * 0.45) + g * (uGrain * gl + uDust * 0.08);
      vec2 d = vUv - 0.5; float v = smoothstep(0.85, 0.25, length(d) * (1.0 + uDust * 0.4));
      col *= mix(1.0 - uVignette, 1.0, v);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

export class Post {
  constructor(renderer, scene, camera) { this.renderer = renderer; this.scene = scene; this.camera = camera; this.composer = null; this.enabled = false; this.dirt = dirtTexture(); this.heat = []; this.sun = new THREE.Vector3(0.5, 0.5, 0); this.focus = 200; }
  build(q, mood) {
    this.dispose();
    this.enabled = q.post; this.q = q;
    if (!q.post) return;
    const r = this.renderer; const size = r.getSize(new THREE.Vector2());
    const comp = new EffectComposer(r);
    comp.setPixelRatio(r.getPixelRatio()); comp.setSize(size.x, size.y);
    comp.addPass(new RenderPass(this.scene, this.camera));
    if (q.ao) { const ao = new GTAOPass(this.scene, this.camera, size.x, size.y); ao.updateGtaoMaterial({ radius: 6, distanceExponent: 1.5, thickness: 4, scale: 1 }); ao.blendIntensity = 0.85; comp.addPass(ao); this.ao = ao; }
    if (q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), mood.bloom, 0.45, (mood.bloomT || 3.0) / Math.max(0.3, mood.exposure)); const hp = this.bloom.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );', 'vec4 o = mix( outputColor, texel, alpha ); gl_FragColor = vec4(min(o.rgb, vec3(0.6)), o.a);'); hp.needsUpdate = true; comp.addPass(this.bloom); }
    if (q.dof) { this.bokeh = new BokehPass(this.scene, this.camera, { focus: 200, aperture: 0.0000035, maxblur: 0.0045 }); comp.addPass(this.bokeh); }
    comp.addPass(new OutputPass());
    this.lens = new ShaderPass(LensShader); this.lens.uniforms.tDirt.value = this.dirt;
    this.lens.uniforms.uGrain.value = q.grain ? 0.04 : 0.025; this.lens.uniforms.uCA.value = q.lens ? 0.0012 : 0; this.lens.uniforms.uDirt.value = q.lens ? 1 : 0;
    comp.addPass(this.lens);
    this.fxaa = new ShaderPass(FXAAShader); comp.addPass(this.fxaa);
    this.composer = comp; this.resize();
  }
  setMood(mood) { if (this.bloom) this.bloom.strength = mood.bloom; }
  resize() {
    if (!this.composer) return; const r = this.renderer; const s = r.getSize(new THREE.Vector2()); const pr = r.getPixelRatio();
    this.composer.setPixelRatio(pr); this.composer.setSize(s.x, s.y);
    this.fxaa.material.uniforms.resolution.value.set(1 / (s.x * pr), 1 / (s.y * pr));
    this.lens.uniforms.uAspect.value = s.x / s.y;
  }
  // heat: [{x,y (uv), r (uv), s}] screen-space fire sources; sun: (u, v, visibility); focus: metres to subject
  setFrame(heat, sun, focus) { this.heat = heat; if (sun) this.sun.copy(sun); if (focus) this.focus = focus; }
  render(dt, dust) {
    if (!this.composer) { this.renderer.render(this.scene, this.camera); return; }
    const u = this.lens.uniforms; u.uDust.value = dust; u.uTime.value = (u.uTime.value + dt) % 100;
    const hn = this.q.heat ? Math.min(MAX_HEAT, this.heat.length) : 0; u.uHeatN.value = hn; for (let i = 0; i < hn; i++) { const H = this.heat[i]; u.uHeat.value[i].set(H.x, H.y, H.r, H.s); }
    u.uSun.value.copy(this.sun);
    if (this.bokeh) this.bokeh.uniforms.focus.value = this.focus;
    this.composer.render(dt);
  }
  dispose() { if (this.composer) { this.composer.dispose(); this.composer = null; this.bloom = null; this.ao = null; this.bokeh = null; } }
}
