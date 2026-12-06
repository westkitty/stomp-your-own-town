// v3 hero dragon shots (Ultra, deterministic capture): node tests/hero3.mjs town outDir
import { chromium } from 'playwright';
const [town = 'niles', dir = '/tmp'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); page.setDefaultTimeout(400000);
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${process.env.BASE || 'http://127.0.0.1:4173/'}?town=${town}&capture=1&pr=1&round=999&quality=ultra&mood=golden`);
await page.waitForFunction(() => window.__stomp && window.__stomp.ready, null, { timeout: 180000 });
await page.evaluate(() => window.__stomp.assetsReady());
const shot = async (name, fn, arg) => { await page.evaluate(fn, arg); await page.screenshot({ path: `${dir}/hero-${town}-${name}.png` }); console.log('shot', name); };
// 1: close front-lit portrait
await shot('portrait', () => { const S = window.__stomp; const sd = S.sunDir(); const cy = Math.atan2(-sd[0], -sd[2]); window.__cy = cy;
  S.setYaw(cy + Math.PI + 0.75); S.step(2); S.setCam(cy + 0.5, 0.1, 0.62); S.step(30); });
// 2: fire breath toward camera side
await shot('breath', () => { const S = window.__stomp; const cy = window.__cy; S.setYaw(cy + Math.PI + 1.1); S.hold('breath', true); S.setCam(cy + 0.25, 0.16, 0.85); S.step(40); });
// 3: flight
await shot('flight', () => { const S = window.__stomp; const cy = window.__cy; S.hold('breath', false); S.press('fly'); S.hold('up', true); S.setYaw(cy + Math.PI + 1.3); S.step(45); S.hold('up', false); S.setCam(cy + 0.6, 0.05, 0.9); S.step(30); });
console.log('errors', errors.length, JSON.stringify(errors.slice(0, 5)));
await browser.close();
