// Quick iteration shot: node tests/quick.mjs town quality [yawOff pitch zoom steps mood out]
import { chromium } from 'playwright';
const [town = 'niles', q = 'ultra', yo = '0.5', pitch = '0.36', zoom = '1.25', steps = '30', mood = 'golden', out = `/tmp/q-${town}-${q}.png`] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); page.setDefaultTimeout(240000);
const errors = []; page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); }); page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const t0 = Date.now();
await page.goto(`${process.env.BASE || 'http://127.0.0.1:4173/'}?town=${town}&capture=1&pr=1&round=999&quality=${q}&mood=${mood}${process.env.EXTRA || ''}`);
await page.waitForFunction(() => window.__stomp && window.__stomp.ready, null, { timeout: 180000 });
const tReady = Date.now() - t0;
await page.evaluate(() => window.__stomp.assetsReady && window.__stomp.assetsReady());
const tAssets = Date.now() - t0;
await page.evaluate(([yo, p, z, n, front, abs]) => { const S = window.__stomp; const m = S.monster();
  if (abs != null) { S.setCam(abs, p, z); if (S.setYaw) { S.setYaw(abs + Math.PI + 0.6); S.step(2, 1 / 30); S.setCam(abs, p, z); } }
  else if (front != null) { const sd = S.sunDir(); const cy = Math.atan2(-sd[0], -sd[2]); S.setCam(cy + yo, p, z); S.setYaw(cy + Math.PI + front); S.step(2, 1 / 30); S.setCam(cy + yo, p, z); }
  else S.setCam(m.yaw + yo, p, z);
  S.step(n, 1 / 30); }, [+yo, +pitch, +zoom, +steps, process.env.FRONT != null ? +process.env.FRONT : null, process.env.ABSYAW != null ? +process.env.ABSYAW : null]);
const tr = Date.now(); await page.screenshot({ path: out }); 
console.log(JSON.stringify({ tReady, tAssets, shotMs: Date.now() - tr, info: await page.evaluate(() => window.__stomp.info()) }));
console.log('console:', errors.length, JSON.stringify(errors.slice(0, 8)));
await browser.close();
