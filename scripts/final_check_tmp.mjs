import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'],
  defaultViewport: { width: 320, height: 180 },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5173/?debug=1&lite=1', { waitUntil: 'networkidle2', timeout: 120000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 60000 });
await new Promise(r => setTimeout(r, 7000)); // let fps ramp up
const sample = () => page.evaluate(() => {
  const { camera, controls, car } = window.__debug;
  const o = camera.position.clone().sub(controls.target);
  const f = car.quaternion;
  const siny = 2 * (f.w * f.y + f.x * f.z);
  const cosy = 1 - 2 * (f.y * f.y + f.x * f.x);
  const carYaw = Math.atan2(siny, cosy);
  return { carYaw: +carYaw.toFixed(2), camAz: +Math.atan2(o.x, o.z).toFixed(2), rel: +(Math.atan2(o.x, o.z) - carYaw).toFixed(2), dist: +o.length().toFixed(2) };
});
console.log('t0', JSON.stringify(await sample()));
await page.evaluate(() => { const { vehicle } = window.__debug; vehicle.input.throttle = 0.85; vehicle.input.steer = 1; });
await new Promise(r => setTimeout(r, 4000));
console.log('t4', JSON.stringify(await sample()));
await new Promise(r => setTimeout(r, 4000));
console.log('t8', JSON.stringify(await sample()));
await page.evaluate(() => { const { vehicle } = window.__debug; vehicle.input.throttle = 0; vehicle.input.steer = 0; });
await browser.close();
