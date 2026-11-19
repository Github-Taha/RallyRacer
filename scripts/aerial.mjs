import puppeteer from 'puppeteer-core';
const [,, cx, cy, cz, outfile] = process.argv;
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'],
  defaultViewport: { width: 1400, height: 800 },
});
const page = await browser.newPage();
await page.goto('http://127.0.0.1:5173/?debug=1&lite=1', { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 60000 });
await page.evaluate(([x, y, z]) => {
  const { camera, controls } = window.__debug;
  controls.target.set(x, 0, z);
  camera.position.set(x, y, z + 0.01);
  controls.update();
}, [Number(cx), Number(cy), Number(cz)]);
await new Promise(r => setTimeout(r, 500));
await page.screenshot({ path: outfile });
console.log('saved', outfile);
await browser.close();
