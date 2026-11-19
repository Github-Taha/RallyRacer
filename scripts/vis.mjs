import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
await page.goto('http://localhost:5174/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 90000 });
console.log(await page.evaluate(() => ({
  visibility: document.visibilityState,
  hasFocus: document.hasFocus(),
  hidden: document.hidden,
})));
// raw rAF test on a blank page
const page2 = await browser.newPage();
await page2.setContent('<div>hi</div>');
const rate = await page2.evaluate(() => new Promise(res => {
  let n = 0, t0 = performance.now();
  const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n / 2); };
  requestAnimationFrame(tick);
}));
console.log('blank-page rAF Hz:', rate);
await browser.close();
