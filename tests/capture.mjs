// Deterministic gameplay capture: the game advances exactly 1/30 s per frame (capture mode), so the
// resulting video plays at true game speed even though the box renders in software.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173/';
const town = process.env.TOWN || 'niles';
const SECONDS = +(process.env.SECONDS || 40);
const DIR = process.env.FRAMES || 'test-output/frames';
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${BASE}?town=${town}&capture=1&round=${SECONDS + 30}&pr=1`);
await page.waitForFunction(() => window.__stomp && window.__stomp.ready, null, { timeout: 60000 });
await page.evaluate(() => window.__stomp.step(20));
const N = SECONDS * 30; const t0 = Date.now();
let cool = 0, orbit = 0;
for (let f = 0; f < N; f++) {
  const t = f / 30;
  await page.evaluate(({ t, f }) => {
    const S = window.__stomp; const d = S.nearestBuildingDir();
    const m = S.monster();
    // short cinematic orbit at the start, then rampage
    if (t < 3) { S.setCam(m.yaw + Math.PI + t * 0.9, 0.5, 1.15); S.setKeys([]); }
    else if (d) {
      const yaw = Math.atan2(d.x, d.z);
      S.setCam(yaw, 0.42, 1.0);
      if (d.d > 26) S.setKeys(['w']); else S.setKeys([]);
      const phase = f % 90;
      if (d.d <= 30 && phase % 30 === 0) S.press('stomp');
      if (t > 8 && f % 210 === 0) S.press('tail');
      if (t > 5 && f % 330 === 0) S.press('roar');
    }
    S.step(1, 1 / 30);
  }, { t, f });
  await page.screenshot({ path: `${DIR}/f${String(f).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 88 });
  if (f % 150 === 0) console.log('frame', f, 'of', N, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
const info = await page.evaluate(() => ({ ...window.__stomp.info(), headlines: window.__stomp.headlines.map((h) => h.text) }));
console.log(JSON.stringify({ info, errors }, null, 1));
await browser.close();
