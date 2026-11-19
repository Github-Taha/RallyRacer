import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('console', m => console.log('[console]', m.text().slice(0, 200)));
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('http://localhost:5174/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 90000 });
const out = await page.evaluate(() => {
  const { camera, scene } = window.__debug;
  // three isn't exposed; reconstruct ray via camera matrix
  const origin = camera.position.clone();
  const dir = new (origin.constructor)();
  camera.getWorldDirection(dir);
  // manual ray-AABB per mesh was too heavy — instead use three's internal raycaster if reachable
  // walk scene and use geometry boundingBox + Matrix4 manually? too heavy.
  // Instead: collect names of meshes whose bbox intersects the ray within 400m, using camera.project? Not available either.
  // Cheaper: use the __debug trackChunkList + giants; but simplest: report camera world pos, car pos, and counts of visible giant meshes
  const camPos = origin.toArray();
  return { camPos };
});
console.log('camPos', JSON.stringify(out.camPos));
// Nearest visible merged-cell meshes and giants along forward direction via Box3 test in-page
const hits = await page.evaluate(() => {
  const { scene, camera } = window.__debug;
  const origin = camera.position.clone();
  const dir = new (origin.constructor)();
  camera.getWorldDirection(dir);
  const out = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    // world box from geometry bounding box
    const g = o.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox.clone().applyMatrix4(o.matrixWorld);
    // slab test
    let tmin = -Infinity, tmax = Infinity;
    const oc = origin, d = dir;
    const axes = ['x','y','z'];
    for (const a of axes) {
      const o_ = oc[a], d_ = d[a], lo = b.min[a], hi = b.max[a];
      if (Math.abs(d_) < 1e-9) { if (o_ < lo || o_ > hi) return; continue; }
      let t1 = (lo - o_) / d_, t2 = (hi - o_) / d_;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return;
    }
    if (tmax > 0) out.push({ t: +tmin.toFixed(1), name: o.name, cell: o.userData?.cellKey ?? 'giant/none', mat: o.material?.name ?? '?' });
  });
  out.sort((a, b) => a.t - b.t);
  return out.slice(0, 12);
});
console.log(JSON.stringify(hits, null, 1));
await browser.close();
