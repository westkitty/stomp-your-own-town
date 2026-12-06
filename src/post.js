// Post-processing chain: Render -> (GTAO) -> (Bloom) -> Output (ACES/sRGB) -> Grade+vignette+dust -> FXAA.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVignette: { value: 0.35 }, uSat: { value: 1.12 }, uContrast: { value: 1.06 }, uTint: { value: new THREE.Color(1.03, 1.0, 0.96) }, uDust: { value: 0 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVignette, uSat, uContrast, uDust, uTime; uniform vec3 uTint; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb * uTint;
      float l = dot(col, vec3(0.299,0.587,0.114));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      // screen-space dust: warm haze + grain that swells after big impacts
      float g = h(vUv * 800.0 + uTime) - 0.5;
      col = mix(col, vec3(0.74,0.64,0.5), uDust * 0.45) + g * (0.025 + uDust * 0.08);
      vec2 d = vUv - 0.5; float v = smoothstep(0.85, 0.25, length(d) * (1.0 + uDust * 0.4));
      col *= mix(1.0 - uVignette, 1.0, v);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};

export class Post {
  constructor(renderer, scene, camera) { this.renderer = renderer; this.scene = scene; this.camera = camera; this.composer = null; this.enabled = false; }
  build(q, mood) {
    this.dispose();
    this.enabled = q.post;
    if (!q.post) return;
    const r = this.renderer; const size = r.getSize(new THREE.Vector2());
    const comp = new EffectComposer(r);
    comp.setPixelRatio(r.getPixelRatio()); comp.setSize(size.x, size.y);
    comp.addPass(new RenderPass(this.scene, this.camera));
    if (q.ao) { const ao = new GTAOPass(this.scene, this.camera, size.x, size.y); ao.updateGtaoMaterial({ radius: 6, distanceExponent: 1.5, thickness: 4, scale: 1 }); ao.blendIntensity = 0.85; comp.addPass(ao); this.ao = ao; }
    if (q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), mood.bloom, 0.45, (mood.bloomT || 3.0) / Math.max(0.3, mood.exposure)); const hp = this.bloom.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );', 'vec4 o = mix( outputColor, texel, alpha ); gl_FragColor = vec4(min(o.rgb, vec3(0.6)), o.a);'); hp.needsUpdate = true; comp.addPass(this.bloom); }
    comp.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader); comp.addPass(this.grade);
    this.fxaa = new ShaderPass(FXAAShader); comp.addPass(this.fxaa);
    this.composer = comp; this.resize();
  }
  setMood(mood) { if (this.bloom) this.bloom.strength = mood.bloom; }
  resize() {
    if (!this.composer) return; const r = this.renderer; const s = r.getSize(new THREE.Vector2()); const pr = r.getPixelRatio();
    this.composer.setPixelRatio(pr); this.composer.setSize(s.x, s.y);
    this.fxaa.material.uniforms.resolution.value.set(1 / (s.x * pr), 1 / (s.y * pr));
  }
  render(dt, dust) {
    if (!this.composer) { this.renderer.render(this.scene, this.camera); return; }
    this.grade.uniforms.uDust.value = dust; this.grade.uniforms.uTime.value = (this.grade.uniforms.uTime.value + dt) % 100;
    this.composer.render(dt);
  }
  dispose() { if (this.composer) { this.composer.dispose(); this.composer = null; this.bloom = null; this.ao = null; } }
}
