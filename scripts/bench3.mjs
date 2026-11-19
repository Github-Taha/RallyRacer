import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('http://localhost:5174/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 90000 });
const info = await page.evaluate(() => {
  const { renderer, scene, camera } = window.__debug;
  renderer.render(scene, camera);
  const main = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
  const mainVerts = renderer.info.render.points;
  return { calls: main.calls, tris: main.tris };
});
console.log('draw calls:', info.calls, 'triangles:', info.tris);
// also count scene meshes + visible meshes + total tris in visible
const stats = await page.evaluate(() => {
  const { scene } = window.__debug;
  let total = 0, totalTris = 0, vis = 0, visTris = 0;
  scene.traverse(o => {
    if (!o.isMesh) return;
    total++;
    const g = o.geometry;
    const tris = g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
    totalTris += tris;
    // effective visibility: object visible AND all ancestors visible
    let p = o, ok = true;
    while (p) { if (!p.visible) { ok = false; break; } p = p.parent; }
    if (ok) { vis++; visTris += tris; }
  });
  return { total, totalTris: Math.round(totalTris), vis, visTris: Math.round(visTris) };
});
console.log(JSON.stringify(stats));
await browser.close();
