import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'],
  defaultViewport: { width: 480, height: 270 },
});
const page = await browser.newPage();
page.on('console', (m) => console.log('[console]', m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5173/?debug=1&lite=1', { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 60000 });
// Hide the heavy track so software rendering can keep up; physics uses its own ground plane.
await page.evaluate(() => { window.__debug.track.visible = false; });
const probe = () => page.evaluate(() => {
  const c = window.__debug.vehicle;
  const b = c.chassisBody;
  return JSON.stringify({ t: +c.world.time.toFixed(2), y: +b.position.y.toFixed(2),
    z: +b.position.z.toFixed(1), x: +b.position.x.toFixed(1),
    speedo: document.getElementById('speedVal').textContent,
    gear: document.getElementById('gearVal').textContent });
});
console.log('t0', await probe());
await page.keyboard.down('ArrowUp');
await new Promise(r => setTimeout(r, 9000));
console.log('t1', await probe());
await page.keyboard.up('ArrowUp');
await new Promise(r => setTimeout(r, 2500));
await page.screenshot({ path: '/tmp/opencode/drive_final.png' });
await browser.close();
