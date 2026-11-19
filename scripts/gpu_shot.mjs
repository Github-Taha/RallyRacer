import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=gl-egl','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('console', m => console.log('[console]', m.text().slice(0, 120)));
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('document.getElementById("pct").textContent === "READY"', { timeout: 90000 });
await new Promise(r => setTimeout(r, 3000));
await page.screenshot({ path: '/tmp/opencode/gpu_final.png' });
console.log('fps hud:', await page.$eval('#fps', el => el.textContent));
await browser.close();
