// OSM data access + processing. Pure JS: runs in the browser and in Node (bake script).
// Data © OpenStreetMap contributors, ODbL. Nominatim + Overpass are free community services:
// we throttle Nominatim to <= 1 request/second and cache every result.

export const RADIUS = 600;          // metres of town we fetch around the geocoded point
export const MAX_BUILDINGS = 1600;  // playability cap (closest to the centre win)
export const APP_ID = 'StompYourOwnTown/1.0 (+https://github.com/westkitty/stomp-your-own-town)';

export const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const isNode = typeof window === 'undefined';

// ---------- Nominatim (throttled, cached) ----------
let lastNominatim = 0;
let nominatimChain = Promise.resolve();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ } }

export function geocode(query) {
  const key = 'syot:geo:' + query.trim().toLowerCase();
  if (!isNode) { const hit = lsGet(key); if (hit) return Promise.resolve(hit); }
  // Serialise all Nominatim calls and space them >= 1100 ms apart (usage policy: max 1 req/s).
  const job = nominatimChain.then(async () => {
    const wait = lastNominatim + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    lastNominatim = Date.now();
    const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&addressdetails=0&q=' + encodeURIComponent(query);
    // Browsers forbid setting User-Agent; they send the page Referer, which Nominatim accepts as
    // app identification. Node (bake script) sends a custom User-Agent.
    const res = await fetch(url, isNode ? { headers: { 'User-Agent': APP_ID } } : { referrerPolicy: 'strict-origin-when-cross-origin' });
    if (!res.ok) throw new Error('Geocoder said ' + res.status);
    const list = await res.json();
    if (!list.length) throw new Error('No place called "' + query + '" found on OpenStreetMap.');
    const r = list[0];
    const out = { name: r.display_name, lat: +r.lat, lon: +r.lon };
    if (!isNode) lsSet(key, out);
    return out;
  });
  nominatimChain = job.catch(() => {});
  return job;
}

// ---------- Overpass ----------
export function overpassQuery(lat, lon, r = RADIUS) {
  const a = (rad) => `(around:${rad},${lat.toFixed(6)},${lon.toFixed(6)})`;
  return `[out:json][timeout:60];(` +
    `way["building"]${a(r)};relation["building"]["type"="multipolygon"]${a(r)};` +
    `way["highway"]${a(r + 50)};` +
    `way["natural"="water"]${a(r + 100)};relation["natural"="water"]${a(r + 100)};` +
    `way["waterway"~"^(river|riverbank|canal|stream|dock)$"]${a(r + 100)};` +
    `way["natural"="coastline"]${a(r + 900)};` +
    `way["leisure"~"^(park|garden|pitch|playground|golf_course|track)$"]${a(r + 100)};` +
    `way["landuse"~"^(grass|forest|meadow|recreation_ground|village_green|cemetery|orchard)$"]${a(r + 100)};` +
    `way["natural"~"^(wood|scrub|grassland|beach|sand|heath)$"]${a(r + 100)};` +
    `way["amenity"="parking"]${a(r)};` +
    `node["natural"="tree"]${a(r + 50)};node["highway"="street_lamp"]${a(r + 50)};` +
    `);out geom;`;
}

export async function fetchOverpass(lat, lon, onStatus = () => {}) {
  const body = 'data=' + encodeURIComponent(overpassQuery(lat, lon));
  let lastErr;
  for (const url of OVERPASS_MIRRORS) {
    try {
      onStatus('Asking ' + new URL(url).host + ' for buildings…');
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 45000);
      const res = await fetch(url, {
        method: 'POST', body, signal: ctl.signal,
        headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, isNode ? { 'User-Agent': APP_ID } : {}),
      });
      clearTimeout(t);
      if (!res.ok) throw new Error(url + ' -> ' + res.status);
      const json = await res.json();
      if (!json.elements) throw new Error(url + ' -> no elements');
      return json;
    } catch (e) { lastErr = e; if (isNode) console.log('  mirror failed:', e.message.slice(0, 160)); }
  }
  throw new Error('All Overpass servers are busy right now (' + (lastErr && lastErr.message) + '). Try again in a minute, or pick a demo town.');
}

// ---------- IndexedDB cache for processed cities ----------
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('stomp-your-own-town', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('cities');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
export async function cacheGet(key) {
  try { const db = await idb(); return await new Promise((res) => { const q = db.transaction('cities').objectStore('cities').get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch { return null; }
}
export async function cachePut(key, val) {
  try { const db = await idb(); db.transaction('cities', 'readwrite').objectStore('cities').put(val, key); } catch { /* ignore */ }
}

export async function loadCity(query, onStatus = () => {}) {
  onStatus('Looking up "' + query + '" on OpenStreetMap…');
  const geo = await geocode(query);
  const key = geo.lat.toFixed(4) + ',' + geo.lon.toFixed(4);
  const hit = await cacheGet(key);
  if (hit) { onStatus('Loaded from cache.'); return hit; }
  const raw = await fetchOverpass(geo.lat, geo.lon, onStatus);
  onStatus('Extruding ' + raw.elements.length + ' map features…');
  const city = processOverpass(raw, geo.lat, geo.lon, geo.name);
  if (!city.buildings.length) throw new Error('OpenStreetMap has no buildings mapped near ' + geo.name + '. Try a bigger town.');
  cachePut(key, city);
  return city;
}

// ---------- Processing ----------
function parseLen(v) {
  if (v == null) return NaN;
  const s = String(v).trim().toLowerCase().replace(',', '.');
  const ft = s.match(/^([\d.]+)\s*(ft|feet|')/); if (ft) return +ft[1] * 0.3048;
  const fi = s.match(/^(\d+)'\s*(\d+)"/); if (fi) return +fi[1] * 0.3048 + +fi[2] * 0.0254;
  const m = parseFloat(s); return isFinite(m) ? m : NaN;
}

const DEFAULT_H = {
  house: 7, detached: 7, semidetached_house: 7, residential: 8, garage: 3, garages: 3, shed: 3, hut: 3,
  roof: 4, carport: 3, commercial: 10, retail: 7, office: 14, apartments: 14, industrial: 9, warehouse: 9,
  church: 16, cathedral: 30, school: 10, hospital: 20, hotel: 22, civic: 12, public: 12, university: 16,
  train_station: 12, parking: 10, stadium: 20, terrace: 9, kiosk: 3, service: 4, yes: 8,
};

function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; }

export function buildingHeight(tags, id) {
  let h = parseLen(tags.height);
  if (!(h > 0)) h = parseLen(tags['building:height']);
  if (!(h > 0)) {
    const lv = parseFloat(tags['building:levels']);
    if (lv > 0) h = lv * 3.2 + (parseFloat(tags['roof:levels']) > 0 ? parseFloat(tags['roof:levels']) * 2 : 1);
  }
  if (!(h > 0)) h = (DEFAULT_H[tags.building] || 8) * (0.85 + hash(id) * 0.4);
  return Math.min(Math.max(h, 2.5), 450);
}

function signedArea(pts) { let a = 0; for (let i = 0, n = pts.length / 2; i < n; i++) { const j = (i + 1) % n; a += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1]; } return a / 2; }

// Join open ways into closed rings (multipolygon members).
function joinRings(ways) {
  const segs = ways.filter((w) => w && w.length >= 2).map((w) => w.slice());
  const rings = [];
  const same = (a, b) => Math.abs(a.lat - b.lat) < 1e-9 && Math.abs(a.lon - b.lon) < 1e-9;
  while (segs.length) {
    let ring = segs.shift();
    let guard = 0;
    while (!same(ring[0], ring[ring.length - 1]) && guard++ < 10000) {
      const end = ring[ring.length - 1];
      const i = segs.findIndex((s) => same(s[0], end) || same(s[s.length - 1], end));
      if (i < 0) break;
      let s = segs.splice(i, 1)[0];
      if (!same(s[0], end)) s = s.reverse();
      ring = ring.concat(s.slice(1));
    }
    rings.push(ring);
  }
  return rings;
}

// Sutherland–Hodgman clip of a polygon against an axis-aligned square (|x|,|z| <= L).
function clipSquare(pts, L) {
  let poly = [];
  for (let i = 0; i < pts.length; i += 2) poly.push([pts[i], pts[i + 1]]);
  const edges = [[0, 1, -L], [0, -1, -L], [1, 1, -L], [1, -1, -L]]; // axis, sign, keep sign*v <= L
  for (const [ax, sg] of edges) {
    const inside = (p) => sg * p[ax] <= L;
    const inter = (a, b) => { const t = (sg * L - a[ax]) / (b[ax] - a[ax]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
      if (inside(cur)) { if (!inside(prev)) out.push(inter(prev, cur)); out.push(cur); }
      else if (inside(prev)) out.push(inter(prev, cur));
    }
    poly = out; if (!poly.length) break;
  }
  return poly.flat();
}

const ROAD_W = {
  motorway: 16, trunk: 14, primary: 12, secondary: 10, tertiary: 9, unclassified: 7, residential: 7,
  living_street: 6, service: 4.5, pedestrian: 6, motorway_link: 8, trunk_link: 8, primary_link: 8,
  secondary_link: 7, tertiary_link: 7, track: 3.5, busway: 7,
};
const DRIVABLE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link']);

export function processOverpass(raw, lat0, lon0, name) {
  const kx = 111320 * Math.cos(lat0 * Math.PI / 180), kz = 110540;
  const P = (g) => [Math.round((g.lon - lon0) * kx * 10) / 10, Math.round((lat0 - g.lat) * kz * 10) / 10];
  const ringXY = (geom) => {
    const out = [];
    for (const g of geom) { const [x, z] = P(g); const n = out.length; if (n && out[n - 2] === x && out[n - 1] === z) continue; out.push(x, z); }
    if (out.length >= 4 && out[0] === out[out.length - 2] && out[1] === out[out.length - 1]) out.length -= 2;
    return out;
  };
  const ccw = (pts) => (signedArea(pts) < 0 ? reverseFlat(pts) : pts);

  const buildings = [], roads = [], water = [], waterLines = [], coast = [], green = [], treesOSM = [], lamps = [];
  const greenKind = (t) => t.amenity === 'parking' ? 'parking' : (t.natural === 'beach' || t.natural === 'sand') ? 'beach' : (t.landuse === 'forest' || t.natural === 'wood' || t.natural === 'scrub' || t.landuse === 'orchard' || t.natural === 'heath') ? 'forest' : (t.leisure === 'pitch' || t.leisure === 'track') ? 'pitch' : t.landuse === 'cemetery' ? 'cemetery' : (t.leisure || t.landuse || ['grassland', 'heath'].includes(t.natural)) ? 'park' : null;
  for (const e of raw.elements) {
    const t = e.tags || {};
    if (e.type === 'node') {
      const [x, z] = P(e); if (Math.hypot(x, z) > RADIUS + 60) continue;
      if (t.natural === 'tree') treesOSM.push(x, z); else if (t.highway === 'street_lamp') lamps.push(x, z);
      continue;
    }
    if (!t.building && !t.highway && e.type === 'way' && e.geometry && greenKind(t) && !(t.natural === 'water')) {
      const pts = clipSquare(ccw(ringXY(e.geometry)), RADIUS + 200);
      if (pts.length >= 6 && Math.abs(signedArea(pts)) > 30) green.push({ p: pts.map((v) => Math.round(v * 10) / 10), k: greenKind(t) });
      continue;
    }
    if (t.building && t.building !== 'no' && !t['building:part']) {
      let rings = [];
      if (e.type === 'way' && e.geometry) rings = [e.geometry];
      else if (e.type === 'relation' && e.members) rings = joinRings(e.members.filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry));
      for (const r of rings) {
        let pts = ringXY(r);
        if (pts.length < 6) continue;
        const area = Math.abs(signedArea(pts));
        if (area < 6 || area > 250000) continue;
        pts = ccw(pts);
        let cx = 0, cz = 0; const n = pts.length / 2;
        for (let i = 0; i < pts.length; i += 2) { cx += pts[i]; cz += pts[i + 1]; }
        cx /= n; cz /= n;
        const d = Math.hypot(cx, cz);
        if (d > RADIUS) continue;
        const b = { p: pts, h: Math.round(buildingHeight(t, e.id) * 10) / 10, k: t.building, d };
        if (t['addr:street']) b.s = t['addr:street'];
        if (t.name) b.n = t.name;
        if (t['building:colour']) b.c = t['building:colour'];
        if (t['roof:shape']) b.rs = t['roof:shape'];
        if (t['roof:colour']) b.rc = t['roof:colour'];
        if (t['building:material']) b.m = t['building:material'];
        if (t['building:levels']) b.lv = parseFloat(t['building:levels']) || undefined;
        buildings.push(b);
      }
    } else if (t.highway && e.type === 'way' && e.geometry && ROAD_W[t.highway]) {
      const pts = ringXY(e.geometry);
      if (pts.length < 4) continue;
      // drop roads entirely outside the play area
      let near = false; for (let i = 0; i < pts.length; i += 2) if (Math.hypot(pts[i], pts[i + 1]) < RADIUS + 120) { near = true; break; }
      if (!near) continue;
      const r = { p: pts, w: ROAD_W[t.highway] * (t.lanes ? Math.min(2, Math.max(0.7, parseFloat(t.lanes) / 2)) : 1), k: t.highway };
      if (t.name) r.n = t.name;
      if (DRIVABLE.has(t.highway)) r.car = 1;
      if (t.bridge && t.bridge !== 'no') r.br = 1;
      roads.push(r);
    } else if (t.natural === 'coastline' && e.geometry) {
      coast.push({ p: ringXY(e.geometry) });
    } else if ((t.natural === 'water' || t.waterway === 'riverbank' || t.waterway === 'dock') && (e.geometry || e.members)) {
      let outers = [], inners = [];
      if (e.type === 'way') outers = [e.geometry];
      else {
        outers = joinRings(e.members.filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry));
        inners = joinRings(e.members.filter((m) => m.role === 'inner' && m.geometry).map((m) => m.geometry));
      }
      for (const o of outers) {
        const pts = clipSquare(ccw(ringXY(o)), RADIUS + 300);
        if (pts.length < 6 || Math.abs(signedArea(pts)) < 20) continue;
        const holes = inners.map((h) => clipSquare(ringXY(h), RADIUS + 300)).filter((h) => h.length >= 6);
        water.push({ p: pts.map((v) => Math.round(v * 10) / 10), holes: holes.map((h) => h.map((v) => Math.round(v * 10) / 10)) });
      }
    } else if (t.waterway && e.type === 'way' && e.geometry) {
      const w = { river: 18, canal: 12, stream: 3, dock: 10 }[t.waterway] || 3;
      const pts = ringXY(e.geometry);
      if (pts.length >= 4) waterLines.push({ p: pts, w, n: t.name || null });
    }
  }
  buildings.sort((a, b) => a.d - b.d);
  if (buildings.length > MAX_BUILDINGS) buildings.length = MAX_BUILDINGS;
  for (const b of buildings) delete b.d;
  return {
    v: 2, name: name || 'Somewhere', lat: lat0, lon: lon0, radius: RADIUS,
    fetched: new Date().toISOString().slice(0, 10),
    attribution: '© OpenStreetMap contributors (ODbL)',
    buildings, roads, water, waterLines, coast, green, treesOSM, lamps,
  };
}

function reverseFlat(pts) { const o = []; for (let i = pts.length - 2; i >= 0; i -= 2) o.push(pts[i], pts[i + 1]); return o; }
