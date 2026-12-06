// Playwright smoke + perf test: loads a town via the start-screen quick pick, plays scripted for N seconds,
// checks destruction, street-name headlines, console errors, attribution; saves screenshots + JSON.
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = process.env.OUT || 'test-output';
const towns = process.argv.slice(2).length ? process.argv.slice(2) : ['niles', 'duncan', 'chicago'];
const PLAY_S = +(process.env.PLAY_S || 25);
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const results = [];
for (const town of towns) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400) errors.push('http ' + r.status() + ': ' + r.url()); });
  const tNav = Date.now();
  await page.goto(BASE, { waitUntil: 'load' });
  const pageLoadMs = Date.now() - tNav;
  if (town === 'niles' || towns.length === 1) await page.screenshot({ path: `${OUT}/menu.png` });
  const tClick = Date.now();
  await page.click(`.pick[data-town="${town}"]`);
  await page.waitForFunction(() => window.__stomp && window.__stomp.ready, null, { timeout: 60000 });
  const clickToPlayableMs = Date.now() - tClick;
  const info0 = await page.evaluate(() => window.__stomp.info());
  const gl = await page.evaluate(() => { const c = document.querySelector('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); const d = g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/${town}-intact.png` });
  // idle fps (just looking at the intact city)
  await page.evaluate(() => { window.__stomp.perf.samples.length = 0; });
  await page.waitForTimeout(4000);
  const idleSamples = await page.evaluate(() => window.__stomp.perf.samples.slice());
  await page.evaluate(() => { window.__stomp.perf.samples.length = 0; });
  // scripted rampage
  const t0 = Date.now(); let shot = false; let i = 0;
  while (Date.now() - t0 < PLAY_S * 1000) {
    const dir = await page.evaluate(() => window.__stomp.nearestBuildingDir());
    if (dir) await page.evaluate((d) => window.__stomp.setCam(Math.atan2(d.x, d.z)), dir);
    await page.keyboard.down('w');
    await page.waitForTimeout(350);
    if (dir && dir.d < 70) { await page.keyboard.up('w'); await page.keyboard.press(['Space', 'Space', 'f', 'Space', 'r'][i++ % 5]); await page.waitForTimeout(450); }
    if (!shot && Date.now() - t0 > PLAY_S * 600) { await page.screenshot({ path: `${OUT}/${town}-rampage.png` }); shot = true; }
  }
  await page.keyboard.up('w');
  const playSamples = await page.evaluate(() => window.__stomp.perf.samples.slice());
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${town}-aftermath.png` });
  const info1 = await page.evaluate(() => window.__stomp.info());
  const headlines = await page.evaluate(() => window.__stomp.headlines.map((h) => h.text));
  const roadNames = new Set((await (await fetch(BASE + 'towns/' + town + '.json')).json()).roads.filter((r) => r.n).map((r) => r.n));
  const streetHeadlines = headlines.filter((h) => [...roadNames].some((n) => h.includes(n)));
  const attribution = await page.evaluate(() => { const a = document.getElementById('attrib'); const r = a.getBoundingClientRect(); return { text: a.innerText, visible: r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== 'hidden' }; });
  await page.evaluate(() => window.__stomp.endRound());
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${town}-claim.png` });
  const claim = await page.evaluate(() => window.__stomp.claim);
  const avg = (a) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null;
  const r = {
    town: info0.town, id: town, renderer: gl, pageLoadMs, clickToPlayableMs, internalLoadMs: info0.loadMs,
    buildings: info0.buildings, triangles: info0.triangles, monsterH: info0.monsterH,
    fpsIdleAvg: avg(idleSamples), fpsPlayAvg: avg(playSamples), fpsPlayMin: playSamples.length ? +Math.min(...playSamples).toFixed(1) : null,
    pixelRatioEnd: await page.evaluate(() => window.__stomp.pixelRatio),
    destroyed: info1.destroyed, rubblePieces: info1.rubble, liveBodies: info1.bodies,
    headlinesTotal: headlines.length, streetHeadlines: streetHeadlines.slice(0, 8), streetHeadlineCount: streetHeadlines.length,
    claimTotal: claim && Math.round(claim.total), attribution, errors,
  };
  console.log(JSON.stringify(r, null, 1));
  results.push(r);
  await page.close();
}
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
await browser.close();
