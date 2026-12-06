// v3 offline Ultra capture, one ~10 s shot per process (deterministic 1/30 s steps).
// SEG=1..4 FRAMES=dir [SECONDS=10] [QUALITY=ultra] node tests/capture3.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173/';
const SEG = +(process.env.SEG || 1), Q = process.env.QUALITY || 'ultra', SECONDS = +(process.env.SECONDS || 10);
const DIR = process.env.FRAMES || `test-output/frames-v3/seg${SEG}`;
const SEGS = { 1: ['niles', 'golden'], 2: ['niles', 'golden'], 3: ['duncan', 'golden'], 4: ['chicago', 'dusk'] };
const [town, mood] = SEGS[SEG];
fs.mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); page.setDefaultTimeout(600000);
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${BASE}?town=${town}&capture=1&round=999&pr=1&quality=${Q}&mood=${mood}`);
await page.waitForFunction(() => window.__stomp && window.__stomp.ready, null, { timeout: 180000 });
await page.evaluate(() => window.__stomp.assetsReady());
await page.evaluate((SEG) => {
  const S = window.__stomp; const sd = S.sunDir(); const cy = Math.atan2(-sd[0], -sd[2]);
  const st = window.__cap = {};
  // Face the dragon toward the nearest building, roughly front-lit.
  const d0 = S.nearestBuildingDir(); S.setYaw(SEG === 1 ? cy + Math.PI + 0.7 : d0 ? Math.atan2(d0.x, d0.z) : cy + Math.PI); S.step(3);
  st.step = (f) => {
    const t = f / 30, m = S.monster(), d = S.nearestBuildingDir(), tyaw = d ? Math.atan2(d.x, d.z) : m.yaw;
    const at = (s) => Math.abs(t - s) < 0.5 / 30;
    if (SEG === 1) { // portrait orbit -> walk in and stomp
      if (t < 3.5) { S.setKeys([]); S.setCam(cy + 0.55 - t * 0.2, 0.12, 0.7 + t * 0.06); if (at(2)) S.press('roar'); }
      else { S.setCam(cy + 0.35, 0.26, 1.0); S.setKeys(d && d.d > 24 ? ['w'] : []); if (d && d.d <= 30 && f % 24 === 0) S.press(f % 48 ? 'stomp' : 'tail'); }
    } else if (SEG === 2) { // fire breath, then take off
      if (t < 5.5) { S.setCam(cy + 0.5 - t * 0.05, 0.2, 0.95); S.setKeys(t < 1.2 && d && d.d > 26 ? ['w'] : []); S.hold('breath', t > 1); }
      else { S.hold('breath', false); if (at(5.6)) S.press('fly'); S.hold('up', t > 5.8); S.setCam(cy + 0.25 + (t - 5.5) * 0.06, 0.1, 1.05); }
    } else if (SEG === 3) { // Duncan flyover and dive-bomb
      if (at(0)) { S.press('fly'); }
      if (t < 6.5) { S.hold('up', t < 2.5); S.setKeys(t > 1.5 ? ['w'] : []); S.setCam(cy + 0.45 + t * 0.03, 0.22, 1.25); if (t > 4 && t < 6) S.hold('breath', true); else S.hold('breath', false); }
      else { S.hold('breath', false); S.setKeys([]); if (at(6.6)) S.press('slam'); S.setCam(cy + 0.6, 0.32, 1.5); }
    } else { // Chicago dusk rampage + roar finale
      if (t < 7.5) { S.setCam(cy + 0.4, 0.24, 1.05); S.setKeys(d && d.d > 24 ? ['w'] : []); if (d && d.d <= 30 && f % 26 === 0) S.press(f % 52 ? 'stomp' : 'slam'); S.hold('breath', t > 4.5 && t < 6.5); }
      else { S.hold('breath', false); S.setKeys([]); if (at(8)) S.press('roar'); S.setCam(cy + 0.4 + (t - 7.5) * 0.12, 0.14, 0.9); }
    }
    S.step(1, 1 / 30);
  };
}, SEG);
const N = Math.round(SECONDS * 30), t0 = Date.now();
for (let f = 0; f < N; f++) {
  await page.evaluate((f) => window.__cap.step(f), f);
  await page.screenshot({ path: `${DIR}/f${String(f).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92 });
  if (f % 30 === 0) console.log('seg', SEG, 'frame', f, 'of', N, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
console.log(JSON.stringify({ seg: SEG, town, mood, info: await page.evaluate(() => window.__stomp.info()), errors }));
await browser.close();
