import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('console', m => console.log('[console]', m.text().slice(0, 150)));
await page.goto('http://localhost:5174/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 90000 });
const giants = await page.evaluate(() => {
  const { scene } = window.__debug;
  const out = [];
  scene.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox.clone().applyMatrix4(o.matrixWorld);
    const size = b.getSize(new (o.position.constructor)());
    if (Math.max(size.x, size.y, size.z) > 225) {
      out.push({
        name: o.name || '(unnamed)',
        mat: o.material?.name || '?',
        visible: o.visible,
        size: { x: +size.x.toFixed(1), y: +size.y.toFixed(1), z: +size.z.toFixed(1) },
        min: { x: +b.min.x.toFixed(1), y: +b.min.y.toFixed(1), z: +b.min.z.toFixed(1) },
        max: { x: +b.max.x.toFixed(1), y: +b.max.y.toFixed(1), z: +b.max.z.toFixed(1) },
      });
    }
  });
  return out;
});
console.log(JSON.stringify(giants, null, 1));
await browser.close();
