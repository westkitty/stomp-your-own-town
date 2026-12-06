// Pre-bake demo towns to public/towns/*.json so the demo loads instantly (data © OpenStreetMap contributors).
import fs from 'node:fs';
import { geocode, fetchOverpass, processOverpass } from '../src/osm.js';

const TOWNS = [
  { id: 'niles', q: 'Niles, Michigan', label: 'Niles, Michigan' },
  { id: 'duncan', q: 'Duncan, British Columbia', label: 'Duncan, British Columbia' },
  { id: 'chicago', q: 'The Loop, Chicago', label: 'Chicago Loop, Illinois' },
  { id: 'santamonica', q: 'Santa Monica Pier, California', label: 'Santa Monica, California' },
];
const only = process.argv.slice(2);
fs.mkdirSync('public/towns', { recursive: true });
fs.mkdirSync('raw-v2', { recursive: true });
for (const t of TOWNS) {
  if (only.length && !only.includes(t.id)) continue;
  const geo = await geocode(t.q);
  const rawPath = `raw-v2/${t.id}.json`;
  let raw;
  if (fs.existsSync(rawPath)) raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
  else { await new Promise((r) => setTimeout(r, 3000)); raw = await fetchOverpass(geo.lat, geo.lon, console.log); fs.writeFileSync(rawPath, JSON.stringify(raw)); }
  const city = processOverpass(raw, geo.lat, geo.lon, t.label);
  city.id = t.id;
  fs.writeFileSync(`public/towns/${t.id}.json`, JSON.stringify(city));
  const named = new Set(city.roads.filter((r) => r.n).map((r) => r.n));
  console.log(t.id, geo.lat, geo.lon, 'buildings', city.buildings.length, 'roads', city.roads.length, 'named', named.size, 'water', city.water.length, 'waterLines', city.waterLines.length, 'coast', city.coast.length, 'green', city.green.length, 'treesOSM', city.treesOSM.length / 2, 'lamps', city.lamps.length / 2, 'KB', Math.round(fs.statSync(`public/towns/${t.id}.json`).size / 1024));
}
