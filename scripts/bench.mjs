// Direct in-page benchmark: single rAF render cost, physics cost, rAF rate.
import puppeteer from 'puppeteer-core';
const url = (process.argv[2] || 'http://localhost:5174/') + (process.argv[2]?.includes('?') ? '&' : '?') + 'debug=1';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('console', m => console.log('[console]', m.text().slice(0, 120)));
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined && window.__debug.renderer !== undefined', { timeout: 90000 });
await new Promise(r => setTimeout(r, 1000));

// 1) single synchronous render cost (includes GPU sync in swiftshader)
const t = await page.evaluate(() => {
  const { renderer, scene, camera } = window.__debug;
  // warm
  renderer.render(scene, camera);
  const t0 = performance.now();
  for (let i = 0; i < 3; i++) renderer.render(scene, camera);
  const t1 = performance.now();
  return (t1 - t0) / 3;
});
console.log('single render ms:', t.toFixed(1));

// 2) rAF rate over ~2.5s
const rafRate = await page.evaluate(() => new Promise(res => {
  let n = 0; const t0 = performance.now();
  const tick = () => { n++; if (performance.now() - t0 < 2500) requestAnimationFrame(tick); else res(n / ((performance.now() - t0) / 1000)); };
  requestAnimationFrame(tick);
}));
console.log('rAF rate:', rafRate.toFixed(2), 'Hz');
console.log('HUD fps:', await page.$eval('#fps', el => el.textContent));
await browser.close();
