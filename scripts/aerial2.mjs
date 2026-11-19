import puppeteer from 'puppeteer-core';
const [,, cx, cy, cz, tx, ty, tz, outfile] = process.argv;
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'],
  defaultViewport: { width: 1400, height: 800 },
});
const page = await browser.newPage();
await page.goto('http://127.0.0.1:5173/?debug=1&lite=1', { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 60000 });
await page.evaluate(([x, y, z, tx, ty, tz]) => {
  const { camera, controls } = window.__debug;
  controls.enabled = false;
  camera.position.set(x, y, z);
  camera.lookAt(tx, ty, tz);
}, [Number(cx), Number(cy), Number(cz), Number(tx), Number(ty), Number(tz)]);
await new Promise(r => setTimeout(r, 500));
await page.screenshot({ path: outfile });
console.log('saved', outfile);
await browser.close();
