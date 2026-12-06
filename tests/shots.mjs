// Deterministic before/after screenshots: same towns, same camera, same scripted stomps (capture mode).
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173/';
const OUT = process.env.OUT || 'test-output/shots';
const PREFIX = process.env.PREFIX || '';
const Q = process.env.QUALITY || 'high';
const MOOD = process.env.MOOD || '';
const towns = process.argv.slice(2).length ? process.argv.slice(2) : ['niles', 'duncan'];
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const town of towns) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(180000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}?town=${town}&capture=1&pr=1&round=999&quality=${Q}${MOOD ? '&mood=' + MOOD : ''}`);
  await page.waitForFunction(() => window.__stomp && window.__stomp.ready, null, { timeout: 90000 });
  await page.evaluate(() => window.__stomp.assetsReady && window.__stomp.assetsReady());
  await page.evaluate(() => { const m = window.__stomp.monster(); window.__stomp.setCam(m.yaw + 0.5, 0.36, 1.25); window.__stomp.step(45, 1 / 30); });
  await page.screenshot({ path: `${OUT}/${PREFIX}${town}-intact.png` });
  for (let f = 0; f < 200; f++) {
    await page.evaluate((f) => {
      const S = window.__stomp; const d = S.nearestBuildingDir();
      if (d) { S.setCam(Math.atan2(d.x, d.z) + 0.35, 0.34, 1.2); S.setKeys(d.d > 26 ? ['w'] : []); if (d.d <= 30 && f % 25 === 0) S.press('stomp'); }
      if (f === 120) S.press('roar');
      S.step(1, 1 / 30);
    }, f);
  }
  await page.evaluate(() => { window.__stomp.setKeys([]); window.__stomp.step(6, 1 / 30); });
  await page.screenshot({ path: `${OUT}/${PREFIX}${town}-rampage.png` });
  console.log(town, JSON.stringify(await page.evaluate(() => window.__stomp.info())), 'errors', errors.length, errors.slice(0, 3));
  await page.close();
}
await browser.close();
