import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=gl-egl','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('http://localhost:5173/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 90000 });
const out = await page.evaluate(async () => {
  const vc = window.__debug.vehicle;
  const world = vc.world;
  const counts = new Map();
  const bodyInfo = new Map();
  for (const b of world.bodies) {
    for (const s of b.shapes) {
      if (s.type === 256) {
        const info = { calls: 0, tris: 0, aabbDiag: 0, lo: b.aabb.lowerBound.toArray().map(v=>+v.toFixed(1)), hi: b.aabb.upperBound.toArray().map(v=>+v.toFixed(1)) };
        bodyInfo.set(s, info);
        const orig = s.getTrianglesInAABB.bind(s);
        s.getTrianglesInAABB = (aabb, result) => {
          const before = result.length;
          orig(aabb, result);
          info.calls++;
          info.tris += result.length - before;
          return result;
        };
      }
    }
  }
  for (let i = 0; i < 120; i++) vc.update(1 / 60);
  const tops = [...bodyInfo.entries()].map(([s, info]) => ({ ...info, surface: world.bodies.find(b => b.shapes.includes(s))?.userData?.surface }))
    .sort((a, b) => b.tris - a.tris).slice(0, 12);
  return { tops, totalCalls: [...bodyInfo.values()].reduce((s, i) => s + i.calls, 0) };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
