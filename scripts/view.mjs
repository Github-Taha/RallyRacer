// Usage: node scripts/view.mjs <outfile> <viewName>
// Positions the camera relative to the car and screenshots.
import puppeteer from 'puppeteer-core';

const [,, outfile = '/tmp/opencode/view.png', view = 'plusz'] = process.argv;

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader', '--disable-gpu-sandbox'],
  defaultViewport: { width: 1600, height: 900 },
});
const page = await browser.newPage();
page.on('console', (m) => console.log('[console]', m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

await page.goto('http://127.0.0.1:5173/?debug=1', { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 60000 });

await page.evaluate((view) => {
  const { camera, controls, carCenter, carSize } = window.__debug;
  const [cx, cy, cz] = carCenter;
  const [sx, sy, sz] = carSize;
  const d = { plusz: [0, 1.2, sz * 1.6], minusz: [0, 1.2, -sz * 1.6],
              side: [sx * 3.2, 1.5, 0], top: [0, sy * 5, 0.01],
              rearhi: [sx, sy * 1.5, sz], frhi: [sx, sy * 1.5, -sz],
              aerial: [60, 90, 60], road: [0, 1.2, -sz * 6] }[view];
  controls.enabled = true;
  controls.target.set(cx, cy, cz);
  camera.position.set(cx + d[0], cy + d[1], cz + d[2]);
  controls.update();
}, view);

await new Promise((r) => setTimeout(r, 700));
await page.screenshot({ path: outfile });
console.log('saved', outfile);
await browser.close();
