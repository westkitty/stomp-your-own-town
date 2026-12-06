// Procedural canvas textures (no downloaded assets).
import * as THREE from 'three';

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function rand(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
function tex(c, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
function noiseFill(x, w, h, base, vary, n, r, sizeMin = 1, sizeMax = 3) {
  x.fillStyle = base; x.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = (r() - 0.5) * vary; const s = sizeMin + r() * (sizeMax - sizeMin);
    x.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v)})`;
    x.fillRect(r() * w, r() * h, s, s);
  }
}

export function makeTextures() {
  const r = rand(1234);
  const grass = tex(canvas(256, 256, (x, w, h) => {
    noiseFill(x, w, h, '#6f8f4a', 0.18, 9000, r, 1, 2.5);
    for (let i = 0; i < 40; i++) { const g = x.createRadialGradient(r() * w, r() * h, 0, r() * w, r() * h, 30 + r() * 40); g.addColorStop(0, `rgba(${r() < 0.5 ? '120,140,60' : '60,90,40'},0.25)`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
  }), 1);
  const asphalt = tex(canvas(256, 256, (x, w, h) => { noiseFill(x, w, h, '#55585c', 0.22, 12000, r, 0.8, 2); for (let i = 0; i < 6; i++) { x.strokeStyle = 'rgba(20,20,20,0.35)'; x.lineWidth = 1; x.beginPath(); let px = r() * w, py = r() * h; x.moveTo(px, py); for (let k = 0; k < 8; k++) { px += (r() - 0.5) * 30; py += (r() - 0.5) * 30; x.lineTo(px, py); } x.stroke(); } }), 1);
  const concrete = tex(canvas(128, 128, (x, w, h) => { noiseFill(x, w, h, '#b9b6ae', 0.12, 3000, r, 1, 2); x.strokeStyle = 'rgba(80,80,80,0.35)'; x.lineWidth = 1.5; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(0, i * 32); x.lineTo(w, i * 32); x.stroke(); } }), 1);
  const sand = tex(canvas(128, 128, (x, w, h) => noiseFill(x, w, h, '#e3d3a5', 0.15, 5000, r, 1, 2)), 1);
  const forest = tex(canvas(128, 128, (x, w, h) => noiseFill(x, w, h, '#4b6b34', 0.2, 5000, r, 1, 3)), 1);
  const parking = tex(canvas(128, 128, (x, w, h) => { noiseFill(x, w, h, '#6a6d70', 0.18, 5000, r, 1, 2); x.strokeStyle = 'rgba(240,240,240,0.8)'; x.lineWidth = 2; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(i * 32 + 2, 0); x.lineTo(i * 32 + 2, 48); x.moveTo(i * 32 + 2, 80); x.lineTo(i * 32 + 2, 128); x.stroke(); } }), 1);
  // water normal map (tileable noise normals)
  const waterN = tex(canvas(256, 256, (x, w, h) => {
    const img = x.createImageData(w, h); const hgt = new Float32Array(w * h);
    for (let o = 0; o < 5; o++) { const f = 2 << o; const ph = r() * 6.28, ph2 = r() * 6.28; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) hgt[j * w + i] += Math.sin((i / w) * 6.283 * f + ph + Math.sin((j / h) * 6.283 * (f / 2) + ph2)) * Math.cos((j / h) * 6.283 * f + ph2) / (o + 1); }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const dx = hgt[j * w + ((i + 1) % w)] - hgt[j * w + ((i - 1 + w) % w)], dy = hgt[((j + 1) % h) * w + i] - hgt[((j - 1 + h) % h) * w + i];
      const k = (j * w + i) * 4; img.data[k] = 128 + dx * 60; img.data[k + 1] = 128 + dy * 60; img.data[k + 2] = 255; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
  }), 1, false);
  const softDot = new THREE.CanvasTexture(canvas(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }));
  const scorch = new THREE.CanvasTexture(canvas(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, 'rgba(15,12,10,0.95)'); g.addColorStop(0.6, 'rgba(30,24,20,0.75)'); g.addColorStop(1, 'rgba(40,30,25,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 18; i++) { x.strokeStyle = 'rgba(10,8,6,0.5)'; x.lineWidth = 2 + r() * 3; x.beginPath(); x.moveTo(64, 64); const a = r() * 6.28; x.lineTo(64 + Math.cos(a) * (40 + r() * 24), 64 + Math.sin(a) * (40 + r() * 24)); x.stroke(); }
  }));
  scorch.colorSpace = THREE.SRGBColorSpace;
  return { grass, asphalt, concrete, sand, forest, parking, waterN, softDot, scorch };
}
