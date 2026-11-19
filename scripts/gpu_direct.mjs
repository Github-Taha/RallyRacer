import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=gl-egl','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('http://localhost:5173/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined && window.__debug.renderer !== undefined', { timeout: 90000 });
const out = await page.evaluate(() => {
  const { vehicle, renderer, scene, camera } = window.__debug;
  const t = (fn) => { const t0 = performance.now(); fn(); return performance.now() - t0; };
  const single = t(() => vehicle.update(1 / 60));
  const single2 = t(() => vehicle.update(1 / 60));
  // big-dt path like the real frame when rAF is slow
  const bigDt = t(() => vehicle.update(2.2));
  // render cost, called synchronously; measure several
  renderer.render(scene, camera);
  const r1 = t(() => renderer.render(scene, camera));
  const r2 = t(() => renderer.render(scene, camera));
  const r3 = t(() => renderer.render(scene, camera));
  return { single: +single.toFixed(1), single2: +single2.toFixed(1), bigDt: +bigDt.toFixed(1), renders: [r1, r2, r3].map(v => +v.toFixed(1)) };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
