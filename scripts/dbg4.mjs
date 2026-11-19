import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'],
  defaultViewport: { width: 640, height: 360 },
});
const page = await browser.newPage();
page.on('console', (m) => console.log('[console]', m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5173/?debug=1&lite=1', { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 60000 });
await page.evaluate(() => { window.__debug.track.visible = false; });
const probe = () => page.evaluate(() => {
  const c = window.__debug.vehicle;
  const b = c.chassisBody;
  return JSON.stringify({ t: +c.world.time.toFixed(2), y: +b.position.y.toFixed(2),
    pitch: +(new (window.__debug.scene ? Object : Object)(), 0), speedo: document.getElementById('speedVal').textContent });
});
await page.keyboard.down('ArrowUp');
await new Promise(r => setTimeout(r, 6000));
// release gas, stand on the brake
await page.keyboard.up('ArrowUp');
await page.keyboard.down('ArrowDown');
for (let i = 0; i < 7; i++) {
  await new Promise(r => setTimeout(r, 1000));
  console.log('brake +' + (i + 1) + 's', await probe());
}
await page.keyboard.up('ArrowDown');
await page.screenshot({ path: '/tmp/opencode/brake_check.png' });
await browser.close();
