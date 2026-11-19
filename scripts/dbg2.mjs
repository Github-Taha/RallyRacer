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
const probe = () => page.evaluate(() => {
  const ctrl = window.__debug.vehicle;
  return JSON.stringify({ t: +ctrl.world.time.toFixed(3), input: ctrl.input,
    velY: +ctrl.chassisBody.velocity.y.toFixed(3), y: +ctrl.chassisBody.position.y.toFixed(3) });
});
console.log('t0', await probe());
await new Promise(r => setTimeout(r, 1500));
console.log('t1', await probe());
await page.keyboard.down('ArrowUp');
await new Promise(r => setTimeout(r, 6000));
console.log('t2', await probe());
await page.keyboard.up('ArrowUp');
await browser.close();
