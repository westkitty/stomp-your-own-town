// v3 real-world ground: elevation (AWS Terrain Tiles, Terrarium encoding) and aerial imagery
// (USGS NAIP for the US, public domain; EOX Sentinel-2 cloudless elsewhere, CC BY-NC-SA, fetched live, never bundled).
// Local frame matches osm.js: x = (lon - lon0) * kx (east), z = (lat0 - lat) * kz (south).
import * as THREE from 'three';

export const EXTENT = 1100; // half-size in metres of the imagery/terrain square around the town centre
const BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || './';
export const ATTR = {
  naip: 'Imagery: USDA NAIP via USGS The National Map (public domain)',
  eox: 'Imagery: <a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless - https://s2maps.eu</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024), CC BY-NC-SA 4.0',
  terrain: 'Elevation: Terrain Tiles on AWS (USGS 3DEP, SRTM, GMTED2010, ETOPO1 and others)',
};
const scale = (lat) => ({ kx: 111320 * Math.cos(lat * Math.PI / 180), kz: 110540 });
const bbox = (lat, lon, E = EXTENT) => { const { kx, kz } = scale(lat); return { w: lon - E / kx, e: lon + E / kx, s: lat - E / kz, n: lat + E / kz }; };
const loadImg = (url) => new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => rej(new Error('image failed: ' + url)); im.src = url; });
const tileXY = (lat, lon, z) => { const t = 2 ** z; return { x: (lon + 180) / 360 * t, y: (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * t }; };
const tileLon = (x, z) => x / 2 ** z * 360 - 180;
const tileLat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / 2 ** z; return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };

// Heightfield with bilinear sampling. h: Float32Array n*n, metres relative to the town centre, row 0 = north.
export function makeTerrain(E, n, h, extra = {}) {
  let min = Infinity, max = -Infinity; for (const v of h) { if (v < min) min = v; if (v > max) max = v; }
  const step = (2 * E) / (n - 1);
  const at = (x, z) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x + E) / step)), fz = Math.min(n - 1.001, Math.max(0, (z + E) / step));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
  return { E, n, h, step, min, max, at, flat: max - min < 0.01, ...extra };
}
export const flatTerrain = () => makeTerrain(EXTENT, 2, new Float32Array(4), { src: 'flat' });

async function terrariumLive(lat, lon, n = 129, z = 14) {
  const b = bbox(lat, lon); const cache = new Map();
  const tile = async (tx, ty) => {
    const k = tx + ',' + ty; if (cache.has(k)) return cache.get(k);
    const p = loadImg(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${tx}/${ty}.png`).then((im) => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, 256, 256).data; });
    cache.set(k, p); return p;
  };
  const t0 = tileXY(b.n, b.w, z), t1 = tileXY(b.s, b.e, z);
  for (let ty = Math.floor(t0.y); ty <= Math.floor(t1.y); ty++) for (let tx = Math.floor(t0.x); tx <= Math.floor(t1.x); tx++) tile(tx, ty);
  const hAt = async (la, lo) => { const t = tileXY(la, lo, z); const d = await tile(Math.floor(t.x), Math.floor(t.y)); const px = Math.min(255, Math.floor((t.x % 1) * 256)), py = Math.min(255, Math.floor((t.y % 1) * 256)); const o = (py * 256 + px) * 4; return Math.max(0, d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768); };
  const h0 = await hAt(lat, lon); const h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = (await hAt(b.n - (b.n - b.s) * j / (n - 1), b.w + (b.e - b.w) * i / (n - 1))) - h0;
  return makeTerrain(EXTENT, n, h, { src: 'terrarium-live', h0 });
}

export async function loadTerrain(city, townId) {
  try {
    if (townId) {
      const r = await fetch(BASE + 'towns/' + townId + '-terrain.json'); if (!r.ok) throw new Error('no baked terrain');
      const j = await r.json(); return makeTerrain(j.E, j.n, Float32Array.from(j.h, (v) => v / 10), { src: 'terrarium-baked', h0: j.h0 });
    }
    return await terrariumLive(city.lat, city.lon);
  } catch (e) { console.warn('terrain unavailable, using flat ground:', e.message); return flatTerrain(); }
}

function canvasTex(canvas) { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }

async function naipLive(lat, lon, size = 2048) {
  const b = bbox(lat, lon); const G = 2, t = size / G; const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  const jobs = [];
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    const x0 = b.w + (b.e - b.w) * gx / G, x1 = b.w + (b.e - b.w) * (gx + 1) / G, y1 = b.n - (b.n - b.s) * gy / G, y0 = b.n - (b.n - b.s) * (gy + 1) / G;
    jobs.push(loadImg(`https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?bbox=${x0},${y0},${x1},${y1}&bboxSR=4326&imageSR=4326&size=${t},${t}&format=jpg&f=image`).then((im) => x.drawImage(im, gx * t, gy * t, t, t)));
  }
  await Promise.all(jobs); return c;
}
async function eoxLive(lat, lon, size = 2048, z = 15) {
  const b = bbox(lat, lon); const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  const t0 = tileXY(b.n, b.w, z), t1 = tileXY(b.s, b.e, z); const jobs = [];
  for (let ty = Math.floor(t0.y); ty <= Math.floor(t1.y); ty++) for (let tx = Math.floor(t0.x); tx <= Math.floor(t1.x); tx++) {
    const L = tileLon(tx, z), Rr = tileLon(tx + 1, z), N = tileLat(ty, z), S = tileLat(ty + 1, z);
    const px = (L - b.w) / (b.e - b.w) * size, pw = (Rr - L) / (b.e - b.w) * size, py = (b.n - N) / (b.n - b.s) * size, ph = (N - S) / (b.n - b.s) * size;
    jobs.push(loadImg(`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/${z}/${ty}/${tx}.jpg`).then((im) => x.drawImage(im, px, py, pw + 0.5, ph + 0.5)));
  }
  await Promise.all(jobs); return c;
}
// NAIP only covers the US; probe the centre and fall back to EOX when NAIP returns a blank image.
async function naipCovers(lat, lon) {
  try {
    const d = 0.0008; const im = await loadImg(`https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?bbox=${lon - d},${lat - d},${lon + d},${lat + d}&bboxSR=4326&imageSR=4326&size=16,16&format=png&f=image`);
    const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const p = x.getImageData(0, 0, 16, 16).data;
    let mn = 255, mx = 0, a = 0; for (let i = 0; i < p.length; i += 4) { const l = p[i] + p[i + 1] + p[i + 2]; mn = Math.min(mn, l); mx = Math.max(mx, l); a += p[i + 3]; }
    return a > 0 && mx - mn > 30;
  } catch { return false; }
}

// Returns { texture, E, src, attribution, canopy(x,z) } or null (caller keeps the procedural ground).
export async function loadImagery(city, townId, baked) {
  let canvas = null, src = null;
  try {
    if (townId && baked) { const im = await loadImg(BASE + 'towns/' + townId + '-naip.jpg'); canvas = document.createElement('canvas'); canvas.width = im.width; canvas.height = im.height; canvas.getContext('2d').drawImage(im, 0, 0); src = 'naip'; }
    else if (await naipCovers(city.lat, city.lon)) { canvas = await naipLive(city.lat, city.lon); src = 'naip'; }
    else { canvas = await eoxLive(city.lat, city.lon); src = 'eox'; }
  } catch (e) { console.warn('imagery unavailable, keeping procedural ground:', e.message); return null; }
  // canopy mask (dark green pixels) at 4 m resolution for tree placement
  const M = Math.round((2 * EXTENT) / 4); const mc = document.createElement('canvas'); mc.width = mc.height = M; const mx = mc.getContext('2d', { willReadFrequently: true }); mx.drawImage(canvas, 0, 0, M, M);
  const px = mx.getImageData(0, 0, M, M).data; const mask = new Uint8Array(M * M);
  for (let i = 0; i < M * M; i++) { const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2]; const l = (r + g + b) / 3; mask[i] = g > r * 1.05 && g > b * 1.08 && l < 120 && l > 18 ? 1 : 0; }
  const canopy = (x, z) => { const i = Math.floor((x + EXTENT) / 4), j = Math.floor((z + EXTENT) / 4); return i >= 0 && j >= 0 && i < M && j < M && mask[j * M + i] === 1; };
  return { texture: canvasTex(canvas), E: EXTENT, src, attribution: ATTR[src], canopy };
}
