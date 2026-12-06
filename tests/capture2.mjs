// v2 deterministic gameplay capture (1/30 s per frame): dragon showcase with every move, golden hour -> dusk.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173/';
const town = process.env.TOWN || 'niles';
const Q = process.env.QUALITY || 'high';
const SECONDS = +(process.env.SECONDS || 40);
const DIR = process.env.FRAMES || 'test-output/frames-v2';
const STRIDE = +(process.env.STRIDE || 1);
fs.mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${BASE}?town=${town}&capture=1&round=${SECONDS + 60}&pr=1&quality=${Q}&mood=golden`);
await page.waitForFunction(() => window.__stomp && window.__stomp.ready, null, { timeout: 90000 });
await page.evaluate(() => {
  window.__stomp.step(75);
  const S = window.__stomp; const st = window.__cap = { yaw0: S.monster().yaw };
  // phases: [startSec, name]
  st.plan = [[0, 'orbit'], [3.5, 'rampage'], [9, 'jump'], [9.25, 'double'], [11.2, 'roar'], [13, 'face'], [13.6, 'breath'], [17, 'takeoff'], [17.2, 'climb'], [19.5, 'cruise'], [21.5, 'airbreath'], [24.5, 'cruise2'], [26, 'dusk'], [27, 'dive'], [29, 'rampage2'], [32, 'breath2'], [34.2, 'jump2'], [34.6, 'double2'], [35.3, 'slam2'], [36.5, 'finale']];
  st.step = (f) => {
    const t = f / 30; let ph = st.plan[0][1], p0 = 0; for (const [s, n] of st.plan) if (t >= s) { ph = n; p0 = s; }
    const u = t - p0; const m = S.monster(); const d = S.nearestBuildingDir(); const tyaw = d ? Math.atan2(d.x, d.z) : m.yaw;
    const first = st.last !== ph; st.last = ph;
    const walkTo = (stopAt, side = 0.45, pitch = 0.3, zoom = 1.0) => { S.setCam(tyaw + side, pitch, zoom); S.setKeys(d && d.d > stopAt ? ['w', side > 0 ? 'a' : 'd'].slice(0, 1) : []); };
    switch (ph) {
      case 'orbit': S.setKeys([]); S.setCam(m.yaw + Math.PI * 0.7 + t * 0.5, 0.2, 0.95); if (f === 0) S.step(30, 1 / 30); break;
      case 'rampage': walkTo(26, 0.55, 0.3, 1.0); if (d && d.d <= 32 && f % 28 === 0) S.press('stomp'); if (Math.abs(u - 4.2) < 0.02) S.press('tail'); break;
      case 'jump': if (first) { S.setKeys(['w']); S.press('jump'); } S.setCam(m.yaw + 1.3, 0.15, 1.1); break;
      case 'double': if (first) S.press('jump'); S.setCam(m.yaw + 1.3 + u * 0.2, 0.15, 1.1); if (u > 0.6) S.setKeys([]); break;
      case 'roar': S.setKeys([]); if (first) S.press('roar'); S.setCam(m.yaw + Math.PI * 0.75, 0.12, 0.8); break;
      case 'face': S.setCam(tyaw, 0.3, 1.0); S.setKeys(['w']); break;
      case 'breath': S.setKeys(u < 0.4 ? ['w'] : []); S.hold('breath', true); S.setCam(m.yaw + 1.1 - u * 0.15, 0.22, 0.95); break;
      case 'takeoff': S.hold('breath', false); if (first) S.press('fly'); S.setKeys([]); S.setCam(m.yaw + 2.2, 0.12, 1.0); break;
      case 'climb': S.hold('up', true); S.setCam(m.yaw + 2.2 - u * 0.4, 0.1, 1.0); break;
      case 'cruise': S.hold('up', u < 0.6); S.setCam(tyaw + 0.9, 0.18, 1.0); S.setKeys(['w']); break;
      case 'airbreath': S.hold('up', false); S.setCam(tyaw + 0.7, 0.2, 0.95); S.setKeys(u < 0.6 ? ['w'] : []); S.hold('breath', true); break;
      case 'cruise2': S.hold('breath', false); S.setCam(tyaw + 0.8, 0.24, 1.35); S.setKeys(['w']); break;
      case 'dusk': if (first) S.setMood('dusk'); S.setCam(tyaw + 0.8 + u * 0.3, 0.22, 1.05); S.setKeys(d && d.d > 10 ? ['w'] : []); break;
      case 'dive': if (first) { S.setKeys([]); S.press('slam'); } S.setCam(m.yaw + 1.6, 0.35, 1.6); break;
      case 'rampage2': walkTo(26, -0.5, 0.3, 1.0); if (d && d.d <= 32 && f % 30 === 0) S.press('stomp'); break;
      case 'breath2': S.setCam(m.yaw + 1.0, 0.2, 0.95); S.setKeys(u < 0.3 ? ['w'] : []); S.hold('breath', true); break;
      case 'jump2': S.hold('breath', false); if (first) S.press('jump'); S.setKeys([]); S.setCam(m.yaw + 1.4, 0.18, 1.15); break;
      case 'double2': if (first) S.press('jump'); S.setCam(m.yaw + 1.4, 0.18, 1.2); break;
      case 'slam2': if (first) S.press('slam'); S.setCam(m.yaw + 1.4, 0.3, 1.25); break;
      case 'finale': S.setKeys([]); if (Math.abs(u - 0.6) < 0.02) S.press('roar'); S.setCam(m.yaw + Math.PI * 0.7 + u * 0.35, 0.16, 0.9); break;
    }
    S.step(1, 1 / 30);
  };
});
const N = SECONDS * 30; const t0 = Date.now();
for (let f = 0; f < N; f++) {
  await page.evaluate((f) => window.__cap.step(f), f);
  if (f % STRIDE === 0) await page.screenshot({ path: `${DIR}/f${String(f).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 90 });
  if (f % 150 === 0) console.log('frame', f, 'of', N, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
const info = await page.evaluate(() => ({ ...window.__stomp.info(), headlines: window.__stomp.headlines.map((h) => h.text) }));
console.log(JSON.stringify({ info, errors }, null, 1));
await browser.close();
