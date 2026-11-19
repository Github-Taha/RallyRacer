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
const counts = await page.evaluate(async () => {
  const mod = await import('/node_modules/.vite/deps/cannon-es.js?v=4efcc16e.js').catch(() => null);
  // count via vehicle.js's CANNON instance — grab from debug hook instead
  const vc = window.__debug.vehicle;
  const world = vc.world;
  const stats = { bodies: world.bodies.length, perSurface: {} };
  for (const b of world.bodies) stats.perSurface[(b.userData?.surface) ?? 'plain'] = (stats.perSurface[(b.userData?.surface) ?? 'plain'] || 0) + 1;
  // wrap narrowphase functions to count calls + triangles
  let sphereCalls = 0, sphereTris = 0, rayCalls = 0, rayTris = 0;
  // reach Trimesh instances and wrap their getTrianglesInAABB
  const trimeshes = [];
  for (const b of world.bodies) for (const s of b.shapes) if (s.type === 256 /* TRIMESH */) trimeshes.push(s);
  for (const t of trimeshes) {
    const orig = t.getTrianglesInAABB.bind(t);
    t.getTrianglesInAABB = (aabb, result) => {
      const before = result.length;
      orig(aabb, result);
      rayCalls++; // rough: counts both ray and sphere uses
      rayTris += result.length - before;
      return result;
    };
  }
  const steps = 180;
  let t0 = performance.now();
  for (let i = 0; i < steps; i++) vc.update(1 / 60);
  const dt = performance.now() - t0;
  return { ...stats, trimeshes: trimeshes.length, totalQueryCalls: rayCalls, trianglesReturned: rayTris, msPerStep: +(dt / steps).toFixed(2), totalMs: +dt.toFixed(0) };
});
console.log(JSON.stringify(counts, null, 1));
await browser.close();
