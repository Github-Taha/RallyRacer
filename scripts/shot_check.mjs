import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'],
  defaultViewport: { width: 1100, height: 650 },
});
const page = await browser.newPage();
page.on('console', (m) => console.log('[console]', m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5173/?debug=1', { waitUntil: 'load', timeout: 240000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 90000 });
// force everything visible
await page.evaluate(() => {
  const { scene } = window.__debug;
  const tr = scene.getObjectByName('TrackRender');
  if (tr) for (const c of tr.children) c.visible = true;
});
await new Promise(r => setTimeout(r, 1200));
await page.screenshot({ path: '/tmp/opencode/all_visible.png' });
await browser.close();
