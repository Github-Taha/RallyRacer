import puppeteer from 'puppeteer-core';
const url = 'http://localhost:5174/?debug=1';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('console', m => console.log('[console]', m.text().slice(0, 200)));
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.evaluateOnNewDocument(() => {
  const orig = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => orig((t) => {
    const t0 = performance.now();
    cb(t);
    (window.__ft ||= []).push(performance.now() - t0);
  });
});
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 90000 });
console.log('ready; collecting frame times for 2 frames…');
await page.waitForFunction('(window.__ft || []).length >= 2', { timeout: 120000 });
const ft = await page.evaluate(() => window.__ft.slice(0, 5));
console.log('frame callback times (ms):', ft.map(x => x.toFixed(0)).join(', '));
// time physics update with a typical dt
const phys = await page.evaluate(() => {
  const v = window.__debug.vehicle;
  const t0 = performance.now();
  v.update(1 / 60);
  return performance.now() - t0;
});
console.log('vehicle.update(1/60) ms:', phys.toFixed(1));
await browser.close();
