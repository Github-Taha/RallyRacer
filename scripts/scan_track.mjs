import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'],
  defaultViewport: { width: 800, height: 450 },
});
const page = await browser.newPage();
page.on('console', (m) => console.log('[console]', m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5173/?debug=1&lite=1', { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 60000 });
const report = await page.evaluate(() => {
  const { scene } = window.__debug;
  const out = {};
  const THREE_BOX = (obj) => {
    const box = new (Object.getPrototypeOf(obj).constructor || Object)(); // not needed
  };
  // find meshes by name
  const names = ['trackTRKASPH002_racetrack_0', 'parking_racetrack_0', 'asphalt_add_racetrack_0',
                 'road_marking_plane_0', 'road_marking_lined_0'];
  for (const name of names) {
    const o = scene.getObjectByName(name);
    if (!o) { out[name] = null; continue; }
    // compute world box manually
    const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    o.traverse((m) => {
      if (m.isMesh) {
        m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox;
        const mats = m.matrixWorld.elements;
        // transform 8 corners
        for (const xi of [bb.min.x, bb.max.x]) for (const yi of [bb.min.y, bb.max.y]) for (const zi of [bb.min.z, bb.max.z]) {
          const v = { x: xi, y: yi, z: zi };
          const x = mats[0]*v.x + mats[4]*v.y + mats[8]*v.z + mats[12];
          const y = mats[1]*v.x + mats[5]*v.y + mats[9]*v.z + mats[13];
          const z = mats[2]*v.x + mats[6]*v.y + mats[10]*v.z + mats[14];
          box.min[0] = Math.min(box.min[0], x); box.min[1] = Math.min(box.min[1], y); box.min[2] = Math.min(box.min[2], z);
          box.max[0] = Math.max(box.max[0], x); box.max[1] = Math.max(box.max[1], y); box.max[2] = Math.max(box.max[2], z);
        }
      }
    });
    out[name] = { min: box.min.map(n => +n.toFixed(1)), max: box.max.map(n => +n.toFixed(1)) };
  }
  return out;
});
console.log(JSON.stringify(report, null, 1));
await browser.close();
