// FPS per graphics preset (real-time, not capture mode; adaptive quality disabled so each preset is measured as-is).
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173/';
const OUT = process.env.OUT || 'test-output/fps';
const presets = (process.env.PRESETS || 'low,medium,high,ultra').split(',');
const towns = process.argv.slice(2).length ? process.argv.slice(2) : ['niles', 'duncan', 'chicago'];
const IDLE_S = +(process.env.IDLE_S || 5), PLAY_S = +(process.env.PLAY_S || 12);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const results = [];
const stat = (a) => a.length ? { avg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1), min: +Math.min(...a).toFixed(1) } : { avg: null, min: null };
for (const town of towns) for (const q of presets) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { window.__fr = []; const tick = (t) => { window.__fr.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  await page.goto(`${BASE}?town=${town}&quality=${q}&adaptive=0&pr=1`);
  await page.waitForFunction(() => window.__stomp && window.__stomp.ready, null, { timeout: 180000 });
  await page.waitForFunction(() => !window.__stomp.assetsReady || window.__stomp.assetsReady(), null, { timeout: 180000 });
  await page.waitForTimeout(1500);
  const mark = () => page.evaluate(() => window.__fr.length);
  const fpsSince = (i0) => page.evaluate((i0) => { const f = window.__fr.slice(i0); if (f.length < 2) return { avg: 0, min: 0, frames: f.length }; const dur = (f[f.length - 1] - f[0]) / 1000; let worst = 0; for (let i = 1; i < f.length; i++) worst = Math.max(worst, f[i] - f[i - 1]); const w = []; let s = f[0], n = 0; for (const t of f) { if (t - s >= 1000) { w.push(n / ((t - s) / 1000)); s = t; n = 0; } n++; } return { avg: +((f.length - 1) / dur).toFixed(1), min1s: w.length ? +Math.min(...w).toFixed(1) : null, worstFrameMs: Math.round(worst), frames: f.length }; }, i0);
  let i0 = await mark();
  await page.waitForTimeout(IDLE_S * 1000);
  const idleR = await fpsSince(i0);
  i0 = await mark();
  const t0 = Date.now(); let i = 0;
  while (Date.now() - t0 < PLAY_S * 1000) {
    const d = await page.evaluate(() => window.__stomp.nearestBuildingDir());
    if (d) await page.evaluate((d) => window.__stomp.setCam(Math.atan2(d.x, d.z)), d);
    await page.keyboard.down('w'); await page.waitForTimeout(300);
    if (d && d.d < 70) { await page.keyboard.up('w'); const k = (process.env.KEYS || 'f,t,f,r,x').split(',')[i++ % 5]; await page.keyboard.press(k); if (i % 4 === 0) { await page.keyboard.down('b'); await page.waitForTimeout(900); await page.keyboard.up('b'); } await page.waitForTimeout(350); }
  }
  await page.keyboard.up('w');
  const playR = await fpsSince(i0);
  const info = await page.evaluate(() => window.__stomp.info());
  const r = { town, preset: q, gpu: await page.evaluate(() => window.__stomp.gpu || 'v1'), idle: idleR, rampage: playR, drawCalls: info.drawCalls, destroyed: info.destroyed, loadMs: info.loadMs, errors };
  console.log(JSON.stringify(r)); results.push(r);
  await page.close();
}
fs.writeFileSync(`${OUT}/fps-results.json`, JSON.stringify(results, null, 2));
await browser.close();
