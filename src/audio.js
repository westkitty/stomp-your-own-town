// Tiny synthesized sound kit (no audio files, no network).
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination); this.noiseBuf = this._noise(); } catch { this.ctx = null; }
  }
  _noise() { const b = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  _ok() { return this.ctx && !this.muted && this.ctx.state === 'running'; }
  _noiseHit(dur, freq, gain, q = 0.7) {
    const t = this.ctx.currentTime; const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(60, t + dur); f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + dur);
  }
  stomp() {
    if (!this._ok()) return; const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.4);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.5);
    this._noiseHit(0.5, 900, 0.5);
  }
  crash(big = 1) { if (!this._ok()) return; this._noiseHit(0.6 + big * 0.6, 2500, 0.35 + 0.2 * big, 0.4); }
  whoosh() {
    if (!this._ok()) return; const t = this.ctx.currentTime; const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.3); f.frequency.exponentialRampToValueAtTime(200, t + 0.6);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.25); g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + 0.7);
  }
  roar() {
    if (!this._ok()) return; const t = this.ctx.currentTime; const d = 1.3;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(1400, t + 0.3); lp.frequency.linearRampToValueAtTime(300, t + d);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.15); g.gain.setValueAtTime(0.7, t + d * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    lp.connect(g).connect(this.master);
    for (const [type, f0, det] of [['sawtooth', 95, 0], ['sawtooth', 97, 8], ['square', 48, 0]]) {
      const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 1.35, t + 0.25); o.frequency.linearRampToValueAtTime(f0 * 0.7, t + d); o.detune.value = det;
      const lfo = this.ctx.createOscillator(); lfo.frequency.value = 23; const lg = this.ctx.createGain(); lg.gain.value = 9; lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + d);
      o.connect(lp); o.start(t); o.stop(t + d);
    }
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; const ng = this.ctx.createGain(); ng.gain.value = 0.25; s.connect(ng).connect(lp); s.start(t); s.stop(t + d);
  }
}
