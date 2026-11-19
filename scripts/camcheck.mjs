import puppeteer from 'puppeteer-core';
const [,, url] = process.argv;
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 90000 });
const out = await page.evaluate(() => {
  const { camera, car } = window.__debug;
  return { cam: camera.position.toArray().map(v=>+v.toFixed(2)), far: camera.far, car: car.position.toArray().map(v=>+v.toFixed(2)), };
});
console.log(url, '→', JSON.stringify(out));
await browser.close();
