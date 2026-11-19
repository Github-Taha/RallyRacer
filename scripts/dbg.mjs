import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'],
});
const page = await browser.newPage();
page.on('console', (m) => console.log('[console]', m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5173/?debug=1', { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 60000 });
console.log(await page.evaluate(() => {
  const d = window.__debug;
  return JSON.stringify({
    keys: Object.keys(d),
    vehicleType: typeof d.vehicle,
    chassis: d.vehicle ? typeof d.vehicle.chassisBody : 'n/a',
    wheelInfos: d.vehicle && d.vehicle.vehicle ? (d.vehicle.vehicle.wheelInfos || []).length : 'n/a',
  });
}));
await browser.close();
