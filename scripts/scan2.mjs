import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'],
  defaultViewport: { width: 800, height: 450 },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:5173/?debug=1&lite=1', { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 60000 });
const report = await page.evaluate(() => {
  const { scene } = window.__debug;
  const rows = [];
  scene.traverse((o) => {
    if (o.isMesh) {
      const mat = o.material?.name || '';
      const name = o.name;
      const t = mat + ' ' + name;
      if (!/conc|asph|park|kerb|road/i.test(t)) return;
      const g = o.geometry;
      const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
      g.computeBoundingBox();
      const bb = g.boundingBox;
      const e = o.matrixWorld.elements;
      const pts = [];
      for (const xi of [bb.min.x, bb.max.x]) for (const yi of [bb.min.y, bb.max.y]) for (const zi of [bb.min.z, bb.max.z]) {
        pts.push([e[0]*xi + e[4]*yi + e[8]*zi + e[12], e[1]*xi + e[5]*yi + e[9]*zi + e[13], e[2]*xi + e[6]*yi + e[10]*zi + e[14]]);
      }
      const min = [0,1,2].map(i => Math.min(...pts.map(p => p[i])));
      const max = [0,1,2].map(i => Math.max(...pts.map(p => p[i])));
      rows.push({ name: o.name, tris: Math.round(tris), mat,
        size: [max[0]-min[0], max[1]-min[1], max[2]-min[2]].map(n => +n.toFixed(1)),
        min: min.map(n => +n.toFixed(1)), max: max.map(n => +n.toFixed(1)) });
    }
  });
  rows.sort((a, b) => b.tris - a.tris);
  return rows.slice(0, 12);
});
console.log(JSON.stringify(report, null, 1));
await browser.close();
